#!/usr/bin/env node
// scripts/pack.mjs — Zero-dependency Release ZIP bundler for end-user installation

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const STAGE_DIR = path.join(DIST_DIR, 'github-issue-extension');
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
  const dest = path.join(STAGE_DIR, item);
  fs.cpSync(src, dest, { recursive: true });
}

if (process.platform === 'win32') {
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${STAGE_DIR}' -DestinationPath '${ZIP_PATH}' -Force`
    ],
    { stdio: 'inherit' }
  );
} else {
  try {
    execFileSync('zip', ['-r', '-q', ZIP_PATH, 'github-issue-extension'], { cwd: DIST_DIR, stdio: 'inherit' });
  } catch {
    execFileSync(
      'python3',
      [
        '-c',
        `import shutil; shutil.make_archive('${path.join(DIST_DIR, 'github-issue-extension')}', 'zip', '${DIST_DIR}', 'github-issue-extension')`
      ],
      { stdio: 'inherit' }
    );
  }
}

fs.rmSync(STAGE_DIR, { recursive: true, force: true });
console.log(`Packaged release archive: ${ZIP_PATH}`);
