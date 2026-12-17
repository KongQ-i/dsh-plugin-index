// Refresh the DSH plugin market index from each plugin repository's main branch.
// Node.js 22+ only; no third-party dependencies.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = path.join(ROOT, 'plugins.json');
const INDEX_PATH = path.join(ROOT, 'index.json');
const TOKEN = process.env.GITHUB_TOKEN?.trim() || '';
const API_VERSION = '2022-11-28';
const USER_AGENT = 'KongQ-i-dsh-plugin-index/1.0';
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function apiHeaders() {
  return {
    Accept: 'application/vnd.github+json',
    'User-Agent': USER_AGENT,
    'X-GitHub-Api-Version': API_VERSION,
    ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
  };
}

async function fetchOk(url, init = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
      if (response.ok) return response;
      const text = await response.text();
      lastError = new Error(`${url} -> HTTP ${response.status}: ${text.slice(0, 200)}`);
      if (response.status !== 429 && response.status < 500) throw lastError;
    } catch (error) {
      lastError = error;
      if (error?.message?.includes('HTTP 4')) throw error;
      if (attempt === 3) throw error;
      await new Promise(resolve => setTimeout(resolve, attempt * 1000));
    }
  }
  throw lastError;
}

async function latestCommit(repo, branch) {
  const response = await fetchOk(
    `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`,
    { headers: apiHeaders() },
  );
  const data = await response.json();
  if (typeof data?.sha !== 'string' || !/^[0-9a-f]{40}$/.test(data.sha)) {
    throw new Error(`${repo}: GitHub returned no valid commit SHA`);
  }
  return data.sha;
}

async function fileBytes(repo, commit, filePath) {
  const response = await fetchOk(
    `https://api.github.com/repos/${repo}/contents/${encodeURI(filePath)}?ref=${commit}`,
    { headers: apiHeaders() },
  );
  const data = await response.json();
  if (data?.encoding !== 'base64' || typeof data?.content !== 'string') {
    throw new Error(`${repo}/${filePath}: GitHub contents API returned no base64 content`);
  }
  return Buffer.from(data.content.replace(/\s+/g, ''), 'base64');
}

async function manifestAt(repo, commit) {
  return JSON.parse((await fileBytes(repo, commit, 'package.json')).toString('utf8'));
}

async function dataIcon(repo, commit, filePath) {
  const bytes = await fileBytes(repo, commit, filePath);
  if (bytes.byteLength > 32 * 1024) throw new Error(`${repo}/${filePath}: icon exceeds 32 KiB inline limit`);
  const extension = path.extname(filePath).toLowerCase();
  const mime = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extension];
  if (!mime) throw new Error(`${repo}/${filePath}: unsupported icon type`);
  return `data:${mime};base64,${bytes.toString('base64')}`;
}

function compareSemver(left, right) {
  const parse = value => {
    const [core, suffix] = value.split('-', 2);
    return { nums: core.split('.').map(Number), pre: suffix ?? '' };
  };
  const a = parse(left);
  const b = parse(right);
  for (let i = 0; i < 3; i += 1) {
    if (a.nums[i] !== b.nums[i]) return a.nums[i] - b.nums[i];
  }
  if (!a.pre && !b.pre) return 0;
  if (!a.pre) return 1;
  if (!b.pre) return -1;
  return a.pre < b.pre ? -1 : a.pre > b.pre ? 1 : 0;
}

function normalizeVersionEntry(version) {
  if (!version || typeof version !== 'object') return null;
  if (typeof version.version !== 'string' || !SEMVER.test(version.version)) return null;
  if (!Number.isInteger(version.publishTimestamp) || version.publishTimestamp < 0) return null;
  if (version.source?.type !== 'git') return null;
  return { ...version, source: { ...version.source } };
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
  let previous = { plugins: [] };
  try {
    previous = JSON.parse(await readFile(INDEX_PATH, 'utf8'));
  } catch {}
  const oldPlugins = new Map(
    Array.isArray(previous?.plugins) ? previous.plugins.map(plugin => [plugin.name, plugin]) : [],
  );
  const nowSec = Math.floor(Date.now() / 1000);
  const plugins = [];
  let changed = false;

  for (const source of config.plugins) {
    const { repo, branch, name, display } = source;
    const commit = await latestCommit(repo, branch);
    const manifest = await manifestAt(repo, commit);
    if (manifest?.name !== name) {
      throw new Error(`${repo}: package.json name ${JSON.stringify(manifest?.name)} does not match index name ${JSON.stringify(name)}`);
    }
    if (typeof manifest?.version !== 'string' || !SEMVER.test(manifest.version)) {
      throw new Error(`${repo}: invalid or missing package.json version`);
    }
    if (typeof manifest?.dsh?.bundle?.patch !== 'string') {
      throw new Error(`${repo}: package.json does not declare dsh.bundle.patch`);
    }

    const { iconPath, ...displayFields } = display;
    const outputDisplay = iconPath
      ? { ...displayFields, icon: await dataIcon(repo, commit, iconPath) }
      : displayFields;
    const old = oldPlugins.get(name);
    const oldVersions = Array.isArray(old?.versions)
      ? old.versions.map(normalizeVersionEntry).filter(Boolean)
      : [];
    const versions = oldVersions.map(entry => ({ ...entry, source: { ...entry.source } }));
    const known = versions.find(entry => entry.version === manifest.version);
    if (known) {
      console.log(`${name}: ${manifest.version} already indexed at ${known.source.commit.slice(0, 12)} (main is ${commit.slice(0, 12)})`);
    } else {
      const highest = versions.map(entry => entry.version).sort(compareSemver).at(-1);
      if (highest && compareSemver(manifest.version, highest) <= 0) {
        console.warn(`${name}: main version ${manifest.version} is not newer than indexed ${highest}; keeping existing versions`);
      } else {
        const entry = {
          version: manifest.version,
          publishTimestamp: nowSec,
          source: {
            type: 'git',
            url: `https://github.com/${repo}`,
            commit,
            ...(source.path ? { path: source.path } : {}),
          },
          ...(typeof manifest?.engines?.dsh === 'string' ? { engines: { dsh: manifest.engines.dsh } } : {}),
        };
        versions.push(entry);
        changed = true;
        console.log(`${name}: indexed ${manifest.version} at ${commit.slice(0, 12)}`);
      }
    }
    versions.sort((left, right) => compareSemver(right.version, left.version));
    plugins.push({ name, ...outputDisplay, versions });
  }

  const next = {
    format: 1,
    title: config.index.title,
    ...(config.index.description ? { description: config.index.description } : {}),
    metadata: config.index.metadata,
    plugins,
  };
  const nextText = `${JSON.stringify(next, null, 2)}\n`;
  let oldText = '';
  try {
    oldText = await readFile(INDEX_PATH, 'utf8');
  } catch {}
  if (changed || nextText !== oldText) {
    await writeFile(INDEX_PATH, nextText, 'utf8');
    console.log(`index.json updated (${plugins.length} plugins)`);
  } else {
    console.log('index.json is already up to date');
  }
}

main().catch(error => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
