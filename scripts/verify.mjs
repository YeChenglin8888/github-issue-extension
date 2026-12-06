#!/usr/bin/env node
// scripts/verify.mjs — Zero-dependency deterministic health & syntax verifier (Human & AI Agent friendly)

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const jsonMode = process.argv.includes('--json');

function collectJsFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'dist' || entry.name === 'node_modules' || entry.name === 'scripts') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectJsFiles(full, acc);
    else if (entry.name.endsWith('.js')) acc.push(full);
  }
  return acc;
}

async function main() {
  const report = {
    ok: true,
    extensionRoot: ROOT,
    checks: []
  };

  const record = (name, ok, detail) => {
    report.checks.push({ name, ok, detail });
    if (!ok) report.ok = false;
  };

  // 1. Validate manifest.json
  const manifestPath = path.join(ROOT, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  record('manifest_v3', manifest.manifest_version === 3, `${manifest.name} v${manifest.version}`);
  record(
    'sidepanel_direct_open',
    manifest.action?.default_popup === undefined && Boolean(manifest.side_panel?.default_path),
    manifest.side_panel?.default_path || 'missing'
  );

  // 2. Verify all referenced asset paths
  const refs = [
    manifest.background?.service_worker,
    manifest.side_panel?.default_path,
    manifest.options_page,
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action?.default_icon || {}),
    ...(manifest.content_scripts || []).flatMap((cs) => cs.js || [])
  ].filter(Boolean);

  const missingRefs = refs.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
  record('manifest_assets', missingRefs.length === 0, missingRefs.length ? `Missing: ${missingRefs.join(', ')}` : `${refs.length} paths verified`);

  // 3. Syntax check all extension JS files
  const jsFiles = collectJsFiles(ROOT);
  for (const file of jsFiles) {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
      record('js_syntax', false, `${path.relative(ROOT, file)}: ${err.message}`);
    }
  }
  if (report.checks.every((c) => c.name !== 'js_syntax')) {
    record('js_syntax', true, `${jsFiles.length} JS modules syntax-checked`);
  }

  // 4. ESM import graph & Dual-Persona prompt/compressor smoke test
  globalThis.chrome = {
    storage: {
      local: { get: async () => ({}), set: async () => {} },
      session: { get: async () => ({}), set: async () => {} },
      sync: { get: async (d) => d, set: async () => {} }
    },
    sidePanel: { setPanelBehavior: async () => {} },
    action: { onClicked: { addListener: () => {} } },
    tabs: {
      create: async () => ({}),
      onActivated: { addListener: () => {} },
      onUpdated: { addListener: () => {} }
    },
    runtime: {
      getURL: (p) => `chrome-extension://test/${p}`,
      onInstalled: { addListener: () => {} },
      onConnect: { addListener: () => {} },
      onMessage: { addListener: () => {} }
    },
    commands: { onCommand: { addListener: () => {} } }
  };

  await import(pathToFileURL(path.join(ROOT, 'background.js')).href);
  const { buildTriageAgentSystemPrompt } = await import(pathToFileURL(path.join(ROOT, 'agent/prompts.js')).href);
  const { compressIssueThread } = await import(pathToFileURL(path.join(ROOT, 'utils/compressor.js')).href);

  const maintPrompt = buildTriageAgentSystemPrompt({ language: 'zh' }, 'deep', 'maintainer');
  const contribPrompt = buildTriageAgentSystemPrompt({ language: 'zh' }, 'deep', 'contributor');
  record(
    'dual_persona_prompts',
    maintPrompt.includes('"persona": "maintainer"') && contribPrompt.includes('"persona": "contributor"'),
    'Maintainer & Contributor schemas verified'
  );

  const sampleComments = Array.from({ length: 12 }, (_, i) => ({
    author: i === 0 ? 'op' : i === 4 ? 'maintainer-user' : `u${i}`,
    role: i === 4 ? 'MAINTAINER' : '',
    body: `Body line ${i}`,
    reactions: 0
  }));
  const compressed = compressIssueThread({ comments: sampleComments, rawContent: '' }, 4000);
  record(
    'thread_compressor',
    compressed.includes('maintainer-user') && compressed.includes('Body line 11'),
    'OP + Maintainer + Tail retention verified'
  );

  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\n[GitHub Issue Triage Agent] Verification: ${report.ok ? 'PASSED' : 'FAILED'}`);
    for (const c of report.checks) {
      console.log(`  ${c.ok ? '✓' : '✗'} ${c.name}: ${c.detail}`);
    }
  }

  process.exit(report.ok ? 0 : 1);
}

main().catch((err) => {
  if (jsonMode) console.log(JSON.stringify({ ok: false, error: err.message }));
  else console.error('Verification failed:', err);
  process.exit(1);
});
