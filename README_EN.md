<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**Dual-Persona (Maintainer & Contributor) Autonomous ReAct Agent Extension for GitHub Issues (Manifest V3)**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Dual Persona](https://img.shields.io/badge/Persona-Maintainer_%26_Contributor-0969da)](./agent/prompts.js)
[![Test Suite](https://img.shields.io/badge/Tests-8_Passed_(Zero_Deps)-15803d)](./tests/core.test.mjs)
[![Live Sandbox](https://img.shields.io/badge/Live_Issues-%231--%236_Ready-b45309)](https://github.com/YeChenglin8888/github-issue-extension/issues)

[简体中文](./README.md) · **English** · [Design Rationale](./docs/DESIGN_RATIONALE.md) · [Contributing](./CONTRIBUTING.md) · [AGENTS.md](./AGENTS.md)

</div>

---

## Live UI Preview

### 1. Repository Maintainer View (ReAct Tool Trace, Completeness Check, Regression Localization & Reply Drafts)
![Maintainer Mode Preview](./docs/screenshots/maintainer-view.png)

### 2. Open-Source Contributor View + PR Discovery Radar & Side Panel Workspace
![Contributor Mode and Side Panel Workspace](./docs/screenshots/contributor-workspace.png)

> [!NOTE]
> **🤖 Note for AI Assistants (Antigravity / Claude Code / Cursor / Codex):**
> Browser extension management pages (`quark://extensions`, `chrome://extensions`, `edge://extensions`) and native folder dialogs are protected from AI automation, and custom shells like Quark often ignore folder drag-and-drop.
> 1. Run `node scripts/install.mjs --detect-browsers --json` and **ask the user which browser they use** (never assume Chrome!).
> 2. Run `node scripts/install.mjs --browser <chosen_id> --json` to deploy unpacked files permanently to `~/.github-issue-triage-agent/extension`, copy that path to clipboard, and open the visual helper page.
> 3. Guide the user to open `<extensionsUrl>`, enable **Developer mode**, click **Load unpacked (加载已解压的扩展程序)**, press **`Ctrl+V` + Enter**, and select the folder. Details: [AGENTS.md](./AGENTS.md).

---

## 1. Dual-Persona Engine: Maintainer vs. Open-Source Contributor

Maintainers and external contributors start from fundamentally different entrypoints: maintainers inspect incoming issues, while contributors often **don't have a specific issue URL yet—they only know the technical area they want to contribute to**.

| Dimension | Maintainer Mode | Contributor Mode (PR Seeker) |
| :--- | :--- | :--- |
| **Primary Goal** | Noise reduction, report completeness, duplicate & regression triage, routing | Discovering PR opportunities by topic, avoiding PR collisions, locating exact files to edit |
| **Entrypoint & Context Detection** | **Auto-detects and binds the active GitHub Issue tab** (across native Side Panels and standalone-tab fallbacks like Quark); falls back to manual input or open-tab quick-pick only when not on an issue page | **PR Opportunity Discovery Radar**: search open, unassigned (`no:assignee`), non-archived issues by **technical direction** (`AI Agent`, `Browser Extension`, `Frontend UI`, `CLI`, `Performance/Cache`, `Tests/Docs`), language, and difficulty—even before knowing any issue URL |
| **Key Decision Card** | Completeness score (`0–100`) & missing info, priority (`P0–P3`), recommended action | **Claim Readiness + Collision Check** (competing open PRs, assignees, maintainer consensus) + difficulty & scope |
| **Code & Repo Grounding** | Stack-trace root cause, recent commits for **Regression** detection, real labels & `CODEOWNERS` assignees | Exact file/line modification blueprint + local test commands & PR rules parsed from `CONTRIBUTING.md` & `package.json` |
| **Handoff & Export** | **1-Click Export Markdown Triage Brief** | **1-Click Copy Fix Prompt for AI Coding Agent** (ready to paste into Cursor / Claude Code / Antigravity) |
| **`/issues` List Scanner** | **Backlog Triage**: flags `P0/P1 Crash`, `Needs Repro` | **Contribution Radar**: highlights `Good 1st PR · Ready to Claim` |

---

## 2. Built-in Live Test Suite (Issues #1–#6 on This Repository)

This repository includes [CONTRIBUTING.md](./CONTRIBUTING.md), [.github/CODEOWNERS](./.github/CODEOWNERS), and **6 real GitHub Issues** on [YeChenglin8888/github-issue-extension/issues](https://github.com/YeChenglin8888/github-issue-extension/issues) covering every core workflow:
- **[#1](https://github.com/YeChenglin8888/github-issue-extension/issues/1)** (`good first issue`): Download triage brief as `.md` file — tests beginner Contributor blueprint generation.
- **[#2](https://github.com/YeChenglin8888/github-issue-extension/issues/2)** (`bug`, `help wanted`): Missing TTL/LRU eviction in `utils/cache.js` — tests exact source file & line localization.
- **[#3](https://github.com/YeChenglin8888/github-issue-extension/issues/3)** (`enhancement`, `area: agent`): Native Anthropic Messages API support — tests AI Agent direction discovery & multi-file scope estimation.
- **[#4](https://github.com/YeChenglin8888/github-issue-extension/issues/4)** (`needs-info`): Vague "spinning forever" bug report — tests Maintainer low-completeness scoring & polite info-request drafting.
- **[#5](https://github.com/YeChenglin8888/github-issue-extension/issues/5)** (`good first issue`, `documentation`): Add unit tests for token-free path ranking — tests `CONTRIBUTING.md` test script extraction.
- **[#6](https://github.com/YeChenglin8888/github-issue-extension/issues/6)** (`enhancement`): Export report as local Markdown — tests Maintainer duplicate verification against **#1** via `get_issue_or_pr_detail`.

---

## 3. Quick Installation (Manual Load Unpacked — 10 Seconds)

1. Clone the repository to a permanent folder (or run `npm start` to deploy to `~/.github-issue-triage-agent/extension` and copy the path to clipboard):
   ```bash
   git clone https://github.com/YeChenglin8888/github-issue-extension.git
   ```
2. Open your browser's Extensions page (`chrome://extensions`, `edge://extensions`, or `quark://extensions`) and toggle on **Developer mode**.
3. Click **Load unpacked (加载已解压的扩展程序)** and select the `github-issue-extension` folder.
4. Browse PR opportunities by direction immediately (no API key required for discovery), or save an API key (`DeepSeek`, `OpenAI`, `Google Gemini`, `Qwen`, `SiliconFlow`, `OpenRouter`, or keyless local `Ollama`) to run deep ReAct investigations—with automatic web/CDN fallbacks when `api.github.com` is rate-limited on shared proxy IPs!

---

## 4. Verification & Unit Tests (Zero Dependencies)

```bash
npm test         # Run 8 unit tests via Node's built-in node:test runner
npm run verify   # Validate Manifest V3, static asset paths, JS syntax & ESM module graph
npm run pack     # Package clean dist/github-issue-extension.zip
```
