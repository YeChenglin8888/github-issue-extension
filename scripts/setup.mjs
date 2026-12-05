#!/usr/bin/env node
// scripts/setup.mjs — Alias entrypoint delegating to autonomous installer (scripts/install.mjs)
// Ensures any AI Agent calling `node scripts/setup.mjs` triggers permanent install + live browser load.

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const installScript = path.join(__dirname, 'install.mjs');

try {
  execFileSync(process.execPath, [installScript, ...process.argv.slice(2)], {
    stdio: 'inherit'
  });
} catch (err) {
  process.exit(err.status || 1);
}
