// utils/github.js

const GITHUB_API_BASE = 'https://api.github.com';
const treeCache = new Map();
const branchCache = new Map();

function buildHeaders(githubToken) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (githubToken && githubToken.trim()) {
    headers.Authorization = `Bearer ${githubToken.trim()}`;
  }
  return headers;
}

function decodeBase64Utf8(base64Str) {
  const cleaned = (base64Str || '').replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

export async function getDefaultBranch(owner, repo, githubToken) {
  const key = `${owner}/${repo}`;
  if (branchCache.has(key)) return branchCache.get(key);
  try {
    const res = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}`, {
      headers: buildHeaders(githubToken)
    });
    if (!res.ok) return 'main';
    const data = await res.json();
    const branch = data.default_branch || 'main';
    branchCache.set(key, branch);
    return branch;
  } catch {
    return 'main';
  }
}

export async function fetchRepoLabels(owner, repo, githubToken) {
  try {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/labels?per_page=100`;
    const res = await fetch(url, { headers: buildHeaders(githubToken) });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map((l) => ({
      name: l.name,
      description: l.description || '',
      color: l.color || ''
    }));
  } catch {
    return [];
  }
}

async function fetchRawRepoFileIfExists(owner, repo, path, githubToken, maxChars = 3500) {
  try {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${path}`;
    const res = await fetch(url, { headers: buildHeaders(githubToken) });
    if (!res.ok) return null;
    const data = await res.json();
    if (Array.isArray(data)) {
      return {
        path,
        type: 'dir',
        entries: data.slice(0, 20).map((item) => item.name)
      };
    }
    if (data?.encoding === 'base64' && data?.content) {
      const text = decodeBase64Utf8(data.content);
      return {
        path,
        type: 'file',
        content: text.slice(0, maxChars),
        truncated: text.length > maxChars
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchRepoGuidelines(owner, repo, githubToken) {
  const candidates = [
    '.github/CODEOWNERS',
    'CODEOWNERS',
    '.github/ISSUE_TEMPLATE',
    'CONTRIBUTING.md',
    '.github/CONTRIBUTING.md',
    'package.json'
  ];

  const results = await Promise.all(
    candidates.map((p) => fetchRawRepoFileIfExists(owner, repo, p, githubToken, 2500))
  );

  const found = results.filter(Boolean);
  return {
    foundCount: found.length,
    files: found
  };
}

export async function searchIssuesAndPRs(
  owner,
  repo,
  query,
  { state = 'all', kind = 'all', excludeNumber = null, limit = 6 } = {},
  githubToken
) {
  try {
    const qParts = [`repo:${owner}/${repo}`];
    if (state === 'open' || state === 'closed') qParts.push(`is:${state}`);
    if (kind === 'issue' || kind === 'pr') qParts.push(`is:${kind}`);
    if (query && query.trim()) qParts.push(query.trim());

    const q = qParts.join(' ');
    const url = `${GITHUB_API_BASE}/search/issues?q=${encodeURIComponent(q)}&per_page=${Math.min(limit + 2, 12)}`;
    const res = await fetch(url, { headers: buildHeaders(githubToken) });
    if (!res.ok) {
      return { items: [], note: `GitHub Search API status ${res.status}` };
    }
    const data = await res.json();
    const items = (data.items || [])
      .filter((item) => Number(item.number) !== Number(excludeNumber))
      .slice(0, limit)
      .map((item) => ({
        number: item.number,
        title: item.title,
        state: item.state,
        stateReason: item.state_reason || null,
        isPR: Boolean(item.pull_request),
        labels: (item.labels || []).map((l) => l.name),
        comments: item.comments || 0,
        createdAt: item.created_at?.slice(0, 10) || '',
        url: item.html_url
      }));

    return { items, totalCount: data.total_count || items.length };
  } catch (err) {
    return { items: [], note: err?.message || 'Search failed' };
  }
}

export async function getIssueOrPRDetail(owner, repo, targetNumber, githubToken) {
  const baseUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/issues/${targetNumber}`;
  const [issueRes, commentsRes] = await Promise.all([
    fetch(baseUrl, { headers: buildHeaders(githubToken) }),
    fetch(`${baseUrl}/comments?per_page=5&direction=desc`, { headers: buildHeaders(githubToken) })
  ]);

  if (!issueRes.ok) {
    return { error: `Failed to fetch #${targetNumber} (${issueRes.status})` };
  }
  const issue = await issueRes.json();
  const comments = commentsRes.ok ? await commentsRes.json() : [];

  return {
    number: issue.number,
    title: issue.title,
    state: issue.state,
    stateReason: issue.state_reason || null,
    isPR: Boolean(issue.pull_request),
    author: issue.user?.login || '',
    labels: (issue.labels || []).map((l) => l.name),
    createdAt: issue.created_at?.slice(0, 10) || '',
    closedAt: issue.closed_at?.slice(0, 10) || null,
    bodyExcerpt: (issue.body || '').slice(0, 2200),
    recentComments: Array.isArray(comments)
      ? comments.slice(0, 4).map((c) => ({
          author: c.user?.login || '',
          association: c.author_association || '',
          body: (c.body || '').slice(0, 600)
        }))
      : [],
    url: issue.html_url
  };
}

async function getRepoTreePaths(owner, repo, githubToken) {
  const cacheKey = `${owner}/${repo}`;
  if (treeCache.has(cacheKey)) return treeCache.get(cacheKey);

  const branch = await getDefaultBranch(owner, repo, githubToken);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
  const res = await fetch(url, { headers: buildHeaders(githubToken) });
  if (!res.ok) return [];
  const data = await res.json();
  const paths = Array.isArray(data.tree)
    ? data.tree.filter((n) => n.type === 'blob').map((n) => n.path)
    : [];
  treeCache.set(cacheKey, paths);
  return paths;
}

export async function searchRepoFiles(owner, repo, query, githubToken) {
  const cleaned = (query || '').trim();
  if (!cleaned) return { matches: [], strategy: 'none' };

  // Strategy 1: Authenticated Code Search API if GitHub PAT is available
  if (githubToken && githubToken.trim()) {
    try {
      const q = `${cleaned} repo:${owner}/${repo}`;
      const url = `${GITHUB_API_BASE}/search/code?q=${encodeURIComponent(q)}&per_page=8`;
      const res = await fetch(url, { headers: buildHeaders(githubToken) });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.items) && data.items.length > 0) {
          return {
            strategy: 'github_code_search',
            matches: data.items.slice(0, 8).map((item) => ({
              path: item.path,
              url: item.html_url
            }))
          };
        }
      }
    } catch {
      // Fall through to tree search
    }
  }

  // Strategy 2: Token-free Git Tree fuzzy path matching
  try {
    const allPaths = await getRepoTreePaths(owner, repo, githubToken);
    const terms = cleaned
      .toLowerCase()
      .split(/[\s/\\:._-]+/)
      .filter((t) => t.length >= 2);

    const scored = [];
    for (const p of allPaths) {
      const lower = p.toLowerCase();
      let score = 0;
      if (lower.includes(cleaned.toLowerCase())) score += 10;
      for (const term of terms) {
        if (lower.includes(term)) score += 3;
        const base = lower.split('/').pop() || '';
        if (base.includes(term)) score += 4;
      }
      if (score > 0) scored.push({ path: p, score });
    }

    scored.sort((a, b) => b.score - a.score);
    const branch = await getDefaultBranch(owner, repo, githubToken);
    return {
      strategy: 'git_tree_path_match',
      matches: scored.slice(0, 10).map((s) => ({
        path: s.path,
        url: `https://github.com/${owner}/${repo}/blob/${branch}/${s.path}`
      }))
    };
  } catch (err) {
    return { matches: [], strategy: 'failed', error: err?.message };
  }
}

export async function readRepoFile(
  owner,
  repo,
  filePath,
  { startLine = 1, endLine = 120 } = {},
  githubToken
) {
  const cleanPath = (filePath || '').replace(/^\/+/, '');
  if (!cleanPath) return { error: 'Empty filePath' };

  const branch = await getDefaultBranch(owner, repo, githubToken);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${cleanPath}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, { headers: buildHeaders(githubToken) });
  if (!res.ok) {
    return { error: `Cannot read ${cleanPath} (${res.status})` };
  }
  const data = await res.json();
  if (!data?.content || data.encoding !== 'base64') {
    return { error: `${cleanPath} is a directory or too large for contents API` };
  }

  const fullText = decodeBase64Utf8(data.content);
  const lines = fullText.split(/\r?\n/);
  const s = Math.max(1, Number(startLine) || 1);
  const e = Math.min(lines.length, Math.max(s, Math.min(Number(endLine) || s + 119, s + 159)));

  const numbered = lines
    .slice(s - 1, e)
    .map((line, idx) => `${s + idx} | ${line}`)
    .join('\n');

  return {
    path: cleanPath,
    totalLines: lines.length,
    range: [s, e],
    permalink: `https://github.com/${owner}/${repo}/blob/${branch}/${cleanPath}#L${s}-L${e}`,
    content: numbered
  };
}

export async function listRecentCommits(owner, repo, { path = '', limit = 6 } = {}, githubToken) {
  try {
    const params = new URLSearchParams({ per_page: String(Math.min(limit || 6, 10)) });
    if (path && path.trim()) params.set('path', path.trim().replace(/^\/+/, ''));

    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/commits?${params.toString()}`;
    const res = await fetch(url, { headers: buildHeaders(githubToken) });
    if (!res.ok) return { commits: [], error: `HTTP ${res.status}` };
    const data = await res.json();
    if (!Array.isArray(data)) return { commits: [] };

    return {
      commits: data.map((c) => ({
        sha: (c.sha || '').slice(0, 7),
        message: (c.commit?.message || '').split('\n')[0].slice(0, 140),
        author: c.author?.login || c.commit?.author?.name || '',
        date: c.commit?.author?.date?.slice(0, 10) || '',
        url: c.html_url
      }))
    };
  } catch (err) {
    return { commits: [], error: err?.message };
  }
}

export async function getAuthorContext(owner, repo, issueNumber, githubToken) {
  try {
    const issueRes = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}/issues/${issueNumber}`, {
      headers: buildHeaders(githubToken)
    });
    if (!issueRes.ok) return { error: `HTTP ${issueRes.status}` };
    const issue = await issueRes.json();
    const login = issue.user?.login || '';

    let recentAuthorIssues = [];
    if (login) {
      const q = `repo:${owner}/${repo} author:${login}`;
      const sRes = await fetch(
        `${GITHUB_API_BASE}/search/issues?q=${encodeURIComponent(q)}&per_page=5`,
        { headers: buildHeaders(githubToken) }
      );
      if (sRes.ok) {
        const sData = await sRes.json();
        recentAuthorIssues = (sData.items || [])
          .filter((i) => i.number !== Number(issueNumber))
          .slice(0, 4)
          .map((i) => ({
            number: i.number,
            title: i.title,
            state: i.state,
            isPR: Boolean(i.pull_request)
          }));
      }
    }

    return {
      author: login,
      authorAssociation: issue.author_association || 'NONE',
      existingLabels: (issue.labels || []).map((l) => l.name),
      existingAssignees: (issue.assignees || []).map((a) => a.login),
      state: issue.state,
      recentAuthorActivityInRepo: recentAuthorIssues
    };
  } catch (err) {
    return { error: err?.message };
  }
}

export async function applyIssueLabels(owner, repo, issueNumber, labels, githubToken) {
  if (!githubToken || !githubToken.trim()) {
    throw new Error('请先在设置中配置 GitHub Personal Access Token (PAT) 后再执行写入操作。');
  }
  if (!Array.isArray(labels) || labels.length === 0) {
    throw new Error('没有可应用的标签。');
  }

  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/issues/${issueNumber}/labels`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...buildHeaders(githubToken),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ labels })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`应用标签失败 (${res.status}): ${errText.slice(0, 200) || res.statusText}`);
  }
  return await res.json();
}

export async function assignIssueUsers(owner, repo, issueNumber, assignees, githubToken) {
  if (!githubToken || !githubToken.trim()) {
    throw new Error('请先在设置中配置 GitHub PAT 后再指派负责人。');
  }
  const cleanAssignees = (assignees || []).map((a) => a.replace(/^@/, '').trim()).filter(Boolean);
  if (cleanAssignees.length === 0) {
    throw new Error('没有有效的负责人用户名。');
  }

  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/issues/${issueNumber}/assignees`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...buildHeaders(githubToken),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ assignees: cleanAssignees })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`指派失败 (${res.status}): ${errText.slice(0, 200) || res.statusText}`);
  }
  return await res.json();
}
