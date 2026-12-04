#!/usr/bin/env node
// scripts/setup.mjs — Human & General AI Agent automated setup / Chromium launcher

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const shouldLaunch = args.includes('--launch');
const urlIdx = args.indexOf('--url');
const targetUrl = urlIdx !== -1 && args[urlIdx + 1] ? args[urlIdx + 1] : 'https://github.com';

function detectChromiumBinary() {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
          path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
          path.join(process.env['LOCALAPPDATA'] || '', 'Google\\Chrome\\Application\\chrome.exe'),
          path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe')
        ]
      : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          '/Applications/Chromium.app/Contents/MacOS/Chromium'
        ]
      : ['/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/microsoft-edge'];

  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

// 1. Run self-verification first
execFileSync(process.execPath, [path.join(__dirname, 'verify.mjs'), '--json'], { stdio: 'pipe' });

// 2. Build optional config JSON from environment variables (for automated agent injection)
const seedConfig = {
  preset: process.env.TRIAGE_PRESET || 'deepseek',
  provider: process.env.TRIAGE_PROVIDER || 'openai',
  baseUrl: process.env.TRIAGE_BASE_URL || 'https://api.deepseek.com/v1',
  model: process.env.TRIAGE_MODEL || 'deepseek-chat',
  apiKey: process.env.TRIAGE_API_KEY || '',
  defaultRole: process.env.TRIAGE_ROLE || 'maintainer',
  defaultMode: process.env.TRIAGE_MODE || 'deep',
  githubToken: process.env.GITHUB_TOKEN || ''
};

const browserBin = detectChromiumBinary();
const profileDir = path.join(os.tmpdir(), 'gh-issue-triage-agent-profile');

let launchedPid = null;
if (shouldLaunch && browserBin) {
  fs.mkdirSync(profileDir, { recursive: true });
  const child = spawn(
    browserBin,
    [
      `--user-data-dir=${profileDir}`,
      `--load-extension=${ROOT}`,
      '--no-first-run',
      targetUrl
    ],
    { detached: true, stdio: 'ignore' }
  );
  child.unref();
  launchedPid = child.pid;
}

const info = {
  ok: true,
  extensionRoot: ROOT,
  browserBinary: browserBin,
  launched: Boolean(launchedPid),
  launchedPid,
  playwrightArgs: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`],
  manualInstallSteps: [
    '1. Open chrome://extensions in Chrome or Edge',
    '2. Toggle ON "Developer mode" (top-right)',
    `3. Click "Load unpacked" and select: ${ROOT}`,
    '4. Open any GitHub Issue page (or click the toolbar icon) and paste your API Key in the 30-second quick setup bar.'
  ],
  configJsonTemplate: seedConfig
};

if (jsonMode) {
  console.log(JSON.stringify(info, null, 2));
} else {
  console.log('\n=== GitHub Issue Triage Agent — Ready ===');
  console.log(`Extension Directory : ${ROOT}`);
  console.log(`Detected Browser    : ${browserBin || 'Not auto-detected (load manually via chrome://extensions)'}`);
  if (launchedPid) {
    console.log(`Launched Browser    : PID ${launchedPid} (with extension pre-loaded!)`);
  } else {
    console.log('\nQuick Load Options:');
    console.log('  • Auto-launch isolated Chrome with extension loaded : npm run launch:chrome');
    console.log('  • Build distributable .zip archive                  : npm run pack');
    console.log(`  • Manual load in main Chrome (chrome://extensions)  : Load unpacked -> ${ROOT}`);
  }
}
