<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**Dual-Persona (Maintainer & Contributor) Autonomous ReAct Agent Extension for GitHub Issues (Manifest V3)**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Dual Persona](https://img.shields.io/badge/Persona-Maintainer_%26_Contributor-0969da)](./agent/prompts.js)
[![Zero Dependencies](https://img.shields.io/badge/Tests-Node_Built--in_Test_Suite-15803d)](./tests/core.test.mjs)

[简体中文](./README.md) · **English** · [Design Rationale](./docs/DESIGN_RATIONALE.md) · [AGENTS.md](./AGENTS.md)

</div>

---

## Live UI Preview

### 1. Repository Maintainer View (ReAct Tool Trace, Completeness Check, Regression Localization & Reply Drafts)
![Maintainer Mode Preview](./docs/screenshots/maintainer-view.png)

### 2. Open-Source Contributor View + Persistent Side Panel Workspace
![Contributor Mode and Side Panel Workspace](./docs/screenshots/contributor-workspace.png)

> [!NOTE]
> **🤖 Note for AI Assistants (Antigravity / Claude Code / Cursor / Codex):**
> Browser extension management pages (`quark://extensions`, `chrome://extensions`, `edge://extensions`) and native folder dialogs are protected from AI automation, and custom shells like Quark often ignore folder drag-and-drop.
> 1. Run `node scripts/install.mjs --detect-browsers --json` and **ask the user which browser they use** (never assume Chrome!).
> 2. Run `node scripts/install.mjs --browser <chosen_id> --json` to deploy unpacked files permanently to `~/.github-issue-triage-agent/extension`, copy that path to clipboard, and open the visual helper page.
> 3. Guide the user to open `<extensionsUrl>`, enable **Developer mode**, click **Load unpacked (加载已解压的扩展程序)**, press **`Ctrl+V` + Enter**, and select the folder. Details: [AGENTS.md](./AGENTS.md).

---

## 1. Dual-Persona Engine: Maintainer vs. Open-Source Contributor

| Dimension | Maintainer Mode | Contributor Mode (PR Seeker) |
| :--- | :--- | :--- |
| **Primary Goal** | Noise reduction, report completeness, duplicate & regression triage, routing | Avoiding PR collisions, estimating difficulty, locating exact files to edit, winning PR merge |
| **Key Decision Card** | Completeness score (`0–100`) & missing info, priority (`P0–P3`), recommended action | **Claim Readiness + Collision Check** (existing open PRs, assignees, maintainer consensus) + difficulty & scope |
| **Code & Repo Grounding** | Stack-trace root cause, recent commits for **Regression** detection, real labels & `CODEOWNERS` assignees | Exact file/line modification blueprint + local test commands & PR rules parsed from `CONTRIBUTING.md` & `package.json` |
| **Handoff & Export** | **1-Click Export Markdown Triage Brief** | **1-Click Copy Fix Prompt for AI Coding Agent** (ready to paste into Cursor / Claude Code / Antigravity) |
| **`/issues` List Scanner** | **Backlog Triage**: flags `P0/P1 Crash`, `Needs Repro` | **Contribution Radar**: highlights `Good 1st PR · Ready to Claim` |

---

## 2. Quick Installation (Manual Load Unpacked — 10 Seconds)

1. Clone the repository to a permanent folder (or run `npm start` to deploy to `~/.github-issue-triage-agent/extension` and copy the path to clipboard):
   ```bash
   git clone https://github.com/YeChenglin8888/github-issue-extension.git
   ```
2. Open your browser's Extensions page (`chrome://extensions`, `edge://extensions`, or `quark://extensions`) and toggle on **Developer mode**.
3. Click **Load unpacked (加载已解压的扩展程序)** and select the `github-issue-extension` folder.
4. Choose a provider preset (`DeepSeek`, `OpenAI`, `Google Gemini`, `Qwen`, `SiliconFlow`, `OpenRouter`, or keyless local `Ollama`), save your API key, and open any GitHub Issue!

---

## 3. Verification & Unit Tests (Zero Dependencies)

```bash
npm test         # Run unit tests via Node's built-in node:test runner
npm run verify   # Validate Manifest V3, static asset paths, JS syntax & ESM module graph
npm run pack     # Package clean dist/github-issue-extension.zip
```
