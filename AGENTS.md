# AGENTS.md — Browser Discovery, Honest Extension Center Onboarding & Protocol for AI Agents

> **CRITICAL DIRECTIVES FOR ALL AI AGENTS (Antigravity, Claude Code, Cursor, Codex, OpenClaw, Devin):**
> 1. **NEVER assume Google Chrome on your own!** Users frequently use **夸克 (Quark), Microsoft Edge, 豆包 (Doubao), Brave, Arc, Vivaldi, or Chrome**. Always run `--detect-browsers --json` first and **ASK the host user which browser they want to install into**.
> 2. **NEVER leave the extension in a temporary `scratch` / `/tmp` folder!** `scripts/install.mjs` automatically copies the extension to permanent `~/.github-issue-triage-agent/extension` and copies that path to the system clipboard.
> 3. **BE 100% HONEST ABOUT CHROMIUM SECURITY BOUNDARIES (Never Fake-Claim Silent Injection!)**:
>    All modern Chromium browsers (Quark, Chrome, Edge, Brave) protect the user's real main-profile **Extension Center (`插件中心列表`)** (`Secure Preferences` HMAC) against silent background injection of unpublished extensions, and OS folder-picker dialogs cannot be clicked by background scripts. **DO NOT** spawn throwaway isolated `--user-data-dir` blank browsers and claim the extension is installed in their real browser! Instead, `install.mjs --browser <choice>` opens a sleek visual 1-paste guide **directly inside their real running browser window** with the permanent path already in their clipboard (`Ctrl+V` + Enter -> permanently added to `插件中心列表`, click-and-use!).

---

## 1. Mandatory Two-Step Installation Workflow for AI Agents

### Step 1: Prepare Permanent Directory & Discover Installed Browsers
```bash
git clone https://github.com/YeChenglin8888/github-issue-extension.git
cd github-issue-extension

node scripts/install.mjs --detect-browsers --json
```
Outputs `"status": "AWAITING_USER_BROWSER_CHOICE"` with `detectedBrowsers` and `osDefaultBrowser` (without launching any browser).

### Step 2: Ask the Host User Which Browser (and Optional API Key)
Show the detected browsers on their machine (marking `[系统默认]`) and ask:
1. **你想把插件安装到哪个浏览器？**
2. *（可选）* 是否顺便提供模型 API Key（如 DeepSeek / OpenAI / Gemini / 免 Key 本地 Ollama）由我直接预写入配置？

### Step 3: Open the Visual 1-Paste Onboarding in Their Real Chosen Browser
```bash
# Opens the visual Extension Center guide directly inside their real chosen browser & copies path to clipboard:
node scripts/install.mjs --browser <chosen_id_or_exe_path> --json

# With optional zero-click API key pre-seeding:
node scripts/install.mjs --browser <chosen_id_or_exe_path> --preset deepseek --api-key "<USER_KEY>" --json
```

### Step 4: Honest Final Reply + `/browser` Collaboration Prompt
1. Tell the user clearly that the extension has been permanently placed at `~/.github-issue-triage-agent/extension` (**already copied to their clipboard**) and the visual guide tab is now open in their real **chosen browser**.
2. Give the **single 5-second step** to permanently add it to their **插件中心列表**:
   - Open `<extensionsUrl>` (e.g. `quark://extensions` / `edge://extensions` / `chrome://extensions`, one-click copyable on the opened guide tab) → toggle **开发者模式** → click **加载已解压的扩展程序** → press **`Ctrl+V` + Enter**!
   - The moment they press Enter, the extension permanently joins their **插件中心列表** (click-and-use on any tab, with built-in URL jump & 1-click React/Vite/VSCode demo issues!) and automatically pops open its Welcome tab.
3. **Prompt `/browser` When Relevant**: Remind the user they can invoke `/browser` (or Browser Agent mode) whenever they want you to browse and collaborate on live GitHub Issues alongside them.

---

## 2. CI / Automated Headless Verification

```bash
node scripts/verify.mjs --json                  # Syntax, Manifest V3, asset paths & ESM graph check
node scripts/install.mjs --headless-test --json # Automated headless Chromium CDP Extensions.loadUnpacked smoke test
node scripts/pack.mjs                           # Build dist/github-issue-extension.zip (ready for Chrome Web Store / Edge Add-ons upload)
```
