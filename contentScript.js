// contentScript.js

(() => {
  const HOST_ATTR = 'data-triage-agent-host';
  const LIST_BAR_ATTR = 'data-triage-list-bar';
  const LIST_BADGE_ATTR = 'data-triage-list-badge';

  const ISSUE_DETAIL_RE = /^\/([^/]+)\/([^/]+)\/issues\/(\d+)(?:[/?#].*)?$/;
  const ISSUE_LIST_RE = /^\/([^/]+)\/([^/]+)\/issues\/?(?:[?#].*)?$/;

  let mountedRouteKey = null;
  let activePort = null;
  let currentPanelSync = null;

  function parseRoute(pathname = window.location.pathname) {
    const detailMatch = pathname.match(ISSUE_DETAIL_RE);
    if (detailMatch) {
      return {
        kind: 'detail',
        owner: detailMatch[1],
        repo: detailMatch[2],
        number: Number(detailMatch[3]),
        key: `detail:${detailMatch[1]}/${detailMatch[2]}#${detailMatch[3]}`
      };
    }
    const listMatch = pathname.match(ISSUE_LIST_RE);
    if (listMatch) {
      return {
        kind: 'list',
        owner: listMatch[1],
        repo: listMatch[2],
        key: `list:${listMatch[1]}/${listMatch[2]}`
      };
    }
    return null;
  }

  function isDarkTheme() {
    const html = document.documentElement;
    const mode = html.getAttribute('data-color-mode');
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function simpleHash(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = (h * 31 + str.charCodeAt(i)) | 0;
    }
    return (h >>> 0).toString(36);
  }

  function extractStructuredIssue() {
    const titleEl =
      document.querySelector('[data-testid="issue-title"]') ||
      document.querySelector('.gh-header-title .js-issue-title') ||
      document.querySelector('h1 bdi');

    if (!titleEl) return null;
    const title = titleEl.innerText.trim();
    if (!title) return null;

    const comments = [];
    const seenBodies = new Set();

    // Classic & React GitHub Issue containers
    const containers = Array.from(
      document.querySelectorAll(
        '.timeline-comment, [data-testid="issue-body"], [data-testid="comment-viewer-outer-box"]'
      )
    );

    for (const box of containers) {
      if (box.closest(`[${HOST_ATTR}]`)) continue;
      const md = box.querySelector('.markdown-body, .js-comment-body, .comment-body');
      if (!md) continue;
      const body = (md.innerText || '').trim();
      if (!body || seenBodies.has(body)) continue;
      seenBodies.add(body);

      const authorEl =
        box.querySelector('a.author') ||
        box.querySelector('[data-testid="avatar-link"]') ||
        box.querySelector('a[href^="/"][data-hovercard-type="user"]');
      const author = authorEl ? (authorEl.innerText || authorEl.getAttribute('href')?.slice(1) || '').trim() : '';

      const roleEl =
        box.querySelector('.Label--secondary, [data-testid="comment-author-association"]') ||
        box.querySelector('.timeline-comment-label');
      const role = roleEl ? roleEl.innerText.trim() : '';

      comments.push({ author, role, body, reactions: 0 });
    }

    // Fallback if DOM layout changed
    if (comments.length === 0) {
      const rawMd = Array.from(document.querySelectorAll('.js-comment-body, .markdown-body'));
      for (const node of rawMd) {
        if (node.closest(`[${HOST_ATTR}]`)) continue;
        const body = (node.innerText || '').trim();
        if (body && !seenBodies.has(body)) {
          seenBodies.add(body);
          comments.push({ author: '', role: '', body, reactions: 0 });
        }
      }
    }

    const rawContent = comments.map((c) => c.body).join('\n\n');
    const fingerprint = `${comments.length}:${simpleHash(title + '|' + rawContent.slice(0, 1800))}`;

    return {
      title,
      fingerprint,
      extracted: {
        comments,
        rawContent
      }
    };
  }

  function insertIntoCommentBox(text) {
    const textarea =
      document.querySelector('textarea[name="comment[body]"]') ||
      document.querySelector('#new_comment_field') ||
      document.querySelector('[data-testid="markdown-editor-input"]') ||
      document.querySelector('textarea[aria-label*="comment" i]') ||
      document.querySelector('textarea[placeholder*="comment" i]');

    if (!textarea) return false;

    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value'
    )?.set;

    const prefix = textarea.value ? textarea.value.trimEnd() + '\n\n' : '';
    const nextVal = prefix + text;

    if (nativeSetter) {
      nativeSetter.call(textarea, nextVal);
    } else {
      textarea.value = nextVal;
    }

    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    textarea.focus();
    textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return true;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function buildMinimalistStyles(dark) {
    const t = dark
      ? {
          bg: '#111318',
          subtle: '#161920',
          elevated: '#1c2029',
          border: '#262b36',
          borderStrong: '#384050',
          text: '#eceff4',
          muted: '#8b93a5',
          accent: '#eceff4',
          accentFg: '#111318',
          blue: '#6cb6ff',
          blueSoft: 'rgba(108, 182, 255, 0.12)',
          green: '#4ade80',
          greenSoft: 'rgba(74, 222, 128, 0.12)',
          amber: '#fbbf24',
          amberSoft: 'rgba(251, 191, 36, 0.12)',
          red: '#f87171',
          redSoft: 'rgba(248, 113, 113, 0.12)'
        }
      : {
          bg: '#ffffff',
          subtle: '#f9fafb',
          elevated: '#f3f4f6',
          border: '#e5e7eb',
          borderStrong: '#d1d5db',
          text: '#111827',
          muted: '#6b7280',
          accent: '#111827',
          accentFg: '#ffffff',
          blue: '#0969da',
          blueSoft: '#eff6ff',
          green: '#15803d',
          greenSoft: '#f0fdf4',
          amber: '#b45309',
          amberSoft: '#fffbeb',
          red: '#dc2626',
          redSoft: '#fef2f2'
        };

    return `
      :host {
        display: block;
        margin: 16px 0 20px;
        font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", "PingFang SC", sans-serif;
        font-size: 13px;
        line-height: 1.55;
        color: ${t.text};
        -webkit-font-smoothing: antialiased;
      }
      * { box-sizing: border-box; }
      .shell {
        background: ${t.bg};
        border: 1px solid ${t.border};
        border-radius: 10px;
        overflow: hidden;
      }
      .topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 14px;
        background: ${t.subtle};
        border-bottom: 1px solid ${t.border};
      }
      .topbar-left {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        min-width: 0;
      }
      .dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: ${t.muted};
        flex-shrink: 0;
      }
      .dot.live {
        background: ${t.blue};
        box-shadow: 0 0 0 3px ${t.blueSoft};
        animation: pulse 1.4s ease-in-out infinite;
      }
      .dot.ready { background: ${t.green}; }
      .dot.warn { background: ${t.amber}; }
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.35; }
      }
      .brand {
        font-weight: 600;
        font-size: 13px;
        letter-spacing: -0.01em;
      }
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 1px 7px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 550;
        border: 1px solid ${t.border};
        background: ${t.bg};
        color: ${t.muted};
      }
      .badge-blue { background: ${t.blueSoft}; color: ${t.blue}; border-color: transparent; }
      .badge-green { background: ${t.greenSoft}; color: ${t.green}; border-color: transparent; }
      .badge-amber { background: ${t.amberSoft}; color: ${t.amber}; border-color: transparent; }
      .badge-red { background: ${t.redSoft}; color: ${t.red}; border-color: transparent; }
      .topbar-right {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .seg {
        display: inline-flex;
        border: 1px solid ${t.border};
        border-radius: 7px;
        padding: 1px;
        background: ${t.bg};
      }
      .seg button {
        appearance: none;
        border: none;
        background: transparent;
        color: ${t.muted};
        font-size: 11px;
        font-weight: 550;
        padding: 3px 8px;
        border-radius: 5px;
        cursor: pointer;
      }
      .seg button.active {
        background: ${t.elevated};
        color: ${t.text};
      }
      .btn {
        appearance: none;
        border: 1px solid ${t.border};
        background: ${t.bg};
        color: ${t.text};
        border-radius: 7px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: border-color 0.15s ease, background 0.15s ease;
      }
      .btn:hover { border-color: ${t.borderStrong}; background: ${t.elevated}; }
      .btn-solid {
        background: ${t.accent};
        border-color: ${t.accent};
        color: ${t.accentFg};
      }
      .btn-solid:hover { opacity: 0.88; background: ${t.accent}; }
      .btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .content {
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .content.hidden { display: none; }
      .trace-bar {
        border: 1px solid ${t.border};
        border-radius: 8px;
        background: ${t.subtle};
        overflow: hidden;
      }
      .trace-summary {
        padding: 7px 11px;
        font-size: 12px;
        color: ${t.muted};
        display: flex;
        align-items: center;
        justify-content: space-between;
        cursor: pointer;
        user-select: none;
      }
      .trace-list {
        border-top: 1px solid ${t.border};
        padding: 8px 11px;
        display: flex;
        flex-direction: column;
        gap: 5px;
        font-size: 12px;
      }
      .trace-list.hidden { display: none; }
      .trace-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
      }
      .trace-left {
        display: flex;
        align-items: baseline;
        gap: 6px;
        min-width: 0;
      }
      .mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 11.5px;
      }
      .muted { color: ${t.muted}; }
      .bento {
        display: grid;
        grid-template-columns: 1.35fr 1fr;
        gap: 12px;
      }
      @media (max-width: 760px) {
        .bento { grid-template-columns: 1fr; }
      }
      .card {
        border: 1px solid ${t.border};
        border-radius: 8px;
        padding: 12px 13px;
        background: ${t.subtle};
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .card-label {
        font-size: 11.5px;
        font-weight: 600;
        color: ${t.muted};
        letter-spacing: 0.02em;
      }
      .headline {
        font-size: 14px;
        font-weight: 600;
        letter-spacing: -0.01em;
      }
      .chips {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      .meter {
        height: 4px;
        border-radius: 999px;
        background: ${t.border};
        overflow: hidden;
      }
      .meter-fill {
        height: 100%;
        background: ${t.text};
        border-radius: 999px;
      }
      .checklist {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 12.5px;
      }
      .file-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 8px;
        border-radius: 6px;
        border: 1px solid ${t.border};
        background: ${t.bg};
        color: ${t.blue};
        text-decoration: none;
        font-size: 11.5px;
      }
      .file-pill:hover { border-color: ${t.blue}; }
      .sim-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 9px;
        border-radius: 6px;
        background: ${t.bg};
        border: 1px solid ${t.border};
      }
      .sim-link {
        color: ${t.text};
        text-decoration: none;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sim-link:hover { color: ${t.blue}; }
      .tabs {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }
      .tab-btn {
        appearance: none;
        border: 1px solid ${t.border};
        background: ${t.bg};
        color: ${t.muted};
        padding: 3px 9px;
        border-radius: 6px;
        font-size: 11.5px;
        font-weight: 500;
        cursor: pointer;
      }
      .tab-btn.active {
        border-color: ${t.text};
        color: ${t.text};
      }
      .draft-pre {
        margin: 0;
        padding: 10px 12px;
        border-radius: 6px;
        background: ${t.bg};
        border: 1px solid ${t.border};
        white-space: pre-wrap;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 12px;
        line-height: 1.5;
        max-height: 220px;
        overflow-y: auto;
      }
      .notice {
        padding: 10px 12px;
        border-radius: 8px;
        border: 1px solid ${t.border};
        background: ${t.subtle};
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .toast {
        font-size: 11.5px;
        color: ${t.muted};
      }
    `;
  }

  function createDetailPanel(route) {
    const host = document.createElement('div');
    host.setAttribute(HOST_ATTR, route.key);
    const shadow = host.attachShadow({ mode: 'closed' });

    const styleEl = document.createElement('style');
    styleEl.textContent = buildMinimalistStyles(isDarkTheme());
    shadow.appendChild(styleEl);

    const shell = el('div', 'shell');
    const topbar = el('div', 'topbar');
    const left = el('div', 'topbar-left');
    const dot = el('span', 'dot');
    const brand = el('span', 'brand', 'Triage Agent');
    const statusBadge = el('span', 'badge', `#${route.number}`);
    left.append(dot, brand, statusBadge);

    const right = el('div', 'topbar-right');
    const modeSeg = el('div', 'seg');
    const deepBtn = el('button', 'active', 'Deep');
    const fastBtn = el('button', '', 'Fast');
    let selectedMode = 'deep';

    const setModeUI = (m) => {
      selectedMode = m === 'fast' ? 'fast' : 'deep';
      deepBtn.classList.toggle('active', selectedMode === 'deep');
      fastBtn.classList.toggle('active', selectedMode === 'fast');
    };
    deepBtn.addEventListener('click', () => setModeUI('deep'));
    fastBtn.addEventListener('click', () => setModeUI('fast'));
    modeSeg.append(deepBtn, fastBtn);

    const copilotBtn = el('button', 'btn', '侧边工作台');
    const runBtn = el('button', 'btn', '重新分析');
    const foldBtn = el('button', 'btn', '收起');
    const topToast = el('span', 'toast');
    right.append(topToast, modeSeg, copilotBtn, runBtn, foldBtn);
    topbar.append(left, right);

    const content = el('div', 'content');
    shell.append(topbar, content);
    shadow.appendChild(shell);

    let collapsed = false;
    foldBtn.addEventListener('click', () => {
      collapsed = !collapsed;
      content.classList.toggle('hidden', collapsed);
      foldBtn.textContent = collapsed ? '展开' : '收起';
    });

    copilotBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: 'openSidePanel' }, (res) => {
        if (!res?.ok && res?.hint) {
          topToast.textContent = res.hint;
          setTimeout(() => (topToast.textContent = ''), 3500);
        }
      });
    });

    function renderTraceDrawer(traceItems = [], livePhase = null, startExpanded = false) {
      const wrap = el('div', 'trace-bar');
      const sum = el('div', 'trace-summary');
      const toolCount = traceItems.filter((t) => t.kind === 'tool').length;
      const sumLeft = el(
        'span',
        '',
        livePhase
          ? livePhase
          : toolCount > 0
          ? `已完成 ${toolCount} 次仓库工具取证`
          : '直接合成结论（未调用外部工具）'
      );
      const sumRight = el('span', 'mono', startExpanded ? '收起轨迹 ▴' : '查看轨迹 ▾');
      sum.append(sumLeft, sumRight);

      const list = el('div', startExpanded ? 'trace-list' : 'trace-list hidden');

      const renderItems = (items) => {
        list.replaceChildren();
        if (items.length === 0) {
          list.appendChild(el('div', 'muted', '正在初始化调查步骤...'));
          return;
        }
        items.forEach((item) => {
          if (item.kind === 'thought') {
            list.appendChild(el('div', 'muted', `思考: ${item.text}`));
            return;
          }
          const row = el('div', 'trace-row');
          const l = el('div', 'trace-left');
          l.append(
            el('span', 'mono', item.pending ? '⋯' : item.ok ? '✓' : '!'),
            el('span', '', item.label || item.name),
            item.argsSummary ? el('span', 'mono muted', item.argsSummary) : el('span', '', '')
          );
          const r = el(
            'span',
            'muted mono',
            item.pending ? '执行中' : `${item.summary || ''}${item.durationMs ? ` · ${item.durationMs}ms` : ''}`
          );
          row.append(l, r);
          list.appendChild(row);
        });
      };

      renderItems(traceItems);

      sum.addEventListener('click', () => {
        const isHidden = list.classList.toggle('hidden');
        sumRight.textContent = isHidden ? '查看轨迹 ▾' : '收起轨迹 ▴';
      });

      wrap.append(sum, list);
      return { wrap, sumLeft, renderItems };
    }

    function renderError(errMsg) {
      dot.className = 'dot warn';
      runBtn.disabled = false;
      runBtn.textContent = '重试';
      content.replaceChildren();

      const box = el('div', 'notice');
      if (errMsg === 'NO_API_KEY') {
        statusBadge.className = 'badge badge-amber';
        statusBadge.textContent = '待配置密钥';
        box.appendChild(el('span', '', '尚未配置 LLM API Key（支持 OpenAI / DeepSeek / Gemini）。'));
        const cfgBtn = el('button', 'btn btn-solid', '前往配置');
        cfgBtn.addEventListener('click', () => chrome.runtime.sendMessage({ action: 'openOptions' }));
        box.appendChild(cfgBtn);
      } else {
        statusBadge.className = 'badge badge-red';
        statusBadge.textContent = '执行中断';
        box.appendChild(el('span', '', errMsg));
      }
      content.appendChild(box);
    }

    function renderIdle() {
      dot.className = 'dot';
      statusBadge.className = 'badge';
      statusBadge.textContent = '就绪';
      runBtn.disabled = false;
      runBtn.textContent = '开始分析';
      content.replaceChildren();

      const box = el('div', 'notice');
      box.appendChild(el('span', 'muted', '手动触发模式：Agent 将按需检索仓库标签、相似单据、源码行与近期提交。'));
      const goBtn = el('button', 'btn btn-solid', '启动 Agent 分诊');
      goBtn.addEventListener('click', () => startStreamingTriage(false));
      box.appendChild(goBtn);
      content.appendChild(box);
    }

    function renderSession(session, hasGithubToken, fromCache = false) {
      const report = session?.report || {};
      const trace = Array.isArray(session?.trace) ? session.trace : [];
      const triage = report.triage || {};
      const comp = report.completeness || {};
      const insights = report.code_insights || {};
      const similar = Array.isArray(report.verified_similar) ? report.verified_similar : [];
      const drafts = Array.isArray(report.reply_drafts) ? report.reply_drafts : [];
      const score = typeof comp.score === 'number' ? comp.score : null;

      dot.className = 'dot ready';
      runBtn.disabled = false;
      runBtn.textContent = '重跑';

      const prio = triage.priority || 'P2';
      statusBadge.className =
        prio === 'P0' || prio === 'P1'
          ? 'badge badge-red'
          : score !== null && score < 50
          ? 'badge badge-amber'
          : 'badge badge-green';
      statusBadge.textContent = [
        prio,
        report.issue_type || 'issue',
        score !== null ? `完整度 ${score}` : null,
        fromCache ? '缓存' : null
      ]
        .filter(Boolean)
        .join(' · ');

      content.replaceChildren();

      // 1. Collapsible Trace Summary
      const traceUI = renderTraceDrawer(trace, null, false);
      content.appendChild(traceUI.wrap);

      // 2. Bento Row: Triage Decision + Completeness
      const bento = el('div', 'bento');

      const decCard = el('div', 'card');
      const decHead = el('div', 'card-head');
      decHead.append(
        el('span', 'card-label', '分诊决策'),
        el('span', 'badge badge-blue', `置信度 ${triage.confidence || 'medium'}`)
      );
      decCard.appendChild(decHead);
      decCard.appendChild(el('div', 'headline', triage.action_label || triage.recommended_action || '待维护者确认'));
      if (triage.reason) {
        decCard.appendChild(el('div', 'muted', triage.reason));
      }

      const labels = Array.isArray(triage.suggested_labels) ? triage.suggested_labels : [];
      if (labels.length > 0) {
        const chipRow = el('div', 'chips');
        labels.forEach((lbl) => chipRow.appendChild(el('span', 'badge', lbl)));
        const applyBtn = el('button', 'btn', hasGithubToken ? '应用标签' : '应用标签 (需PAT)');
        const msg = el('span', 'toast');
        applyBtn.addEventListener('click', () => {
          applyBtn.disabled = true;
          chrome.runtime.sendMessage(
            {
              action: 'applyLabels',
              payload: { owner: route.owner, repo: route.repo, number: route.number, labels }
            },
            (res) => {
              applyBtn.disabled = false;
              msg.textContent = res?.ok ? '已同步标签' : res?.error || '失败';
            }
          );
        });
        chipRow.append(applyBtn, msg);
        decCard.appendChild(chipRow);
      }

      const assignees = Array.isArray(triage.suggested_assignees) ? triage.suggested_assignees.filter(Boolean) : [];
      if (assignees.length > 0) {
        const assignRow = el('div', 'chips');
        assignees.forEach((u) => assignRow.appendChild(el('span', 'badge', `@${u}`)));
        const assignBtn = el('button', 'btn', hasGithubToken ? '指派负责人' : '指派 (需PAT)');
        const aMsg = el('span', 'toast');
        assignBtn.addEventListener('click', () => {
          assignBtn.disabled = true;
          chrome.runtime.sendMessage(
            {
              action: 'assignUsers',
              payload: { owner: route.owner, repo: route.repo, number: route.number, assignees }
            },
            (res) => {
              assignBtn.disabled = false;
              aMsg.textContent = res?.ok ? '已指派' : res?.error || '失败';
            }
          );
        });
        assignRow.append(assignBtn, aMsg);
        decCard.appendChild(assignRow);
      }

      const compCard = el('div', 'card');
      const compHead = el('div', 'card-head');
      compHead.append(el('span', 'card-label', '信息完整度'), el('span', 'mono', score !== null ? `${score}/100` : '-'));
      compCard.appendChild(compHead);

      if (score !== null) {
        const meter = el('div', 'meter');
        const fill = el('div', 'meter-fill');
        fill.style.width = `${Math.max(4, Math.min(100, score))}%`;
        meter.appendChild(fill);
        compCard.appendChild(meter);
      }

      const cl = el('ul', 'checklist');
      (comp.missing || []).forEach((m) => {
        const li = el('li', '', `• 缺失：${m}`);
        li.style.fontWeight = '550';
        cl.appendChild(li);
      });
      (comp.present || []).slice(0, 4).forEach((p) => {
        cl.appendChild(el('li', 'muted', `✓ ${p}`));
      });
      compCard.appendChild(cl);

      bento.append(decCard, compCard);
      content.appendChild(bento);

      // 3. Summary & Code Localization Card
      const codeCard = el('div', 'card');
      const codeHead = el('div', 'card-head');
      codeHead.appendChild(el('span', 'card-label', '问题摘要与源码级洞察'));
      if (insights.suspected_regression) {
        codeHead.appendChild(el('span', 'badge badge-amber', `疑似回归: ${insights.suspected_regression}`));
      } else if (insights.good_first_issue_fit) {
        codeHead.appendChild(el('span', 'badge badge-green', '适合 Good First Issue'));
      }
      codeCard.appendChild(codeHead);

      if (report.summary) {
        codeCard.appendChild(el('div', '', report.summary));
      }
      if (insights.root_cause_hypothesis) {
        codeCard.appendChild(el('div', 'muted', insights.root_cause_hypothesis));
      }

      const files = Array.isArray(insights.suspected_files) ? insights.suspected_files : [];
      if (files.length > 0) {
        const fRow = el('div', 'chips');
        files.forEach((f) => {
          const a = el('a', 'file-pill mono', `${f.path}${f.lines ? ` · ${f.lines}` : ''} ↗`);
          a.href = f.permalink || `https://github.com/${route.owner}/${route.repo}/blob/HEAD/${f.path}`;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          if (f.note) a.title = f.note;
          fRow.appendChild(a);
        });
        codeCard.appendChild(fRow);
      }

      if (insights.contributor_guide) {
        const guideBtn = el('button', 'btn', '填入贡献者修复指引 (Mentor Guide)');
        guideBtn.style.alignSelf = 'flex-start';
        guideBtn.addEventListener('click', () => {
          const ok = insertIntoCommentBox(insights.contributor_guide);
          guideBtn.textContent = ok ? '已填入评论框' : '未找到评论框';
          setTimeout(() => (guideBtn.textContent = '填入贡献者修复指引 (Mentor Guide)'), 1600);
        });
        codeCard.appendChild(guideBtn);
      }

      content.appendChild(codeCard);

      // 4. Verified Similar Issues / PRs (only rendered if non-empty)
      if (similar.length > 0) {
        const simCard = el('div', 'card');
        simCard.appendChild(el('div', 'card-label', `已核验关联单据 (${similar.length})`));
        similar.forEach((item) => {
          const row = el('div', 'sim-row');
          const l = el('div', 'topbar-left');
          l.append(
            el('span', 'badge', `${item.isPR ? 'PR' : '#'} ${item.number} · ${item.relation || item.state}`),
            (() => {
              const link = el('a', 'sim-link', item.title);
              link.href = item.url || `https://github.com/${route.owner}/${route.repo}/issues/${item.number}`;
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
              return link;
            })()
          );
          const citeBtn = el('button', 'btn', '引用');
          citeBtn.addEventListener('click', () => {
            const ok = insertIntoCommentBox(
              `Thanks for reporting this! After checking, this appears related to #${item.number}${item.note ? ` (${item.note})` : ''}.`
            );
            citeBtn.textContent = ok ? '已填入' : '无评论框';
            setTimeout(() => (citeBtn.textContent = '引用'), 1400);
          });
          row.append(l, citeBtn);
          simCard.appendChild(row);
        });
        content.appendChild(simCard);
      }

      // 5. Tabbed Reply Drafts
      if (drafts.length > 0) {
        const draftCard = el('div', 'card');
        const head = el('div', 'card-head');
        const tabs = el('div', 'tabs');
        const actions = el('div', 'topbar-right');
        const copyBtn = el('button', 'btn', '复制');
        const insertBtn = el('button', 'btn btn-solid', '填入评论框');
        actions.append(copyBtn, insertBtn);
        head.append(tabs, actions);

        const pre = el('pre', 'draft-pre', drafts[0].body || '');
        let activeIdx = 0;

        const selectDraft = (idx) => {
          activeIdx = idx;
          pre.textContent = drafts[idx]?.body || '';
          Array.from(tabs.children).forEach((b, i) => b.classList.toggle('active', i === idx));
        };

        drafts.forEach((d, idx) => {
          const tb = el('button', idx === 0 ? 'tab-btn active' : 'tab-btn', d.scenario || `方案 ${idx + 1}`);
          tb.addEventListener('click', () => selectDraft(idx));
          tabs.appendChild(tb);
        });

        copyBtn.addEventListener('click', async () => {
          await navigator.clipboard.writeText(drafts[activeIdx]?.body || '');
          copyBtn.textContent = '已复制';
          setTimeout(() => (copyBtn.textContent = '复制'), 1400);
        });

        insertBtn.addEventListener('click', () => {
          const ok = insertIntoCommentBox(drafts[activeIdx]?.body || '');
          insertBtn.textContent = ok ? '已填入' : '未找到评论框';
          setTimeout(() => (insertBtn.textContent = '填入评论框'), 1400);
        });

        draftCard.append(head, pre);
        content.appendChild(draftCard);
      }
    }

    function startStreamingTriage(forceRefresh = false) {
      const parsed = extractStructuredIssue();
      if (!parsed) {
        renderError('未能提取到当前 Issue 页面内容，请稍后重试。');
        return;
      }

      if (activePort) {
        activePort.disconnect();
        activePort = null;
      }

      dot.className = 'dot live';
      statusBadge.className = 'badge badge-blue';
      statusBadge.textContent = selectedMode === 'fast' ? 'Fast 分析中' : 'Agent 调查中';
      runBtn.disabled = true;

      const liveItems = [];
      content.replaceChildren();
      const liveTrace = renderTraceDrawer(liveItems, '正在连接 Agent Runtime...', true);
      content.appendChild(liveTrace.wrap);

      const port = chrome.runtime.connect({ name: 'triage-agent-port' });
      activePort = port;

      port.onMessage.addListener((msg) => {
        if (msg.type === 'agent_event') {
          const ev = msg.event;
          if (ev.type === 'phase') {
            liveTrace.sumLeft.textContent = ev.message;
          } else if (ev.type === 'thought') {
            liveItems.push({ kind: 'thought', text: ev.text });
            liveTrace.renderItems(liveItems);
          } else if (ev.type === 'tool_start') {
            liveItems.push({
              kind: 'tool',
              callId: ev.callId,
              name: ev.name,
              label: ev.label,
              argsSummary: ev.argsSummary,
              pending: true
            });
            liveTrace.renderItems(liveItems);
          } else if (ev.type === 'tool_end') {
            const idx = liveItems.findIndex((x) => x.callId === ev.callId);
            const updated = {
              kind: 'tool',
              callId: ev.callId,
              name: ev.name,
              label: ev.label,
              argsSummary: ev.argsSummary,
              ok: ev.ok,
              durationMs: ev.durationMs,
              summary: ev.summary,
              pending: false
            };
            if (idx >= 0) liveItems[idx] = updated;
            else liveItems.push(updated);
            liveTrace.renderItems(liveItems);
          }
        } else if (msg.type === 'triage_complete') {
          renderSession(msg.session, msg.hasGithubToken, msg.fromCache);
          port.disconnect();
          if (activePort === port) activePort = null;
        } else if (msg.type === 'triage_error') {
          renderError(msg.error || '分析失败');
          port.disconnect();
          if (activePort === port) activePort = null;
        }
      });

      port.postMessage({
        cmd: 'startTriage',
        mode: selectedMode,
        forceRefresh,
        issuePayload: {
          owner: route.owner,
          repo: route.repo,
          number: route.number,
          title: parsed.title,
          fingerprint: parsed.fingerprint,
          extracted: parsed.extracted
        }
      });
    }

    runBtn.addEventListener('click', () => startStreamingTriage(true));

    return {
      host,
      setModeUI,
      renderIdle,
      renderSession,
      startStreamingTriage
    };
  }

  // Minimalist Batch Quick-Triage Bar on /owner/repo/issues list page
  function mountIssueListEnhancer(route) {
    if (document.querySelector(`[${LIST_BAR_ATTR}="${route.key}"]`)) return;

    const listAnchor =
      document.querySelector('[data-testid="list-view-items"]') ||
      document.querySelector('.js-navigation-container') ||
      document.querySelector('#repo-content-turbo-frame [role="list"]');

    if (!listAnchor) return;

    const host = document.createElement('div');
    host.setAttribute(LIST_BAR_ATTR, route.key);
    const shadow = host.attachShadow({ mode: 'closed' });
    const dark = isDarkTheme();

    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block;
        margin-bottom: 10px;
        font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
      }
      .bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 7px 12px;
        border-radius: 8px;
        border: 1px solid ${dark ? '#262b36' : '#e5e7eb'};
        background: ${dark ? '#111318' : '#ffffff'};
        color: ${dark ? '#eceff4' : '#111827'};
        font-size: 12.5px;
      }
      .muted { color: ${dark ? '#8b93a5' : '#6b7280'}; }
      .btn {
        border: 1px solid ${dark ? '#384050' : '#d1d5db'};
        background: ${dark ? '#eceff4' : '#111827'};
        color: ${dark ? '#111318' : '#ffffff'};
        border-radius: 6px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 550;
        cursor: pointer;
      }
      .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    `;
    shadow.appendChild(style);

    const bar = el('div', 'bar');
    const info = el('span', 'muted', 'Triage Agent · 批量快筛当前列表页 Issue 优先级与类别');
    const scanBtn = el('button', 'btn', '批量快筛本页');
    bar.append(info, scanBtn);
    shadow.appendChild(bar);

    listAnchor.parentNode.insertBefore(host, listAnchor);

    scanBtn.addEventListener('click', () => {
      const links = Array.from(
        document.querySelectorAll(`a[href^="/${route.owner}/${route.repo}/issues/"]`)
      ).filter((a) => {
        const href = a.getAttribute('href') || '';
        return /^\/[^/]+\/[^/]+\/issues\/\d+$/.test(href) && (a.innerText || '').trim().length > 3;
      });

      const seenNums = new Set();
      const items = [];
      const linkMap = new Map();

      for (const a of links) {
        const m = a.getAttribute('href').match(/\/issues\/(\d+)$/);
        if (!m) continue;
        const num = Number(m[1]);
        if (seenNums.has(num)) continue;
        seenNums.add(num);
        linkMap.set(num, a);
        items.push({ number: num, title: a.innerText.trim().slice(0, 180) });
        if (items.length >= 12) break;
      }

      if (items.length === 0) {
        info.textContent = '未检测到可快筛的 Issue 条目';
        return;
      }

      scanBtn.disabled = true;
      scanBtn.textContent = '快筛中...';

      chrome.runtime.sendMessage(
        {
          action: 'batchListTriage',
          payload: { owner: route.owner, repo: route.repo, issues: items }
        },
        (res) => {
          scanBtn.disabled = false;
          scanBtn.textContent = '重新快筛';

          if (!res?.ok || !res.results) {
            info.textContent = res?.error === 'NO_API_KEY' ? '请先在插件设置中配置 API Key' : `快筛失败: ${res?.error || ''}`;
            return;
          }

          let count = 0;
          for (const [numStr, badge] of Object.entries(res.results)) {
            const anchor = linkMap.get(Number(numStr));
            if (!anchor || !badge) continue;
            anchor.parentElement?.querySelectorAll(`[${LIST_BADGE_ATTR}]`).forEach((n) => n.remove());

            const pill = document.createElement('span');
            pill.setAttribute(LIST_BADGE_ATTR, numStr);
            pill.textContent = badge.badge_text || `${badge.priority || 'P2'} · ${badge.category || 'issue'}`;
            if (badge.tip) pill.title = `${badge.tip}${badge.suggested_label ? ` (建议标签: ${badge.suggested_label})` : ''}`;

            const isHigh = badge.priority === 'P0' || badge.priority === 'P1';
            Object.assign(pill.style, {
              display: 'inline-block',
              marginLeft: '8px',
              padding: '1px 7px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: '600',
              verticalAlign: 'middle',
              background: isHigh ? (dark ? 'rgba(248,113,113,0.16)' : '#fef2f2') : dark ? '#1c2029' : '#f3f4f6',
              color: isHigh ? (dark ? '#f87171' : '#dc2626') : dark ? '#eceff4' : '#374151',
              border: `1px solid ${isHigh ? 'transparent' : dark ? '#30363d' : '#e5e7eb'}`
            });
            anchor.insertAdjacentElement('afterend', pill);
            count++;
          }
          info.textContent = `已完成 ${count} 条 Issue 快筛（悬停徽章可看具体原因与推荐标签）`;
        }
      );
    });
  }

  function cleanupInjectedNodes() {
    if (activePort) {
      activePort.disconnect();
      activePort = null;
    }
    currentPanelSync = null;
    document.querySelectorAll(`[${HOST_ATTR}], [${LIST_BAR_ATTR}]`).forEach((n) => n.remove());
  }

  function mountForCurrentRoute(attempt = 0) {
    const route = parseRoute();
    if (!route) {
      mountedRouteKey = null;
      cleanupInjectedNodes();
      return;
    }

    if (route.kind === 'list') {
      if (mountedRouteKey !== route.key) {
        cleanupInjectedNodes();
        mountedRouteKey = route.key;
      }
      mountIssueListEnhancer(route);
      return;
    }

    // Detail page
    if (
      mountedRouteKey === route.key &&
      document.querySelector(`[${HOST_ATTR}="${route.key}"]`)
    ) {
      return;
    }

    const anchor =
      document.querySelector('[data-testid="issue-header"]') ||
      document.querySelector('.gh-header') ||
      document.querySelector('#show_issue .gh-header-show') ||
      document.querySelector('h1')?.closest('div');
    const parsed = extractStructuredIssue();

    if ((!anchor || !parsed) && attempt < 12) {
      setTimeout(() => mountForCurrentRoute(attempt + 1), 250);
      return;
    }
    if (!anchor || !parsed) return;

    cleanupInjectedNodes();
    mountedRouteKey = route.key;

    const panel = createDetailPanel(route);
    anchor.parentNode.insertBefore(panel.host, anchor.nextSibling);

    currentPanelSync = () => {
      chrome.runtime.sendMessage(
        {
          action: 'getSession',
          payload: {
            owner: route.owner,
            repo: route.repo,
            number: route.number
          }
        },
        (res) => {
          if (res?.ok && res.session?.report) {
            panel.renderSession(res.session, res.hasGithubToken, true);
          }
        }
      );
    };

    chrome.runtime.sendMessage({ action: 'getSettings' }, (sRes) => {
      if (chrome.runtime.lastError) return;
      const settings = sRes?.settings || {};
      panel.setModeUI(settings.defaultMode || 'deep');

      // Check existing cached session first
      chrome.runtime.sendMessage(
        {
          action: 'getSession',
          payload: {
            owner: route.owner,
            repo: route.repo,
            number: route.number,
            fingerprint: parsed.fingerprint
          }
        },
        (cRes) => {
          if (cRes?.ok && cRes.session?.report) {
            panel.renderSession(cRes.session, cRes.hasGithubToken, true);
            return;
          }
          if (settings.autoAnalyze !== false) {
            panel.startStreamingTriage(false);
          } else {
            panel.renderIdle();
          }
        }
      );
    });
  }

  // Bridge for Side Panel requests
  chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
    if (req.type === 'SESSION_UPDATED') {
      const route = parseRoute();
      if (route?.kind === 'detail' && `${route.owner}/${route.repo}#${route.number}` === req.issueKey) {
        currentPanelSync?.();
      }
      return false;
    }

    if (req.action === 'getPageIssuePayload') {
      const route = parseRoute();
      if (!route || route.kind !== 'detail') {
        sendResponse({ ok: false, reason: 'NOT_ISSUE_DETAIL' });
        return false;
      }
      const parsed = extractStructuredIssue();
      if (!parsed) {
        sendResponse({ ok: false, reason: 'DOM_NOT_READY' });
        return false;
      }
      sendResponse({
        ok: true,
        issuePayload: {
          owner: route.owner,
          repo: route.repo,
          number: route.number,
          title: parsed.title,
          fingerprint: parsed.fingerprint,
          extracted: parsed.extracted
        }
      });
      return false;
    }

    if (req.action === 'insertCommentDraft') {
      const ok = insertIntoCommentBox(req.text || '');
      sendResponse({ ok });
      return false;
    }

    return false;
  });

  // SPA / Turbo navigation observer
  let lastHref = window.location.href;
  setInterval(() => {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      mountForCurrentRoute(0);
    }
  }, 550);

  window.addEventListener('turbo:load', () => mountForCurrentRoute(0));
  window.addEventListener('popstate', () => mountForCurrentRoute(0));

  mountForCurrentRoute(0);
})();
