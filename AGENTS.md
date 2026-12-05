# AGENTS.md — Local Extension Import Protocol for AI Agents

> **DIRECTIVES FOR ALL AI AGENTS (Antigravity, Claude Code, Cursor, Codex, OpenClaw, Devin):**
> When a user asks you to install this extension (`帮我安装...` / `本地导入这个插件`):
> 1. **Ask Which Browser First (NEVER Assume Chrome!)**: Run `node scripts/install.mjs --detect-browsers --json` to scan all installed Chromium browsers on the host (`夸克 Quark`, `Edge`, `Chrome`, `豆包 Doubao`, `Brave`, `Vivaldi`, `Arc`, etc.) and **ask the host user which browser they want to import the plugin into**.
> 2. **Prepare Permanent Local Import Artifacts & Open Local Import UI**: Never leave files in temporary `scratch` folders! Once the user picks a browser, run `node scripts/install.mjs --browser <chosen_id_or_exe_path> --json`.
>    This automatically generates **all three local import formats** in `~/.github-issue-triage-agent/` (`extension/` unpacked folder, root-manifest `github-issue-extension.zip`, and `github-issue-extension.crx`), copies the folder path to clipboard, **pops open OS File Explorer highlighting the `extension` folder**, and opens a visual local-import guide tab right inside their chosen browser!
> 3. **Execute or Guide Local Import Into Extension Center (`插件中心`)**:
>    - **If you have Desktop GUI / Computer-Use / Browser Extension automation** capable of operating `<browser>://extensions`: open `<chosenBrowser.extensionsUrl>`, toggle on **开发者模式 (Developer mode)**, and locally import `~/.github-issue-triage-agent/extension` directly!
>    - **If your browser tool is sandboxed from internal `chrome://` / `quark://` pages** (standard browser security boundary): guide the user to complete the 1-time confirmation using the button method (100% reliable across custom shells like Quark where folder drag-and-drop may be disabled): open `<extensionsUrl>`, turn on **开发者模式**, click **加载已解压的扩展程序**, press **`Ctrl+V` + Enter** in the folder picker address bar, and click **选择文件夹**! Remind them they can invoke `/browser` afterwards to collaborate on live GitHub Issues.

---

## 1. Step-by-Step Local Import Workflow

### Step 1: Detect Host Browsers
```bash
git clone https://github.com/YeChenglin8888/github-issue-extension.git
cd github-issue-extension

node scripts/install.mjs --detect-browsers --json
```
Returns `"status": "AWAITING_USER_BROWSER_CHOICE"` with `detectedBrowsers` and `osDefaultBrowser`.

### Step 2: Ask the Host User Which Browser
Present the `detectedBrowsers` list (marking `[系统默认]`) and ask which browser they want to locally import the plugin into (optionally asking if they want to pre-fill an LLM API key).

### Step 3: Build Local Import Packages & Trigger Browser + Explorer
```bash
node scripts/install.mjs --browser <chosen_id_or_exe_path> --json

# Optional zero-click API key pre-seeding:
node scripts/install.mjs --browser <chosen_id_or_exe_path> --preset deepseek --api-key "<USER_KEY>" --json
```
Produces in `~/.github-issue-triage-agent/`:
- `extension/` — Permanent unpacked extension folder (pre-selected in File Explorer & copied to clipboard)
- `github-issue-extension.zip` — Root-level `manifest.json` ZIP package for local drag-and-drop or Store upload
- `github-issue-extension.crx` — Locally packed CRX archive (when Chrome/Edge CLI packer is available on host)

### Step 4: Final Reply & `/browser` Guidance
1. Confirm that local import packages are ready in `~/.github-issue-triage-agent/`, File Explorer is open with `extension` highlighted, and the visual guide tab is open in their chosen browser.
2. If your agent runtime could not click `<browser>://extensions` directly, give the 2-second local import finish:
   - Open `<extensionsUrl>` (e.g., `quark://extensions` / `edge://extensions` / `chrome://extensions`, 1-click copyable on the guide page) and enable **开发者模式**;
   - **Drag the highlighted `extension` folder directly into the browser page** (or click **加载已解压的扩展程序** → **`Ctrl+V` + Enter**).
   - Once imported, the plugin permanently resides in their top-right **插件中心列表** (click-and-use on any page!) and auto-opens its Welcome tab.
3. Remind the user they can use **`/browser`** whenever they want you to interactively browse and triage GitHub Issues with them.

---

## 2. CI / Verification Commands

```bash
node scripts/verify.mjs --json                  # Verify Manifest V3, asset paths, JS syntax & ESM graph
node scripts/install.mjs --headless-test --json # Headless Chromium CDP Extensions.loadUnpacked smoke test
node scripts/pack.mjs                           # Build dist/github-issue-extension.zip
```
