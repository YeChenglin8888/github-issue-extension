// sidepanel/sidepanel.js

import { PROVIDER_PRESETS } from '../agent/llmClient.js';

const ISSUE_URL_RE = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)(?:[/?#].*)?$/;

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

const statusDot = document.getElementById('statusDot');
const repoBadge = document.getElementById('repoBadge');
const roleMaintBtn = document.getElementById('roleMaintBtn');
const roleContribBtn = document.getElementById('roleContribBtn');
const triageBtn = document.getElementById('triageBtn');
const settingsBtn = document.getElementById('settingsBtn');
const quickSetupCard = document.getElementById('quickSetupCard');
const quickPreset = document.getElementById('quickPreset');
const quickKey = document.getElementById('quickKey');
const quickSaveBtn = document.getElementById('quickSaveBtn');
const contextCard = document.getElementById('contextCard');
const issueTitleEl = document.getElementById('issueTitle');
const verdictRow = document.getElementById('verdictRow');
const chatStream = document.getElementById('chatStream');
const emptyState = document.getElementById('emptyState');
const quickNavBox = document.getElementById('quickNavBox');
const issueJumpInput = document.getElementById('issueJumpInput');
const issueJumpBtn = document.getElementById('issueJumpBtn');
const promptChips = document.getElementById('promptChips');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const composerHint = document.getElementById('composerHint');

let activeTabId = null;
let currentIssuePayload = null;
let activeRole = 'maintainer';
let activePort = null;
let isBusy = false;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}

function renderPromptChips() {
  promptChips.replaceChildren();
  const list = ROLE_PROMPTS[activeRole] || ROLE_PROMPTS.maintainer;
  for (const [label, prompt] of list) {
    const btn = el('button', 'chip', label);
    btn.dataset.prompt = prompt;
    promptChips.appendChild(btn);
  }
  chatInput.placeholder =
    activeRole === 'contributor'
      ? '作为贡献者提问，如：我改完后该补哪个测试文件？'
      : '作为维护者提问，如：查一下 src/http.ts 附近的异常处理...';
}

function setRoleState(role, persistAndReload = false) {
  activeRole = role === 'contributor' ? 'contributor' : 'maintainer';
  roleMaintBtn.classList.toggle('active', activeRole === 'maintainer');
  roleContribBtn.classList.toggle('active', activeRole === 'contributor');
  renderPromptChips();

  if (persistAndReload) {
    chrome.runtime.sendMessage({
      action: 'saveQuickSetup',
      payload: { defaultRole: activeRole }
    });
    syncWithActiveTab();
  }
}

function setBusyState(busy, hintText = '') {
  isBusy = busy;
  statusDot.className = busy ? 'dot live' : currentIssuePayload ? 'dot ready' : 'dot';
  sendBtn.textContent = busy ? '停止' : '发送';
  sendBtn.disabled = !busy && (!currentIssuePayload || !chatInput.value.trim());
  triageBtn.disabled = busy || !currentIssuePayload;
  composerHint.textContent = hintText || 'Enter 发送 · Shift+Enter 换行';
}

function insertDraftIntoActiveTab(text, triggerBtn) {
  if (!activeTabId) return;
  chrome.tabs.sendMessage(activeTabId, { action: 'insertCommentDraft', text }, async (res) => {
    if (chrome.runtime.lastError || !res?.ok) {
      await navigator.clipboard.writeText(text);
      triggerBtn.textContent = '已复制(刷新页面可直填)';
    } else {
      triggerBtn.textContent = '已填入评论框';
    }
    setTimeout(() => (triggerBtn.textContent = '填入评论框'), 1600);
  });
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
      copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(body);
        copyBtn.textContent = '已复制';
        setTimeout(() => (copyBtn.textContent = '复制'), 1400);
      });

      const insertBtn = el('button', 'micro-btn', '填入评论框');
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
  emptyState.classList.add('hidden');
  chatStream.appendChild(el('div', 'msg-user', text));
  chatStream.scrollTop = chatStream.scrollHeight;
}

function appendAgentTurn(answerText, trace = []) {
  emptyState.classList.add('hidden');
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
          ? '尚未生成贡献者评估报告，可点击右上角「深度调查」或点选下方快捷胶囊。'
          : '尚未生成维护者分诊报告，可点击右上角「深度调查」或直接提问。'
      )
    );
    return;
  }

  if (report.persona === 'contributor' || activeRole === 'contributor') {
    const fit = report.contribution_fit || {};
    const ok = fit.verdict === 'ready_to_claim';
    verdictRow.appendChild(
      el('span', ok ? 'badge badge-green' : 'badge badge-blue', `${fit.difficulty || 'medium'} · ${fit.verdict_label || '已评估'}`)
    );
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
    (triage.suggested_labels || []).slice(0, 3).forEach((lbl) => {
      verdictRow.appendChild(el('span', 'badge', lbl));
    });
  }

  if (report.summary) {
    const sumText = el('div', '', report.summary);
    sumText.style.width = '100%';
    sumText.style.marginTop = '2px';
    verdictRow.appendChild(sumText);
  }
}

async function fallbackFetchIssueFromApi(owner, repo, number) {
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/issues/${number}`);
    if (!res.ok) return null;
    const data = await res.json();
    const body = data.body || '';
    return {
      owner,
      repo,
      number: Number(number),
      title: data.title || `Issue #${number}`,
      fingerprint: `api:${body.length}`,
      extracted: {
        comments: [{ author: data.user?.login || '', role: data.author_association || '', body, reactions: 0 }],
        rawContent: body
      }
    };
  } catch {
    return null;
  }
}

async function checkOnboardingStatus() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action: 'getSettings' }, (res) => {
      const s = res?.settings || {};
      quickSetupCard.classList.toggle('hidden', Boolean(s.hasApiKey));
      resolve(s);
    });
  });
}

async function syncWithActiveTab(initRoleFromSettings = false) {
  const settings = await checkOnboardingStatus();
  if (initRoleFromSettings && settings.defaultRole) {
    setRoleState(settings.defaultRole, false);
  } else {
    renderPromptChips();
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id || null;
  const match = tab?.url ? tab.url.match(ISSUE_URL_RE) : null;

  if (!match) {
    currentIssuePayload = null;
    repoBadge.textContent = '点开即用';
    contextCard.classList.add('hidden');
    promptChips.classList.add('hidden');
    chatInput.disabled = true;
    triageBtn.disabled = true;
    setBusyState(false);

    emptyState.querySelector('.empty-title').textContent = 'GitHub Issue Triage Agent';
    emptyState.querySelector('.empty-desc').textContent =
      '输入任意 GitHub Issue 链接或 owner/repo#id 立即跳转分析，或点击下方示例体验：';
    quickNavBox?.classList.remove('hidden');
    chatStream.replaceChildren(emptyState);
    emptyState.classList.remove('hidden');
    return;
  }

  quickNavBox?.classList.add('hidden');

  const [, owner, repo, numStr] = match;
  const number = Number(numStr);
  repoBadge.textContent = `${owner}/${repo}#${number}`;

  let payload = await new Promise((resolve) => {
    chrome.tabs.sendMessage(tab.id, { action: 'getPageIssuePayload' }, (res) => {
      if (chrome.runtime.lastError || !res?.ok) resolve(null);
      else resolve(res.issuePayload);
    });
  });

  if (!payload) {
    payload = await fallbackFetchIssueFromApi(owner, repo, number);
  }
  if (!payload) return;
  currentIssuePayload = payload;

  contextCard.classList.remove('hidden');
  promptChips.classList.remove('hidden');
  issueTitleEl.textContent = `#${number} ${payload.title}`;
  chatInput.disabled = false;
  setBusyState(false);

  chrome.runtime.sendMessage(
    { action: 'getSession', payload: { owner, repo, number, role: activeRole } },
    (res) => {
      const session = res?.session || null;
      renderVerdictHeader(session);

      chatStream.replaceChildren();
      const history = Array.isArray(session?.chatHistory) ? session.chatHistory : [];
      if (history.length === 0) {
        emptyState.querySelector('.empty-title').textContent =
          activeRole === 'contributor' ? `贡献者视角 · #${number}` : `维护者视角 · #${number}`;
        emptyState.querySelector('.empty-desc').textContent =
          activeRole === 'contributor'
            ? '点选下方胶囊可快速核查撞车风险、生成代码修改蓝图、查询单测命令或起草专业认领评论。'
            : '点选下方胶囊可快速定位源码、排查回归 Commit、核验重复单据或起草回复。';
        emptyState.classList.remove('hidden');
        chatStream.appendChild(emptyState);
      } else {
        history.forEach((turn) => {
          if (turn.role === 'user') appendUserBubble(turn.content);
          else appendAgentTurn(turn.content, turn.trace || []);
        });
      }
    }
  );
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
  setBusyState(true, activeRole === 'contributor' ? '正在执行贡献者深度调查...' : '正在执行维护者深度分诊...');

  port.onMessage.addListener((msg) => {
    if (msg.type === 'agent_event' && msg.event?.message) {
      composerHint.textContent = msg.event.message;
    } else if (msg.type === 'triage_complete') {
      renderVerdictHeader(msg.session);
      setBusyState(false, '报告已同步更新');
      port.disconnect();
      if (activePort === port) activePort = null;
    } else if (msg.type === 'triage_error') {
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

// Event Listeners
roleMaintBtn.addEventListener('click', () => setRoleState('maintainer', true));
roleContribBtn.addEventListener('click', () => setRoleState('contributor', true));

quickPreset.addEventListener('change', () => {
  quickKey.placeholder =
    quickPreset.value === 'ollama' ? '本地 Ollama 免填 Key' : '粘贴 API Key...';
});

quickSaveBtn.addEventListener('click', () => {
  const pKey = quickPreset.value;
  const p = PROVIDER_PRESETS[pKey];
  const k = quickKey.value.trim();
  if (pKey !== 'ollama' && !k) {
    quickKey.focus();
    return;
  }
  chrome.runtime.sendMessage(
    {
      action: 'saveQuickSetup',
      payload: {
        preset: pKey,
        provider: p.provider,
        baseUrl: p.baseUrl,
        model: p.model,
        apiKey: k,
        defaultRole: activeRole
      }
    },
    () => {
      quickSetupCard.classList.add('hidden');
      if (currentIssuePayload) triggerFullTriageFromSidePanel();
    }
  );
});

settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
triageBtn.addEventListener('click', triggerFullTriageFromSidePanel);

function parseTargetIssueUrl(input) {
  const raw = (input || '').trim();
  if (!raw) return null;
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/\d+/i.test(raw)) return raw;
  const shorthand = raw.match(/^([^/\s]+)\/([^#\s/]+)(?:#|\/issues\/)(\d+)$/);
  if (shorthand) {
    return `https://github.com/${shorthand[1]}/${shorthand[2]}/issues/${shorthand[3]}`;
  }
  return null;
}

async function navigateToIssueUrl(url) {
  if (!url) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id && tab.url && !tab.url.startsWith('chrome-extension://')) {
    await chrome.tabs.update(tab.id, { url });
  } else {
    await chrome.tabs.create({ url });
  }
}

issueJumpBtn?.addEventListener('click', () => {
  const target = parseTargetIssueUrl(issueJumpInput?.value);
  if (target) navigateToIssueUrl(target);
  else issueJumpInput?.focus();
});

issueJumpInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const target = parseTargetIssueUrl(issueJumpInput.value);
    if (target) navigateToIssueUrl(target);
  }
});

emptyState?.addEventListener('click', (e) => {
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
    sendBtn.disabled = !currentIssuePayload || !chatInput.value.trim();
  }
});

chatInput.addEventListener('keydown', (e) => {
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

chrome.tabs.onActivated.addListener(() => syncWithActiveTab(false));
chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    syncWithActiveTab(false);
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'SESSION_UPDATED' && currentIssuePayload) {
    const curKey = `${currentIssuePayload.owner}/${currentIssuePayload.repo}#${currentIssuePayload.number}`;
    if (msg.issueKey === curKey && (!msg.role || msg.role === activeRole)) {
      syncWithActiveTab(false);
    }
  }
});

syncWithActiveTab(true);
