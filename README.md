<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**面向开源仓库维护者的 Autonomous Triage Agent 浏览器扩展（Manifest V3）**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Agent Runtime](https://img.shields.io/badge/Agent-ReAct_Tool_Calling-0969da)](./agent/runtime.js)
[![Zero Build](https://img.shields.io/badge/Architecture-Zero--Build_ES_Modules-15803d)](./background.js)

**简体中文** · [English](./README_EN.md)

</div>

一款从**开源仓库维护者（Maintainer）**视角出发设计的 **Autonomous Agent 浏览器扩展（Manifest V3）**。

不同于仅对 Issue 文本做单次静态摘要的传统插件，本项目在浏览器端实现了完整的 **ReAct 多步工具调用运行时（Agent Runtime）**——Agent 会根据当前 Issue 的特征自主规划调查路径：拉取仓库真实标签体系、改写检索词并点进历史单据**二次核验**是否真重复、根据报错栈读取仓库源码行生成 **GitHub Permalink 根因定位**、查询近期 Commit **排查回归（Regression）**、解析 `CODEOWNERS` 推荐模块负责人，并通过**页面内嵌极简分诊台 + Chrome 右侧常驻 Side Panel 工作台**构建“自主取证 + 人工确认执行（Human-in-the-Loop）”闭环。

---

## 一、从“仓库维护者”角度出发的设计思考

| 维护者日常高频痛点 | 传统单次摘要插件的局限 | 本项目的工程解法 |
| :--- | :--- | :--- |
| **报障信息残缺，反复追问耗精力** | 只做泛泛总结，不识别缺失要素 | 自动输出 `0–100` 信息完整度评分、缺失项清单，并生成匹配原帖语种的礼貌追问草稿 |
| **疑似重复单多，仅看标题易误判** | 仅靠标题词法搜出列表，误判率高 | Agent 调用 `search_issues_and_prs` 后进一步调用 `get_issue_or_pr_detail` **读取候选单正文与关闭结论核实根因** |
| **报错栈深，定位代码与回归耗时** | 看不到仓库源码与提交历史 | Agent 自主检索目录树、按行读取源码文件生成带行号跳转链接，并查询文件近期 Commit 提示疑似回归 |
| **打标与分派繁琐，模型易编造标签** | 自由生成仓库里不存在的标签 | 先调 `get_repo_labels` 与 `get_repo_guidelines`（`CODEOWNERS`），仅推荐真实标签与模块负责人，支持一键审批写入 |
| **长讨论串爬楼难，静态卡片无法追问** | 粗暴截断文本，无法继续深挖细节 | 长讨论高信噪比压缩（保留主楼 + 维护者回复 + 技术栈楼层 + 最新进展），点击插件图标直开右侧 **Side Panel 多轮调查工作台** |
| **积压 Issue 列表巡检效率低** | 只能逐个点进详情页查看 | 在 `/:owner/:repo/issues` 列表页提供**一键批量快筛**，直接在标题旁标注优先级与分类胶囊 |

---

## 二、系统架构

```mermaid
flowchart TD
    subgraph UI["双形态极简交互层"]
        Inline["Issue 详情页内嵌分诊台 (Shadow DOM)"]
        ListBar["Issues 列表页批量快筛栏 (/issues)"]
        SidePanel["右侧常驻多轮工作台 (Chrome Side Panel)"]
        Options["设置中心 (双协议模型 / 步数预算 / 自定义准则)"]
    end

    subgraph SW["Background Service Worker (Agent Runtime)"]
        Port["Port 实时流式事件总线 (chrome.runtime.connect)"]
        ReAct["ReAct 循环状态机 (并发工具执行 / 超时与中断控制)"]
        Compress["长讨论串高信噪比压缩器"]
        Store["会话、轨迹与指纹缓存 (chrome.storage.local)"]
    end

    subgraph Tools["8 大维护者专用感知工具 & 审批网关"]
        Read8["8 项只读调查工具 (免 PAT 自动降级支持)"]
        WriteGate["写操作人工审批网关 (打标签 / 指派 / 填入评论)"]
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

## 三、内置的 8 大 Agent 感知工具

Agent 原生支持 **OpenAI 兼容 `tools`（OpenAI / DeepSeek / 通义千问 / OpenRouter 等）** 与 **Google Gemini 原生 `functionDeclarations`** 双协议工具调用：

1. `get_repo_labels`：拉取当前仓库真实 Labels 与描述，消除幻觉标签。
2. `get_repo_guidelines`：探测并读取 `CODEOWNERS`、`CONTRIBUTING.md` 与 `.github/ISSUE_TEMPLATE`。
3. `search_issues_and_prs`：由 Agent 自主构造精准关键词检索历史 Open/Closed Issue 与 PR。
4. `get_issue_or_pr_detail`：读取候选重复单正文与最新维护者评论，完成防幻觉二次核验。
5. `search_repo_files`：配置 GitHub PAT 时调用 Code Search API；**未配置 PAT 时自动降级为 Git Tree 全仓路径模糊检索**，零配置也可定位源码文件。
6. `read_repo_file`：按行号切片读取仓库源码并拼装 GitHub 行级 Permalink（`#L40-L68`）。
7. `list_recent_commits`：按文件路径或全仓拉取近期 Commit，辅助识别近期改动引入的回归 Bug。
8. `get_author_context`：识别发帖人身份（如 `FIRST_TIME_CONTRIBUTOR` vs `MEMBER`）及本仓近期活动，自动适配回复语气与新手引导深度（支持一键生成 `Good First Issue` 修复指引）。

---

## 四、快速安装与使用（零构建依赖，开箱即用）

本项目采用原生 ES Modules 架构，无需安装 Node 依赖或执行打包构建：

1. 克隆仓库到本地：
   ```bash
   git clone https://github.com/YeChenglin8888/github-issue-extension.git
   ```
2. 打开 Chrome 浏览器，访问 `chrome://extensions`。
3. 开启右上角 **开发者模式（Developer mode）**。
4. 点击 **加载已解压的扩展程序（Load unpacked）**，选择 `github-issue-extension` 目录。
5. 点击浏览器右上角插件图标（或按 `Alt+Shift+I`）拉开右侧 **Triage Workspace**，点击右上角 **设置**：
   - 选择接口协议（OpenAI 兼容接口或 Google Gemini），填入 API Key（支持任意自定义 Base URL，保存时自动申请域名权限）。
   - *（可选）* 填入 GitHub Personal Access Token 以提升 API 速率限额并解锁**一键应用标签 / 一键指派负责人**。
6. 访问任意 GitHub 仓库的 Issue 详情页（自动挂载内嵌极简分诊台并与右侧工作台实时同步）或 `/issues` 列表页（体验一键批量快筛）。

---

## 五、目录结构

```text
github-issue-extension/
├── manifest.json          # Manifest V3 配置（sidePanel / Port / 动态可选域名权限）
├── background.js          # Service Worker：Side Panel 激活、Port 流式总线与会话同步
├── contentScript.js       # GitHub Turbo 路由监听、极简 Shadow DOM 分诊台与列表页快筛
├── agent/
│   ├── runtime.js         # ReAct 多步循环控制器、并发工具调度、预算兜底与多轮追问引擎
│   ├── tools.js           # 8 个 GitHub 感知工具 Schema 定义、超时保护与轨迹摘要生成
│   ├── llmClient.js       # OpenAI tools & Gemini functionDeclarations 双协议客户端
│   └── prompts.js         # 维护者深度调查、多轮协作与批量快筛系统提示词
├── sidepanel/             # Chrome 右侧常驻多轮对话工作台（支持草稿一键回填评论框）
├── utils/
│   ├── github.js          # GitHub REST API 封装与免 Token 目录树自动降级检索
│   ├── compressor.js      # 长讨论串结构化评分与高信噪比压缩器
│   └── cache.js           # 分诊报告、工具轨迹与多轮对话历史持久化
├── options/               # 极简风格配置中心（模型、Deep/Fast 模式、步数预算、自定义准则）
└── icons/                 # 扩展图标资源（16 / 32 / 48 / 128）
```
