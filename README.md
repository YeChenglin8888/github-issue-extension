<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**面向「仓库维护者」与「开源贡献者」双视角的 Autonomous ReAct Agent 浏览器扩展（Manifest V3）**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Dual Persona](https://img.shields.io/badge/Persona-Maintainer_%26_Contributor-0969da)](./agent/prompts.js)
[![Test Suite](https://img.shields.io/badge/Tests-8_Passed_(Zero_Deps)-15803d)](./tests/core.test.mjs)
[![Live Sandbox](https://img.shields.io/badge/Live_Issues-%231--%236_Ready-b45309)](https://github.com/YeChenglin8888/github-issue-extension/issues)

**简体中文** · [English](./README_EN.md) · [产品与架构设计思考](./docs/DESIGN_RATIONALE.md) · [贡献指南](./CONTRIBUTING.md) · [AGENTS.md](./AGENTS.md)

</div>

---

## 界面实机预览

### 1. 仓库维护者视角（Maintainer Mode — 自主工具取证轨迹 / 完整度体检 / 回归定位 / 回复草稿）
![Maintainer Mode Preview](./docs/screenshots/maintainer-view.png)

### 2. 开源贡献者视角 + 右侧常驻工作台（Contributor PR 寻宝台 & 防撞车改点蓝图）
![Contributor Mode and Side Panel Workspace](./docs/screenshots/contributor-workspace.png)

> [!NOTE]
> **🤖 致 AI 助手（Antigravity / Claude Code / Cursor / Codex）的辅助导入说明：**
> 浏览器内部扩展页（`quark://extensions` / `chrome://extensions` / `edge://extensions`）及系统文件夹选择框受内核安全保护，AI 无法代点（请勿对内部扩展页调用 `/browser`，也不要推荐在夸克中不稳定的拖拽文件夹方式）。当用户让你帮忙安装时：
> 1. 先运行 `node scripts/install.mjs --detect-browsers --json` 探测本机已安装浏览器，**询问用户要导入到哪个浏览器**（绝不默认假定 Chrome，可顺便询问是否需要预写入 API Key）；
> 2. 再运行 `node scripts/install.mjs --browser <所选id> --json` 将插件持久化到固定目录 `~/.github-issue-triage-agent/extension`（避免留在 `scratch` 临时目录被清理）、自动把路径复制进剪贴板并在目标浏览器打开指引页；
> 3. 引导用户在扩展页开启「开发者模式」→ 点击 **「加载已解压的扩展程序」** 按钮 → 地址栏按 **`Ctrl+V` + 回车** → 点击 **「选择文件夹」** 即可（仅需首次操作 1 次，永久常驻插件中心）。详见 [AGENTS.md](./AGENTS.md)。

---

## 一、核心设计思考：为什么拆分为「维护者」与「贡献者」双视角？

面对 GitHub 开源协作，**仓库维护者（Maintainer）**与**外部贡献者（Contributor）**不仅关注点截然不同，连**打开插件时的前置起点**也完全不同——维护者往往已经在处理具体的报障单；而贡献者很多时候**并没有现成的 Issue 链接，只知道自己想做的技术方向**。

本项目在 Issue 详情页内嵌面板、`/issues` 列表页扫描栏与右侧常驻工作台中提供了**上下文自动感知、独立 Schema、独立缓存的一键双视角闭环**：

| 维度 | 仓库维护者视角（Maintainer Mode） | 开源贡献者视角（Contributor Mode） |
| :--- | :--- | :--- |
| **核心诉求** | **降噪、分诊、定级、查重、定位回归、减负** | **按方向找可做 PR、防撞车、估难度、找改点、合入 PR** |
| **入口与上下文感知** | **点开插件自动识别绑定当前 Issue 页**（兼容 Chrome/Edge 侧边栏与夸克等独立标签页回退）；非详情页时自动识别所在仓库 `owner/repo`、列出已打开 Issue 标签页，未识别时再回退手动输入 | **内置「开源贡献寻宝台」**：不知道 Issue 地址也能直接按**技术方向**（如 `AI Agent`、`浏览器扩展`、`前端组件`、`CLI`、`性能与缓存`、`单测文档`）+ **语言** + **门槛**筛选全网或当前仓库**未指派（`no:assignee`）且活跃**的可做单；在详情页则自动绑定当前单据 |
| **首屏决策卡** | 报障信息完整度（`0–100`）+ 缺失项清单、优先级（`P0–P3`）、处理动作建议 | **认领可行性 + 防撞车核查**（是否已有竞争 Open PR / 已被指派 / 方案待维护者拍板）+ 难度与耗时范围预估 |
| **仓库深度取证** | 按报错栈读取源码行（生成 `#L` Permalink）、查近期 Commit **识别疑似回归（Regression）**、拉取真实标签与 `CODEOWNERS` 推荐负责人 | 定位精确待修改源码文件与行号、读取 `CONTRIBUTING.md` 与 `package.json` 提取**本地单测命令与 PR 提交规范** |
| **评论草稿生成** | 礼貌追问缺失信息 / 确认 Bug 排期 / 引用已点进核实的重复单 | **附带初步代码根因定位思路的专业认领评论**（告别低信噪比的 *"Can I work on this?"*） |
| **跨工具效率闭环** | **一键导出 Markdown 分诊简报**（便于同步飞书 / Slack / 周报） | **一键「复制给 AI 编程助手修复」**：将摘要、修改思路、目标源码行号与单测命令打包为结构化 Prompt，直接发给 Cursor / Claude Code / Antigravity 动工 |
| **`/issues` 列表页扫描** | **维护者快筛**：标记 `P0/P1 高优崩溃`、`缺复现信息` | **贡献者寻宝雷达**：高亮 `新手友好 · 可认领`、`逻辑清晰 · 适合提 PR` |

---

## 二、内置真实自测靶场（直接在本仓库 Issues 验收全链路能力）

为了方便开箱实测与面试验收，本仓库自身已配置真实的 [CONTRIBUTING.md](./CONTRIBUTING.md)、[.github/CODEOWNERS](./.github/CODEOWNERS)、[Issue 模板](./.github/ISSUE_TEMPLATE/bug_report.md)，并在 [本仓库 Issues 列表](https://github.com/YeChenglin8888/github-issue-extension/issues) 预置了 **6 条对应不同典型场景的真实 Issue**（在插件侧边栏点选预设也可一键直达）：

| 实测单号 | 标题摘要 | 推荐体验视角与验证能力点 |
| :--- | :--- | :--- |
| **[#1](https://github.com/YeChenglin8888/github-issue-extension/issues/1)** | 支持将分诊简报与修改蓝图一键下载为本地 `.md` 文件 | **贡献者视角**：识别 `good first issue`、定位 `contentScript.js` / `sidepanel.js` 导出函数并生成修改蓝图 |
| **[#2](https://github.com/YeChenglin8888/github-issue-extension/issues/2)** | `utils/cache.js` 本地分诊缓存缺少 TTL 过期与容量上限淘汰机制 | **双视角通用**：Agent 自主检索并读取 `utils/cache.js` 真实行号，给出 LRU/TTL 改造方案与单测补充点 |
| **[#3](https://github.com/YeChenglin8888/github-issue-extension/issues/3)** | 支持 Anthropic Claude 原生 Messages API 协议直连 | **贡献者方向寻宝**：搜索 `AI Agent` 或 `anthropic` 方向命中该单，评估跨文件改动范围（`llmClient.js` / `runtime.js`） |
| **[#4](https://github.com/YeChenglin8888/github-issue-extension/issues/4)** | 点击开始分析偶尔一直转圈出不来结果 | **维护者视角（信息残缺单）**：自动打出低完整度分，指出缺失浏览器版本/报错日志/模型预设，生成礼貌追问回复 |
| **[#5](https://github.com/YeChenglin8888/github-issue-extension/issues/5)** | 为 `utils/github.js` 免 Token 路径模糊检索补充单元测试 | **贡献者新手切入**：验证读取 `CONTRIBUTING.md` 提取 `npm test` 规范及起草高信噪比认领评论 |
| **[#6](https://github.com/YeChenglin8888/github-issue-extension/issues/6)** | 建议增加导出分析结果为本地 Markdown 文档的功能 | **维护者查重核验**：Agent 搜索历史单据并调用 `get_issue_or_pr_detail(#1)` 二次核实，精准判定与 **#1** 语义重复 |

---

## 三、快速安装与使用（零构建依赖，导入仅需 10 秒）

1. 克隆仓库到本地固定位置（或运行 `cd github-issue-extension && npm start` 自动部署到 `~/.github-issue-triage-agent/extension` 并将路径复制进剪贴板）：
   ```bash
   git clone https://github.com/YeChenglin8888/github-issue-extension.git
   ```
2. 打开浏览器的扩展管理页并开启 **「开发者模式」**：
   - **夸克浏览器**：地址栏输入 `quark://extensions`（或点右上角插件图标 → 我的插件）
   - **Edge**：`edge://extensions`
   - **Chrome**：`chrome://extensions`
3. 点击 **「加载已解压的扩展程序」** 按钮，选择 `github-issue-extension`（或 `~/.github-issue-triage-agent/extension`）目录。
4. **即刻体验**：
   - **免 Key 先逛 PR 寻宝台**：点开插件切到「贡献者」视角，无需配置 API Key 即可按方向检索可做的开源 Issue；
   - **30 秒启用深度 Agent**：在欢迎页或侧边栏顶部极速配置卡选择预设（**DeepSeek / OpenAI / Google Gemini / 通义千问 / 硅基流动 / OpenRouter / 免 Key 本地 Ollama**），粘贴 API Key 即可在任意 GitHub Issue 页自动识别并启动多步调查。

---

## 四、系统架构与工程韧性亮点

```mermaid
flowchart TD
    subgraph UI["双视角自适应交互层 (Maintainer ⇄ Contributor)"]
        AutoCtx["多级标签页上下文自动识别 (当前页直绑 / 独立标签页源透传 / 手动回退)"]
        Inline["Issue 详情页内嵌工作台 (Closed Shadow DOM + 明暗主题同步)"]
        Discovery["贡献者方向寻宝台 (中英方向映射 + 未指派过滤 + 门槛筛选)"]
        ListBar["Issues 列表页双模扫描栏 (分诊快筛 / 贡献机会雷达)"]
        Handoff["跨工具交接闭环 (导出分诊简报 / 复制给本地 AI 编程助手修复)"]
    end

    subgraph SW["Background Service Worker (ReAct Agent Runtime)"]
        Port["Port 实时流式事件总线 (chrome.runtime.connect)"]
        ReAct["双角色 ReAct 循环状态机 (并发工具 / 步数预算 / 中断控制)"]
        ModelFallback["多模型自适应容错 (OpenAI & Gemini 双协议 + 无 Tool 模型自动降级)"]
        Compress["长讨论串高信噪比压缩器 (保留首楼+维护者+堆栈楼层+最新进展)"]
        Store["按角色与内容指纹隔离存储 (chrome.storage.local & session)"]
    end

    subgraph GitHubLayer["8 大 GitHub 感知工具 & 多级抗限流网关"]
        Read8["labels / guidelines / search_issues / detail / search_files / read_file / commits / author"]
        RateFallback["代理匿名限流无感降级 (REST API → Git Tree → GitHub Web 直连 → Raw CDN)"]
        WriteGate["Human-in-the-Loop 审批写入 (打标签 / 指派负责人 / 填入评论框)"]
    end

    AutoCtx --> Discovery
    AutoCtx --> Inline
    Inline <--> Port
    Discovery <--> SW
    Inline --> Handoff
    ListBar <--> SW
    Port --> ReAct
    ReAct --> ModelFallback
    ReAct --> Compress
    ReAct <--> Store
    ReAct --> Read8
    Read8 --> RateFallback
    Inline --> WriteGate
```

### 核心工程细节
- **自动识别优先 + 跨内核兼容**：支持原生 `chrome.sidePanel` 实时跟随标签页切换；在不支持原生侧边栏的定制浏览器（如夸克）回退为独立工作台标签页时，自动通过 `chrome.storage.session` 与 URL 参数绑定来源 Issue 页，仅在非 Issue 页面回退展示手动输入。
- **共享代理 IP 匿名限流无感兜底**：针对国内开发者使用代理时易触发 `api.github.com` 未鉴权 `60次/小时`（`HTTP 403`）限流的真实痛点：
  - `search_repo_files` 自动降级为免 Code Search 鉴权的 Git Tree 全仓路径打分算法（`rankRepoPathsByQuery`）；
  - `fetchIssuePayloadWithFallback`、`discoverContributableIssues` 与 `readRepoFile` 在遭遇 `403/429` 时自动无缝切换至 `github.com` 网页直连解析与 `raw.githubusercontent.com` 读取，确保不填 GitHub PAT 也能稳定演示与使用。
- **不支持 Tool Calling 模型自动回退**：选用纯推理模型（如 `deepseek-reasoner`）或轻量本地模型返回 `400` 时，自动无缝回退至单轮结构化推理。
- **零第三方依赖单测与静态校验**：
  ```bash
  npm test         # 运行基于 Node 原生 node:test 的 8 项核心单元测试
  npm run verify   # 校验 Manifest V3、资源路径完整性、全量 JS 语法与 ESM 模块图
  npm run pack     # 打包可直接本地导入或商店提审的 dist/github-issue-extension.zip
  ```
- **严格安全红线**：Closed Shadow DOM 样式隔离，全量采用 `createElement` + `textContent` 安全构建 DOM（零 `innerHTML` 拼接 XSS），写操作 100% 遵循 Human-in-the-Loop 人工确认原则。

---

## 五、目录结构

```text
github-issue-extension/
├── manifest.json          # Manifest V3 配置（最小化权限声明）
├── background.js          # Service Worker：活跃 GitHub 标签追踪、Port 流式总线与方向检索路由
├── contentScript.js       # 详情页双视角内嵌工作台、实时主题跟随与 /issues 列表页雷达
├── agent/
│   ├── runtime.js         # ReAct 多步循环状态机、并发工具调度与多轮对话引擎
│   ├── tools.js           # 8 个 GitHub 感知工具 Schema 定义与 10s 超时熔断保护
│   ├── llmClient.js       # 7 大服务商预设、双协议 Tool Calling 客户端与无工具模型降级
│   └── prompts.js         # Maintainer 与 Contributor 双角色提示词与结构化输出 Schema
├── sidepanel/             # 常驻工作台：自动识别当前 Issue + 贡献者按方向找 PR 寻宝台 + 行动卡片
├── utils/
│   ├── github.js          # GitHub API 封装、中英方向词扩展、路径打分与抗限流网页/CDN 降级
│   ├── compressor.js      # 长讨论串高信噪比压缩器
│   └── cache.js           # 按角色与内容指纹隔离的本地缓存管理
├── options/               # 设置中心（预设切换、模型连通性测试、配置 JSON 导入导出）
├── scripts/               # 浏览器探测、本地持久化部署、静态完整性校验与 ZIP 打包脚本
├── tests/                 # 基于 node:test 的零依赖核心单元测试 (core.test.mjs)
├── .github/               # CODEOWNERS、Issue 模板与 Release 工作流
├── CONTRIBUTING.md        # 贡献者本地开发、测试命令与 PR 规范说明
└── AGENTS.md / llms.txt   # 面向通用 AI 助手的辅助准备说明与模块字典
```
