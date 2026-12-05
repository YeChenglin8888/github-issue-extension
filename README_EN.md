<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**Dual-Persona (Maintainer & Contributor) Autonomous ReAct Agent Extension for GitHub Issues (Manifest V3)**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Dual Persona](https://img.shields.io/badge/Persona-Maintainer_%26_Contributor-0969da)](./agent/prompts.js)
[![Zero-Click CDP Install](https://img.shields.io/badge/Auto_Install-CDP_Extensions.loadUnpacked-15803d)](./scripts/install.mjs)

[简体中文](./README.md) · **English** · [AGENTS.md](./AGENTS.md)

</div>

> [!IMPORTANT]
> **🤖 Local Extension Import Directive for AI Agents (Antigravity / Claude Code / Cursor / Codex / OpenClaw):**
> 1. **Ask Which Browser First (NEVER Assume Chrome!)**: Run `node scripts/install.mjs --detect-browsers --json` to scan all installed Chromium browsers on the host (`Quark`, `Edge`, `Chrome`, `Brave`, `Arc`, `Vivaldi`, etc.) and **ask the host user which browser they want to locally import into**.
> 2. **Prepare Local Import Artifacts & Open Explorer + Guide**: Run `node scripts/install.mjs --browser <chosen_id_or_path> --json` — generates permanent `~/.github-issue-triage-agent/extension` + `.zip` + `.crx`, copies the folder path to clipboard, **opens File Explorer highlighting `extension`**, and opens a visual local-import guide in their chosen browser.
> 3. **Import or Guide Drag-and-Drop / `Ctrl+V`**: Import directly if you have GUI control over `<browser>://extensions`; otherwise guide the user to drag the highlighted `extension` folder (or press `Ctrl+V` in `Load unpacked`) into `<browser>://extensions` with Developer Mode ON, and mention `/browser` for GitHub web collaboration. Full protocol: [AGENTS.md](./AGENTS.md).

---

## 1. Zero-Click Autonomous Installation

### Option A: Ask Your AI Agent
Send this single line to Antigravity, Claude Code, or Cursor:
> `Install https://github.com/YeChenglin8888/github-issue-extension into my browser`

### Option B: One-Command Local Auto-Install
```bash
git clone https://github.com/YeChenglin8888/github-issue-extension.git
cd github-issue-extension
npm start   # Zero npm install! Copies to ~/.github-issue-triage-agent/extension & opens Chrome with extension active via CDP
```
- Want zero-UI API key pre-configuration? Run `node scripts/install.mjs --preset deepseek --api-key "<YOUR_KEY>"` (or `--preset ollama` for keyless local models).
- Want to also add it to your existing daily Default Chrome profile? `npm start` already copied `~/.github-issue-triage-agent/extension` to your clipboard—open `chrome://extensions` → **Load unpacked** → press **`Ctrl+V`**.

---

## 2. Dual-Persona Engine: Maintainer vs. Open-Source Contributor

| Dimension | Maintainer Mode | Contributor Mode (PR Seeker) |
| :--- | :--- | :--- |
| **Primary Goal** | Noise reduction, report completeness, duplicate & regression triage, routing | Avoiding PR collisions, estimating difficulty, locating exact files to edit, winning PR merge |
| **Key Decision Card** | Completeness score (`0–100`) & missing info, priority (`P0–P3`), recommended action | **Claim Readiness + Collision Check** (existing open PRs, assignees, maintainer consensus) + difficulty & scope |
| **Code & Repo Grounding** | Stack-trace root cause, recent commits for **Regression** detection, real labels & `CODEOWNERS` assignees | Exact file/line modification blueprint + local test commands & PR rules parsed from `CONTRIBUTING.md` & `package.json` |
| **Comment Drafts** | Polite info requests, bug confirmation, duplicate linking | **High-signal technical claim comments** citing inspected code (replacing spammy *"Can I work on this?"*) |
| **`/issues` List Scanner** | **Backlog Triage**: flags `P0/P1 Crash`, `Needs Repro` | **Contribution Radar**: highlights `Good 1st PR · Ready to Claim` |
