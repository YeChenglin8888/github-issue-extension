# Contributing to GitHub Issue Triage Agent

感谢你关注并参与本项目的开源共建！无论是修复边界 Bug、扩展模型协议，还是优化双视角交互体验，都非常欢迎提交 Pull Request。

## 本地开发与验证流程

本项目采用 **零构建依赖原生 ES Modules（Manifest V3）** 架构，无需打包编译即可直接调试：

1. **运行单元测试**（基于 Node.js 18+ 原生 `node:test`）：
   ```bash
   npm test
   ```
2. **执行扩展完整性与静态校验**（检查 `manifest.json`、图标尺寸、ESM 导入图与语法）：
   ```bash
   npm run verify
   ```
3. **本地加载扩展自测**：
   - 运行 `npm start`（或手动在 `chrome://extensions` / `edge://extensions` / `quark://extensions` 开启开发者模式，点击「加载已解压的扩展程序」选择仓库根目录）。
   - 修改代码后，在扩展管理页点击刷新图标即可立即生效。

## Pull Request 提交规范

- **分支与颗粒度**：建议从 `main` 切出独立分支（如 `feat/markdown-download` 或 `fix/cache-ttl`），每个 PR 聚焦解决单一问题。
- **Commit 风格**：推荐使用 Conventional Commits（如 `feat(sidepanel): ...`、`fix(cache): ...`、`test(github): ...`）。
- **安全与权限红线**：
  - 严禁使用 `innerHTML` 拼接不受信任的网页或模型输出，请统一使用 `document.createElement` + `textContent`；
  - 保持 Manifest V3 规范，不在 Service Worker 全局变量中存储易失状态，优先使用 `chrome.storage`；
  - 如非必要，不新增宽泛的 `permissions` 或 `<all_urls>` 权限。
- **提交前必检**：请确保本地执行 `npm test` 与 `npm run verify` 均全绿通过。
