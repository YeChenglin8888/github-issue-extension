#!/usr/bin/env node
// scripts/install.mjs
// Autonomous Out-of-the-Box Browser Installer for Human Users & General AI Agents.
// - NEVER assumes Chrome! Auto-discovers all installed Chromium browsers + OS default browser,
//   and requires explicit user choice (`--browser <id|path>` or interactive TTY prompt) before launching.
// - Copies extension out of temporary scratch/clone folders into permanent ~/.github-issue-triage-agent/extension
// - Supports both CDP `Extensions.loadUnpacked` (Chrome 137-158+) AND `--load-extension` (Edge, Quark, Brave, etc.)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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

    // Ensure unique ID if two installs share a base name (e.g. Chrome + Chrome Beta)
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

    const winKnownPaths = [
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
    ];
    winKnownPaths.forEach((p) => addCandidate(p));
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

  // Sort OS default browser first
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

function writeLauncherScript(baseHomeDir, installedExtDir, chosenBrowser) {
  try {
    const installScript = path.join(installedExtDir, 'scripts', 'install.mjs');
    const browserArg = chosenBrowser?.path ? `--browser "${chosenBrowser.path}"` : '';
    if (process.platform === 'win32') {
      const cmdPath = path.join(baseHomeDir, `Launch-Issue-Agent-${chosenBrowser?.id || 'browser'}.cmd`);
      fs.writeFileSync(cmdPath, `@echo off\r\nnode "${installScript}" --in-place ${browserArg}\r\n`, 'utf8');
      return cmdPath;
    }
    const shPath = path.join(
      baseHomeDir,
      process.platform === 'darwin'
        ? `Launch-Issue-Agent-${chosenBrowser?.id || 'browser'}.command`
        : `launch-issue-agent-${chosenBrowser?.id || 'browser'}.sh`
    );
    fs.writeFileSync(shPath, `#!/usr/bin/env bash\nnode "${installScript}" --in-place ${browserArg}\n`, {
      mode: 0o755
    });
    return shPath;
  } catch {
    return null;
  }
}

async function launchAndLoadViaCDP({ browser, profileDir, extDir, demoUrl, headless = false }) {
  fs.mkdirSync(profileDir, { recursive: true });
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  try {
    fs.unlinkSync(portFile);
  } catch {
    // Ignore if absent
  }

  const browserArgs = [
    `--user-data-dir=${profileDir}`,
    '--remote-debugging-port=0',
    '--enable-unsafe-extension-debugging',
    '--no-first-run',
    '--no-default-browser-check',
    // Keep --load-extension alongside CDP so Edge / Quark / Brave / Chromium AND Chrome 137-158+ all work!
    `--load-extension=${extDir}`,
    ...(headless ? ['--headless=new'] : []),
    demoUrl
  ];

  const child = spawn(browser.path, browserArgs, {
    detached: !headless,
    stdio: 'ignore'
  });
  if (!headless) child.unref();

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

  if (!portLines || typeof globalThis.WebSocket === 'undefined') {
    return {
      launched: true,
      browserId: browser.id,
      browserName: browser.name,
      pid: child.pid,
      method: 'load_extension_flag',
      extensionId: null
    };
  }

  const wsUrl = `ws://127.0.0.1:${portLines[0]}${portLines[1]}`;
  const ws = new WebSocket(wsUrl);

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP WebSocket connect timeout')), 5000);
      ws.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
      ws.onerror = (err) => {
        clearTimeout(timer);
        reject(err);
      };
    });

    const sendCdp = (id, method, params = {}) =>
      new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ error: { message: 'CDP command timeout' } }), 6000);
        const handler = (evt) => {
          try {
            const data = JSON.parse(evt.data);
            if (data.id === id) {
              clearTimeout(timer);
              ws.removeEventListener('message', handler);
              resolve(data);
            }
          } catch {
            // Ignore
          }
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({ id, method, params }));
      });

    const loadRes = await sendCdp(1, 'Extensions.loadUnpacked', { path: extDir });
    const extensionId = loadRes?.result?.id || null;

    if (extensionId && !headless) {
      const welcomeUrl = `chrome-extension://${extensionId}/options/options.html?installed=1`;
      await sendCdp(2, 'Target.createTarget', { url: welcomeUrl });
    }

    if (headless) {
      await sendCdp(99, 'Browser.close', {});
      child.kill();
    }

    ws.close();
    return {
      launched: true,
      browserId: browser.id,
      browserName: browser.name,
      pid: child.pid,
      method: extensionId ? 'cdp_Extensions.loadUnpacked' : 'load_extension_flag',
      extensionId
    };
  } catch {
    try {
      ws.close();
    } catch {}
    if (headless) child.kill();
    return {
      launched: true,
      browserId: browser.id,
      browserName: browser.name,
      pid: child.pid,
      method: 'load_extension_flag',
      extensionId: null
    };
  }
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
  const demoUrl = getArgValue(args, '--url') || 'https://github.com/facebook/react/issues/1';
  const customDest = getArgValue(args, '--dest');

  // 1. Copy extension to permanent directory (~/.github-issue-triage-agent/extension)
  const defaultBaseHome = path.join(os.homedir(), '.github-issue-triage-agent');
  let baseHomeDir = customDest ? path.resolve(customDest) : defaultBaseHome;
  let targetExtDir = inPlace ? SOURCE_ROOT : path.join(baseHomeDir, 'extension');
  let sandboxRestrictedHomeWrite = false;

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
      sandboxRestrictedHomeWrite = true;
      targetExtDir = SOURCE_ROOT;
      baseHomeDir = path.join(SOURCE_ROOT, '.chrome-agent-profile');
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

  // 4. Copy permanent path to clipboard & discover installed browsers
  const clipboardCopied = copyToClipboard(targetExtDir);
  const detectedBrowsers = detectInstalledBrowsers();
  const osDefault = detectedBrowsers.find((b) => b.isOsDefault) || null;

  // 5. GUARDRAIL: Never pick a browser without asking the host user (except CI --headless-test)!
  let chosenBrowser = null;
  if (headlessTest) {
    chosenBrowser =
      resolveChosenBrowser(browserArg, detectedBrowsers) ||
      detectedBrowsers.find((b) => b.id === 'chrome' || b.id === 'edge') ||
      detectedBrowsers[0] ||
      null;
  } else if (browserArg) {
    chosenBrowser = resolveChosenBrowser(browserArg, detectedBrowsers);
    if (!chosenBrowser) {
      const errOut = {
        ok: false,
        status: 'BROWSER_NOT_FOUND',
        requestedBrowser: browserArg,
        detectedBrowsers,
        message: `未找到指定的浏览器 "${browserArg}"，请从 detectedBrowsers 中选择 id 或传入有效的浏览器 .exe 路径。`
      };
      console.log(JSON.stringify(errOut, null, 2));
      process.exit(1);
    }
  } else if (!detectOnly && !noLaunch && !jsonMode && process.stdin.isTTY && detectedBrowsers.length > 0) {
    chosenBrowser = await promptBrowserInteractively(detectedBrowsers);
  }

  // If no browser was explicitly chosen yet (e.g. AI Agent ran `node scripts/install.mjs --json`),
  // STOP and instruct the Agent to ask the host user which browser they want!
  if (detectOnly || (!noLaunch && !chosenBrowser)) {
    const promptPayload = {
      ok: true,
      status: 'AWAITING_USER_BROWSER_CHOICE',
      permanentExtensionPath: targetExtDir,
      clipboardCopied,
      osDefaultBrowser: osDefault ? { id: osDefault.id, name: osDefault.name, path: osDefault.path } : null,
      detectedBrowsers,
      agentMandatoryInstruction:
        'STOP AND ASK THE HOST USER WHICH BROWSER TO INSTALL INTO! NEVER assume Google Chrome on your own. Present the `detectedBrowsers` list above (clearly marking which one is their OS default browser, and allowing a custom browser executable path). Once the user replies with their preferred browser, re-run: `node scripts/install.mjs --browser <chosen_id_or_exe_path> --json`.'
    };

    if (jsonMode) {
      console.log(JSON.stringify(promptPayload, null, 2));
    } else {
      console.log('\n=== 已完成扩展持久化准备，等待选择目标浏览器 ===');
      console.log(`永久扩展目录: ${targetExtDir}${clipboardCopied ? ' (已复制到剪贴板)' : ''}`);
      detectedBrowsers.forEach((b) => {
        console.log(`  • ${b.id}: ${b.name}${b.isOsDefault ? ' [系统默认]' : ''} (${b.path})`);
      });
      console.log('\n请指定目标浏览器安装，例如：node scripts/install.mjs --browser <id>');
    }
    return;
  }

  // 6. Launch the user's explicitly chosen browser!
  const profileDir = path.join(baseHomeDir, 'profiles', chosenBrowser?.id || 'default');
  const launcherPath = chosenBrowser ? writeLauncherScript(baseHomeDir, targetExtDir, chosenBrowser) : null;

  let browserResult = {
    launched: false,
    reason: noLaunch ? 'skipped_by_flag' : 'no_browser_selected'
  };

  if (!noLaunch && chosenBrowser) {
    try {
      browserResult = await launchAndLoadViaCDP({
        browser: chosenBrowser,
        profileDir,
        extDir: targetExtDir,
        demoUrl,
        headless: headlessTest
      });
    } catch (err) {
      browserResult = {
        launched: false,
        browserId: chosenBrowser.id,
        browserName: chosenBrowser.name,
        error: err?.message || 'Browser launch blocked by sandbox'
      };
    }
  }

  const extManageUrl = chosenBrowser?.extensionsUrl || 'chrome://extensions';

  const output = {
    ok: true,
    status: browserResult.launched ? 'INSTALLED_AND_LAUNCHED' : 'PREPARED_ONLY',
    chosenBrowser: chosenBrowser
      ? { id: chosenBrowser.id, name: chosenBrowser.name, path: chosenBrowser.path, extensionsUrl: extManageUrl }
      : null,
    permanentExtensionPath: targetExtDir,
    persistentProfilePath: profileDir,
    launcherScript: launcherPath,
    clipboardCopied,
    configPreSeeded,
    sandboxRestrictedHomeWrite,
    browserInstall: browserResult,
    agentActionGuide: {
      summary: browserResult.launched
        ? `Extension is ALREADY installed and opened in the user's chosen browser (${chosenBrowser.name})!`
        : 'Browser window could not be spawned (likely due to terminal sandbox). Request unsandboxed execution with user approval!',
      nextStepsForAgent: [
        `Confirm that ${chosenBrowser?.name || 'the chosen browser'} has ALREADY opened with the extension active (permanent path: ${targetExtDir}).`,
        !configPreSeeded
          ? `Offer zero-click API key injection via \`node scripts/install.mjs --browser "${chosenBrowser?.id || ''}" --preset deepseek --api-key <KEY> --no-launch\` OR let them paste it in the already-opened Welcome tab.`
          : 'API Key / Ollama is already pre-seeded — zero setup clicks needed!',
        `BROWSER AGENT / \`/browser\` GUIDANCE: Remind the user they can invoke \`/browser\` (or enable Browser Agent / DevTools MCP mode) if they want you to collaborate directly on live GitHub Issues in the browser. If they also want to sync the extension into their existing daily ${chosenBrowser?.name || 'browser'} main profile, tell them the permanent path is ALREADY in their clipboard — open \`${extManageUrl}\` -> click "Load unpacked" -> press \`Ctrl+V\`!`
      ]
    }
  };

  if (jsonMode) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    console.log(`\n=== GitHub Issue Triage Agent — Installed into ${chosenBrowser?.name || 'Local Directory'} ===`);
    console.log(`✓ Permanent Path     : ${targetExtDir}${clipboardCopied ? ' (Copied to Clipboard!)' : ''}`);
    if (launcherPath) console.log(`✓ 1-Click Launcher   : ${launcherPath}`);
    if (browserResult.launched) {
      console.log(
        `✓ Browser Active     : ${chosenBrowser.name}${browserResult.extensionId ? ` (ID: ${browserResult.extensionId})` : ''}`
      );
      console.log('  → Opened Welcome Config Tab + Live GitHub Issue Demo Tab!');
    }
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }));
  process.exit(1);
});
