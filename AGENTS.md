# AGENTS.md — Automated Setup, Architecture & Integration Guide for AI Agents

This repository (`github-issue-extension`) is a **zero-build, zero-npm-dependency Chrome Manifest V3 extension** implementing a Dual-Persona (**Repository Maintainer** & **Open-Source Contributor**) ReAct Tool-Calling Agent for GitHub Issues.

General-purpose coding and browser agents (Claude Code, Codex, Antigravity, Cursor, OpenClaw, Playwright/DevTools MCP agents) should follow the deterministic commands below.

---

## 1. Automated Installation & Verification (Zero `npm install` Needed)

No bundler or third-party npm packages are required. Only Node.js `>= 18` is used for verification and packaging scripts.

```bash
# 1) Clone the repository
git clone https://github.com/YeChenglin8888/github-issue-extension.git
cd github-issue-extension

# 2) Run deterministic verification (JSON output for machine parsing; exit code 0 = healthy)
node scripts/verify.mjs --json

# 3) Inspect unpacked path, detected Chromium binary, and Playwright launch flags
node scripts/setup.mjs --json

# 4) (Optional) Launch an isolated Chrome/Edge window with the extension pre-loaded on a target Issue
node scripts/setup.mjs --launch --url https://github.com/facebook/react/issues/1

# 5) (Optional) Build a distributable ZIP archive at dist/github-issue-extension.zip
node scripts/pack.mjs
```

### Loading via Playwright / Puppeteer / Chrome DevTools MCP
Pass the repository root directly to Chromium launch arguments:
```js
const extPath = path.resolve('./github-issue-extension');
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  args: [
    `--disable-extensions-except=${extPath}`,
    `--load-extension=${extPath}`
  ]
});
```

### Pre-seeding Configuration (`chrome.storage.sync`)
Users can configure via the 30-second inline setup bar on any GitHub Issue page, inside the Side Panel, or by importing JSON in `options/options.html`. Schema stored in `chrome.storage.sync`:
```json
{
  "preset": "deepseek",
  "provider": "openai",
  "baseUrl": "https://api.deepseek.com/v1",
  "model": "deepseek-chat",
  "apiKey": "<YOUR_LLM_API_KEY>",
  "defaultRole": "maintainer",
  "defaultMode": "deep",
  "maxAgentSteps": 5,
  "language": "zh",
  "autoAnalyze": true,
  "githubToken": ""
}
```
> Local Ollama (`preset: "ollama"`, `baseUrl: "http://localhost:11434/v1"`) works **without an API key**.

---

## 2. Dual-Persona Architecture

| Persona (`role`) | Target User | Core Agent Objectives & Output Schema (`agent/prompts.js`) |
| :--- | :--- | :--- |
| **`maintainer`** | Repository Maintainers | Completeness check (`0–100`), duplicate verification (`get_issue_or_pr_detail`), stack-trace root-cause & regression commit lookup, grounded repo labels + `CODEOWNERS` assignees, and maintainer reply drafts. |
| **`contributor`** | Open-Source Contributors (PR Seekers) | Competing PR & assignee collision check, difficulty & scope estimation (`beginner` / `intermediate` / `advanced`), exact file/line modification blueprint, local test/PR conventions (`CONTRIBUTING.md` + `package.json`), and high-signal technical claim comments. |

Sessions are cached independently per persona in `chrome.storage.local` under `triage_session:<owner>/<repo>#<number>:<role>`.

---

## 3. Module Responsibilities

- `manifest.json` — MV3 manifest (`sidePanel`, `storage`, `tabs`; toolbar icon directly opens `sidepanel/sidepanel.html` via `openPanelOnActionClick: true`).
- `background.js` — Ephemeral MV3 Service Worker: manages long-lived streaming Port (`triage-agent-port`), `AbortController` cancellation, session persistence, and human-approved GitHub write actions (`applyLabels`, `assignUsers`).
- `agent/runtime.js` — ReAct loop orchestrator (`runIssueTriageAgent`, `runSidePanelChatTurn`, `runBatchListTriage`) with concurrent tool execution and step-budget synthesis fallback.
- `agent/tools.js` — 8 read-only GitHub tools (`get_repo_labels`, `get_repo_guidelines`, `search_issues_and_prs`, `get_issue_or_pr_detail`, `search_repo_files`, `read_repo_file`, `list_recent_commits`, `get_author_context`) with 10s per-tool timeout guards.
- `agent/llmClient.js` — Unified tool-calling client for OpenAI-compatible `tools` and Google Gemini `functionDeclarations` (preserving `thoughtSignature`), plus `PROVIDER_PRESETS` and `testLLMConnection`.
- `contentScript.js` — Closed Shadow DOM UI injected on `/:owner/:repo/issues/:id` (with live trace drawer, role switcher, inline 30s onboarding) and `/:owner/:repo/issues` (dual-role batch list scanner).
- `sidepanel/*` — Persistent Chrome Side Panel workspace synchronized across tab switches, supporting multi-turn tool-backed chat and 1-click insertion into GitHub's native comment box.
- `utils/github.js` — GitHub REST API wrapper featuring automatic token-free fallback from `/search/code` to recursive `/git/trees` path matching.
- `utils/compressor.js` — High-signal thread compressor retaining OP body, maintainer comments, stack-trace comments, and latest tail replies.
