# KongQ-i 的 DSH 插件索引

这是 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai) 的公共插件索引，收录并自动追踪两个本地自建插件：

| 插件 | 作用 | 与同类相比的特点 |
|---|---|---|
| **dsh-memory** | 跨会话长期记忆 | 不靠提示词硬记、也不只做向量相似度：召回排序、强化、衰减、容量、锁与事务都是确定性代码，带崩溃恢复、写入审计、敏感信息拒写、自动提取/归档/整合和可视化仪表盘。 |
| **Atomic 组件库**（`@local/atomic-kit`） | 187 个 Agent 可调用的 UI 交互组件 | 不是静态片段收藏：每个组件是无依赖、可离线运行的单文件 HTML（133 个干净室重写 + 54 个 UI Moments MIT 衍生），覆盖开关之外的手势、动效与机械模拟，做过键盘/对比度/reduced-motion 验收，并内置 `atomic_kit` 工具与底栏实时预览。 |

索引文件：[`index.json`](index.json)。它使用 DSH 插件市场索引格式 1。

## 在 DSH 中使用

1. 打开 DSH 的**插件 → 发现**页；若没有「发现」页/自定义索引，先在插件页启用 DSH 自带的实验性插件市场组合包。
2. 在索引源里添加：

   ```text
   git+https://github.com/KongQ-i/dsh-plugin-index.git
   ```

3. 在发现页找到 **dsh-memory** 或 **Atomic 组件库**，点击安装。

索引中的每个版本都固定到对应插件 GitHub 仓库的完整 40 位提交，安装后可在插件页正常更新或回滚。以后开发者给插件发新版本时，本仓库的 GitHub Actions 定时任务（默认每 10 分钟）会把新版本追加到索引；也可手动触发 [Update plugin index](https://github.com/KongQ-i/dsh-plugin-index/actions/workflows/update-index.yml)。

**更新提示**：DSH 不会在后台自动安装新版本，也不会通过 WebSocket 实时推送。它在你打开/刷新插件页时读取索引（缓存默认约 10 分钟），发现更高版本后显示可更新，由你点击「更新」；DSH 的插件管理器会校验仓库、版本、包名并支持失败恢复。索引自动同步可能受 GitHub Actions 定时任务延迟影响，想立刻发布可手动触发上面的 workflow。

## 插件仓库

- [KongQ-i/dsh-memory](https://github.com/KongQ-i/dsh-memory) — MIT，Release `v2.5.0`（记忆页面内更新横幅）。
- [KongQ-i/atomic-kit](https://github.com/KongQ-i/atomic-kit) — MIT，Release `v1.1.3`（含 UI Moments 上游许可说明）。

两个仓库的简介、安装方式、优势与限制都在各自 README。发布新版本时只需在插件仓库修改 `package.json` 的版本号并推送到 `main`；本索引的 `scripts/update-index.mjs` 会读取最新提交和版本，把新条目写入 `index.json`，不改动历史版本。

## 本地维护

```powershell
node scripts/update-index.mjs
```

需要 Node.js 22+。设置环境变量 `GITHUB_TOKEN` 可提高 GitHub API 限额；仓库为公开仓库，不配置令牌也能读取（限额较低）。修改插件展示信息请编辑 [`plugins.json`](plugins.json)，不要手改 `index.json`。

## 许可

本索引及同步脚本以 [MIT License](LICENSE) 发布，Copyright (c) 2026 KongQ-i。各插件内第三方来源与许可见对应仓库。
