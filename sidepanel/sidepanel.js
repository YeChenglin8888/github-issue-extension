// sidepanel/sidepanel.js

const ISSUE_URL_RE = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)(?:[/?#].*)?$/;

const statusDot = document.getElementById('statusDot');
const repoBadge = document.getElementById('repoBadge');
const triageBtn = document.getElementById('triageBtn');
const settingsBtn = document.getElementById('settingsBtn');
const contextCard = document.getElementById('contextCard');
const issueTitleEl = document.getElementById('issueTitle');
const verdictRow = document.getElementById('verdictRow');
const chatStream = document.getElementById('chatStream');
const emptyState = document.getElementById('emptyState');
const promptChips = document.getElementById('promptChips');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const composerHint = document.getElementById('composerHint');

let activeTabId = null;
let currentIssuePayload = null;
let activePort = null;
let isBusy = false;

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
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

/**
 * Safe DOM-based Markdown renderer (supports fenced blocks, blockquotes, bullet lists, paragraphs)
 */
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
      head.appendChild(el('span', '', '回复草稿'));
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
    verdictRow.appendChild(el('span', '', '尚未生成结构化分诊报告，可点击右上角「深度分诊」或直接提问。'));
    return;
  }

  const triage = report.triage || {};
  const prio = triage.priority || 'P2';
  const pBadge = el(
    'span',
    prio === 'P0' || prio === 'P1' ? 'badge badge-red' : 'badge badge-green',
    `${prio} · ${triage.action_label || triage.recommended_action || '已分诊'}`
  );
  verdictRow.appendChild(pBadge);

  (triage.suggested_labels || []).slice(0, 3).forEach((lbl) => {
    verdictRow.appendChild(el('span', 'badge', lbl));
  });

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

async function syncWithActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id || null;
  const match = tab?.url ? tab.url.match(ISSUE_URL_RE) : null;

  if (!match) {
    currentIssuePayload = null;
    repoBadge.textContent = '未在 Issue 页';
    contextCard.classList.add('hidden');
    promptChips.classList.add('hidden');
    chatInput.disabled = true;
    triageBtn.disabled = true;
    setBusyState(false);

    chatStream.replaceChildren(emptyState);
    emptyState.classList.remove('hidden');
    return;
  }

  const [, owner, repo, numStr] = match;
  const number = Number(numStr);
  repoBadge.textContent = `${owner}/${repo}#${number}`;

  // Pull structured DOM payload from contentScript, or fallback to GitHub REST API if tab wasn't refreshed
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

  // Load saved session & chat history
  chrome.runtime.sendMessage(
    { action: 'getSession', payload: { owner, repo, number } },
    (res) => {
      const session = res?.session || null;
      renderVerdictHeader(session);

      chatStream.replaceChildren();
      const history = Array.isArray(session?.chatHistory) ? session.chatHistory : [];
      if (history.length === 0) {
        emptyState.querySelector('.empty-title').textContent = `已连接 #${number}`;
        emptyState.querySelector('.empty-desc').textContent =
          '点选下方快捷胶囊，或直接输入问题让 Agent 查阅仓库源码、提交历史与关联单据。';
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
      liveWrap.replaceChildren(
        el(
          'div',
          'trace-stack',
          msg.error === 'NO_API_KEY' ? '尚未配置 API Key，请点击右上角「设置」填写。' : `请求中止: ${msg.error}`
        )
      );
      setBusyState(false);
      port.disconnect();
      if (activePort === port) activePort = null;
    }
  });

  port.postMessage({
    cmd: 'chatTurn',
    issuePayload: currentIssuePayload,
    userMessage: text
  });
}

function triggerFullTriageFromSidePanel() {
  if (!currentIssuePayload || isBusy) return;

  if (activePort) activePort.disconnect();
  const port = chrome.runtime.connect({ name: 'triage-agent-port' });
  activePort = port;
  setBusyState(true, '正在执行深度 ReAct 分诊...');

  port.onMessage.addListener((msg) => {
    if (msg.type === 'agent_event' && msg.event?.message) {
      composerHint.textContent = msg.event.message;
    } else if (msg.type === 'triage_complete') {
      renderVerdictHeader(msg.session);
      setBusyState(false, '分诊已同步更新');
      port.disconnect();
      if (activePort === port) activePort = null;
    } else if (msg.type === 'triage_error') {
      setBusyState(
        false,
        msg.error === 'NO_API_KEY' ? '请先点击右上角「设置」填写 API Key' : `分诊失败: ${msg.error}`
      );
      port.disconnect();
      if (activePort === port) activePort = null;
    }
  });

  port.postMessage({
    cmd: 'startTriage',
    mode: 'deep',
    forceRefresh: true,
    issuePayload: currentIssuePayload
  });
}

// Event Listeners
settingsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

triageBtn.addEventListener('click', triggerFullTriageFromSidePanel);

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

chrome.tabs.onActivated.addListener(() => syncWithActiveTab());
chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    syncWithActiveTab();
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'SESSION_UPDATED' && currentIssuePayload) {
    const curKey = `${currentIssuePayload.owner}/${currentIssuePayload.repo}#${currentIssuePayload.number}`;
    if (msg.issueKey === curKey) {
      syncWithActiveTab();
    }
  }
});

syncWithActiveTab();
