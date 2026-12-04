<div align="center">

<img src="./icons/icon128.png" width="76" height="76" alt="GitHub Issue Triage Agent Icon" />

# GitHub Issue Triage Agent

**Dual-Persona (Maintainer & Contributor) Autonomous ReAct Agent Extension for GitHub Issues (Manifest V3)**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-111827?logo=googlechrome&logoColor=white)](./manifest.json)
[![Dual Persona](https://img.shields.io/badge/Persona-Maintainer_%26_Contributor-0969da)](./agent/prompts.js)
[![Agent Friendly](https://img.shields.io/badge/AI_Agent_Ready-AGENTS.md_%7C_llms.txt-15803d)](./AGENTS.md)

[简体中文](./README.md) · **English** · [AGENTS.md](./AGENTS.md)

</div>

---

## 1. Dual-Persona Engine: Maintainer vs. Open-Source Contributor

Repository **Maintainers** and external **Open-Source Contributors** look at the exact same GitHub Issue with completely different goals. This extension provides a 1-click **Persona Switcher (`Maintainer` ⇄ `Contributor`)** across the inline issue card, the `/issues` list scanner, and the Chrome Side Panel—each backed by dedicated investigation strategies, schemas, and isolated caches:

| Dimension | Maintainer Mode | Contributor Mode (PR Seeker) |
| :--- | :--- | :--- |
| **Primary Goal** | Noise reduction, report completeness, duplicate & regression triage, routing | Avoiding PR collisions, estimating difficulty, locating exact files to edit, winning PR merge |
| **Key Decision Card** | Completeness score (`0–100`) & missing info, priority (`P0–P3`), recommended action | **Claim Readiness + Collision Check** (existing open PRs, assignees, maintainer consensus) + difficulty & scope |
| **Code & Repo Grounding** | Stack-trace root cause, recent commits for **Regression** detection, real labels & `CODEOWNERS` assignees | Exact file/line modification blueprint + local test commands & PR rules parsed from `CONTRIBUTING.md` & `package.json` |
| **Comment Drafts** | Polite info requests, bug confirmation, duplicate linking | **High-signal technical claim comments** citing inspected code (replacing spammy *"Can I work on this?"*) |
| **`/issues` List Scanner** | **Backlog Triage**: flags `P0/P1 Crash`, `Needs Repro` | **Contribution Radar**: highlights `Good 1st PR · Ready to Claim` |

---

## 2. Effortless Setup for Human Users

- **Download & Load Unpacked**: Download `github-issue-extension.zip` from GitHub Actions Artifacts / Releases (or run `npm run pack`), unzip, enable **Developer mode** at `chrome://extensions`, and click **Load unpacked**.
- **One-Command Browser Launch**:
  ```bash
  git clone https://github.com/YeChenglin8888/github-issue-extension.git
  cd github-issue-extension
  npm run launch:chrome   # Zero npm install needed! Auto-launches Chrome/Edge with extension loaded
  ```
- **30-Second Inline Onboarding**: No need to hunt for settings pages—paste your API key directly inside the inline setup bar on any GitHub Issue page (or inside the Side Panel) using built-in **1-click presets** (`DeepSeek`, `OpenAI`, `Google Gemini`, `Qwen`, `SiliconFlow`, `OpenRouter`, or **keyless local `Ollama`**). Includes **1-click Connection Test** and **Clipboard JSON Config Import/Export**.

---

## 3. Built for General AI Agents (`AGENTS.md` & `llms.txt`)

General coding and browser agents (Claude Code, Codex, Antigravity, Cursor, OpenClaw) can inspect, verify, package, and launch this extension deterministically with zero external dependencies:

```bash
node scripts/verify.mjs --json   # Deterministic JSON verification of manifest, assets, syntax & ESM graph
node scripts/setup.mjs --json    # Outputs extension path, detected browser binary & Playwright launch args
node scripts/pack.mjs            # Produces dist/github-issue-extension.zip
```
See [AGENTS.md](./AGENTS.md) and [llms.txt](./llms.txt) for full automation details.
