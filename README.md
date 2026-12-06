<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**面向「仓库维护者」与「开源贡献者」双视角的 Autonomous ReAct Agent 浏览器扩展（Manifest V3）**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Dual Persona](https://img.shields.io/badge/Persona-Maintainer_%26_Contributor-0969da)](./agent/prompts.js)
[![Zero Dependencies](https://img.shields.io/badge/Tests-Node_Built--in_Test_Suite-15803d)](./tests/core.test.mjs)

**简体中文** · [English](./README_EN.md) · [产品与架构设计思考](./docs/DESIGN_RATIONALE.md) · [AGENTS.md](./AGENTS.md)

</div>

---

## 界面实机预览

### 1. 仓库维护者视角（Maintainer Mode — 自主工具取证轨迹 / 完整度体检 / 回归定位 / 回复草稿）
![Maintainer Mode Preview](./docs/screenshots/maintainer-view.png)

### 2. 开源贡献者视角 + 右侧常驻多轮工作台（Contributor Mode & Side Panel Workspace）
![Contributor Mode and Side Panel Workspace](./docs/screenshots/contributor-workspace.png)

> [!NOTE]
> **🤖 致 AI 助手（Antigravity / Claude Code / Cursor / Codex）的辅助导入说明：**
> 浏览器内部扩展页（`quark://extensions` / `chrome://extensions` / `edge://extensions`）及系统文件夹选择框受内核安全保护，AI 无法代点（请勿对内部扩展页调用 `/browser`，也不要推荐在夸克中不稳定的拖拽文件夹方式）。当用户让你帮忙安装时：
> 1. 先运行 `node scripts/install.mjs --detect-browsers --json` 探测本机已安装浏览器，**询问用户要导入到哪个浏览器**（绝不默认假定 Chrome，可顺便询问是否需要预写入 API Key）；
> 2. 再运行 `node scripts/install.mjs --browser <所选id> --json` 将插件持久化到固定目录 `~/.github-issue-triage-agent/extension`（避免留在 `scratch` 临时目录被清理）、自动把路径复制进剪贴板并在目标浏览器打开指引页；
> 3. 引导用户在扩展页开启「开发者模式」→ 点击 **「加载已解压的扩展程序」** 按钮 → 地址栏按 **`Ctrl+V` + 回车** → 点击 **「选择文件夹」** 即可（仅需首次操作 1 次，永久常驻插件中心）。详见 [AGENTS.md](./AGENTS.md)。

---

## 一、核心设计思考：为什么把「维护者」与「贡献者」拆成双视角？

面对同一个 GitHub Issue，**仓库维护者（Maintainer）**与**开源贡献者（Contributor）**关注的问题截然不同。本项目在 Issue 详情页内嵌面板、`/issues` 列表页扫描栏与右侧常驻 Side Panel 中提供了**独立策略、独立 Schema、独立缓存的一键双视角切换**：

| 维度 | 仓库维护者视角（Maintainer Mode） | 开源贡献者视角（Contributor Mode） |
| :--- | :--- | :--- |
| **核心诉求** | **降噪、分诊、定级、把关、减负** | **防撞车、估难度、找改点、提合规 PR** |
| **首屏决策卡** | 报障信息完整度（`0–100`）+ 缺失清单、优先级（`P0–P3`）、处理动作建议 | **认领可行性 + 撞车风险核查**（是否已有竞争 Open PR / 已被指派 / 方案未定）+ 难度与改动范围预估 |
| **仓库深度取证** | 按报错栈读取源码行（生成 `#L` Permalink）、查近期 Commit **识别疑似回归（Regression）**、拉取真实标签与 `CODEOWNERS` 推荐负责人 | 定位精确待修改源码文件与行号、读取 `CONTRIBUTING.md` 与 `package.json` 提取**本地单测命令与 PR 规范** |
| **评论草稿生成** | 礼貌追问缺失信息 / 确认 Bug 排期 / 引用已核实的重复单 | **附带初步代码根因定位思路的专业认领评论**（替代无效的 *"Can I work on this?"*） |
| **跨工具效率闭环** | **一键导出 Markdown 分诊简报**（便于同步飞书/Slack/周报） | **一键「复制给 AI 修复」**：将 Issue 摘要、修改思路、目标源码行号与单测命令打包为结构化 Prompt，直接粘贴给本地 AI 编程助手即可动工修复 |
| **`/issues` 列表页扫描** | **维护者快筛**：标记 `P0/P1 高优崩溃`、`缺复现信息` | **贡献者寻宝雷达**：高亮 `新手友好 · 可认领`、`逻辑清晰 · 适合提 PR` |

---

## 二、快速安装与使用（零构建依赖，手动导入仅需 10 秒）

### 方式 A：直接克隆并导入（推荐面试验收 / 开发者）
1. 克隆仓库到本地固定位置：
   ```bash
   git clone https://github.com/YeChenglin8888/github-issue-extension.git
   ```
   *（也可运行 `cd github-issue-extension && npm start`，自动选择浏览器、持久化目录并将路径复制到剪贴板）*
2. 打开浏览器的扩展管理页并开启 **「开发者模式」**：
   - **夸克浏览器**：地址栏输入 `quark://extensions`（或点右上角插件图标 → 我的插件）
   - **Edge**：`edge://extensions`
   - **Chrome**：`chrome://extensions`
3. 点击 **「加载已解压的扩展程序」** 按钮，选择 `github-issue-extension` 目录。
4. 导入后会自动弹出配置欢迎页（也可直接在任意 GitHub Issue 页面内嵌的 **30 秒极速配置条**中选择预设：**DeepSeek / OpenAI / Google Gemini / 通义千问 / 硅基流动 / OpenRouter / 免 Key 本地 Ollama**），粘贴 API Key 即可开箱使用。

---

## 三、系统架构与工程亮点

```mermaid
flowchart TD
    subgraph UI["双视角极简交互层 (Maintainer ⇄ Contributor)"]
        Inline["Issue 详情页内嵌工作台 (Shadow DOM + 实时明暗主题同步)"]
        ListBar["Issues 列表页双模扫描栏 (分诊快筛 / 贡献寻宝雷达)"]
        SidePanel["右侧常驻多轮工作台 (点开即用 + 链接直跳与示例库)"]
        Handoff["跨工具闭环 (导出分诊简报 / 复制给本地 AI 编程助手修复)"]
    end

    subgraph SW["Background Service Worker (ReAct Agent Runtime)"]
        Port["Port 实时流式事件总线 (chrome.runtime.connect)"]
        ReAct["双角色 ReAct 循环状态机 (并发工具 / 步数预算 / 中断控制)"]
        Fallback["多模型自适应容错 (OpenAI & Gemini 双协议 + 无 Tool 模型自动降级)"]
        Compress["长讨论串高信噪比压缩器 (保留首楼+维护者+堆栈楼层+最新进展)"]
        Store["按角色与内容指纹隔离的本地缓存 (chrome.storage.local)"]
    end

    subgraph Tools["8 大 GitHub 感知工具 & 人工审批网关"]
        Read8["get_repo_labels / guidelines / search_issues / detail / files / read_file / commits / author"]
        WriteGate["Human-in-the-Loop 审批写入 (打标签 / 指派负责人 / 填入评论框)"]
    end

    Inline <--> Port
    SidePanel <--> Port
    Inline --> Handoff
    ListBar <--> SW
    Port --> ReAct
    ReAct --> Fallback
    ReAct --> Compress
    ReAct <--> Store
    ReAct --> Read8
    Inline --> WriteGate
```

### 工程质量保障
- **零第三方依赖单元测试与静态自检**：无需 `npm install`，直接运行：
  ```bash
  npm test         # 运行基于 Node 原生 node:test 的核心单元测试
  npm run verify   # 校验 Manifest V3、静态资源完整性、全量 JS 语法与 ESM 模块图
  ```
- **免 GitHub Token 自动降级**：未配置 GitHub PAT 时，`search_repo_files` 自动从需鉴权的 Code Search API 降级为免鉴权的 Git Tree 全仓路径模糊匹配，确保零配置也能在公开仓库定位源码。
- **不支持 Tool Calling 模型自动回退**：当用户选用纯推理模型（如 `deepseek-reasoner`）或不支持 Function Calling 的轻量本地模型时，客户端自动捕获 `400` 并无缝降级为单轮结构化推理，避免报错中断。
- **安全边界严格**：Closed Shadow DOM 隔离样式，全量采用 `createElement` + `textContent` 安全渲染（零 `innerHTML` 拼接 XSS），所有写操作（打标签、指派、发评论）均遵循 Human-in-the-Loop 人工确认原则。

---

## 四、目录结构

```text
github-issue-extension/
├── manifest.json          # Manifest V3 配置
├── background.js          # Service Worker：Port 流式总线、双角色路由与安装欢迎引导
├── contentScript.js       # 详情页双视角工作台、实时主题跟随、AI 修复指令导出与列表页雷达
├── agent/
│   ├── runtime.js         # ReAct 多步循环状态机、并发工具调度与多轮对话引擎
│   ├── tools.js           # 8 个 GitHub 感知工具 Schema 定义与超时保护
│   ├── llmClient.js       # 7 大服务商预设、双协议 Tool Calling 客户端与无工具模型降级
│   └── prompts.js         # Maintainer 与 Contributor 双角色提示词与输出 Schema
├── sidepanel/             # 右侧常驻多轮对话工作台（内置 Issue 快速跳转与一键示例体验）
├── utils/                 # GitHub REST API 封装、长讨论压缩器与按角色隔离缓存
├── options/               # 极简设置中心（预设切换、模型连通性测试、JSON 导入导出）
├── scripts/               # 浏览器探测、本地目录持久化准备、完整性校验与 ZIP 打包脚本
├── tests/                 # 基于 node:test 的零依赖核心单元测试 (core.test.mjs)
└── AGENTS.md / llms.txt   # 面向通用 AI 助手的辅助准备说明与模块字典
```
