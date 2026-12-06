# AGENTS.md — Realistic Preparation & User Self-Import Guide for AI Agents

> **REAL-WORLD BOUNDARY & DIRECTIVES FOR AI AGENTS (Antigravity, Claude Code, Cursor, Codex, OpenClaw):**
> 1. **Respect Browser Security Boundaries (Do NOT Over-Promise)**:
>    All Chromium browsers (`夸克 Quark`, `Edge`, `Chrome`, `Brave`) prohibit external scripts and webview subagents (`/browser`) from clicking internal `<browser>://extensions` pages or OS native folder-picker dialogs. Custom browser shells (such as Quark's「我的插件」) also frequently ignore folder drag-and-drop.
>    - **DO NOT** invoke `/browser` to try opening `quark://extensions` or `chrome://extensions`.
>    - **DO NOT** recommend dragging folders onto the extensions page.
>    - **DO NOT** leave unpacked extension files inside temporary `scratch` or `/tmp` folders (cleaning temp files breaks unpacked extensions).
> 2. **Ask Which Browser First (NEVER Assume Chrome)**:
>    Run `node scripts/install.mjs --detect-browsers --json` first to scan all browsers installed on the host and **ask the user which browser they use** (and optionally if they want to send their LLM API key right now so you can pre-configure `localConfig.json` for zero setup after import).
> 3. **Prepare Permanent Directory, Copy Path to Clipboard & Guide 3-Step Button Import**:
>    Once the user chooses a browser, run `node scripts/install.mjs --browser <chosen_id> --json` to deploy clean unpacked files to `~/.github-issue-triage-agent/extension`, copy that exact path into their clipboard, open the visual 3-step helper page in their chosen browser, and give them the concise **「加载已解压的扩展程序」按钮 + `Ctrl+V`** steps!

---

## 1. Standard Agent Preparation Workflow

```bash
# Step 1: Clone & scan installed host browsers (does NOT open any browser yet)
git clone https://github.com/YeChenglin8888/github-issue-extension.git
cd github-issue-extension
node scripts/install.mjs --detect-browsers --json

# Step 2: Ask the user which detected browser they use (e.g. quark / edge / chrome)
#         and optionally whether they want to pre-fill an API key (DeepSeek / OpenAI / Gemini / Qwen / SiliconFlow / keyless Ollama)

# Step 3: Deploy to permanent ~/.github-issue-triage-agent/extension, copy path to clipboard & open guide page
node scripts/install.mjs --browser <chosen_id> --json
# Or with zero-click API key pre-configuration:
node scripts/install.mjs --browser <chosen_id> --preset deepseek --api-key "<USER_KEY>" --json
```

### Exact 3-Step User Import Instructions (Output Clearly to User)
1. 在你选择的浏览器打开扩展管理页（夸克：`quark://extensions` 或右上角插件图标 → 我的插件；Edge：`edge://extensions`；Chrome：`chrome://extensions`），开启 **「开发者模式」**。
2. 点击 **「加载已解压的扩展程序」** 按钮（按钮选择 100% 兼容所有浏览器）。
3. 在弹出的文件夹选择框顶部地址栏直接按 **`Ctrl+V` + 回车**（永久目录 `~/.github-issue-triage-agent/extension` 已在剪贴板中），点击右下角 **「选择文件夹」** 即可（仅需首次操作 1 次，之后永久常驻插件中心，点开即用）。

> Note: Only suggest `/browser` if the user asks you to browse or test live `https://github.com/...` Issue pages *after* importing, never for `quark://` or `chrome://` internal pages.

---

## 2. Verification & Unit Testing Commands

```bash
npm test                        # Run Node built-in unit tests (tests/core.test.mjs)
npm run verify                  # Verify Manifest V3, asset paths, JS syntax & ESM module graph
node scripts/verify.mjs --json  # Machine-readable JSON verification output
npm run pack                    # Package clean dist/github-issue-extension.zip
```

---

## 3. Architecture & Dual-Persona Overview

| Persona (`role`) | Target User | Core Capabilities |
| :--- | :--- | :--- |
| **`maintainer`** | Repository Maintainers | Auto-detects active Issue tab (manual fallback when not on an issue), completeness check (`0–100`), verified duplicate/PR search (`get_issue_or_pr_detail`), stack-trace file localization + recent commit regression hints, real repo labels + `CODEOWNERS` assignees, reply drafts, and 1-click Markdown triage brief export. |
| **`contributor`** | Open-Source Contributors | **Direction-based PR Opportunity Discovery Radar** (find unassigned open issues by topic/language/difficulty without knowing an issue URL), competing PR & assignee collision check, exact file/line modification blueprint, local test/PR rules (`CONTRIBUTING.md` + `package.json`), professional claim drafts, and **1-click "Copy Fix Prompt for AI Coding Agent"** handoff! |

> **Live Self-Hosted Test Suite**: Issues `#1` through `#6` on `https://github.com/YeChenglin8888/github-issue-extension/issues` cover beginner enhancements, cache eviction bugs, Claude API feature scope, incomplete bug reports, unit test contributions, and duplicate issue verification.
