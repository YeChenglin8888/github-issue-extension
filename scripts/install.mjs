#!/usr/bin/env node
// scripts/install.mjs
// Honest, Out-of-the-Box Browser Extension Installer for Human Users & General AI Agents.
// 1) Auto-discovers all installed Chromium browsers + OS default browser (Quark, Edge, Chrome, Brave, Doubao, etc.)
// 2) NEVER picks a browser without asking the host user first!
// 3) Copies extension permanently to ~/.github-issue-triage-agent/extension & copies path to OS clipboard
// 4) Opens a minimalist interactive Extension Center (`插件中心`) onboarding guide directly inside the user's
//    REAL daily browser window so adding to their permanent `插件中心列表` takes one `Ctrl+V` + Enter!
//    (Also supports `--isolated-cdp` / `--headless-test` for automated CI/CDP testing.)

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
  'icons',
  'scripts',
  'package.json',
  'README.md',
  'AGENTS.md'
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

function classifyBrowserByExe(exePath, fallbackName = '') {
  const base = path.basename(exePath).toLowerCase();
  if (NON_CHROMIUM_EXES.has(base)) return null;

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
    name: fallbackName || path.basename(exePath, path.extname(exePath)),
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

function writeVisualInstallGuideHtml(baseHomeDir, extDir, browser) {
  const guidePath = path.join(baseHomeDir, 'install-guide.html');
  const extUrl = browser.extensionsUrl || 'chrome://extensions';

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>将 GitHub Issue Agent 添加到 ${escapeHtml(browser.name)} 插件中心</title>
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
      margin: 0; padding: 56px 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", "PingFang SC", sans-serif;
      background: var(--bg); color: var(--text); line-height: 1.6;
    }
    .wrap { max-width: 640px; margin: 0 auto; }
    .pill {
      display: inline-block; padding: 3px 10px; border-radius: 999px;
      font-size: 12px; font-weight: 600; background: var(--green-bg); color: var(--green);
      margin-bottom: 12px;
    }
    h1 { margin: 0 0 8px; font-size: 23px; letter-spacing: -0.02em; }
    .sub { margin: 0 0 24px; color: var(--muted); font-size: 14px; }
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
    <span class="pill">✓ 扩展文件已就绪 · 永久路径已复制到剪贴板</span>
    <h1>最后 1 步：添加到 ${escapeHtml(browser.name)} 插件中心</h1>
    <p class="sub">受现代浏览器安全沙箱保护，未上架应用商店的扩展需在扩展管理页确认一次文件夹，完成后将永久常驻右上角插件中心，点开即用。</p>

    <section class="card">
      <div class="step">
        <div class="step-title">1. 打开 ${escapeHtml(browser.name)} 的扩展管理页，并开启「开发者模式」</div>
        <div class="code-row">
          <span id="extUrlText">${escapeHtml(extUrl)}</span>
          <button class="btn" id="copyUrlBtn">复制扩展页地址</button>
        </div>
        <span style="font-size: 12.5px; color: var(--muted);">提示：也可直接点击浏览器右上角「插件中心 / 扩展图标」→「管理扩展程序」，打开右上角或左下角的<strong>开发者模式</strong>开关。</span>
      </div>

      <div class="step">
        <div class="step-title">2. 点击「加载已解压的扩展程序」，按 Ctrl+V 粘贴以下路径并回车</div>
        <div class="code-row">
          <span id="extPathText">${escapeHtml(extDir)}</span>
          <button class="btn" id="copyPathBtn">复制插件文件夹路径</button>
        </div>
      </div>

      <div class="note">
        添加成功瞬间，浏览器会自动弹出插件欢迎配置页，并在右上角<strong>插件中心列表</strong>中永久显示 <strong>GitHub Issue Triage Agent</strong>（建议点击图钉固定到工具栏，随时点开即用）。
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

async function runHeadlessCdpTest({ browser, profileDir, extDir }) {
  fs.mkdirSync(profileDir, { recursive: true });
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  try {
    fs.unlinkSync(portFile);
  } catch {}

  const child = spawn(
    browser.path,
    [
      `--user-data-dir=${profileDir}`,
      '--remote-debugging-port=0',
      '--enable-unsafe-extension-debugging',
      '--headless=new',
      '--no-first-run',
      'about:blank'
    ],
    { stdio: 'ignore' }
  );

  let portLines = null;
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(portFile)) {
      const lines = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
      if (lines.length >= 2 && lines[0] && lines[1]) {
        portLines = lines;
        break;
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  if (!portLines) {
    child.kill();
    throw new Error('Headless CDP DevToolsActivePort timeout');
  }

  const ws = new WebSocket(`ws://127.0.0.1:${portLines[0]}${portLines[1]}`);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });

  ws.send(JSON.stringify({ id: 1, method: 'Extensions.loadUnpacked', params: { path: extDir } }));
  const reply = await new Promise((res) => {
    ws.onmessage = (e) => res(JSON.parse(e.data));
  });
  ws.send(JSON.stringify({ id: 2, method: 'Browser.close', params: {} }));
  ws.close();
  child.kill();

  return reply?.result?.id || null;
}

async function promptBrowserInteractively(detectedBrowsers) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('\n检测到本机已安装以下兼容浏览器（绝不擅自选择浏览器）：');
    detectedBrowsers.forEach((b, idx) => {
      console.log(`  [${idx + 1}] ${b.name}${b.isOsDefault ? ' (系统默认)' : ''}  —  ${b.path}`);
    });
    const customIdx = detectedBrowsers.length + 1;
    console.log(`  [${customIdx}] 手动输入其他 Chromium 内核浏览器可执行文件路径`);

    const ans = (await rl.question(`\n请选择目标浏览器序号 [默认 1]: `)).trim();
    const num = ans ? Number(ans) : 1;

    if (num >= 1 && num <= detectedBrowsers.length) {
      return detectedBrowsers[num - 1];
    }
    if (num === customIdx) {
      const customPath = (await rl.question('请输入浏览器可执行文件完整路径: ')).trim();
      return resolveChosenBrowser(customPath, detectedBrowsers);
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
  const headlessTest = args.includes('--headless-test');
  const inPlace = args.includes('--in-place');

  const browserArg = getArgValue(args, '--browser') || process.env.TRIAGE_BROWSER;
  const customDest = getArgValue(args, '--dest');

  // 1. Copy extension permanently to ~/.github-issue-triage-agent/extension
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
      baseHomeDir = path.join(SOURCE_ROOT, '.chrome-agent-profile');
      fs.mkdirSync(baseHomeDir, { recursive: true });
    }
  }

  // 2. Verify extension integrity
  execFileSync(process.execPath, [path.join(targetExtDir, 'scripts', 'verify.mjs'), '--json'], {
    stdio: 'pipe'
  });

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

  // CI Headless CDP verification mode
  if (headlessTest) {
    const testBrowser =
      detectedBrowsers.find((b) => b.id === 'chrome' || b.id === 'edge') || detectedBrowsers[0];
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'triage-cdp-test-'));
    const extId = await runHeadlessCdpTest({ browser: testBrowser, profileDir, extDir: targetExtDir });
    console.log(JSON.stringify({ ok: Boolean(extId), headlessVerifiedExtensionId: extId }, null, 2));
    process.exit(extId ? 0 : 1);
  }

  // 4. GUARDRAIL: Require explicit host user browser choice!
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

  const clipboardCopied = copyToClipboard(targetExtDir);

  if (detectOnly || (!noLaunch && !chosenBrowser)) {
    const promptPayload = {
      ok: true,
      status: 'AWAITING_USER_BROWSER_CHOICE',
      permanentExtensionPath: targetExtDir,
      clipboardCopied,
      osDefaultBrowser: osDefault ? { id: osDefault.id, name: osDefault.name, path: osDefault.path } : null,
      detectedBrowsers,
      agentMandatoryInstruction:
        'STOP AND ASK THE HOST USER WHICH BROWSER TO INSTALL INTO! NEVER assume Google Chrome on your own. Present the `detectedBrowsers` list above (marking their OS default browser). Once the user replies, run: `node scripts/install.mjs --browser <chosen_id_or_exe_path> --json`.'
    };

    if (jsonMode) console.log(JSON.stringify(promptPayload, null, 2));
    else {
      console.log('\n=== 已完成永久目录准备，请选择目标浏览器 ===');
      detectedBrowsers.forEach((b) => {
        console.log(`  • ${b.id}: ${b.name}${b.isOsDefault ? ' [系统默认]' : ''} (${b.path})`);
      });
    }
    return;
  }

  // 5. Open visual Extension Center (`插件中心`) 1-paste guide inside the user's REAL daily browser!
  let guidePath = null;
  let browserPid = null;
  if (!noLaunch && chosenBrowser) {
    guidePath = writeVisualInstallGuideHtml(baseHomeDir, targetExtDir, chosenBrowser);
    try {
      browserPid = openGuideInRealBrowser(chosenBrowser, guidePath);
    } catch {
      browserPid = null;
    }
  }

  const output = {
    ok: true,
    status: 'READY_FOR_ONE_PASTE_IN_EXTENSION_CENTER',
    chosenBrowser: chosenBrowser
      ? {
          id: chosenBrowser.id,
          name: chosenBrowser.name,
          path: chosenBrowser.path,
          extensionsUrl: chosenBrowser.extensionsUrl
        }
      : null,
    permanentExtensionPath: targetExtDir,
    clipboardCopied,
    configPreSeeded,
    visualGuideOpenedInRealBrowser: Boolean(browserPid),
    visualGuideHtmlPath: guidePath,
    agentActionGuide: {
      importantHonestyRule:
        'NEVER falsely claim the extension is already inside the user\'s Extension Center (`插件中心`) before they complete the 1-paste folder confirmation! Modern Chromium browsers (Quark, Chrome, Edge) block external scripts from silently injecting unpublished extensions into the user\'s main profile `插件中心` for anti-malware security.',
      nextStepsForAgent: [
        `Tell the user honestly and concisely: Extension files are permanently installed at \`${targetExtDir}\` (already copied to their clipboard!), and the visual onboarding guide has just been opened right inside their real **${chosenBrowser?.name || 'browser'}** window.`,
        `Give the exact 5-second finish step to add it permanently into **${chosenBrowser?.name || 'browser'} 插件中心列表**: Open \`${chosenBrowser?.extensionsUrl || 'chrome://extensions'}\` (or click top-right 插件中心 -> 管理扩展), toggle on **开发者模式**, click **加载已解压的扩展程序**, and press **Ctrl+V + Enter**!`,
        'Let them know that the instant they press Enter, the extension permanently appears in their 插件中心列表 (click-and-use on any page, with built-in sample issues & URL jump!) and automatically opens its Ready Welcome tab.',
        'Remind them they can also send their LLM API Key right in chat for zero-click pre-configuration (`--api-key`), or use `/browser` when they want you to collaborate interactively on GitHub web pages.'
      ]
    }
  };

  if (jsonMode) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    console.log(`\n=== 已在 ${chosenBrowser?.name || '目标浏览器'} 主窗口打开插件中心入驻向导 ===`);
    console.log(`✓ 永久插件路径 (已在剪贴板): ${targetExtDir}`);
    console.log(`→ 在 ${chosenBrowser?.extensionsUrl || 'chrome://extensions'} 开启「开发者模式」→ 点击「加载已解压的扩展程序」→ 按 Ctrl+V 回车，即可永久加入插件中心列表，点开即用！`);
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }));
  process.exit(1);
});
