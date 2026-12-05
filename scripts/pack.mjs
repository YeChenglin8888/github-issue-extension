#!/usr/bin/env node
// scripts/pack.mjs — Zero-dependency ZIP bundler (manifest.json at archive root for direct browser local import & Store upload)

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const STAGE_DIR = path.join(DIST_DIR, 'stage');
const ZIP_PATH = path.join(DIST_DIR, 'github-issue-extension.zip');

const INCLUDE_ITEMS = [
  'manifest.json',
  'background.js',
  'contentScript.js',
  'agent',
  'sidepanel',
  'utils',
  'options',
  'icons',
  'README.md'
];

fs.rmSync(DIST_DIR, { recursive: true, force: true });
fs.mkdirSync(STAGE_DIR, { recursive: true });

for (const item of INCLUDE_ITEMS) {
  const src = path.join(ROOT, item);
  if (fs.existsSync(src)) {
    fs.cpSync(src, path.join(STAGE_DIR, item), { recursive: true });
  }
}

if (process.platform === 'win32') {
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${path.join(STAGE_DIR, '*')}' -DestinationPath '${ZIP_PATH}' -Force`
    ],
    { stdio: 'inherit' }
  );
} else {
  try {
    execFileSync('zip', ['-r', '-q', ZIP_PATH, '.'], { cwd: STAGE_DIR, stdio: 'inherit' });
  } catch {
    execFileSync(
      'python3',
      [
        '-c',
        `import shutil; shutil.make_archive('${path.join(DIST_DIR, 'github-issue-extension')}', 'zip', '${STAGE_DIR}')`
      ],
      { stdio: 'inherit' }
    );
  }
}

fs.rmSync(STAGE_DIR, { recursive: true, force: true });
console.log(`Packaged local-importable ZIP archive: ${ZIP_PATH}`);
