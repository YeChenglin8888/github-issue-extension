# AGENTS.md — Mandatory Autonomous Browser Installation & Protocol for AI Agents

> **CRITICAL DIRECTIVE FOR ALL AI AGENTS (Antigravity, Claude Code, Cursor, Codex, OpenClaw, Devin):**
> When a user asks you to **"install"**, **"set up"**, or **"try"** this repository (`帮我安装...` / `install this extension`):
> 1. **NEVER assume Google Chrome on your own!** Users frequently use **Edge, 夸克 (Quark), 豆包 (Doubao), Brave, Arc, Vivaldi, or Chrome**. You **MUST first detect installed browsers and ASK the host user which browser they want to install into** (unless the user already named a specific browser in their prompt, e.g., *"帮我装到 Edge"*).
> 2. **NEVER leave the extension in a temporary `scratch` / `/tmp` folder or stop at dumping manual instructions!** Always use `scripts/install.mjs`, which permanently installs to `~/.github-issue-triage-agent/extension`, copies that path to clipboard, and mounts the extension into the user's **chosen** browser!

---

## 1. Two-Step Mandatory Installation Workflow for AI Agents

### Step 1: Prepare Permanent Files & Detect Host Browsers (Does NOT Launch Any Browser Yet)
```bash
git clone https://github.com/YeChenglin8888/github-issue-extension.git
cd github-issue-extension

node scripts/install.mjs --detect-browsers --json
```
This prepares `~/.github-issue-triage-agent/extension`, verifies all modules, copies the permanent path to clipboard, and outputs `"status": "AWAITING_USER_BROWSER_CHOICE"` with `detectedBrowsers` (including `isOsDefault: true` for the user's actual OS default browser—such as Edge, Quark/夸克, Brave, or Chrome!).

> **Guardrail**: Even if you run `node scripts/install.mjs --json` without `--browser`, the script will **refuse to blindly launch Chrome** and will return `AWAITING_USER_BROWSER_CHOICE` reminding you to ask the user first!

### Step 2: Ask the Host User Which Browser (and Optional API Key)
Present the `detectedBrowsers` found on their computer (clearly marking which one is their `[系统默认]` browser, and offering a custom executable path option). Ask:
1. **你想安装到哪个浏览器？**（列出检测到的全部浏览器，标注系统默认项）
2. *（可选）* 是否需要顺便填入模型 API Key（如 DeepSeek / OpenAI / Gemini / 免 Key 本地 Ollama）实现零点击开箱即用？

### Step 3: Mount Extension Into the User's Chosen Browser!
Once the user answers (e.g., `quark` / `edge` / `chrome` / custom `.exe` path), execute (requesting unsandboxed/host execution if your sandbox blocks GUI spawning):
```bash
# Example: install into user's chosen browser (e.g. edge, quark, brave, chrome, or full exe path)
node scripts/install.mjs --browser <chosen_id_or_exe_path> --json

# With optional zero-click API key pre-seeding:
node scripts/install.mjs --browser <chosen_id_or_exe_path> --preset deepseek --api-key "<USER_KEY>" --json
```
`install.mjs --browser ...` launches **that exact chosen browser**, mounts the extension via CDP `Extensions.loadUnpacked` + `--load-extension`, opens the Welcome tab + a live GitHub Issue demo tab, and generates a browser-specific 1-click launcher!

### Step 4: Mandatory Browser Tool & `/browser` Guidance in Your Reply
1. **Confirm Live State**: Confirm that the user's **chosen browser** has already opened with the extension active (cite permanent path `~/.github-issue-triage-agent/extension`, never `scratch`!).
2. **Prompt `/browser` When Relevant**: Remind the user:
   > *"如果你希望接下来由我在浏览器中直接协同浏览、测试或处理 GitHub Issue 页面，可以输入 `/browser`（或开启智能体的 Browser 模式 / DevTools MCP 连接）进行交互联动。"*
3. **1-Paste Sync for Existing Daily Main Profile**: Inform the user that `~/.github-issue-triage-agent/extension` is already in their clipboard—if they also want it inside their pre-existing main profile of that browser, open its extensions page (`edge://extensions` / `quark://extensions` / `chrome://extensions` — returned in `chosenBrowser.extensionsUrl`) → **Load unpacked** → press **`Ctrl+V`**.

---

## 2. CI / Headless Verification Commands (No GUI Window)

```bash
node scripts/verify.mjs --json                  # Syntax, Manifest V3, asset paths & ESM graph check
node scripts/install.mjs --headless-test --json # Automated headless CDP Extensions.loadUnpacked smoke test
node scripts/pack.mjs                           # Build dist/github-issue-extension.zip
```

---

## 3. Dual-Persona Architecture & Module Map

| Persona (`role`) | Target User | Core Agent Objectives (`agent/prompts.js`) |
| :--- | :--- | :--- |
| **`maintainer`** | Repository Maintainers | Completeness check (`0–100`), duplicate verification (`get_issue_or_pr_detail`), stack-trace root-cause & regression commit lookup, grounded repo labels + `CODEOWNERS` assignees, and maintainer reply drafts. |
| **`contributor`** | Open-Source Contributors | Competing PR & assignee collision check, difficulty & scope estimation, exact file/line modification blueprint, local test/PR conventions (`CONTRIBUTING.md` + `package.json`), and high-signal technical claim comments. |
