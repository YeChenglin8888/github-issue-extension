// sidepanel/sidepanel.js

import { PROVIDER_PRESETS } from '../agent/llmClient.js';
import { parseGithubUrlContext } from '../utils/github.js';

const ROLE_PROMPTS = {
  maintainer: [
    ['定位关联源码', '帮我定位这个问题涉及的仓库源码文件与具体行号，分析根因。'],
    ['排查回归提交', '查一下相关文件最近的 Git Commit，判断是否为近期提交引入的回归 Bug？'],
    ['核验重复单据', '检索并点进核验本仓库是否有同根因的历史重复 Issue 或关联 PR。'],
    ['起草维护者回复', '结合已核实的线索，起草一段得体、专业的维护者回复（匹配原帖语种）。']
  ],
  contributor: [
    ['排查撞车风险', '帮我查一下这个 Issue 是否已有进行中的关联 PR 或已被人认领？我现在值得投入做吗？'],
    ['生成修改蓝图', '帮我找出解决该问题具体要改哪几个文件、哪几行代码，并给出分步修改思路。'],
    ['查询测试与规范', '读取仓库的 CONTRIBUTING.md 和 package.json，告诉我本地怎么跑测试及提 PR 注意事项。'],
    ['起草专业认领评论', '帮我起草一段展示出我已初步定位代码根因的高质量认领评论（避免泛泛的 Can I work on this）。']
  ]
};

// DOM References
const statusDot = document.getElementById('statusDot');
const repoBadge = document.getElementById('repoBadge');
const roleMaintBtn = document.getElementById('roleMaintBtn');
const roleContribBtn = document.getElementById('roleContribBtn');
const triageBtn = document.getElementById('triageBtn');
const settingsBtn = document.getElementById('settingsBtn');

const quickSetupCard = document.getElementById('quickSetupCard');
const quickSetupForm = document.getElementById('quickSetupForm');
const quickPreset = document.getElementById('quickPreset');
const quickKey = document.getElementById('quickKey');

const contextCard = document.getElementById('contextCard');
const autoDetectBadge = document.getElementById('autoDetectBadge');
const openDiscoveryBtn = document.getElementById('openDiscoveryBtn');
const toggleManualSwitchBtn = document.getElementById('toggleManualSwitchBtn');
const inlineSwitchBox = document.getElementById('inlineSwitchBox');
const inlineSwitchForm = document.getElementById('inlineSwitchForm');
const inlineJumpInput = document.getElementById('inlineJumpInput');
const issueTitleEl = document.getElementById('issueTitle');
const verdictRow = document.getElementById('verdictRow');

const chatStream = document.getElementById('chatStream');
const contributorDiscoveryView = document.getElementById('contributorDiscoveryView');
const backToCurrentIssueBtn = document.getElementById('backToCurrentIssueBtn');
const discoveryForm = document.getElementById('discoveryForm');
const directionInput = document.getElementById('directionInput');
const discoverySearchBtn = document.getElementById('discoverySearchBtn');
const langSelect = document.getElementById('langSelect');
const diffSelect = document.getElementById('diffSelect');
const repoScopeInput = document.getElementById('repoScopeInput');
const useCurrentRepoBtn = document.getElementById('useCurrentRepoBtn');
const discoveryStatus = document.getElementById('discoveryStatus');
const discoveryResults = document.getElementById('discoveryResults');
const contribOpenTabsBox = document.getElementById('contribOpenTabsBox');
const contribJumpForm = document.getElementById('contribJumpForm');
const contribJumpInput = document.getElementById('contribJumpInput');

const maintainerFallbackView = document.getElementById('maintainerFallbackView');
const fallbackDesc = document.getElementById('fallbackDesc');
const maintOpenTabsBox = document.getElementById('maintOpenTabsBox');
const detectedRepoBox = document.getElementById('detectedRepoBox');
const detectedRepoLabel = document.getElementById('detectedRepoLabel');
const loadRepoIssuesBtn = document.getElementById('loadRepoIssuesBtn');
const detectedRepoIssues = document.getElementById('detectedRepoIssues');
const issueJumpForm = document.getElementById('issueJumpForm');
const issueJumpInput = document.getElementById('issueJumpInput');

const promptChips = document.getElementById('promptChips');
const composerFooter = document.getElementById('composerFooter');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const composerHint = document.getElementById('composerHint');

// State
let targetGithubTabId = null;
let currentIssuePayload = null;
let currentDetectedRepo = null;
let activeRole = 'maintainer';
let activePort = null;
let isBusy = false;
let isExploringPRs = false;
let hasLoadedInitialDiscovery = false;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}

async function sendRuntimeMessage(message) {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch {
    return null;
  }
}

async function sendTabMessageSafe(tabId, message) {
  if (!tabId) return null;
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    return null;
  }
}

function formatHandoffMarkdown(issuePayload, session) {
  const report = session?.report || {};
  const issueUrl = `https://github.com/${issuePayload.owner}/${issuePayload.repo}/issues/${issuePayload.number}`;

  if ((report.persona || activeRole) === 'contributor') {
    const fit = report.contribution_fit || {};
    const plan = report.implementation_plan || {};
    const files = (plan.target_files || [])
      .map((f) => `- \`${f.path}\`${f.lines ? ` (${f.lines})` : ''}${f.note ? `: ${f.note}` : ''}`)
      .join('\n');
    const tests = (plan.verification_steps || []).map((s) => `- ${s}`).join('\n');
    const rules = (plan.repo_conventions || []).map((c) => `- ${c}`).join('\n');

    return [
      `请帮我修复/实现开源仓库 ${issuePayload.owner}/${issuePayload.repo} 的 Issue #${issuePayload.number}: ${issuePayload.title}`,
      `Issue 链接: ${issueUrl}`,
      ``,
      `## 问题摘要`,
      report.summary || '',
      ``,
      `## 难度与改动评估`,
      `- 结论: ${fit.verdict_label || fit.verdict || ''} (${fit.difficulty || ''})`,
      fit.estimated_scope ? `- 预计改动范围: ${fit.estimated_scope}` : '',
      ``,
      `## 修改方案与目标源码落点`,
      plan.fix_strategy || '',
      files || '- (请检索相关模块)',
      ``,
      tests ? `## 本地验证与测试步骤\n${tests}\n` : '',
      rules ? `## 仓库 PR 规范\n${rules}` : ''
    ]
      .filter(Boolean)
      .join('\n');
  }

  const triage = report.triage || {};
  const insights = report.code_insights || {};
  const files = (insights.suspected_files || [])
    .map((f) => `- \`${f.path}\`${f.lines ? ` (${f.lines})` : ''}${f.note ? `: ${f.note}` : ''}`)
    .join('\n');

  return [
    `# Issue 分诊简报 — ${issuePayload.owner}/${issuePayload.repo}#${issuePayload.number}`,
    `- **标题**: ${issuePayload.title}`,
    `- **链接**: ${issueUrl}`,
    `- **优先级与建议动作**: ${triage.priority || 'P2'} · ${triage.action_label || triage.recommended_action || ''}`,
    (triage.suggested_labels || []).length ? `- **推荐标签**: ${triage.suggested_labels.join(', ')}` : '',
    ``,
    `## 核心摘要`,
    report.summary || '',
    ``,
    `## 根因定位与可疑文件`,
    insights.root_cause_hypothesis || '',
    insights.suspected_regression ? `- **疑似回归线索**: ${insights.suspected_regression}` : '',
    files
  ]
    .filter(Boolean)
    .join('\n');
}

function renderPromptChips() {
  promptChips.replaceChildren();
  const list = ROLE_PROMPTS[activeRole] || ROLE_PROMPTS.maintainer;
  for (const [label, prompt] of list) {
    const btn = el('button', 'chip', label);
    btn.type = 'button';
    btn.dataset.prompt = prompt;
    promptChips.appendChild(btn);
  }
  chatInput.placeholder =
    activeRole === 'contributor'
      ? '作为贡献者追问，如：我改完后该怎么补单元测试？'
      : '作为维护者追问，如：查一下相关文件最近的变更记录...';
}

function setRoleState(role, persistAndReload = false) {
  activeRole = role === 'contributor' ? 'contributor' : 'maintainer';
  roleMaintBtn.classList.toggle('active', activeRole === 'maintainer');
  roleContribBtn.classList.toggle('active', activeRole === 'contributor');
  if (activeRole === 'maintainer') {
    isExploringPRs = false;
  }
  renderPromptChips();

  if (persistAndReload) {
    sendRuntimeMessage({
      action: 'saveQuickSetup',
      payload: { defaultRole: activeRole }
    });
    syncWithActiveTab(false);
  }
}

function setBusyState(busy, hintText = '') {
  isBusy = busy;
  const onIssueView = Boolean(currentIssuePayload) && !isExploringPRs;
  statusDot.className = busy ? 'dot live' : onIssueView ? 'dot ready' : 'dot';
  sendBtn.textContent = busy ? '停止' : '发送';
  sendBtn.disabled = !busy && (!onIssueView || !chatInput.value.trim());
  triageBtn.disabled = busy || !onIssueView;
  composerHint.textContent = hintText || 'Enter 发送 · Shift+Enter 换行';
}

async function insertDraftIntoActiveTab(text, triggerBtn) {
  const originalLabel = triggerBtn.textContent;
  const res = await sendTabMessageSafe(targetGithubTabId, { action: 'insertCommentDraft', text });
  if (!res?.ok) {
    await navigator.clipboard.writeText(text);
    triggerBtn.textContent = '已复制(切回Issue页可粘贴)';
  } else {
    triggerBtn.textContent = '已填入评论框';
  }
  setTimeout(() => {
    triggerBtn.textContent = originalLabel;
  }, 1600);
}

function renderSafeMarkdown(text) {
  const root = el('div', 'md-body');
  const raw = (text || '').trim();
  if (!raw) return root;

  const segments = raw.split(/(```[\s\S]*?```)/g);
  for (const seg of segments) {
    if (!seg.trim()) continue;

    if (seg.startsWith('```') && seg.endsWith('```')) {
      const firstNewline = seg.indexOf('\n');
      const lang = firstNewline > 3 ? seg.slice(3, firstNewline).trim() : 'markdown';
      const body = firstNewline > -1 ? seg.slice(firstNewline + 1, -3).trim() : seg.slice(3, -3).trim();

      const card = el('div', 'code-card');
      const head = el('div', 'code-head');
      head.appendChild(el('span', 'mono', lang || 'snippet'));

      const acts = el('div', 'code-actions');
      const copyBtn = el('button', 'micro-btn', '复制');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(body);
        copyBtn.textContent = '已复制';
        setTimeout(() => (copyBtn.textContent = '复制'), 1400);
      });

      const insertBtn = el('button', 'micro-btn', '填入评论框');
      insertBtn.type = 'button';
      insertBtn.addEventListener('click', () => insertDraftIntoActiveTab(body, insertBtn));

      acts.append(copyBtn, insertBtn);
      head.appendChild(acts);
      card.append(head, el('pre', 'code-pre', body));
      root.appendChild(card);
      continue;
    }

    const lines = seg.trim().split(/\r?\n/);
    let listEl = null;
    let quoteLines = [];

    const flushQuote = () => {
      if (quoteLines.length === 0) return;
      const qBody = quoteLines.join('\n');
      quoteLines = [];
      const card = el('div', 'code-card');
      const head = el('div', 'code-head');
      head.appendChild(el('span', '', '评论草稿'));
      const acts = el('div', 'code-actions');
      const insBtn = el('button', 'micro-btn', '填入评论框');
      insBtn.type = 'button';
      insBtn.addEventListener('click', () => insertDraftIntoActiveTab(qBody, insBtn));
      acts.appendChild(insBtn);
      head.appendChild(acts);
      card.append(head, el('pre', 'code-pre', qBody));
      root.appendChild(card);
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        flushQuote();
        listEl = null;
        continue;
      }
      if (trimmed.startsWith('>')) {
        listEl = null;
        quoteLines.push(trimmed.replace(/^>\s?/, ''));
        continue;
      }
      flushQuote();

      if (/^[-*]\s+/.test(trimmed)) {
        if (!listEl) {
          listEl = el('ul');
          root.appendChild(listEl);
        }
        listEl.appendChild(el('li', '', trimmed.replace(/^[-*]\s+/, '')));
      } else {
        listEl = null;
        root.appendChild(el('p', '', trimmed));
      }
    }
    flushQuote();
  }

  return root;
}

function renderTraceStack(traceItems = []) {
  const tools = traceItems.filter((t) => t.kind === 'tool');
  if (tools.length === 0) return null;

  const box = el('div', 'trace-stack');
  for (const t of tools) {
    const row = el('div', 'trace-item');
    row.append(
      el('span', '', `${t.pending ? '⋯' : t.ok ? '✓' : '!'} ${t.label || t.name} ${t.argsSummary || ''}`),
      el('span', 'mono', t.pending ? '执行中' : t.summary || '')
    );
    box.appendChild(row);
  }
  return box;
}

function appendUserBubble(text) {
  chatStream.appendChild(el('div', 'msg-user', text));
  chatStream.scrollTop = chatStream.scrollHeight;
}

function appendAgentTurn(answerText, trace = []) {
  const wrap = el('div', 'msg-agent');
  const traceNode = renderTraceStack(trace);
  if (traceNode) wrap.appendChild(traceNode);
  wrap.appendChild(renderSafeMarkdown(answerText));
  chatStream.appendChild(wrap);
  chatStream.scrollTop = chatStream.scrollHeight;
}

function renderVerdictHeader(session) {
  verdictRow.replaceChildren();
  const report = session?.report;
  if (!report) {
    verdictRow.appendChild(
      el(
        'span',
        '',
        activeRole === 'contributor'
          ? '已锁定当前 Issue · 可运行撞车检查与源码改点定位'
          : '已锁定当前 Issue · 可运行完整度体检、查重与根因定位'
      )
    );
    return;
  }

  if (report.persona === 'contributor' || activeRole === 'contributor') {
    const fit = report.contribution_fit || {};
    const tone =
      fit.verdict === 'ready_to_claim'
        ? 'badge badge-green'
        : fit.verdict === 'collision_risk' || fit.verdict === 'blocked'
        ? 'badge badge-red'
        : 'badge badge-amber';
    verdictRow.appendChild(
      el('span', tone, `${fit.difficulty || 'medium'} · ${fit.verdict_label || '已评估'}`)
    );
    if (fit.estimated_scope) {
      verdictRow.appendChild(el('span', 'badge', fit.estimated_scope));
    }
  } else {
    const triage = report.triage || {};
    const prio = triage.priority || 'P2';
    verdictRow.appendChild(
      el(
        'span',
        prio === 'P0' || prio === 'P1' ? 'badge badge-red' : 'badge badge-green',
        `${prio} · ${triage.action_label || triage.recommended_action || '已分诊'}`
      )
    );
    if (typeof report.completeness?.score === 'number') {
      verdictRow.appendChild(el('span', 'badge', `完整度 ${report.completeness.score}/100`));
    }
    (triage.suggested_labels || []).slice(0, 3).forEach((lbl) => {
      verdictRow.appendChild(el('span', 'badge', lbl));
    });
  }
}

function buildStructuredReportCard(session) {
  const report = session?.report;
  if (!report || !currentIssuePayload) return null;

  const card = el('article', 'report-card');
  const traceNode = renderTraceStack(session.trace || []);
  if (traceNode) card.appendChild(traceNode);

  if (report.summary) {
    card.appendChild(el('div', '', report.summary));
  }

  const isContrib = (report.persona || activeRole) === 'contributor';

  if (isContrib) {
    const fit = report.contribution_fit || {};
    const plan = report.implementation_plan || {};

    if (fit.collision_status || fit.reason) {
      const sec = el('div', 'report-section');
      sec.appendChild(el('div', 'report-sec-title', '防撞车与认领建议'));
      if (fit.collision_status) sec.appendChild(el('div', '', fit.collision_status));
      if (fit.reason) sec.appendChild(el('div', 'hint', fit.reason));
      card.appendChild(sec);
    }

    if (plan.fix_strategy || (plan.target_files || []).length > 0) {
      const sec = el('div', 'report-section');
      sec.appendChild(el('div', 'report-sec-title', '修改蓝图与源码落点'));
      if (plan.fix_strategy) sec.appendChild(el('div', '', plan.fix_strategy));

      if (Array.isArray(plan.target_files) && plan.target_files.length > 0) {
        const fl = el('div', 'file-list');
        for (const f of plan.target_files.slice(0, 5)) {
          const row = el('div', 'file-row');
          const link = el('a', 'file-link', `${f.path}${f.lines ? ` (${f.lines})` : ''}`);
          link.href = f.permalink || `https://github.com/${currentIssuePayload.owner}/${currentIssuePayload.repo}/blob/main/${f.path}`;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          row.appendChild(link);
          if (f.note) row.appendChild(el('div', 'hint', f.note));
          fl.appendChild(row);
        }
        sec.appendChild(fl);
      }
      card.appendChild(sec);
    }

    const steps = [...(plan.verification_steps || []), ...(plan.repo_conventions || [])];
    if (steps.length > 0) {
      const sec = el('div', 'report-section');
      sec.appendChild(el('div', 'report-sec-title', '本地测试与 PR 规范'));
      const ul = el('ul');
      ul.style.margin = '0';
      ul.style.paddingLeft = '17px';
      steps.slice(0, 5).forEach((s) => ul.appendChild(el('li', '', s)));
      sec.appendChild(ul);
      card.appendChild(sec);
    }
  } else {
    const comp = report.completeness || {};
    const insights = report.code_insights || {};

    if (Array.isArray(comp.missing) && comp.missing.length > 0) {
      const sec = el('div', 'report-section');
      sec.appendChild(el('div', 'report-sec-title', '缺失的关键报障信息'));
      sec.appendChild(el('div', '', comp.missing.join('；')));
      card.appendChild(sec);
    }

    if (insights.root_cause_hypothesis || (insights.suspected_files || []).length > 0) {
      const sec = el('div', 'report-section');
      sec.appendChild(el('div', 'report-sec-title', '根因定位与关联文件'));
      if (insights.root_cause_hypothesis) sec.appendChild(el('div', '', insights.root_cause_hypothesis));
      if (insights.suspected_regression) {
        sec.appendChild(el('div', 'badge badge-red', `疑似回归: ${insights.suspected_regression}`));
      }
      if (Array.isArray(insights.suspected_files) && insights.suspected_files.length > 0) {
        const fl = el('div', 'file-list');
        for (const f of insights.suspected_files.slice(0, 4)) {
          const row = el('div', 'file-row');
          const link = el('a', 'file-link', `${f.path}${f.lines ? ` (${f.lines})` : ''}`);
          link.href = f.permalink || `https://github.com/${currentIssuePayload.owner}/${currentIssuePayload.repo}/blob/main/${f.path}`;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          row.appendChild(link);
          if (f.note) row.appendChild(el('div', 'hint', f.note));
          fl.appendChild(row);
        }
        sec.appendChild(fl);
      }
      card.appendChild(sec);
    }

    if (Array.isArray(report.verified_similar) && report.verified_similar.length > 0) {
      const sec = el('div', 'report-section');
      sec.appendChild(el('div', 'report-sec-title', '已核验关联 / 重复单据'));
      const fl = el('div', 'file-list');
      for (const sim of report.verified_similar.slice(0, 3)) {
        const row = el('div', 'file-row');
        const link = el('a', 'file-link', `#${sim.number} ${sim.title || ''}`);
        link.href = sim.url || `https://github.com/${currentIssuePayload.owner}/${currentIssuePayload.repo}/issues/${sim.number}`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        row.appendChild(link);
        if (sim.note) row.appendChild(el('div', 'hint', `${sim.relation || 'related'} · ${sim.note}`));
        fl.appendChild(row);
      }
      sec.appendChild(fl);
    }
  }

  const actionBar = el('div', 'action-bar');
  const copyPromptBtn = el(
    'button',
    'primary-btn',
    isContrib ? '复制给 AI 编程助手修复' : '复制 Markdown 分诊简报'
  );
  copyPromptBtn.type = 'button';
  copyPromptBtn.addEventListener('click', async () => {
    const md = formatHandoffMarkdown(currentIssuePayload, session);
    await navigator.clipboard.writeText(md);
    const prev = copyPromptBtn.textContent;
    copyPromptBtn.textContent = '已复制到剪贴板';
    setTimeout(() => (copyPromptBtn.textContent = prev), 1500);
  });
  actionBar.appendChild(copyPromptBtn);

  const firstDraft = report.reply_drafts?.[0];
  if (firstDraft?.body) {
    const draftBtn = el(
      'button',
      'ghost-btn',
      isContrib ? '填入专业认领评论' : `填入回复: ${firstDraft.scenario || '草稿'}`
    );
    draftBtn.type = 'button';
    draftBtn.addEventListener('click', () => insertDraftIntoActiveTab(firstDraft.body, draftBtn));
    actionBar.appendChild(draftBtn);
  }

  card.appendChild(actionBar);
  return card;
}

/**
 * Multi-tier GitHub Tab Resolver:
 * 1) Active tab in lastFocusedWindow / currentWindow (Side Panel normal case)
 * 2) URL query ?sourceTabId / ?sourceUrl (Standalone tab fallback in Quark / custom shells)
 * 3) Most recent GitHub tab stored in chrome.storage.session by background.js
 * 4) Adjacent / open GitHub tabs in current window
 */
async function resolveBrowserGithubContext() {
  let ownExtensionTabId = null;
  const openIssueTabs = [];

  const allWindowTabs = await chrome.tabs.query({ currentWindow: true }).catch(() => []);
  for (const t of allWindowTabs) {
    const ctx = parseGithubUrlContext(t.url || t.pendingUrl || '');
    if (ctx?.kind === 'issue_detail') {
      openIssueTabs.push({ tab: t, ctx });
    }
  }

  // Tier 1: Direct active tab in focused window
  const [focusedTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
  const [curWinTab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  const primaryActive = focusedTab || curWinTab || null;

  if (primaryActive?.url) {
    const isExtensionPage = primaryActive.url.startsWith(chrome.runtime.getURL(''));
    if (!isExtensionPage) {
      const directCtx = parseGithubUrlContext(primaryActive.url || primaryActive.pendingUrl || '');
      return {
        targetTab: directCtx ? primaryActive : null,
        context: directCtx,
        detectionSource: 'current_tab',
        openIssueTabs
      };
    }
    ownExtensionTabId = primaryActive.id;
  }

  // Tier 2: Standalone workspace tab mode (e.g. Quark) — inspect query params passed on icon click
  const searchParams = new URLSearchParams(window.location.search);
  const sourceTabId = Number(searchParams.get('sourceTabId'));
  const sourceUrl = searchParams.get('sourceUrl') || '';

  if (sourceTabId && sourceTabId !== ownExtensionTabId) {
    const srcTab = await chrome.tabs.get(sourceTabId).catch(() => null);
    const srcCtx = parseGithubUrlContext(srcTab?.url || sourceUrl);
    if (srcCtx) {
      return {
        targetTab: srcTab,
        context: srcCtx,
        detectionSource: 'source_tab',
        openIssueTabs
      };
    }
  }

  if (sourceUrl) {
    const urlCtx = parseGithubUrlContext(sourceUrl);
    if (urlCtx) {
      return {
        targetTab: null,
        context: urlCtx,
        detectionSource: 'source_url',
        openIssueTabs
      };
    }
  }

  // Tier 3: Only when opened as standalone extension tab, check background session store or window tabs
  if (ownExtensionTabId) {
    const lastRes = await sendRuntimeMessage({ action: 'getLastGithubTab' });
    const lastTabInfo = lastRes?.lastTab;
    if (lastTabInfo?.url) {
      const liveTab = lastTabInfo.tabId
        ? await chrome.tabs.get(lastTabInfo.tabId).catch(() => null)
        : null;
      const lastCtx = parseGithubUrlContext(liveTab?.url || lastTabInfo.url);
      if (lastCtx) {
        return {
          targetTab: liveTab,
          context: lastCtx,
          detectionSource: 'recent_github_tab',
          openIssueTabs
        };
      }
    }

    if (openIssueTabs.length > 0) {
      const latest = openIssueTabs[openIssueTabs.length - 1];
      return {
        targetTab: latest.tab,
        context: latest.ctx,
        detectionSource: 'window_issue_tab',
        openIssueTabs
      };
    }
  }

  return {
    targetTab: null,
    context: null,
    detectionSource: 'none',
    openIssueTabs
  };
}

function renderOpenTabsShortcuts(container, openIssueTabs) {
  container.replaceChildren();
  if (!Array.isArray(openIssueTabs) || openIssueTabs.length === 0) {
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');
  container.appendChild(el('div', 'field-label', '检测到浏览器已打开的 Issue 标签页（点击立即绑定）：'));
  const list = el('div', 'demo-list');

  for (const { tab, ctx } of openIssueTabs.slice(0, 4)) {
    const btn = el('button', 'demo-item', '');
    btn.type = 'button';
    btn.appendChild(el('span', 'badge badge-green', `${ctx.owner}/${ctx.repo}#${ctx.number}`));
    const cleanTitle = (tab.title || ctx.url).replace(/\s*·\s*Issue\s*#\d+.*$/i, '').trim();
    btn.appendChild(el('span', 'demo-item-title', cleanTitle));
    btn.addEventListener('click', async () => {
      if (tab.id) {
        await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
      }
      isExploringPRs = false;
      syncWithActiveTab(false);
    });
    list.appendChild(btn);
  }
  container.appendChild(list);
}

function renderDiscoveryCards(targetContainer, items = []) {
  targetContainer.replaceChildren();
  for (const item of items) {
    const card = el('div', 'opp-card');

    const top = el('div', 'opp-top');
    top.appendChild(el('span', 'opp-repo', `${item.repoFullName || `${item.owner}/${item.repo}`}#${item.number}`));
    top.appendChild(
      el(
        'span',
        item.fitTone === 'green' ? 'badge badge-green' : 'badge badge-blue',
        item.fitTag || '可切入'
      )
    );
    card.appendChild(top);

    card.appendChild(el('div', 'opp-title', item.title));

    if (Array.isArray(item.labels) && item.labels.length > 0) {
      const lblWrap = el('div', 'opp-labels');
      item.labels.slice(0, 4).forEach((l) => lblWrap.appendChild(el('span', 'opp-lbl', l)));
      card.appendChild(lblWrap);
    }

    const foot = el('div', 'opp-foot');
    foot.appendChild(
      el('span', 'opp-meta', `未指派 · ${item.comments || 0} 条评论 · ${item.updatedAt || '近期活跃'}`)
    );

    const acts = el('div', 'opp-actions');
    const evalBtn = el('button', 'primary-btn', activeRole === 'contributor' ? '评估改点与防撞车' : '跳转分诊');
    evalBtn.type = 'button';
    evalBtn.addEventListener('click', () => {
      isExploringPRs = false;
      navigateToIssueUrl(item.url);
    });

    const openLink = el('a', 'ghost-btn', '原帖 ↗');
    openLink.href = item.url;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.style.textDecoration = 'none';

    acts.append(evalBtn, openLink);
    foot.appendChild(acts);
    card.appendChild(foot);

    targetContainer.appendChild(card);
  }
}

async function runContributorDiscovery() {
  const direction = directionInput.value.trim();
  const language = langSelect.value;
  const difficulty = diffSelect.value;
  const repoScope = repoScopeInput.value.trim();

  discoverySearchBtn.disabled = true;
  discoverySearchBtn.textContent = '搜索中...';
  discoveryStatus.textContent = '正在筛选未指派、活跃维护的开源可做 Issue...';
  discoveryResults.replaceChildren();

  const res = await sendRuntimeMessage({
    action: 'discoverIssues',
    payload: {
      direction,
      language,
      difficulty,
      repoScope,
      limit: 8
    }
  });

  discoverySearchBtn.disabled = false;
  discoverySearchBtn.textContent = '找可做 PR';

  const items = res?.items || [];
  if (items.length === 0) {
    discoveryStatus.textContent =
      '未找到完全匹配的未指派 Issue。建议放宽「技术栈语言」或将切入门槛改为「全部未指派 Open Issue」再试。';
    return;
  }

  const scopeNote = res?.repoScope ? `限定仓库 ${res.repoScope}` : '全网活跃开源库';
  const fallbackNote = res?.viaWebFallback ? '（当前网络 GitHub API 匿名限流，已自动启用网页端直连兜底）' : '';
  discoveryStatus.textContent = `已在${scopeNote}找到 ${items.length} 个未指派候选单${fallbackNote}，点击「评估改点与防撞车」即可深入分析源码：`;

  renderDiscoveryCards(discoveryResults, items);
}

async function checkOnboardingStatus() {
  const res = await sendRuntimeMessage({ action: 'getSettings' });
  const s = res?.settings || {};
  quickSetupCard.classList.toggle('hidden', Boolean(s.hasApiKey));
  return s;
}

function renderActiveIssueWorkspace(session, settings, detectionSource) {
  contributorDiscoveryView.classList.add('hidden');
  maintainerFallbackView.classList.add('hidden');

  contextCard.classList.remove('hidden');
  promptChips.classList.remove('hidden');
  composerFooter.classList.remove('hidden');

  autoDetectBadge.textContent =
    detectionSource === 'current_tab'
      ? '已自动识别当前页 Issue'
      : '已自动关联网页 Issue';
  openDiscoveryBtn.classList.toggle('hidden', activeRole !== 'contributor');

  const { owner, repo, number, title } = currentIssuePayload;
  repoBadge.textContent = `${owner}/${repo}#${number}`;
  issueTitleEl.textContent = `#${number} ${title}`;
  chatInput.disabled = false;
  renderVerdictHeader(session);
  setBusyState(false);

  chatStream.replaceChildren();

  const reportCard = buildStructuredReportCard(session);
  if (reportCard) {
    chatStream.appendChild(reportCard);
  } else {
    const readyBox = el('div', 'ready-card');
    readyBox.appendChild(
      el(
        'div',
        'panel-title',
        activeRole === 'contributor'
          ? `已就绪：评估 #${number} 是否值得提 PR`
          : `已就绪：对 #${number} 执行维护者分诊`
      )
    );
    readyBox.appendChild(
      el(
        'div',
        'panel-desc',
        activeRole === 'contributor'
          ? 'Agent 将自动核查是否已有竞争 PR / 被指派人，定位需要修改的精确源码行，并提取本地测试命令与专业认领评论草稿。'
          : 'Agent 将自动评估报障完整度、核验历史重复单、定位报错栈源码与近期可疑 Commit，并生成得体回复草稿。'
      )
    );
    const startBtn = el(
      'button',
      'primary-btn',
      activeRole === 'contributor' ? '开始贡献者评估（防撞车 + 改点蓝图）' : '开始维护者深度分诊'
    );
    startBtn.type = 'button';
    startBtn.addEventListener('click', triggerFullTriageFromSidePanel);
    readyBox.appendChild(startBtn);
    chatStream.appendChild(readyBox);
  }

  const history = Array.isArray(session?.chatHistory) ? session.chatHistory : [];
  for (const turn of history) {
    if (turn.role === 'user') appendUserBubble(turn.content);
    else appendAgentTurn(turn.content, turn.trace || []);
  }

  if (!session?.report && settings.autoAnalyze && settings.hasApiKey && !isBusy) {
    triggerFullTriageFromSidePanel();
  }
}

function showNonIssueView(context, openIssueTabs) {
  contextCard.classList.add('hidden');
  promptChips.classList.add('hidden');
  chatInput.disabled = true;
  triageBtn.disabled = true;
  setBusyState(false);

  currentDetectedRepo =
    context?.kind === 'repo_context' ? `${context.owner}/${context.repo}` : null;

  if (activeRole === 'contributor') {
    composerFooter.classList.add('hidden');
    maintainerFallbackView.classList.add('hidden');
    contributorDiscoveryView.classList.remove('hidden');
    chatStream.replaceChildren(contributorDiscoveryView);

    repoBadge.textContent = currentDetectedRepo || 'PR 寻宝台';
    backToCurrentIssueBtn.classList.toggle('hidden', !currentIssuePayload);

    if (currentDetectedRepo) {
      useCurrentRepoBtn.textContent = `填入当前仓库 (${currentDetectedRepo})`;
      useCurrentRepoBtn.classList.remove('hidden');
      if (!hasLoadedInitialDiscovery && !repoScopeInput.value.trim()) {
        repoScopeInput.value = currentDetectedRepo;
        diffSelect.value = 'any';
      }
    } else {
      useCurrentRepoBtn.classList.add('hidden');
    }

    renderOpenTabsShortcuts(contribOpenTabsBox, openIssueTabs);

    if (!hasLoadedInitialDiscovery) {
      hasLoadedInitialDiscovery = true;
      if (!currentDetectedRepo && !directionInput.value.trim()) {
        // Default initial showcase: load real open issues from this project so user sees immediate value
        repoScopeInput.value = 'YeChenglin8888/github-issue-extension';
        diffSelect.value = 'any';
      }
      runContributorDiscovery();
    }
    return;
  }

  // Maintainer Fallback View (Not on a specific Issue detail page -> Manual input & repo quick list)
  composerFooter.classList.add('hidden');
  contributorDiscoveryView.classList.add('hidden');
  maintainerFallbackView.classList.remove('hidden');
  chatStream.replaceChildren(maintainerFallbackView);

  repoBadge.textContent = currentDetectedRepo || '待选择 Issue';
  renderOpenTabsShortcuts(maintOpenTabsBox, openIssueTabs);

  if (currentDetectedRepo) {
    fallbackDesc.textContent = `已识别当前所在仓库 ${currentDetectedRepo}（当前不在具体 Issue 详情页）。你可以一键列出本仓待处理 Issue，或在下方手动输入编号：`;
    detectedRepoLabel.textContent = `当前仓库: ${currentDetectedRepo}`;
    detectedRepoBox.classList.remove('hidden');
  } else {
    fallbackDesc.textContent =
      '打开任意 GitHub Issue 页面时插件会自动识别绑定；当前页面未识别到 Issue，请手动输入地址或点击下方本项目测试单体验：';
    detectedRepoBox.classList.add('hidden');
  }
}

async function syncWithActiveTab(initRoleFromSettings = false) {
  const settings = await checkOnboardingStatus();
  if (initRoleFromSettings && settings.defaultRole) {
    setRoleState(settings.defaultRole, false);
  } else {
    renderPromptChips();
  }

  const resolved = await resolveBrowserGithubContext();
  const { targetTab, context, detectionSource, openIssueTabs } = resolved;
  targetGithubTabId = targetTab?.id || null;

  // If user explicitly opened Contributor PR Discovery drawer while on an Issue, keep Discovery visible
  if (isExploringPRs && activeRole === 'contributor') {
    showNonIssueView(context, openIssueTabs);
    return;
  }

  if (!context || context.kind !== 'issue_detail') {
    currentIssuePayload = null;
    showNonIssueView(context, openIssueTabs);
    return;
  }

  // Auto-detected an Issue Detail Page!
  const { owner, repo, number } = context;
  let payload = null;

  if (targetTab?.id) {
    const domRes = await sendTabMessageSafe(targetTab.id, { action: 'getPageIssuePayload' });
    if (domRes?.ok && domRes.issuePayload) {
      payload = domRes.issuePayload;
    }
  }

  if (!payload) {
    const apiRes = await sendRuntimeMessage({
      action: 'fetchIssuePayload',
      payload: {
        owner,
        repo,
        number,
        fallbackTitle: targetTab?.title || ''
      }
    });
    payload = apiRes?.issuePayload || null;
  }

  if (!payload) {
    currentIssuePayload = null;
    showNonIssueView(null, openIssueTabs);
    return;
  }

  currentIssuePayload = payload;
  const sessionRes = await sendRuntimeMessage({
    action: 'getSession',
    payload: { owner, repo, number, role: activeRole }
  });

  renderActiveIssueWorkspace(sessionRes?.session || null, settings, detectionSource);
}

function sendChatMessage(rawText) {
  const text = (rawText || '').trim();
  if (!text || !currentIssuePayload || isBusy) return;

  chatInput.value = '';
  chatInput.style.height = 'auto';
  appendUserBubble(text);

  const liveWrap = el('div', 'msg-agent');
  const liveTraceBox = el('div', 'trace-stack');
  liveTraceBox.appendChild(el('div', '', '⋯ 正在连接 Agent...'));
  liveWrap.appendChild(liveTraceBox);
  chatStream.appendChild(liveWrap);
  chatStream.scrollTop = chatStream.scrollHeight;

  const liveTools = [];
  const port = chrome.runtime.connect({ name: 'triage-agent-port' });
  activePort = port;
  setBusyState(true, 'Agent 正在调查仓库上下文...');

  port.onMessage.addListener((msg) => {
    if (msg.type === 'agent_event') {
      const ev = msg.event;
      if (ev.type === 'phase') {
        composerHint.textContent = ev.message;
      } else if (ev.type === 'tool_start') {
        liveTools.push({
          kind: 'tool',
          callId: ev.callId,
          label: ev.label,
          argsSummary: ev.argsSummary,
          pending: true
        });
      } else if (ev.type === 'tool_end') {
        const idx = liveTools.findIndex((t) => t.callId === ev.callId);
        const item = {
          kind: 'tool',
          callId: ev.callId,
          label: ev.label,
          argsSummary: ev.argsSummary,
          ok: ev.ok,
          summary: ev.summary,
          pending: false
        };
        if (idx >= 0) liveTools[idx] = item;
        else liveTools.push(item);
      }

      if (liveTools.length > 0) {
        const rendered = renderTraceStack(liveTools);
        if (rendered) liveWrap.replaceChildren(rendered);
      }
      chatStream.scrollTop = chatStream.scrollHeight;
    } else if (msg.type === 'chat_complete') {
      liveWrap.remove();
      appendAgentTurn(msg.answer, msg.trace || []);
      setBusyState(false);
      port.disconnect();
      if (activePort === port) activePort = null;
    } else if (msg.type === 'chat_error') {
      if (msg.error === 'NO_API_KEY') quickSetupCard.classList.remove('hidden');
      liveWrap.replaceChildren(
        el(
          'div',
          'trace-stack',
          msg.error === 'NO_API_KEY' ? '请先在上方极速配置卡粘贴 API Key。' : `请求中止: ${msg.error}`
        )
      );
      setBusyState(false);
      port.disconnect();
      if (activePort === port) activePort = null;
    }
  });

  port.postMessage({
    cmd: 'chatTurn',
    role: activeRole,
    issuePayload: currentIssuePayload,
    userMessage: text
  });
}

function triggerFullTriageFromSidePanel() {
  if (!currentIssuePayload || isBusy) return;

  if (activePort) activePort.disconnect();
  const port = chrome.runtime.connect({ name: 'triage-agent-port' });
  activePort = port;
  setBusyState(
    true,
    activeRole === 'contributor' ? '正在执行贡献者撞车核查与源码定位...' : '正在执行维护者深度分诊...'
  );

  const liveTools = [];
  const liveCard = el('div', 'report-card');
  liveCard.appendChild(
    el(
      'div',
      'panel-title',
      activeRole === 'contributor' ? '正在自主调取仓库工具评估 PR 机会...' : '正在自主调取仓库工具执行分诊...'
    )
  );
  const traceMount = el('div', '');
  liveCard.appendChild(traceMount);
  chatStream.prepend(liveCard);

  port.onMessage.addListener((msg) => {
    if (msg.type === 'agent_event') {
      const ev = msg.event;
      if (ev?.message) composerHint.textContent = ev.message;
      if (ev?.type === 'tool_start') {
        liveTools.push({
          kind: 'tool',
          callId: ev.callId,
          label: ev.label,
          argsSummary: ev.argsSummary,
          pending: true
        });
      } else if (ev?.type === 'tool_end') {
        const idx = liveTools.findIndex((t) => t.callId === ev.callId);
        const item = {
          kind: 'tool',
          callId: ev.callId,
          label: ev.label,
          argsSummary: ev.argsSummary,
          ok: ev.ok,
          summary: ev.summary,
          pending: false
        };
        if (idx >= 0) liveTools[idx] = item;
        else liveTools.push(item);
      }
      const stack = renderTraceStack(liveTools);
      if (stack) traceMount.replaceChildren(stack);
    } else if (msg.type === 'triage_complete') {
      setBusyState(false, '调查完成，报告已更新');
      port.disconnect();
      if (activePort === port) activePort = null;
      syncWithActiveTab(false);
    } else if (msg.type === 'triage_error') {
      liveCard.remove();
      if (msg.error === 'NO_API_KEY') quickSetupCard.classList.remove('hidden');
      setBusyState(
        false,
        msg.error === 'NO_API_KEY' ? '请先在上方完成 API Key 配置' : `调查失败: ${msg.error}`
      );
      port.disconnect();
      if (activePort === port) activePort = null;
    }
  });

  port.postMessage({
    cmd: 'startTriage',
    mode: 'deep',
    role: activeRole,
    forceRefresh: true,
    issuePayload: currentIssuePayload
  });
}

function parseTargetIssueUrl(input) {
  const raw = (input || '').trim();
  if (!raw) return null;
  if (/^https?:\/\/(?:www\.)?github\.com\/[^/]+\/[^/]+\/issues\/\d+/i.test(raw)) {
    return raw.replace(/^http:/i, 'https:');
  }
  const shorthand = raw.match(/^([^/\s]+)\/([^#\s/]+)(?:#|\/issues\/)(\d+)$/);
  if (shorthand) {
    return `https://github.com/${shorthand[1]}/${shorthand[2]}/issues/${shorthand[3]}`;
  }
  // Support "#2" when currentDetectedRepo or currentIssuePayload repo is known
  const numOnly = raw.match(/^#?(\d+)$/);
  if (numOnly) {
    const baseRepo =
      currentDetectedRepo ||
      (currentIssuePayload ? `${currentIssuePayload.owner}/${currentIssuePayload.repo}` : null);
    if (baseRepo) {
      return `https://github.com/${baseRepo}/issues/${numOnly[1]}`;
    }
  }
  return null;
}

async function navigateToIssueUrl(url) {
  if (!url) return;
  isExploringPRs = false;
  inlineSwitchBox.classList.add('hidden');
  toggleManualSwitchBtn.setAttribute('aria-expanded', 'false');

  if (targetGithubTabId) {
    await chrome.tabs.update(targetGithubTabId, { url, active: true }).catch(() => {});
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  const isExtPage = tab?.url && tab.url.startsWith(chrome.runtime.getURL(''));
  if (tab?.id && !isExtPage) {
    await chrome.tabs.update(tab.id, { url });
  } else {
    const created = await chrome.tabs.create({ url });
    targetGithubTabId = created?.id || null;
  }
}

// Event Listeners
roleMaintBtn.addEventListener('click', () => setRoleState('maintainer', true));
roleContribBtn.addEventListener('click', () => setRoleState('contributor', true));

quickPreset.addEventListener('change', () => {
  quickKey.placeholder =
    quickPreset.value === 'ollama' ? '本地 Ollama 免填 Key' : '粘贴 API Key...';
});

quickSetupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const pKey = quickPreset.value;
  const p = PROVIDER_PRESETS[pKey];
  const k = quickKey.value.trim();
  if (pKey !== 'ollama' && !k) {
    quickKey.focus();
    return;
  }
  await sendRuntimeMessage({
    action: 'saveQuickSetup',
    payload: {
      preset: pKey,
      provider: p.provider,
      baseUrl: p.baseUrl,
      model: p.model,
      apiKey: k,
      defaultRole: activeRole
    }
  });
  quickSetupCard.classList.add('hidden');
  if (currentIssuePayload && !isExploringPRs) {
    triggerFullTriageFromSidePanel();
  }
});

settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
triageBtn.addEventListener('click', triggerFullTriageFromSidePanel);

toggleManualSwitchBtn.addEventListener('click', () => {
  const hidden = inlineSwitchBox.classList.toggle('hidden');
  toggleManualSwitchBtn.setAttribute('aria-expanded', String(!hidden));
  if (!hidden) inlineJumpInput.focus();
});

inlineSwitchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const target = parseTargetIssueUrl(inlineJumpInput.value);
  if (target) {
    inlineJumpInput.value = '';
    navigateToIssueUrl(target);
  } else {
    inlineJumpInput.focus();
  }
});

openDiscoveryBtn.addEventListener('click', () => {
  isExploringPRs = true;
  syncWithActiveTab(false);
});

backToCurrentIssueBtn.addEventListener('click', () => {
  isExploringPRs = false;
  syncWithActiveTab(false);
});

discoveryForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runContributorDiscovery();
});

contributorDiscoveryView.addEventListener('click', (e) => {
  const dirBtn = e.target.closest('.dir-chip');
  if (!dirBtn) return;

  contributorDiscoveryView.querySelectorAll('.dir-chip').forEach((b) => b.classList.remove('active'));
  dirBtn.classList.add('active');

  directionInput.value = dirBtn.dataset.dir || '';
  if (dirBtn.dataset.scope !== undefined) {
    repoScopeInput.value = dirBtn.dataset.scope;
  }
  if (dirBtn.dataset.diff) {
    diffSelect.value = dirBtn.dataset.diff;
  } else if (repoScopeInput.value === '' && diffSelect.value === 'any') {
    diffSelect.value = 'beginner';
  }
  runContributorDiscovery();
});

useCurrentRepoBtn.addEventListener('click', () => {
  if (currentDetectedRepo) {
    repoScopeInput.value = currentDetectedRepo;
    diffSelect.value = 'any';
    runContributorDiscovery();
  }
});

contribJumpForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const target = parseTargetIssueUrl(contribJumpInput.value);
  if (target) navigateToIssueUrl(target);
  else contribJumpInput.focus();
});

issueJumpForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const target = parseTargetIssueUrl(issueJumpInput.value);
  if (target) navigateToIssueUrl(target);
  else issueJumpInput.focus();
});

loadRepoIssuesBtn.addEventListener('click', async () => {
  if (!currentDetectedRepo) return;
  loadRepoIssuesBtn.disabled = true;
  loadRepoIssuesBtn.textContent = '加载中...';
  const res = await sendRuntimeMessage({
    action: 'discoverIssues',
    payload: {
      repoScope: currentDetectedRepo,
      difficulty: 'any',
      limit: 8
    }
  });
  loadRepoIssuesBtn.disabled = false;
  loadRepoIssuesBtn.textContent = '刷新本仓 Issue';
  renderDiscoveryCards(detectedRepoIssues, res?.items || []);
});

maintainerFallbackView.addEventListener('click', (e) => {
  const demo = e.target.closest('.demo-chip');
  if (demo?.dataset.url) {
    navigateToIssueUrl(demo.dataset.url);
  }
});

promptChips.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip || isBusy) return;
  sendChatMessage(chip.dataset.prompt || '');
});

chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = `${Math.min(chatInput.scrollHeight, 120)}px`;
  if (!isBusy) {
    sendBtn.disabled = !currentIssuePayload || isExploringPRs || !chatInput.value.trim();
  }
});

// IME-safe Enter submit (avoids interrupting Chinese Pinyin composition)
chatInput.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!isBusy && chatInput.value.trim()) {
      sendChatMessage(chatInput.value);
    }
  }
});

sendBtn.addEventListener('click', () => {
  if (isBusy && activePort) {
    activePort.postMessage({ cmd: 'abort' });
    activePort.disconnect();
    activePort = null;
    setBusyState(false, '已停止当前请求');
    return;
  }
  sendChatMessage(chatInput.value);
});

chrome.tabs.onActivated.addListener(() => {
  isExploringPRs = false;
  syncWithActiveTab(false);
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    syncWithActiveTab(false);
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'SESSION_UPDATED' && currentIssuePayload && !isExploringPRs) {
    const curKey = `${currentIssuePayload.owner}/${currentIssuePayload.repo}#${currentIssuePayload.number}`;
    if (msg.issueKey === curKey && (!msg.role || msg.role === activeRole)) {
      syncWithActiveTab(false);
    }
  }
});

syncWithActiveTab(true);
