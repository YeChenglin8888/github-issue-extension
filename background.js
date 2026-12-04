// background.js

import { getSettings } from './agent/llmClient.js';
import {
  runIssueTriageAgent,
  runSidePanelChatTurn,
  runBatchListTriage
} from './agent/runtime.js';
import { applyIssueLabels, assignIssueUsers } from './utils/github.js';
import {
  getTriageSession,
  saveTriageSession,
  appendChatTurn,
  getCachedListTriage,
  saveCachedListTriage,
  clearAllTriageCache
} from './utils/cache.js';

// Configure toolbar action click to directly open the right-hand Side Panel
async function configureSidePanel() {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (err) {
    console.warn('setPanelBehavior warning:', err);
  }
}

configureSidePanel();

chrome.runtime.onInstalled.addListener(() => {
  configureSidePanel();
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'open-side-panel') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
  }
});

function broadcastSessionUpdate(issueKey) {
  chrome.runtime.sendMessage({ type: 'SESSION_UPDATED', issueKey }).catch(() => {});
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

      const { issuePayload, mode: requestedMode, forceRefresh = false } = msg;
      const { owner, repo, number, title, fingerprint } = issuePayload;

      try {
        const settings = await getSettings();
        const mode = requestedMode || settings.defaultMode || 'deep';

        if (!forceRefresh) {
          const cached = await getTriageSession(owner, repo, number, fingerprint);
          if (cached?.report) {
            safePost({
              type: 'triage_complete',
              fromCache: true,
              session: cached,
              hasGithubToken: Boolean(settings.githubToken?.trim())
            });
            return;
          }
        }

        const { report, trace } = await runIssueTriageAgent({
          issuePayload,
          settings,
          mode,
          signal: abortController.signal,
          onEvent: (evt) => safePost({ type: 'agent_event', event: evt })
        });

        const savedSession = await saveTriageSession(owner, repo, number, {
          owner,
          repo,
          number,
          title,
          fingerprint,
          mode,
          report,
          trace,
          analyzedAt: Date.now()
        });

        safePost({
          type: 'triage_complete',
          fromCache: false,
          session: savedSession,
          hasGithubToken: Boolean(settings.githubToken?.trim())
        });

        broadcastSessionUpdate(`${owner}/${repo}#${number}`);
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

      const { issuePayload, userMessage } = msg;
      const { owner, repo, number } = issuePayload;

      try {
        const settings = await getSettings();
        const existingSession = await getTriageSession(owner, repo, number);

        const { answer, trace } = await runSidePanelChatTurn({
          issuePayload,
          existingSession,
          userMessage,
          settings,
          signal: abortController.signal,
          onEvent: (evt) => safePost({ type: 'agent_event', event: evt })
        });

        const updatedSession = await appendChatTurn(owner, repo, number, userMessage, answer, trace);
        safePost({
          type: 'chat_complete',
          answer,
          trace,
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
              autoAnalyze: s.autoAnalyze,
              defaultMode: s.defaultMode || 'deep',
              maxAgentSteps: s.maxAgentSteps || 5,
              hasApiKey: Boolean(s.apiKey?.trim()),
              hasGithubToken: Boolean(s.githubToken?.trim()),
              provider: s.provider,
              model: s.model,
              language: s.language
            }
          });
          break;
        }
        case 'getSession': {
          const { owner, repo, number, fingerprint } = request.payload || {};
          const s = await getSettings();
          const session = await getTriageSession(owner, repo, number, fingerprint || null);
          sendResponse({
            ok: true,
            session,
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
          const { owner, repo, issues } = request.payload;
          const nums = issues.map((i) => i.number);
          const cachedMap = await getCachedListTriage(owner, repo, nums);
          const uncached = issues.filter((i) => !cachedMap[i.number]);

          if (uncached.length > 0) {
            const freshItems = await runBatchListTriage({
              owner,
              repo,
              issues: uncached,
              settings: s
            });
            await saveCachedListTriage(owner, repo, freshItems);
            for (const item of freshItems) {
              cachedMap[item.number] = item;
            }
          }
          sendResponse({ ok: true, results: cachedMap });
          break;
        }
        case 'openSidePanel': {
          const tabId = sender?.tab?.id;
          const windowId = sender?.tab?.windowId;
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
