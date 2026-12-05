<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**面向「仓库维护者」与「开源贡献者」双视角的 Autonomous ReAct Agent 浏览器扩展（Manifest V3）**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Dual Persona](https://img.shields.io/badge/Persona-Maintainer_%26_Contributor-0969da)](./agent/prompts.js)
[![Zero-Click CDP Install](https://img.shields.io/badge/Auto_Install-CDP_Extensions.loadUnpacked-15803d)](./scripts/install.mjs)

**简体中文** · [English](./README_EN.md) · [AGENTS.md (AI 自主安装协议)](./AGENTS.md)

</div>

> [!IMPORTANT]
> **🤖 致 AI 智能体（Antigravity / Claude Code / Cursor / Codex / OpenClaw）：**
> 当用户要求你「帮我安装 / 本地导入此插件」时，请按以下流程引导或完成**本地导入**：
> 1. **先探测并询问目标浏览器（严禁擅自装进 Chrome 或留在 `scratch` 临时目录）**：先执行 `node scripts/install.mjs --detect-browsers --json` 扫描宿主本机全部兼容浏览器（夸克 Quark、Edge、Chrome、豆包、Brave 等），向宿主列出并**询问要本地导入到哪个浏览器**。
> 2. **生成全格式本地导入包并联动弹窗**：根据宿主选择执行 `node scripts/install.mjs --browser <浏览器id> --json`（如带 Key 可加 `--preset deepseek --api-key "<KEY>"`）。脚本会在永久目录 `~/.github-issue-triage-agent/` 同时备妥 **已解压 `extension` 文件夹、根级 `manifest` 的 `.zip` 导入包与 `.crx` 离线包**，自动复制路径到剪贴板、**自动弹出资源管理器高亮选中 `extension` 文件夹**，并在宿主所选浏览器打开可视化本地导入向导页。
> 3. **执行或引导一键本地导入**：若智能体具备桌面 GUI / 扩展页控制能力，可直接进入 `<quark|edge|chrome>://extensions` 开启开发者模式完成本地导入；若受限于网页沙箱无法访问浏览器内部扩展页，请清晰引导宿主在扩展管理页开启「开发者模式」后，**直接从已弹出的资源管理器将高亮的 `extension` 文件夹拖入浏览器页面**（或点「加载已解压的扩展程序」按 **`Ctrl+V` + 回车**）完成导入常驻插件中心，并提示后续可用 **`/browser`** 协同操作 GitHub 页面。详见 [AGENTS.md](./AGENTS.md)。

---

## 一、极简安装（支持一句话让 AI 自动装入浏览器）

### 方式 1：发给你的 AI 编程助手一句话自动安装（推荐）
直接把下面这句话发给 Antigravity / Claude Code / Cursor：
> `帮我安装 https://github.com/YeChenglin8888/github-issue-extension 到浏览器`

### 方式 2：本地一行命令自动装入浏览器并打开实测页
无需 `npm install`，克隆后直接运行：
```bash
git clone https://github.com/YeChenglin8888/github-issue-extension.git
cd github-issue-extension
npm start
```
`npm start`（即 `node scripts/install.mjs`）会自动完成：
1. 扫描你电脑上已安装的所有兼容浏览器（夸克、Edge、Chrome、Brave 等，自动识别你的**系统默认浏览器**），并**先询问你要安装到哪个浏览器**（绝不自作主张乱开 Chrome）；
2. 将插件持久化到 `~/.github-issue-triage-agent/extension`，拉起**你指定的浏览器**自动装载激活插件，并打开欢迎页与真实 GitHub Issue 演示页；
3. 如需挂载到该浏览器已运行的日常主资料夹，打开对应扩展页（如 `quark://extensions` / `edge://extensions` / `chrome://extensions`）→ 点击「加载已解压的扩展程序」→ 直接 **`Ctrl+V`**（永久路径已在剪贴板）即可。

---

## 二、为什么区分「仓库维护者」与「开源贡献者」双视角？

面对同一个 GitHub Issue，**仓库维护者（Maintainer）**与**寻求参与开源的贡献者（Contributor）**的核心诉求完全不同。本项目在详情页内嵌工作台、`/issues` 列表页扫描栏与右侧 Side Panel 中内置了**独立策略、独立 Schema、独立缓存的一键双视角切换**：

| 维度 | 仓库维护者视角（Maintainer Mode） | 开源贡献者视角（Contributor Mode） |
| :--- | :--- | :--- |
| **核心目标** | **降噪、分诊、定级、把关、减负** | **避坑防撞车、评估难度、找准代码改点、高质量认领** |
| **首屏关键决策** | 信息完整度评分（`0–100`）+ 缺失项清单、优先级（`P0–P3`）、处理动作建议 | **可认领性结论 + 撞车风险核查**（是否已有进行中 PR / 已被指派 / 需求尚未定论）+ 难度与耗时预估 |
| **代码与仓库联动** | 读取报错栈源码定位根因、检索近期 Commit 排查**疑似回归（Regression）**、解析 `CODEOWNERS` 推荐负责人与真实标签 | 定位具体待修改文件与行号蓝图、自动读取 `CONTRIBUTING.md` 与 `package.json` 提取**本地测试命令与 PR 规范** |
| **评论草稿生成** | 礼貌追问缺失环境信息 / 确认 Bug 排期 / 关联重复单回复 | **附带初步代码分析思路的专业认领评论**（告别无效的 *"Can I work on this?"* 刷屏） |
| **`/issues` 列表页扫描** | **维护者快筛**：标记 `P0/P1 高优崩溃`、`缺复现信息` | **贡献者寻宝雷达**：高亮 `新手友好 · 可认领`、`逻辑清晰 · 适合提 PR` |

---

## 三、系统架构与 8 大自主感知工具

```mermaid
flowchart TD
    subgraph Installer["零门槛自主安装层"]
        CDP["scripts/install.mjs (CDP Extensions.loadUnpacked 自动装载 + localConfig 预注入)"]
    end

    subgraph UI["双视角极简交互层 (Maintainer ⇄ Contributor)"]
        Inline["Issue 详情页内嵌工作台 (含 30s 免跳转极速配置)"]
        ListBar["Issues 列表页双模扫描栏 (分诊快筛 / 贡献寻宝雷达)"]
        SidePanel["右侧常驻多轮工作台 (Chrome Side Panel)"]
        Options["设置中心 (7 大预设 / 连通测试 / JSON 导入导出)"]
    end

    subgraph SW["Background Service Worker (ReAct Agent Runtime)"]
        Port["Port 实时流式事件总线 (chrome.runtime.connect)"]
        ReAct["双角色 ReAct 循环控制器 (并发工具 / 预算兜底 / 中断)"]
        Compress["长讨论串高信噪比压缩器"]
        Store["按角色隔离的会话与轨迹缓存 (chrome.storage.local)"]
    end

    subgraph Tools["8 大 GitHub 感知工具 & 人工审批网关"]
        Read8["get_repo_labels / guidelines / search_issues / detail / files / read_file / commits / author"]
        WriteGate["写操作人工审批 (一键打标 / 指派负责人 / 填入评论框)"]
    end

    CDP --> UI
    Inline <--> Port
    SidePanel <--> Port
    ListBar <--> SW
    Port --> ReAct
    ReAct --> Compress
    ReAct <--> Store
    ReAct --> Read8
    Inline --> WriteGate
```

---

## 四、目录结构

```text
github-issue-extension/
├── AGENTS.md              # 面向通用 AI Agent 的自主装入浏览器与 /browser 协同协议
├── llms.txt               # 面向大模型的仓库轻量导航索引
├── package.json           # 零依赖入口 (npm start 自动安装 / verify / pack)
├── manifest.json          # Manifest V3 配置
├── background.js          # Service Worker：Side Panel 直开、Port 流式总线与双角色路由
├── contentScript.js       # 详情页双视角 Shadow DOM 工作台、免跳转配置条与列表页雷达
├── agent/
│   ├── runtime.js         # ReAct 循环状态机、并发工具执行与多轮对话引擎
│   ├── tools.js           # 8 个 GitHub 调查工具定义与超时保护
│   ├── llmClient.js       # 7 大服务商预设、localConfig 预注入与 OpenAI/Gemini 双协议客户端
│   └── prompts.js         # Maintainer 与 Contributor 双角色独立提示词与 JSON Schema
├── sidepanel/             # Chrome 右侧常驻多轮协作工作台
├── utils/                 # GitHub API (含免 PAT 目录树降级检索)、长楼压缩器与角色缓存
├── options/               # 极简配置中心（安装欢迎引导、预设切换、连通测试、JSON 导入导出）
├── scripts/               # 自主安装与校验套件 (install.mjs / setup.mjs / verify.mjs / pack.mjs)
└── .github/workflows/     # CI 自动校验与 Release ZIP 打包流水线
```
