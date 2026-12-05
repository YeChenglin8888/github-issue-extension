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
> **🤖 Mandatory Directive for AI Agents (Antigravity / Claude Code / Cursor / Codex / OpenClaw):**
> 1. **NEVER assume Google Chrome without asking!** First run **`node scripts/install.mjs --detect-browsers --json`** to prepare `~/.github-issue-triage-agent/extension` and discover all Chromium browsers installed on the host + the user's OS default browser (Edge, Quark, Brave, Arc, Vivaldi, Chrome, etc.).
> 2. **ASK the host user which detected browser they want to install into** (unless already specified in their prompt).
> 3. Run **`node scripts/install.mjs --browser <chosen_id_or_path> --json`** to launch **their chosen browser** with the extension mounted via CDP `Extensions.loadUnpacked` + `--load-extension`, and remind them about `/browser` when live browser collaboration is helpful. Full protocol: [AGENTS.md](./AGENTS.md).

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
