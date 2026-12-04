<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**面向「仓库维护者」与「开源贡献者」双视角的 Autonomous ReAct Agent 浏览器扩展（Manifest V3）**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Dual Persona](https://img.shields.io/badge/Persona-Maintainer_%26_Contributor-0969da)](./agent/prompts.js)
[![Agent Friendly](https://img.shields.io/badge/AI_Agent_Ready-AGENTS.md_%7C_llms.txt-15803d)](./AGENTS.md)

**简体中文** · [English](./README_EN.md) · [AGENTS.md (AI 自动化协议)](./AGENTS.md)

</div>

---

## 一、核心设计洞察：为什么必须区分「仓库维护者」与「开源贡献者」？

面对同一个 GitHub Issue，**仓库维护者（Maintainer）**与**寻求参与开源的贡献者（Contributor）**的核心诉求截然不同。本项目在详情页内嵌工作台、列表页扫描栏与右侧 Side Panel 中实现了**一键无缝切换的双视角独立引擎**（各自独立推理策略、独立 Schema、独立会话缓存）：

| 维度 | 仓库维护者视角（Maintainer Mode） | 开源贡献者视角（Contributor Mode） |
| :--- | :--- | :--- |
| **核心目标** | **降噪、分诊、定级、把关、减负** | **避坑防撞车、评估难度、找准代码改点、高质量认领** |
| **首屏关键决策** | 信息完整度评分（`0–100`）+ 缺失项清单、优先级（`P0–P3`）、处理动作建议 | **可认领性结论 + 撞车风险核查**（是否已有进行中 PR / 已被指派 / 需求尚未定论）+ 难度与耗时预估 |
| **代码与仓库联动** | 读取报错栈源码定位根因、检索近期 Commit 排查**疑似回归（Regression）**、解析 `CODEOWNERS` 推荐负责人与真实标签 | 定位具体待修改文件与行号蓝图、自动读取 `CONTRIBUTING.md` 与 `package.json` 提取**本地测试命令与 PR 规范** |
| **评论草稿生成** | 礼貌追问缺失环境信息 / 确认 Bug 排期 / 关联重复单回复 | **附带初步代码分析思路的专业认领评论**（告别无效的 *"Can I work on this?"* 刷屏） |
| **`/issues` 列表页扫描** | **维护者快筛**：标记 `P0/P1 高优崩溃`、`缺复现信息` | **贡献者寻宝雷达**：高亮 `新手友好 · 可认领`、`逻辑清晰 · 适合提 PR` |

---

## 二、极简安装与零门槛上手（面向普通使用者）

本项目采用原生 ES Modules **零构建依赖架构**，提供三种开箱即用方式：

### 方式 A：下载打包好的 ZIP（适合普通用户，无需命令行）
1. 在本仓库的 **GitHub Actions Artifacts / Releases** 中下载 `github-issue-extension.zip` 并解压（或在本地执行 `npm run pack` 生成）。
2. 打开 Chrome / Edge 访问 `chrome://extensions`，开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择解压后的文件夹。

### 方式 B：一行命令自动拉起带插件的浏览器（适合开发者快速验收）
```bash
git clone https://github.com/YeChenglin8888/github-issue-extension.git
cd github-issue-extension
npm run launch:chrome   # 无需 npm install，自动检测 Chrome/Edge 并挂载扩展打开 GitHub
```

### 30 秒免跳转极速启用
安装后无需翻找设置页——直接打开任意 GitHub Issue 页面（或点击右上角插件图标拉开右侧工作台），在**内嵌极速配置条**中选择预设（内置 **DeepSeek / OpenAI / Gemini / 通义千问 / 硅基流动 / OpenRouter / 免 Key 本地 Ollama**），粘贴 API Key 点击保存即可立即运行。设置页还支持**一键连通性测试**与 **JSON 配置剪贴板导入导出**。

---

## 三、面向通用 AI Agent 的阅读与自动化安装协议

为配合 Claude Code、Codex、Antigravity、Cursor、OpenClaw 等通用智能体自动阅读、验证和驱动本插件，仓库根目录内置了标准协议文件与确定性 CLI：

- **[AGENTS.md](./AGENTS.md)**：提供面向 AI Agent 的非交互式安装命令、Playwright/Puppeteer `--load-extension` 挂载代码片段、`chrome.storage.sync` 配置注入结构及模块职责字典。
- **[llms.txt](./llms.txt)**：符合 `llms.txt` 规范的仓库轻量索引。
- **机器可读自检与环境探测命令**（零第三方依赖，仅用 Node 内置模块）：
  ```bash
  node scripts/verify.mjs --json   # JSON 格式输出 Manifest、文件路径、语法与双角色模块图校验结果
  node scripts/setup.mjs --json    # JSON 格式输出扩展绝对路径、本机浏览器路径与自动化挂载参数
  ```

---

## 四、系统架构与 8 大自主感知工具

```mermaid
flowchart TD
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

## 五、目录结构

```text
github-issue-extension/
├── AGENTS.md              # 面向通用 AI Agent 的自动化安装、驱动与架构协议
├── llms.txt               # 面向大模型的仓库轻量导航索引
├── package.json           # 零依赖脚本入口 (verify / setup / launch:chrome / pack)
├── manifest.json          # Manifest V3 配置
├── background.js          # Service Worker：Side Panel 直开、Port 流式总线与双角色路由
├── contentScript.js       # 详情页双视角 Shadow DOM 工作台、免跳转配置条与列表页雷达
├── agent/
│   ├── runtime.js         # ReAct 循环状态机、并发工具执行与多轮对话引擎
│   ├── tools.js           # 8 个 GitHub 调查工具定义与超时保护
│   ├── llmClient.js       # 7 大服务商预设、连通性测试与 OpenAI/Gemini 双协议客户端
│   └── prompts.js         # Maintainer 与 Contributor 双角色独立提示词与 JSON Schema
├── sidepanel/             # Chrome 右侧常驻多轮协作工作台
├── utils/                 # GitHub API (含免 PAT 目录树降级检索)、长楼压缩器与角色缓存
├── options/               # 极简配置中心（预设切换、连通测试、JSON 导入导出）
├── scripts/               # 零依赖自动化脚本 (verify.mjs / setup.mjs / pack.mjs)
└── .github/workflows/     # CI 自动校验与 Release ZIP 打包流水线
```
