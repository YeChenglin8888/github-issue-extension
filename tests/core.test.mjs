// tests/core.test.mjs — Zero-dependency unit tests using Node's built-in node:test runner

import test from 'node:test';
import assert from 'node:assert/strict';

import { extractJsonObject } from '../agent/llmClient.js';
import { buildTriageAgentSystemPrompt, buildBatchListSystemPrompt } from '../agent/prompts.js';
import { formatToolArgsSummary } from '../agent/tools.js';
import { compressIssueThread } from '../utils/compressor.js';
import {
  parseGithubUrlContext,
  expandContributorDirectionQuery,
  rankRepoPathsByQuery,
  searchRepoFiles
} from '../utils/github.js';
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

test('parseGithubUrlContext distinguishes exact Issue pages, Repo pages, and non-repo routes', () => {
  const detail = parseGithubUrlContext('https://github.com/YeChenglin8888/github-issue-extension/issues/2#issuecomment-1');
  assert.equal(detail?.kind, 'issue_detail');
  assert.equal(detail?.owner, 'YeChenglin8888');
  assert.equal(detail?.repo, 'github-issue-extension');
  assert.equal(detail?.number, 2);

  const repoList = parseGithubUrlContext('https://github.com/vitejs/vite/issues?q=is%3Aopen');
  assert.equal(repoList?.kind, 'repo_context');
  assert.equal(repoList?.owner, 'vitejs');
  assert.equal(repoList?.repo, 'vite');
  assert.equal(repoList?.subpage, 'issues');

  assert.equal(parseGithubUrlContext('https://github.com/settings/profile'), null);
  assert.equal(parseGithubUrlContext('https://example.com/foo/bar/issues/1'), null);
});

test('expandContributorDirectionQuery maps natural Chinese directions to high-recall English clauses', () => {
  const extDir = expandContributorDirectionQuery('我想做浏览器插件方向的可以做的PR');
  assert.ok(extDir.matchedLabels.includes('浏览器扩展'));
  assert.ok(extDir.queryFragment.includes('manifest v3'));

  const agentDir = expandContributorDirectionQuery('AI Agent 大模型');
  assert.ok(agentDir.matchedLabels.includes('AI Agent / LLM'));
  assert.ok(agentDir.queryFragment.includes('mcp'));

  const specificLib = expandContributorDirectionQuery('anthropic claude messages');
  assert.ok(specificLib.queryFragment.includes('anthropic'));
});

test('rankRepoPathsByQuery scores exact filename hits above partial directory matches', () => {
  const paths = [
    'docs/cache-notes.md',
    'utils/cache.js',
    'sidepanel/sidepanel.js',
    'agent/llmClient.js'
  ];
  const ranked = rankRepoPathsByQuery(paths, 'cache.js');
  assert.equal(ranked[0]?.path, 'utils/cache.js');
  assert.ok(ranked.some((r) => r.path === 'docs/cache-notes.md'));
});

test('rankRepoPathsByQuery covers directory-fragment hits, case-insensitivity, and no-match cases', () => {
  const paths = [
    'README.md',
    'docs/pull-request-template.md',
    'utils/github.js',
    'docs/github-workflow.md',
    'sidepanel/sidepanel.css'
  ];

  // Directory-fragment hit: the query names a directory, not a filename.
  const dirRanked = rankRepoPathsByQuery(paths, 'sidepanel');
  assert.equal(dirRanked.length, 1);
  assert.equal(dirRanked[0]?.path, 'sidepanel/sidepanel.css');
  assert.ok(dirRanked[0]?.score > 0);

  // A same-name file inside the queried directory outranks one elsewhere.
  const dirAndFile = rankRepoPathsByQuery(paths, 'utils github');
  assert.equal(dirAndFile[0]?.path, 'utils/github.js');
  assert.ok(dirAndFile.some((r) => r.path === 'docs/github-workflow.md'));
  assert.ok(dirAndFile[0]?.score > dirAndFile.find((r) => r.path === 'docs/github-workflow.md')?.score);

  // Case-insensitive: an upper-cased query and an upper-cased path still hit.
  assert.deepEqual(rankRepoPathsByQuery(paths, 'GITHUB.JS'), rankRepoPathsByQuery(paths, 'github.js'));
  const mixedCase = rankRepoPathsByQuery(['Docs/Usage.md', 'utils/other.js'], 'USAGE');
  assert.equal(mixedCase.length, 1);
  assert.equal(mixedCase[0]?.path, 'Docs/Usage.md');

  // No-match: unknown tokens, blank queries, and non-array inputs return [].
  assert.deepEqual(rankRepoPathsByQuery(paths, 'zzzqqx'), []);
  assert.deepEqual(rankRepoPathsByQuery(paths, '   '), []);
  assert.deepEqual(rankRepoPathsByQuery(paths, ''), []);
  assert.deepEqual(rankRepoPathsByQuery('utils/github.js', 'github'), []);
});

test('searchRepoFiles falls back to token-free git_tree_path_match ranking when no PAT is configured', async () => {
  const originalFetch = globalThis.fetch;
  const seenAuthHeaders = [];
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    const auth = options?.headers?.Authorization;
    seenAuthHeaders.push(auth ?? null);
    if (target === 'https://api.github.com/repos/unit-test-owner/unit-test-repo') {
      return { ok: true, json: async () => ({ default_branch: 'develop' }) };
    }
    if (target.includes('/git/trees/develop')) {
      return {
        ok: true,
        json: async () => ({
          tree: [
            { type: 'tree', path: 'docs' },
            { type: 'blob', path: 'docs/cache-notes.md' },
            { type: 'blob', path: 'utils/cache.js' }
          ]
        })
      };
    }
    return { ok: false, json: async () => ({}) };
  };

  try {
    const result = await searchRepoFiles('unit-test-owner', 'unit-test-repo', 'cache.js', '');
    assert.equal(result.strategy, 'git_tree_path_match');
    assert.ok(Array.isArray(result.matches));
    assert.equal(result.matches[0]?.path, 'utils/cache.js');
    assert.ok(result.matches[0]?.url?.endsWith('/blob/develop/utils/cache.js'));
    assert.ok(result.matches.some((m) => m.path === 'docs/cache-notes.md'));
    assert.ok(seenAuthHeaders.every((h) => h === null), 'token-free lookups must not send an Authorization header');
  } finally {
    globalThis.fetch = originalFetch;
  }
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
