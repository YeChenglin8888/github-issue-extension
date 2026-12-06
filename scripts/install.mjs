#!/usr/bin/env node
// scripts/install.mjs
// Realistic, Clean Local Self-Import Preparation Helper for Human Users & General AI Agents.
// Reality-grounded design:
// - Modern browsers (Quark, Edge, Chrome, Brave) block external processes and web agents from clicking
//   privileged `<browser>://extensions` pages or OS native folder-picker dialogs, and custom UIs like
//   Quark's「我的插件」often ignore folder drag-and-drop.
// - Therefore, this script:
//   1) Scans all installed Chromium browsers + OS default browser & asks the user which browser they use
//   2) Copies the clean unpacked extension to permanent `~/.github-issue-triage-agent/extension` (never left in scratch!)
//   3) Pre-seeds `localConfig.json` if `--api-key` / `--preset` is provided (so zero setup is needed after import)
//   4) Copies the permanent folder path directly to clipboard & opens a concise 3-step button-import guide in their browser

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_ROOT = path.resolve(__dirname, '..');

const PRESET_MAP = {
  deepseek: { provider: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  openai: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  gemini: { provider: 'gemini', baseUrl: '', model: 'gemini-2.5-flash' },
  qwen: { provider: 'openai', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  siliconflow: { provider: 'openai', baseUrl: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3' },
  openrouter: { provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  ollama: { provider: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:7b' }
};

const EXTENSION_ITEMS = [
  'manifest.json',
  'background.js',
  'contentScript.js',
  'agent',
  'sidepanel',
  'utils',
  'options',
  'icons'
];

const NON_CHROMIUM_EXES = new Set(['firefox.exe', 'iexplore.exe', 'safari']);

function getArgValue(args, flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--') ? args[idx + 1] : null;
}

function extractExeFromCommand(cmdStr) {
  if (!cmdStr) return null;
  const trimmed = cmdStr.trim();
  const quoted = trimmed.match(/^"([^"]+\.exe)"/i);
  if (quoted && fs.existsSync(quoted[1])) return quoted[1];
  const unquoted = trimmed.split(/\s+/)[0];
  if (unquoted && fs.existsSync(unquoted)) return unquoted;
  return null;
}

export function classifyBrowserByExe(exePath, fallbackName = '') {
  const normalizedPath = String(exePath || '').replace(/\\/g, '/');
  const base = path.posix.basename(normalizedPath).toLowerCase();
  if (!base || NON_CHROMIUM_EXES.has(base)) return null;

  if (base === 'chrome.exe' || base.includes('google chrome') || base === 'google-chrome') {
    return { id: 'chrome', name: 'Google Chrome', extensionsUrl: 'chrome://extensions' };
  }
  if (base === 'msedge.exe' || base.includes('microsoft edge') || base === 'microsoft-edge') {
    return { id: 'edge', name: 'Microsoft Edge', extensionsUrl: 'edge://extensions' };
  }
  if (base === 'quark.exe' || base.includes('quark')) {
    return { id: 'quark', name: '夸克浏览器 (Quark)', extensionsUrl: 'quark://extensions' };
  }
  if (base === 'doubao.exe' || base.includes('doubao')) {
    return { id: 'doubao', name: '豆包浏览器 (Doubao)', extensionsUrl: 'chrome://extensions' };
  }
  if (base === 'brave.exe' || base.includes('brave')) {
    return { id: 'brave', name: 'Brave Browser', extensionsUrl: 'brave://extensions' };
  }
  if (base === 'vivaldi.exe' || base.includes('vivaldi')) {
    return { id: 'vivaldi', name: 'Vivaldi', extensionsUrl: 'vivaldi://extensions' };
  }
  if (base === 'arc.exe' || base === 'arc') {
    return { id: 'arc', name: 'Arc Browser', extensionsUrl: 'arc://extensions' };
  }
  if (base === 'opera.exe' || base.includes('opera')) {
    return { id: 'opera', name: 'Opera', extensionsUrl: 'opera://extensions' };
  }
  if (base.includes('360chrome') || base.includes('360se')) {
    return { id: '360chrome', name: '360 极速浏览器', extensionsUrl: 'chrome://extensions' };
  }
  if (base.includes('chromium')) {
    return { id: 'chromium', name: 'Chromium', extensionsUrl: 'chrome://extensions' };
  }

  const cleanId = base.replace(/\.exe$/i, '').replace(/[^a-z0-9_-]/g, '') || 'custom';
  return {
    id: cleanId,
    name: fallbackName || path.posix.basename(normalizedPath, path.posix.extname(normalizedPath)),
    extensionsUrl: 'chrome://extensions'
  };
}

function queryRegString(keyPath, valueName = null) {
  try {
    const regArgs = valueName ? ['query', keyPath, '/v', valueName] : ['query', keyPath, '/ve'];
    const out = execFileSync('reg.exe', regArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const match = out.match(/REG_(?:EXPAND_)?SZ\s+(.+)/i);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

function detectWindowsDefaultBrowserExe() {
  const progId = queryRegString(
    'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice',
    'ProgId'
  );
  if (!progId) return null;
  const cmd =
    queryRegString(`HKCU\\Software\\Classes\\${progId}\\shell\\open\\command`) ||
    queryRegString(`HKCR\\${progId}\\shell\\open\\command`);
  return extractExeFromCommand(cmd);
}

function enumerateWindowsRegisteredBrowsers() {
  const found = [];
  for (const hive of ['HKCU\\Software\\Clients\\StartMenuInternet', 'HKLM\\SOFTWARE\\Clients\\StartMenuInternet']) {
    try {
      const subkeys = execFileSync('reg.exe', ['query', hive], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      })
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith('HKEY_'));

      for (const sk of subkeys) {
        const displayName = queryRegString(sk) || '';
        const openCmd = queryRegString(`${sk}\\shell\\open\\command`);
        const exe = extractExeFromCommand(openCmd);
        if (exe) found.push({ exe, displayName });
      }
    } catch {
      // Ignore missing hive
    }
  }
  return found;
}

export function detectInstalledBrowsers() {
  const entries = new Map();
  let defaultExeNorm = null;

  const addCandidate = (exePath, fallbackName = '') => {
    if (!exePath || !fs.existsSync(exePath)) return;
    const norm = path.resolve(exePath).toLowerCase();
    if (entries.has(norm)) return;
    const meta = classifyBrowserByExe(exePath, fallbackName);
    if (!meta) return;

    let uniqueId = meta.id;
    const usedIds = new Set(Array.from(entries.values()).map((x) => x.id));
    if (usedIds.has(uniqueId)) {
      let n = 2;
      while (usedIds.has(`${uniqueId}-${n}`)) n++;
      uniqueId = `${uniqueId}-${n}`;
    }

    entries.set(norm, {
      id: uniqueId,
      name: meta.name,
      path: path.resolve(exePath),
      extensionsUrl: meta.extensionsUrl,
      isOsDefault: norm === defaultExeNorm
    });
  };

  if (process.platform === 'win32') {
    const defExe = detectWindowsDefaultBrowserExe();
    if (defExe) {
      defaultExeNorm = path.resolve(defExe).toLowerCase();
      addCandidate(defExe);
    }

    for (const regItem of enumerateWindowsRegisteredBrowsers()) {
      addCandidate(regItem.exe, regItem.displayName);
    }

    const pf = process.env['PROGRAMFILES'] || 'C:\\Program Files';
    const pfx86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    const local = process.env['LOCALAPPDATA'] || '';

    [
      path.join(pf, 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(pfx86, 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(local, 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(pfx86, 'Microsoft\\Edge\\Application\\msedge.exe'),
      path.join(pf, 'Microsoft\\Edge\\Application\\msedge.exe'),
      path.join(pf, 'Quark\\quark.exe'),
      path.join(local, 'Quark\\Application\\quark.exe'),
      path.join(pf, 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
      path.join(local, 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
      path.join(local, 'Vivaldi\\Application\\vivaldi.exe'),
      path.join(local, 'CentBrowser\\Application\\chrome.exe')
    ].forEach((p) => addCandidate(p));
  } else if (process.platform === 'darwin') {
    [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Arc.app/Contents/MacOS/Arc',
      '/Applications/Vivaldi.app/Contents/MacOS/Vivaldi',
      '/Applications/Quark.app/Contents/MacOS/Quark',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    ].forEach((p) => addCandidate(p));
  } else {
    [
      '/usr/bin/google-chrome',
      '/usr/bin/microsoft-edge',
      '/usr/bin/brave-browser',
      '/usr/bin/vivaldi',
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium'
    ].forEach((p) => addCandidate(p));
  }

  return Array.from(entries.values()).sort((a, b) => Number(b.isOsDefault) - Number(a.isOsDefault));
}

function resolveChosenBrowser(choice, detectedList) {
  if (!choice) return null;
  const trimmed = choice.trim().replace(/^["']|["']$/g, '');

  if (trimmed.toLowerCase() === 'default') {
    return detectedList.find((b) => b.isOsDefault) || detectedList[0] || null;
  }

  const byId = detectedList.find(
    (b) => b.id.toLowerCase() === trimmed.toLowerCase() || b.name.toLowerCase().includes(trimmed.toLowerCase())
  );
  if (byId) return byId;

  if (fs.existsSync(trimmed)) {
    const meta = classifyBrowserByExe(trimmed, 'Custom Browser') || {
      id: 'custom',
      name: 'Custom Chromium Browser',
      extensionsUrl: 'chrome://extensions'
    };
    return {
      id: meta.id,
      name: meta.name,
      path: path.resolve(trimmed),
      extensionsUrl: meta.extensionsUrl,
      isOsDefault: false
    };
  }

  return null;
}

function copyToClipboard(text) {
  try {
    if (process.platform === 'win32') {
      execFileSync('powershell.exe', ['-NoProfile', '-Command', `Set-Clipboard -Value '${text.replace(/'/g, "''")}'`], {
        stdio: 'ignore'
      });
      return true;
    }
    if (process.platform === 'darwin') {
      const p = spawn('pbcopy');
      p.stdin.write(text);
      p.stdin.end();
      return true;
    }
    execFileSync('xclip', ['-selection', 'clipboard'], { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function writeVisualInstallGuideHtml(baseHomeDir, extDir, browser, configPreSeeded) {
  const guidePath = path.join(baseHomeDir, 'install-guide.html');
  const extUrl = browser.extensionsUrl || 'chrome://extensions';

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>导入插件至 ${escapeHtml(browser.name)}</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #fafafa; --card: #ffffff; --subtle: #f4f4f5; --border: #e4e4e7;
      --text: #18181b; --muted: #71717a; --accent: #18181b; --accent-fg: #ffffff;
      --green: #15803d; --green-bg: #f0fdf4;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #09090b; --card: #121215; --subtle: #1a1a1f; --border: #27272a;
        --text: #f4f4f5; --muted: #a1a1aa; --accent: #f4f4f5; --accent-fg: #09090b;
        --green: #4ade80; --green-bg: rgba(74, 222, 128, 0.12);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 48px 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", "PingFang SC", sans-serif;
      background: var(--bg); color: var(--text); line-height: 1.6;
    }
    .wrap { max-width: 640px; margin: 0 auto; }
    .pill {
      display: inline-block; padding: 3px 10px; border-radius: 999px;
      font-size: 12px; font-weight: 600; background: var(--green-bg); color: var(--green);
      margin-bottom: 12px;
    }
    h1 { margin: 0 0 8px; font-size: 22px; letter-spacing: -0.02em; }
    .sub { margin: 0 0 22px; color: var(--muted); font-size: 13.5px; }
    .card {
      background: var(--card); border: 1px solid var(--border);
      border-radius: 12px; padding: 22px 24px; display: flex; flex-direction: column; gap: 18px;
    }
    .step { display: flex; flex-direction: column; gap: 8px; }
    .step-title { font-weight: 600; font-size: 14.5px; }
    .code-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 9px 12px; border-radius: 8px; background: var(--subtle); border: 1px solid var(--border);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px;
      word-break: break-all;
    }
    .btn {
      flex-shrink: 0; padding: 6px 12px; border-radius: 7px; border: 1px solid var(--border);
      background: var(--accent); color: var(--accent-fg); font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .note { font-size: 12.5px; color: var(--muted); border-top: 1px solid var(--border); padding-top: 14px; }
  </style>
</head>
<body>
  <main class="wrap">
    <span class="pill">✓ 插件永久目录已就绪 · 路径已复制进剪贴板${configPreSeeded ? ' · 模型配置已预注入' : ''}</span>
    <h1>手动导入至 ${escapeHtml(browser.name)}（仅需首次操作 1 次）</h1>
    <p class="sub">由于浏览器安全机制限制外部程序直接操作内部扩展页，请按以下 3 步通过「加载已解压的扩展程序」按钮完成导入（100% 兼容夸克、Edge、Chrome）：</p>

    <section class="card">
      <div class="step">
        <div class="step-title">1. 打开扩展管理页并开启「开发者模式」</div>
        <div class="code-row">
          <span>${escapeHtml(extUrl)}${browser.id === 'quark' ? ' （或点右上角插件图标 → 我的插件）' : ''}</span>
          <button class="btn" id="copyUrlBtn">复制扩展页地址</button>
        </div>
      </div>

      <div class="step">
        <div class="step-title">2. 点击「加载已解压的扩展程序」按钮，粘贴下方路径并选择文件夹</div>
        <div class="code-row">
          <span>${escapeHtml(extDir)}</span>
          <button class="btn" id="copyPathBtn">复制插件文件夹路径</button>
        </div>
        <span style="font-size: 12.5px; color: var(--muted);">提示：点击「加载已解压的扩展程序」后，在弹出窗口顶部地址栏按 <strong>Ctrl+V + 回车</strong>，再点右下角<strong>「选择文件夹」</strong>即可（请选 <code>extension</code> 文件夹本身）。</span>
      </div>

      <div class="note">
        导入完成后，<strong>GitHub Issue Triage Agent</strong> 将永久常驻你的右上角插件中心列表，随时点开即用！
      </div>
    </section>
  </main>
  <script>
    const bindCopy = (btnId, text, label) => {
      const btn = document.getElementById(btnId);
      btn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(text);
        btn.textContent = '已复制 ✓';
        setTimeout(() => (btn.textContent = label), 1600);
      });
    };
    bindCopy('copyUrlBtn', ${JSON.stringify(extUrl)}, '复制扩展页地址');
    bindCopy('copyPathBtn', ${JSON.stringify(extDir)}, '复制插件文件夹路径');
  </script>
</body>
</html>`;

  fs.writeFileSync(guidePath, html, 'utf8');
  return guidePath;
}

function openGuideInRealBrowser(browser, guideHtmlPath) {
  const fileUrl = pathToFileURL(guideHtmlPath).href;
  const child = spawn(browser.path, [fileUrl], {
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
  return child.pid;
}

async function promptBrowserInteractively(detectedBrowsers) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('\n检测到本机已安装以下兼容浏览器：');
    detectedBrowsers.forEach((b, idx) => {
      console.log(`  [${idx + 1}] ${b.name}${b.isOsDefault ? ' (系统默认)' : ''}  —  ${b.path}`);
    });
    const customIdx = detectedBrowsers.length + 1;
    console.log(`  [${customIdx}] 仅准备本地目录并复制路径（稍后自行打开浏览器导入）`);

    const ans = (await rl.question(`\n请选择你的目标浏览器序号 [默认 1]: `)).trim();
    const num = ans ? Number(ans) : 1;

    if (num >= 1 && num <= detectedBrowsers.length) {
      return detectedBrowsers[num - 1];
    }
    if (num === customIdx) {
      return null;
    }
    return resolveChosenBrowser(ans, detectedBrowsers) || detectedBrowsers[0] || null;
  } finally {
    rl.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const jsonMode = args.includes('--json');
  const detectOnly = args.includes('--detect-browsers');
  const noLaunch = args.includes('--no-launch');
  const inPlace = args.includes('--in-place');

  const browserArg = getArgValue(args, '--browser') || process.env.TRIAGE_BROWSER;
  const customDest = getArgValue(args, '--dest');

  // 1. Verify source extension integrity first
  execFileSync(process.execPath, [path.join(SOURCE_ROOT, 'scripts', 'verify.mjs'), '--json'], {
    stdio: 'pipe'
  });

  // 2. Copy clean runtime files permanently to ~/.github-issue-triage-agent/extension
  const defaultBaseHome = path.join(os.homedir(), '.github-issue-triage-agent');
  let baseHomeDir = customDest ? path.resolve(customDest) : defaultBaseHome;
  let targetExtDir = inPlace ? SOURCE_ROOT : path.join(baseHomeDir, 'extension');

  if (!inPlace && path.resolve(SOURCE_ROOT) !== path.resolve(targetExtDir)) {
    try {
      fs.mkdirSync(targetExtDir, { recursive: true });
      for (const item of EXTENSION_ITEMS) {
        const src = path.join(SOURCE_ROOT, item);
        if (fs.existsSync(src)) {
          fs.cpSync(src, path.join(targetExtDir, item), { recursive: true, force: true });
        }
      }
    } catch {
      targetExtDir = SOURCE_ROOT;
      baseHomeDir = SOURCE_ROOT;
    }
  }

  // 3. Optional zero-click pre-seeded localConfig.json
  const presetArg = getArgValue(args, '--preset') || process.env.TRIAGE_PRESET;
  const apiKeyArg = getArgValue(args, '--api-key') || process.env.TRIAGE_API_KEY;
  const baseUrlArg = getArgValue(args, '--base-url') || process.env.TRIAGE_BASE_URL;
  const modelArg = getArgValue(args, '--model') || process.env.TRIAGE_MODEL;
  const roleArg = getArgValue(args, '--role') || process.env.TRIAGE_ROLE;
  const ghTokenArg = getArgValue(args, '--github-token') || process.env.GITHUB_TOKEN;

  let configPreSeeded = false;
  if (presetArg || apiKeyArg || baseUrlArg || modelArg || roleArg || ghTokenArg) {
    const pKey = presetArg && PRESET_MAP[presetArg] ? presetArg : 'deepseek';
    const pInfo = PRESET_MAP[pKey];
    const seed = {
      preset: baseUrlArg ? 'custom' : pKey,
      provider: pInfo.provider,
      baseUrl: baseUrlArg || pInfo.baseUrl,
      model: modelArg || pInfo.model,
      ...(apiKeyArg ? { apiKey: apiKeyArg } : {}),
      ...(roleArg ? { defaultRole: roleArg } : {}),
      ...(ghTokenArg ? { githubToken: ghTokenArg } : {})
    };
    fs.writeFileSync(path.join(targetExtDir, 'localConfig.json'), JSON.stringify(seed, null, 2), 'utf8');
    configPreSeeded = Boolean(apiKeyArg || pKey === 'ollama');
  }

  const detectedBrowsers = detectInstalledBrowsers();
  const osDefault = detectedBrowsers.find((b) => b.isOsDefault) || null;
  const clipboardCopied = copyToClipboard(targetExtDir);

  // 4. Require explicit host user browser choice!
  let chosenBrowser = null;
  if (browserArg) {
    chosenBrowser = resolveChosenBrowser(browserArg, detectedBrowsers);
    if (!chosenBrowser) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            status: 'BROWSER_NOT_FOUND',
            requestedBrowser: browserArg,
            detectedBrowsers
          },
          null,
          2
        )
      );
      process.exit(1);
    }
  } else if (!detectOnly && !noLaunch && !jsonMode && process.stdin.isTTY && detectedBrowsers.length > 0) {
    chosenBrowser = await promptBrowserInteractively(detectedBrowsers);
  }

  if (detectOnly || (!noLaunch && !chosenBrowser && jsonMode)) {
    const promptPayload = {
      ok: true,
      status: 'AWAITING_USER_BROWSER_CHOICE',
      permanentExtensionPath: targetExtDir,
      clipboardCopied,
      osDefaultBrowser: osDefault ? { id: osDefault.id, name: osDefault.name, path: osDefault.path } : null,
      detectedBrowsers,
      agentMandatoryInstruction:
        'Ask the user which browser from `detectedBrowsers` they want to import the plugin into (marking their OS default browser, and NEVER assuming Chrome!). You may also ask if they want to pre-configure an LLM API key right now. Once they reply, run: `node scripts/install.mjs --browser <chosen_id> --json`.'
    };
    console.log(JSON.stringify(promptPayload, null, 2));
    return;
  }

  let visualGuideOpened = false;
  if (!noLaunch && chosenBrowser) {
    try {
      const guidePath = writeVisualInstallGuideHtml(baseHomeDir, targetExtDir, chosenBrowser, configPreSeeded);
      openGuideInRealBrowser(chosenBrowser, guidePath);
      visualGuideOpened = true;
    } catch {
      visualGuideOpened = false;
    }
  }

  const extUrl = chosenBrowser?.extensionsUrl || 'chrome://extensions';

  const output = {
    ok: true,
    status: 'READY_FOR_USER_BUTTON_IMPORT',
    chosenBrowser: chosenBrowser
      ? {
          id: chosenBrowser.id,
          name: chosenBrowser.name,
          path: chosenBrowser.path,
          extensionsUrl: extUrl
        }
      : null,
    unpackedExtensionPath: targetExtDir,
    clipboardCopied,
    configPreSeeded,
    visualGuideOpened,
    agentActionGuide: {
      realityBoundaryNote:
        'AI agents CANNOT click privileged `<browser>://extensions` internal pages or OS native folder-picker dialogs, and custom browser UIs (such as Quark「我的插件」) often do NOT support dragging folders onto the page. Do NOT attempt `/browser` on internal extension pages and do NOT recommend folder drag-and-drop.',
      conciseUserInstructions: [
        `1. 插件已持久化部署至固定目录 \`${targetExtDir}\`（已自动复制到你的剪贴板，不受临时目录清理影响）${visualGuideOpened ? `，并在 **${chosenBrowser.name}** 打开了导入指引页` : ''}。`,
        `2. 请在 **${chosenBrowser?.name || '浏览器'}** 打开 \`${extUrl}\`（或点右上角插件图标 → 我的插件/管理扩展），开启 **「开发者模式」**。`,
        `3. 点击 **「加载已解压的扩展程序」** 按钮 → 在弹窗地址栏按 **Ctrl+V + 回车** → 点击右下角 **「选择文件夹」**（仅需首次操作这 1 次，之后永久常驻插件中心，点开即用！）。`,
        !configPreSeeded
          ? '4. 导入后会自动弹出插件配置页（支持一键选择 DeepSeek / OpenAI / Gemini / 通义千问 / 硅基流动 / 免 Key 本地 Ollama）；你也可以直接把 API Key 发在对话里由我预写入配置。'
          : '4. 模型配置已提前预注入，导入完成后零配置即可直接使用！'
      ]
    }
  };

  if (jsonMode) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    console.log(`\n=== 插件本地目录已准备就绪 ===`);
    console.log(`✓ 永久插件文件夹 (已复制到剪贴板): ${targetExtDir}`);
    console.log(`→ 请在 ${chosenBrowser?.name || '浏览器'} 打开 ${extUrl} → 开启「开发者模式」→ 点击「加载已解压的扩展程序」→ 按 Ctrl+V 回车并点击「选择文件夹」即可！`);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }));
    process.exit(1);
  });
}
