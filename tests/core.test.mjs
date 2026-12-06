// tests/core.test.mjs — Zero-dependency unit tests using Node's built-in node:test runner

import test from 'node:test';
import assert from 'node:assert/strict';

import { extractJsonObject } from '../agent/llmClient.js';
import { buildTriageAgentSystemPrompt, buildBatchListSystemPrompt } from '../agent/prompts.js';
import { formatToolArgsSummary } from '../agent/tools.js';
import { compressIssueThread } from '../utils/compressor.js';
import { classifyBrowserByExe } from '../scripts/install.mjs';

test('extractJsonObject parses plain, fenced, and noisy-wrapped JSON', () => {
  assert.deepEqual(extractJsonObject('{"score": 90}'), { score: 90 });
  assert.deepEqual(
    extractJsonObject('Here is the report:\n```json\n{"persona": "maintainer", "ok": true}\n```'),
    { persona: 'maintainer', ok: true }
  );
  assert.deepEqual(
    extractJsonObject('Prefix text {"a": 1, "b": [2, 3]} trailing note'),
    { a: 1, b: [2, 3] }
  );
  assert.throws(() => extractJsonObject('not json at all'));
});

test('compressIssueThread retains OP, Maintainer, stack-trace, and tail comments on long threads', () => {
  const comments = Array.from({ length: 18 }, (_, i) => ({
    author: i === 0 ? 'reporter' : i === 6 ? 'repo-maintainer' : `user_${i}`,
    role: i === 6 ? 'MAINTAINER' : '',
    body:
      i === 4
        ? 'TypeError: Cannot read properties of undefined\n    at parseConfig (src/config.ts:42:9)'
        : `Discussion comment number ${i}`,
    reactions: i === 9 ? 5 : 0
  }));

  const out = compressIssueThread({ comments, rawContent: '' }, 8000);
  assert.ok(out.includes('@reporter'), 'OP body should be retained');
  assert.ok(out.includes('@repo-maintainer'), 'Maintainer comment should be prioritized');
  assert.ok(out.includes('src/config.ts:42:9'), 'Stack trace comment should be prioritized');
  assert.ok(out.includes('Discussion comment number 17'), 'Most recent tail comments must be preserved');
  assert.ok(out.includes('omitted'), 'Omitted low-signal middle comments should be noted');
});

test('Dual-persona prompt builders separate Maintainer vs Contributor schemas & inject custom rules', () => {
  const maintPrompt = buildTriageAgentSystemPrompt(
    { language: 'zh', customRules: 'Always tag security issues P0' },
    'deep',
    'maintainer'
  );
  assert.ok(maintPrompt.includes('"persona": "maintainer"'));
  assert.ok(maintPrompt.includes('Always tag security issues P0'));
  assert.ok(maintPrompt.includes('"completeness"'));

  const contribPrompt = buildTriageAgentSystemPrompt({ language: 'zh' }, 'deep', 'contributor');
  assert.ok(contribPrompt.includes('"persona": "contributor"'));
  assert.ok(contribPrompt.includes('"contribution_fit"'));
  assert.ok(contribPrompt.includes('"implementation_plan"'));

  const listContrib = buildBatchListSystemPrompt({ language: 'zh' }, [], 'contributor');
  assert.ok(listContrib.includes('Contribution Opportunity Radar'));
});

test('classifyBrowserByExe maps Chromium browsers accurately and rejects non-Chromium', () => {
  assert.equal(classifyBrowserByExe('C:\\Program Files\\Quark\\quark.exe')?.id, 'quark');
  assert.equal(classifyBrowserByExe('C:\\Program Files\\Quark\\quark.exe')?.extensionsUrl, 'quark://extensions');
  assert.equal(classifyBrowserByExe('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe')?.id, 'edge');
  assert.equal(classifyBrowserByExe('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')?.id, 'chrome');
  assert.equal(classifyBrowserByExe('C:\\Program Files\\Mozilla Firefox\\firefox.exe'), null);
});

test('formatToolArgsSummary formats tool trace arguments cleanly', () => {
  assert.equal(formatToolArgsSummary('read_repo_file', { path: 'src/index.js', start_line: 10, end_line: 50 }), 'src/index.js (L10-L50)');
  assert.equal(formatToolArgsSummary('get_issue_or_pr_detail', { target_number: 88 }), '#88');
});
