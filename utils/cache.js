// utils/cache.js

const SESSION_PREFIX = 'triage_session:';
const LIST_PREFIX = 'triage_list:';
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function makeSessionKey(owner, repo, issueNumber) {
  return `${SESSION_PREFIX}${owner}/${repo}#${issueNumber}`;
}

export async function getTriageSession(owner, repo, issueNumber, fingerprint = null) {
  const key = makeSessionKey(owner, repo, issueNumber);
  const result = await chrome.storage.local.get(key);
  const entry = result[key];
  if (!entry) return null;

  if (Date.now() - entry.timestamp > DEFAULT_TTL_MS) {
    return null;
  }
  if (fingerprint && entry.fingerprint && entry.fingerprint !== fingerprint) {
    return null;
  }
  return entry;
}

export async function saveTriageSession(owner, repo, issueNumber, sessionData) {
  const key = makeSessionKey(owner, repo, issueNumber);
  const existing = (await chrome.storage.local.get(key))[key] || {};
  const merged = {
    ...existing,
    ...sessionData,
    issueKey: `${owner}/${repo}#${issueNumber}`,
    timestamp: Date.now()
  };
  await chrome.storage.local.set({ [key]: merged });
  return merged;
}

export async function appendChatTurn(owner, repo, issueNumber, userMsg, assistantMsg, newTrace = []) {
  const key = makeSessionKey(owner, repo, issueNumber);
  const existing = (await chrome.storage.local.get(key))[key] || {
    issueKey: `${owner}/${repo}#${issueNumber}`,
    chatHistory: [],
    trace: []
  };
  const chatHistory = Array.isArray(existing.chatHistory) ? [...existing.chatHistory] : [];
  chatHistory.push(
    { role: 'user', content: userMsg, ts: Date.now() },
    { role: 'assistant', content: assistantMsg, trace: newTrace, ts: Date.now() }
  );
  const updated = {
    ...existing,
    chatHistory: chatHistory.slice(-24),
    timestamp: Date.now()
  };
  await chrome.storage.local.set({ [key]: updated });
  return updated;
}

export async function getCachedListTriage(owner, repo, issueNumbers) {
  const keys = issueNumbers.map((n) => `${LIST_PREFIX}${owner}/${repo}#${n}`);
  const stored = await chrome.storage.local.get(keys);
  const hitMap = {};
  for (const n of issueNumbers) {
    const entry = stored[`${LIST_PREFIX}${owner}/${repo}#${n}`];
    if (entry && Date.now() - entry.timestamp < DEFAULT_TTL_MS) {
      hitMap[n] = entry.badge;
    }
  }
  return hitMap;
}

export async function saveCachedListTriage(owner, repo, items) {
  const toSet = {};
  for (const item of items) {
    toSet[`${LIST_PREFIX}${owner}/${repo}#${item.number}`] = {
      timestamp: Date.now(),
      badge: item
    };
  }
  if (Object.keys(toSet).length > 0) {
    await chrome.storage.local.set(toSet);
  }
}

export async function clearAllTriageCache() {
  const all = await chrome.storage.local.get(null);
  const keysToRemove = Object.keys(all).filter(
    (k) => k.startsWith(SESSION_PREFIX) || k.startsWith(LIST_PREFIX)
  );
  if (keysToRemove.length > 0) {
    await chrome.storage.local.remove(keysToRemove);
  }
  return keysToRemove.length;
}
