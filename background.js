// background.js

import { getSettings, testLLMConnection, invokeAgentStep, createConversationState, DEFAULT_SETTINGS } from './agent/llmClient.js';
import {
  runIssueTriageAgent,
  runSidePanelChatTurn,
  runBatchListTriage
} from './agent/runtime.js';
import {
  applyIssueLabels,
  assignIssueUsers,
  parseGithubUrlContext,
  fetchIssuePayloadWithFallback,
  discoverContributableIssues,
  expandContributorDirectionQuery
} from './utils/github.js';
import {
  getTriageSession,
  saveTriageSession,
  appendChatTurn,
  getCachedListTriage,
  saveCachedListTriage,
  clearAllTriageCache
} from './utils/cache.js';

const LAST_GITHUB_TAB_KEY = 'last_active_github_tab_v1';

function getSessionStore() {
  return chrome.storage?.session || chrome.storage.local;
}

async function recordGithubTabIfValid(tab) {
  if (!tab?.url) return;
  const parsed = parseGithubUrlContext(tab.url);
  if (!parsed) return;
  try {
    await getSessionStore().set({
      [LAST_GITHUB_TAB_KEY]: {
        tabId: tab.id || null,
        windowId: tab.windowId || null,
        url: tab.url,
        title: tab.title || '',
        parsed,
        updatedAt: Date.now()
      }
    });
  } catch {
    // Ignore transient storage errors
  }
}

async function configureSidePanel() {
  try {
    if (chrome.sidePanel?.setPanelBehavior) {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    }
  } catch (err) {
    console.warn('setPanelBehavior warning:', err);
  }
}

configureSidePanel();

// Track most recently focused GitHub Issue / Repo tab (persisted in chrome.storage.session per MV3 rules)
chrome.tabs?.onActivated?.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    await recordGithubTabIfValid(tab);
  } catch {
    // Tab may have closed
  }
});

chrome.tabs?.onUpdated?.addListener(async (_tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    await recordGithubTabIfValid(tab);
  }
});

// Fallback for customized Chromium browsers (e.g. Quark) if sidePanel click behavior is unsupported
if (chrome.action?.onClicked) {
  chrome.action.onClicked.addListener(async (tab) => {
    await recordGithubTabIfValid(tab);
    try {
      if (chrome.sidePanel?.open && tab?.windowId) {
        await chrome.sidePanel.open({ windowId: tab.windowId });
        return;
      }
    } catch {
      // Fall through to standalone workspace tab with explicit source tab context
    }
    const params = new URLSearchParams();
    if (tab?.id) params.set('sourceTabId', String(tab.id));
    if (tab?.url) params.set('sourceUrl', tab.url);
    const qs = params.toString();
    await chrome.tabs.create({
      url: chrome.runtime.getURL(`sidepanel/sidepanel.html${qs ? `?${qs}` : ''}`)
    });
  });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  await configureSidePanel();
  if (details.reason === 'install') {
    await chrome.tabs.create({
      url: chrome.runtime.getURL('options/options.html?installed=1')
    });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'open-side-panel') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await recordGithubTabIfValid(tab);
    if (tab?.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
  }
});

function broadcastSessionUpdate(issueKey, role) {
  chrome.runtime.sendMessage({ type: 'SESSION_UPDATED', issueKey, role }).catch(() => {});
}

// Long-lived streaming Port for ReAct Agent trace & Side Panel chat
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'triage-agent-port') return;

  let activeAbortController = null;
  let disconnected = false;

  const safePost = (msg) => {
    if (disconnected) return;
    try {
      port.postMessage(msg);
    } catch {
      disconnected = true;
    }
  };

  port.onDisconnect.addListener(() => {
    disconnected = true;
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
  });

  port.onMessage.addListener(async (msg) => {
    if (msg.cmd === 'abort') {
      if (activeAbortController) {
        activeAbortController.abort();
        activeAbortController = null;
      }
      return;
    }

    if (msg.cmd === 'startTriage') {
      if (activeAbortController) activeAbortController.abort();
      const abortController = new AbortController();
      activeAbortController = abortController;

      const { issuePayload, mode: requestedMode, role: requestedRole, forceRefresh = false } = msg;
      const { owner, repo, number, title, fingerprint } = issuePayload;

      try {
        const settings = await getSettings();
        const mode = requestedMode || settings.defaultMode || 'deep';
        const role = requestedRole || settings.defaultRole || 'maintainer';

        if (!forceRefresh) {
          const cached = await getTriageSession(owner, repo, number, fingerprint, role);
          if (cached?.report) {
            safePost({
              type: 'triage_complete',
              fromCache: true,
              session: cached,
              role,
              hasGithubToken: Boolean(settings.githubToken?.trim())
            });
            return;
          }
        }

        const { report, trace } = await runIssueTriageAgent({
          issuePayload,
          settings,
          mode,
          role,
          signal: abortController.signal,
          onEvent: (evt) => safePost({ type: 'agent_event', event: evt })
        });

        const savedSession = await saveTriageSession(
          owner,
          repo,
          number,
          {
            owner,
            repo,
            number,
            title,
            fingerprint,
            mode,
            role,
            report,
            trace,
            analyzedAt: Date.now()
          },
          role
        );

        safePost({
          type: 'triage_complete',
          fromCache: false,
          session: savedSession,
          role,
          hasGithubToken: Boolean(settings.githubToken?.trim())
        });

        broadcastSessionUpdate(`${owner}/${repo}#${number}`, role);
      } catch (err) {
        safePost({
          type: 'triage_error',
          error: err?.message || 'Agent 执行失败'
        });
      } finally {
        if (activeAbortController === abortController) {
          activeAbortController = null;
        }
      }
      return;
    }

    if (msg.cmd === 'chatTurn') {
      if (activeAbortController) activeAbortController.abort();
      const abortController = new AbortController();
      activeAbortController = abortController;

      const { issuePayload, userMessage, role: requestedRole } = msg;
      const { owner, repo, number } = issuePayload;

      try {
        const settings = await getSettings();
        const role = requestedRole || settings.defaultRole || 'maintainer';
        const existingSession = await getTriageSession(owner, repo, number, null, role);

        const { answer, trace } = await runSidePanelChatTurn({
          issuePayload,
          existingSession,
          userMessage,
          role,
          settings,
          signal: abortController.signal,
          onEvent: (evt) => safePost({ type: 'agent_event', event: evt })
        });

        const updatedSession = await appendChatTurn(
          owner,
          repo,
          number,
          userMessage,
          answer,
          trace,
          role
        );
        safePost({
          type: 'chat_complete',
          answer,
          trace,
          role,
          session: updatedSession
        });
      } catch (err) {
        safePost({
          type: 'chat_error',
          error: err?.message || '对话请求失败'
        });
      } finally {
        if (activeAbortController === abortController) {
          activeAbortController = null;
        }
      }
    }
  });
});

function hasUsableAuth(s) {
  const isLocal = s.provider === 'openai' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(s.baseUrl || '');
  return isLocal || Boolean(s.apiKey?.trim());
}

async function translateCustomChineseDirectionIfNeeded(direction, settings) {
  const raw = String(direction || '').trim();
  if (!raw || !/[\u4e00-\u9fa5]/.test(raw)) return '';
  const localExpanded = expandContributorDirectionQuery(raw);
  if (localExpanded.matchedLabels.length > 0) return '';
  if (!hasUsableAuth(settings)) return '';

  try {
    const conv = createConversationState(`Convert this developer interest into 2-4 concise English GitHub issue search keywords joined by OR (output ONLY the query string, e.g. "(state OR form OR validation)", no markdown):\n${raw}`);
    const res = await invokeAgentStep({
      systemPrompt: 'You translate developer topic descriptions into concise English GitHub search keyword clauses.',
      conversation: conv,
      tools: [],
      allowTools: false,
      expectJson: false,
      settings
    });
    const out = (res.text || '').replace(/[\r\n`]+/g, ' ').trim();
    return out.length > 1 && out.length <= 80 ? out : '';
  } catch {
    return '';
  }
}

// Standard request/response actions
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  (async () => {
    try {
      switch (request.action) {
        case 'getSettings': {
          const s = await getSettings();
          sendResponse({
            ok: true,
            settings: {
              preset: s.preset || 'deepseek',
              autoAnalyze: s.autoAnalyze,
              defaultMode: s.defaultMode || 'deep',
              defaultRole: s.defaultRole || 'maintainer',
              maxAgentSteps: s.maxAgentSteps || 5,
              hasApiKey: hasUsableAuth(s),
              hasGithubToken: Boolean(s.githubToken?.trim()),
              provider: s.provider,
              baseUrl: s.baseUrl,
              model: s.model,
              language: s.language
            }
          });
          break;
        }
        case 'getLastGithubTab': {
          const stored = await getSessionStore().get(LAST_GITHUB_TAB_KEY);
          sendResponse({ ok: true, lastTab: stored?.[LAST_GITHUB_TAB_KEY] || null });
          break;
        }
        case 'fetchIssuePayload': {
          const { owner, repo, number, fallbackTitle = '' } = request.payload || {};
          const s = await getSettings();
          const issuePayload = await fetchIssuePayloadWithFallback(
            owner,
            repo,
            number,
            s.githubToken,
            fallbackTitle
          );
          sendResponse({ ok: Boolean(issuePayload), issuePayload });
          break;
        }
        case 'discoverIssues': {
          const s = await getSettings();
          const params = request.payload || {};
          const extraKeywords = await translateCustomChineseDirectionIfNeeded(params.direction, s);
          const discovery = await discoverContributableIssues(
            { ...params, extraKeywords },
            s.githubToken
          );
          sendResponse({ ok: true, ...discovery });
          break;
        }
        case 'saveQuickSetup': {
          const incoming = request.payload || {};
          const current = await chrome.storage.sync.get(DEFAULT_SETTINGS);
          const merged = { ...DEFAULT_SETTINGS, ...current, ...incoming };
          await chrome.storage.sync.set(merged);
          sendResponse({ ok: true });
          break;
        }
        case 'testConnection': {
          const current = await getSettings();
          const candidate = { ...current, ...(request.payload || {}) };
          const result = await testLLMConnection(candidate);
          sendResponse({ ok: true, ...result });
          break;
        }
        case 'getSession': {
          const { owner, repo, number, fingerprint, role } = request.payload || {};
          const s = await getSettings();
          const targetRole = role || s.defaultRole || 'maintainer';
          const session = await getTriageSession(owner, repo, number, fingerprint || null, targetRole);
          sendResponse({
            ok: true,
            session,
            role: targetRole,
            hasGithubToken: Boolean(s.githubToken?.trim())
          });
          break;
        }
        case 'applyLabels': {
          const s = await getSettings();
          const { owner, repo, number, labels } = request.payload;
          const applied = await applyIssueLabels(owner, repo, number, labels, s.githubToken);
          sendResponse({ ok: true, applied });
          break;
        }
        case 'assignUsers': {
          const s = await getSettings();
          const { owner, repo, number, assignees } = request.payload;
          const assigned = await assignIssueUsers(owner, repo, number, assignees, s.githubToken);
          sendResponse({ ok: true, assigned });
          break;
        }
        case 'batchListTriage': {
          const s = await getSettings();
          const { owner, repo, issues, role: reqRole } = request.payload;
          const role = reqRole || s.defaultRole || 'maintainer';
          const nums = issues.map((i) => i.number);
          const cachedMap = await getCachedListTriage(owner, repo, nums, role);
          const uncached = issues.filter((i) => !cachedMap[i.number]);

          if (uncached.length > 0) {
            const freshItems = await runBatchListTriage({
              owner,
              repo,
              issues: uncached,
              role,
              settings: s
            });
            await saveCachedListTriage(owner, repo, freshItems, role);
            for (const item of freshItems) {
              cachedMap[item.number] = item;
            }
          }
          sendResponse({ ok: true, results: cachedMap, role });
          break;
        }
        case 'openSidePanel': {
          const tabId = sender?.tab?.id;
          const windowId = sender?.tab?.windowId;
          if (sender?.tab) await recordGithubTabIfValid(sender.tab);
          try {
            if (tabId) {
              await chrome.sidePanel.open({ tabId });
            } else if (windowId) {
              await chrome.sidePanel.open({ windowId });
            }
            sendResponse({ ok: true });
          } catch {
            sendResponse({
              ok: false,
              hint: '请点击浏览器右上角插件图标（或按 Alt+Shift+I）打开右侧工作台'
            });
          }
          break;
        }
        case 'openOptions': {
          await chrome.runtime.openOptionsPage();
          sendResponse({ ok: true });
          break;
        }
        case 'clearCache': {
          const count = await clearAllTriageCache();
          sendResponse({ ok: true, count });
          break;
        }
        default:
          sendResponse({ ok: false, error: `Unknown action: ${request.action}` });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || 'Service worker error' });
    }
  })();

  return true;
});
