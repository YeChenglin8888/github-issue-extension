<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**Maintainer-First Autonomous Triage Agent & Side Panel Copilot for GitHub Issues (Manifest V3)**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Agent Runtime](https://img.shields.io/badge/Agent-ReAct_Tool_Calling-0969da)](./agent/runtime.js)
[![Zero Build](https://img.shields.io/badge/Architecture-Zero--Build_ES_Modules-15803d)](./background.js)

[简体中文](./README.md) · **English**

</div>

---

## Overview

Unlike one-shot issue summarizers, **GitHub Issue Triage Agent** embeds a multi-step **ReAct Tool-Calling Runtime** directly inside a Chrome Manifest V3 extension. Designed from an **open-source repository maintainer's perspective**, the agent dynamically plans its investigation: grounding recommendations in real repository labels, verifying duplicate candidates by reading historical issue bodies, inspecting stack-trace source lines to generate **GitHub line permalinks**, checking recent commits for **regressions**, parsing `CODEOWNERS` for assignee suggestions, and pairing an inline minimalist Shadow DOM dashboard with a persistent **Chrome Side Panel Copilot**.

---

## Core Capabilities

| Maintainer Pain Point | Agentic Solution |
| :--- | :--- |
| **Incomplete Bug Reports** | Scores issue completeness (`0–100`), highlights missing details, and drafts language-matched follow-up replies. |
| **False-Positive Duplicates** | Searches historical issues/PRs (`search_issues_and_prs`) and **reads candidate threads** (`get_issue_or_pr_detail`) to verify shared root causes before claiming duplicates. |
| **Stack Trace & Regression Hunting** | Searches repo paths (`search_repo_files`), reads exact source lines (`read_repo_file`) with `#Lstart-Lend` permalinks, and inspects `list_recent_commits` to flag suspected regressions. |
| **Label Hallucinations & Routing** | Calls `get_repo_labels` and `get_repo_guidelines` (`CODEOWNERS`), recommending real labels and module owners with 1-click human-approved write actions. |
| **Long Threads & Follow-Up Questions** | High-signal thread compression (`utils/compressor.js`) + persistent **Chrome Side Panel** (`Alt+Shift+I` or toolbar icon click) for multi-turn repository investigation. |
| **Backlog List Scanning** | Injects a lightweight **Batch Quick-Triage** bar on `/:owner/:repo/issues` list pages to tag priority & category pills across visible issues. |

---

## 8 Built-in Repository Tools (`agent/tools.js`)

Supports native tool calling across **OpenAI-compatible APIs** (`tools` / `tool_calls` — OpenAI, DeepSeek, Qwen, OpenRouter) and **Google Gemini API** (`functionDeclarations`):

1. `get_repo_labels` — Fetch actual repository labels and descriptions.
2. `get_repo_guidelines` — Read `CODEOWNERS`, `CONTRIBUTING.md`, and `.github/ISSUE_TEMPLATE`.
3. `search_issues_and_prs` — Multi-query search across open and closed issues & PRs.
4. `get_issue_or_pr_detail` — Inspect body and recent maintainer comments of candidate duplicates.
5. `search_repo_files` — Uses GitHub Code Search when a PAT is configured, and **automatically degrades to token-free Git Tree fuzzy path matching** for zero-config public repo code localization.
6. `read_repo_file` — Slice numbered source lines and generate exact GitHub line permalinks.
7. `list_recent_commits` — Inspect recent commits (repo-wide or file-scoped) for regression analysis.
8. `get_author_context` — Check reporter association (`FIRST_TIME_CONTRIBUTOR` vs. `MEMBER`) and generate optional `Good First Issue` contributor fix guides.

---

## Quick Start (Zero Build Required)

1. **Clone the repository**
   ```bash
   git clone https://github.com/YeChenglin8888/github-issue-extension.git
   ```
2. **Load unpacked in Chrome**
   - Open `chrome://extensions` and enable **Developer mode**.
   - Click **Load unpacked** and select the `github-issue-extension` folder.
3. **Configure Model API Key**
   - Click the extension toolbar icon (directly opens the right-hand **Triage Workspace** Side Panel) → **Settings**.
   - Choose `OpenAI-Compatible` or `Google Gemini`, enter your API Key (and optional GitHub PAT for 1-click label/assignee writes), and save.
4. **Start Triaging**
   - Open any GitHub Issue detail page (`https://github.com/<owner>/<repo>/issues/<id>`) or repository `/issues` list page.

---

## Project Structure

```text
github-issue-extension/
├── manifest.json          # Manifest V3 config (sidePanel, streaming Port, optional host permissions)
├── background.js          # Service Worker: Side Panel activation, Port event bus & session sync
├── contentScript.js       # Turbo SPA observer, minimalist Shadow DOM triage card & list enhancer
├── agent/
│   ├── runtime.js         # ReAct loop controller, parallel tool execution & budget synthesis
│   ├── tools.js           # 8 GitHub tools (JSON Schemas, timeout guards & trace summaries)
│   ├── llmClient.js       # Dual-protocol OpenAI tools & Gemini functionDeclarations client
│   └── prompts.js         # Maintainer triage, interactive Copilot & batch list prompts
├── sidepanel/             # Persistent Chrome Side Panel multi-turn workspace
├── utils/
│   ├── github.js          # GitHub REST API client with token-free Git Tree fallback
│   ├── compressor.js      # High-signal long thread compressor
│   └── cache.js           # Session, trace & multi-turn chat persistence
├── options/               # Minimalist configuration UI
└── icons/                 # Extension icons (16 / 32 / 48 / 128)
```
