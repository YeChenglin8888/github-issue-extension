// utils/github.js

const GITHUB_API_BASE = 'https://api.github.com';
const RAW_GITHUB_BASE = 'https://raw.githubusercontent.com';
const treeCache = new Map();
const branchCache = new Map();

const RESERVED_GITHUB_ROOTS = new Set([
  'about',
  'account',
  'codespaces',
  'collections',
  'contact',
  'copilot',
  ' customer-stories',
  'dashboard',
  'enterprise',
  'events',
  'explore',
  'features',
  'gist',
  'issues',
  'login',
  'logout',
  'marketplace',
  'new',
  'notifications',
  'orgs',
  'organizations',
  'pricing',
  'pulls',
  'readme',
  'search',
  'security',
  ' sessions',
  'settings',
  'signup',
  'sponsors',
  'team',
  'topics',
  'trending',
  'users',
  'watching'
]);

const DIRECTION_SYNONYMS = [
  {
    pattern: /ai\s*agent|agent|智能体|大模型|llm|mcp|tool\s*call|function\s*call|prompt|多模态/i,
    label: 'AI Agent / LLM',
    query: '(agent OR llm OR mcp OR "tool calling" OR prompt)',
    fallbackRepos: [
      'YeChenglin8888/github-issue-extension',
      'modelcontextprotocol/servers',
      'langchain-ai/langchainjs',
      'BerriAI/litellm'
    ]
  },
  {
    pattern: /rag|向量|embedding|知识库|检索增强|chunk/i,
    label: 'RAG / 检索增强',
    query: '(rag OR embedding OR vector OR retriever)',
    fallbackRepos: ['langchain-ai/langchainjs', 'run-llama/LlamaIndexTS', 'chroma-core/chroma']
  },
  {
    pattern: /浏览器插件|chrome\s*extension|extension|manifest\s*v3|插件|扩展|side\s*panel|webextension/i,
    label: '浏览器扩展',
    query: '("chrome extension" OR "manifest v3" OR sidepanel OR webextension)',
    fallbackRepos: [
      'YeChenglin8888/github-issue-extension',
      'refined-github/refined-github',
      'wxt-dev/wxt'
    ]
  },
  {
    pattern: /前端|ui|组件|样式|css|暗黑|dark\s*mode|动画|表单|无障碍|a11y|react|vue/i,
    label: '前端 UI / 组件',
    query: '(ui OR component OR css OR "dark mode" OR accessibility)',
    fallbackRepos: [
      'YeChenglin8888/github-issue-extension',
      'vitejs/vite',
      'shadcn-ui/ui',
      'vueuse/vueuse'
    ]
  },
  {
    pattern: /cli|命令行|终端|terminal|脚手架|构建|build|vite|bundler/i,
    label: 'CLI / 工程化工具',
    query: '(cli OR command OR terminal OR config)',
    fallbackRepos: ['cli/cli', 'vitejs/vite', 'unjs/citty', 'astral-sh/ruff']
  },
  {
    pattern: /性能|缓存|cache|memory|内存|优化|并发|timeout|限流/i,
    label: '性能与缓存治理',
    query: '(cache OR performance OR memory OR timeout OR ttl)',
    fallbackRepos: [
      'YeChenglin8888/github-issue-extension',
      'vitejs/vite',
      'TanStack/query'
    ]
  },
  {
    pattern: /测试|单测|unit\s*test|coverage|文档|docs|readme|示例|注释|typo/i,
    label: '单测与文档共建',
    query: '(test OR documentation OR docs OR example)',
    fallbackRepos: [
      'YeChenglin8888/github-issue-extension',
      'vitest-dev/vitest',
      'mdn/content'
    ]
  },
  {
    pattern: /bug|修复|报错|异常|崩溃|crash|error|fix/i,
    label: '边界 Bug 修复',
    query: '(bug OR error OR fix OR edge)',
    fallbackRepos: [
      'YeChenglin8888/github-issue-extension',
      'vitejs/vite',
      'sindresorhus/unicorn'
    ]
  },
  {
    pattern: /markdown|导出|下载|文件|解析|parser/i,
    label: '文档解析与导出',
    query: '(markdown OR export OR download OR parser)',
    fallbackRepos: [
      'YeChenglin8888/github-issue-extension',
      'markedjs/marked',
      'remarkjs/remark'
    ]
  }
];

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

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

/**
 * Parses any GitHub URL into either an exact issue detail target or a repository context.
 */
export function parseGithubUrlContext(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') return null;

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;

  const [owner, repoRaw, section, numStr] = parts;
  if (RESERVED_GITHUB_ROOTS.has(owner.toLowerCase())) return null;
  const repo = repoRaw.replace(/\.git$/i, '');
  if (!owner || !repo) return null;

  if (section === 'issues' && /^\d+$/.test(numStr || '')) {
    const number = Number(numStr);
    return {
      kind: 'issue_detail',
      owner,
      repo,
      number,
      url: `https://github.com/${owner}/${repo}/issues/${number}`
    };
  }

  return {
    kind: 'repo_context',
    owner,
    repo,
    subpage: section || 'home',
    url: `https://github.com/${owner}/${repo}`
  };
}

/**
 * Expands Chinese or natural-language contributor interests into high-recall GitHub search terms.
 */
export function expandContributorDirectionQuery(rawDirection = '') {
  const cleaned = String(rawDirection || '')
    .replace(/我想做|想做|找一些|帮我找|关于|相关的?|方向的?|可以做的|适合做的|开源|项目|仓库/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return {
      raw: '',
      matchedLabels: [],
      queryFragment: '',
      fallbackRepos: ['YeChenglin8888/github-issue-extension', 'vitejs/vite', 'modelcontextprotocol/servers']
    };
  }

  const matchedLabels = [];
  const clauses = [];
  const repoSet = new Set();

  for (const item of DIRECTION_SYNONYMS) {
    if (item.pattern.test(cleaned)) {
      matchedLabels.push(item.label);
      clauses.push(item.query);
      item.fallbackRepos.forEach((r) => repoSet.add(r));
    }
  }

  // Extract ASCII technical tokens (e.g. "nextjs", "hydration", "anthropic", "websocket")
  const asciiTokens = cleaned
    .match(/[a-zA-Z][a-zA-Z0-9.+_-]{1,24}/g)
    ?.filter((w) => !/^(pr|issue|issues|the|and|for|with|in|on|to)$/i.test(w)) || [];

  if (clauses.length === 0) {
    if (asciiTokens.length > 0) {
      clauses.push(asciiTokens.slice(0, 4).join(' '));
    } else {
      clauses.push(cleaned);
    }
  } else if (asciiTokens.length > 0) {
    // Preserve specific library/protocol names like "claude" or "ast" alongside category expansion
    const specific = asciiTokens.filter(
      (t) => !/^(ai|agent|llm|mcp|ui|css|cli|rag|bug|fix|test|docs|chrome|extension)$/i.test(t)
    );
    if (specific.length > 0) {
      clauses.length = 0;
      clauses.push(specific.slice(0, 3).join(' '));
    }
  }

  if (repoSet.size === 0) {
    repoSet.add('YeChenglin8888/github-issue-extension');
    repoSet.add('vitejs/vite');
    repoSet.add('modelcontextprotocol/servers');
  }

  return {
    raw: cleaned,
    matchedLabels,
    queryFragment: clauses.slice(0, 2).join(' '),
    fallbackRepos: Array.from(repoSet)
  };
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

async function fetchRawFromGithubCdn(owner, repo, cleanPath, githubToken) {
  const branch = await getDefaultBranch(owner, repo, githubToken);
  const candidates = branch === 'main' ? ['main', 'master'] : [branch, 'main'];
  for (const b of candidates) {
    try {
      const rawUrl = `${RAW_GITHUB_BASE}/${owner}/${repo}/${encodeURIComponent(b)}/${cleanPath}`;
      const res = await fetch(rawUrl);
      if (res.ok) {
        const text = await res.text();
        return { text, branch: b };
      }
    } catch {
      // Try next candidate branch
    }
  }
  return null;
}

async function fetchRawRepoFileIfExists(owner, repo, path, githubToken, maxChars = 3500) {
  const cleanPath = String(path || '').replace(/^\/+/, '');
  try {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${cleanPath}`;
    const res = await fetch(url, { headers: buildHeaders(githubToken) });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        return {
          path: cleanPath,
          type: 'dir',
          entries: data.slice(0, 20).map((item) => item.name)
        };
      }
      if (data?.encoding === 'base64' && data?.content) {
        const text = decodeBase64Utf8(data.content);
        return {
          path: cleanPath,
          type: 'file',
          content: text.slice(0, maxChars),
          truncated: text.length > maxChars
        };
      }
    } else if (res.status === 403 || res.status === 429) {
      // Rate-limit fallback via raw.githubusercontent.com for known files
      const rawFallback = await fetchRawFromGithubCdn(owner, repo, cleanPath, githubToken);
      if (rawFallback) {
        return {
          path: cleanPath,
          type: 'file',
          content: rawFallback.text.slice(0, maxChars),
          truncated: rawFallback.text.length > maxChars
        };
      }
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

/**
 * Fetches full issue payload with multi-tier fallback (REST API -> GitHub Web HTML -> Tab Title)
 * so auto-detection works even on pre-opened tabs or rate-limited shared proxy IPs.
 */
export async function fetchIssuePayloadWithFallback(
  owner,
  repo,
  issueNumber,
  githubToken,
  fallbackTabTitle = ''
) {
  const num = Number(issueNumber);
  // Tier 1: GitHub REST API (uses PAT if configured)
  try {
    const baseUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/issues/${num}`;
    const res = await fetch(baseUrl, { headers: buildHeaders(githubToken) });
    if (res.ok) {
      const data = await res.json();
      const body = data.body || '';
      const comments = [
        {
          author: data.user?.login || '',
          role: data.author_association || '',
          body,
          reactions: data.reactions?.total_count || 0
        }
      ];

      try {
        const cRes = await fetch(`${baseUrl}/comments?per_page=10`, {
          headers: buildHeaders(githubToken)
        });
        if (cRes.ok) {
          const cList = await cRes.json();
          if (Array.isArray(cList)) {
            for (const c of cList) {
              if (c?.body) {
                comments.push({
                  author: c.user?.login || '',
                  role: c.author_association || '',
                  body: c.body,
                  reactions: c.reactions?.total_count || 0
                });
              }
            }
          }
        }
      } catch {
        // Ignore comment fetch failure
      }

      const rawContent = comments.map((c) => c.body).join('\n\n');
      return {
        owner,
        repo,
        number: num,
        title: data.title || `Issue #${num}`,
        fingerprint: `api:${comments.length}:${rawContent.length}`,
        extracted: { comments, rawContent }
      };
    }
  } catch {
    // Fall through to HTML fallback
  }

  // Tier 2: Direct GitHub web HTML fetch (bypasses api.github.com 60/hr unauthenticated IP rate limit)
  try {
    const webRes = await fetch(`https://github.com/${owner}/${repo}/issues/${num}`, {
      headers: { Accept: 'text/html' }
    });
    if (webRes.ok) {
      const html = await webRes.text();
      const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
      let cleanTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';
      cleanTitle = cleanTitle
        .replace(/\s*·\s*Issue\s*#\d+\s*·\s*[^<]+$/i, '')
        .replace(/\s*-\s*GitHub\s*$/i, '')
        .trim();

      const descMatch =
        html.match(/<meta\s+property="og:description"\s+content="([^"]*)"/i) ||
        html.match(/<meta\s+content="([^"]*)"\s+property="og:description"/i);
      const desc = descMatch ? decodeHtmlEntities(descMatch[1]) : '';

      // Also extract visible markdown-body paragraphs if present in SSR HTML
      const bodyBlocks = [];
      const mdRegex = /class="[^"]*markdown-body[^"]*"[^>]*>([\s\S]*?)<\/(?:div|td)>/gi;
      let m;
      while ((m = mdRegex.exec(html)) !== null && bodyBlocks.length < 6) {
        const plain = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
        if (plain.length > 15) bodyBlocks.push(plain.slice(0, 2500));
      }

      const combinedBody = bodyBlocks.length > 0 ? bodyBlocks.join('\n\n') : desc;
      if (cleanTitle || combinedBody) {
        return {
          owner,
          repo,
          number: num,
          title: cleanTitle || `Issue #${num}`,
          fingerprint: `web:${combinedBody.length}`,
          extracted: {
            comments: [{ author: '', role: '', body: combinedBody, reactions: 0 }],
            rawContent: combinedBody
          }
        };
      }
    }
  } catch {
    // Fall through to tab title fallback
  }

  // Tier 3: Never leave UI dead if tab title is known
  if (fallbackTabTitle) {
    const cleanedTabTitle = String(fallbackTabTitle)
      .replace(/\s*·\s*Issue\s*#\d+.*$/i, '')
      .trim();
    return {
      owner,
      repo,
      number: num,
      title: cleanedTabTitle || `Issue #${num}`,
      fingerprint: `tab:${cleanedTabTitle.length}`,
      extracted: {
        comments: [{ author: '', role: '', body: cleanedTabTitle, reactions: 0 }],
        rawContent: cleanedTabTitle
      }
    };
  }

  return null;
}

async function scrapeRepoIssuesFromWeb(owner, repo, keywordFilter = '', limit = 6) {
  try {
    const q = keywordFilter
      ? `is:issue is:open no:assignee ${keywordFilter}`
      : 'is:issue is:open no:assignee';
    const url = `https://github.com/${owner}/${repo}/issues?q=${encodeURIComponent(q)}`;
    const res = await fetch(url, { headers: { Accept: 'text/html' } });
    if (!res.ok) return [];
    const html = await res.text();

    const escapedOwner = owner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedRepo = repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const linkRe = new RegExp(
      `href="/${escapedOwner}/${escapedRepo}/issues/(\\d+)"[^>]*>([\\s\\S]*?)<\\/a>`,
      'gi'
    );

    const seen = new Set();
    const items = [];
    let match;
    while ((match = linkRe.exec(html)) !== null && items.length < limit) {
      const num = Number(match[1]);
      if (!num || seen.has(num)) continue;
      const rawTitle = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
      if (!rawTitle || rawTitle.length < 4 || /^#\d+$/.test(rawTitle)) continue;
      seen.add(num);

      // Extract nearby label names around this anchor if present in HTML slice
      const slice = html.slice(match.index, Math.min(html.length, match.index + 1600));
      const labels = [];
      const lblRe = /data-name="([^"]+)"|IssueLabel[^>]*>([\s\S]*?)<\/(?:a|span)>/gi;
      let lm;
      while ((lm = lblRe.exec(slice)) !== null && labels.length < 4) {
        const name = decodeHtmlEntities((lm[1] || lm[2] || '').replace(/<[^>]+>/g, '')).trim();
        if (name && name.length <= 32 && !labels.includes(name)) labels.push(name);
      }

      items.push({
        owner,
        repo,
        repoFullName: `${owner}/${repo}`,
        number: num,
        title: rawTitle,
        state: 'open',
        isPR: false,
        hasAssignee: false,
        labels,
        comments: 0,
        updatedAt: '近期活跃',
        url: `https://github.com/${owner}/${repo}/issues/${num}`
      });
    }
    return items;
  } catch {
    return [];
  }
}

function decorateDiscoveryItem(rawItem) {
  const lowerLabels = (rawItem.labels || []).map((l) => l.toLowerCase());
  const isGoodFirst = lowerLabels.some((l) => l.includes('good first') || l.includes('beginner') || l.includes('easy'));
  const isHelpWanted = lowerLabels.some((l) => l.includes('help wanted') || l.includes('contributions welcome'));

  let fitTag = '✨ 无人指派';
  let fitTone = 'blue';
  if (isGoodFirst) {
    fitTag = '🌱 新手友好';
    fitTone = 'green';
  } else if (isHelpWanted) {
    fitTag = '🤝 社区招募';
    fitTone = 'green';
  } else if ((rawItem.comments || 0) <= 2) {
    fitTag = '⚡ 低竞争可切入';
    fitTone = 'blue';
  }

  return {
    ...rawItem,
    fitTag,
    fitTone
  };
}

/**
 * Discovers open, unassigned, contributor-friendly issues across GitHub or within a target repo,
 * based on technical direction, language, and difficulty — with automatic relaxation & rate-limit web fallback.
 */
export async function discoverContributableIssues(
  {
    direction = '',
    language = '',
    difficulty = 'beginner',
    repoScope = '',
    extraKeywords = '',
    limit = 8
  } = {},
  githubToken
) {
  const cleanRepo = String(repoScope || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/(?:issues|pulls|tree|blob).*$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const hasValidRepoScope = /^[^/\s]+\/[^/\s]+$/.test(cleanRepo);

  const expanded = expandContributorDirectionQuery(direction);
  const keywordClause = extraKeywords?.trim() || expanded.queryFragment;

  const buildSearchQuery = (strictLabel) => {
    const parts = ['is:issue', 'is:open', 'no:assignee', 'archived:false'];
    if (hasValidRepoScope) {
      parts.push(`repo:${cleanRepo}`);
    }
    if (language && language.trim()) {
      parts.push(`language:${language.trim()}`);
    }
    if (strictLabel) {
      if (difficulty === 'beginner') parts.push('label:"good first issue"');
      else if (difficulty === 'help_wanted') parts.push('label:"help wanted"');
      else if (difficulty === 'bug') parts.push('label:bug');
    }
    if (keywordClause) {
      parts.push(keywordClause);
    }
    return parts.join(' ');
  };

  const collected = [];
  const seenUrls = new Set();
  let rateLimited = false;
  let usedQuery = buildSearchQuery(difficulty !== 'any');

  const runApiSearch = async (q) => {
    const url = `${GITHUB_API_BASE}/search/issues?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=${Math.min(limit + 4, 15)}`;
    const res = await fetch(url, { headers: buildHeaders(githubToken) });
    if (res.status === 403 || res.status === 429) {
      rateLimited = true;
      return [];
    }
    if (!res.ok) return [];
    const data = await res.json();
    return (data.items || [])
      .filter((item) => !item.pull_request)
      .map((item) => {
        const repoMatch = (item.repository_url || '').match(/\/repos\/([^/]+)\/([^/]+)$/);
        const owner = repoMatch ? repoMatch[1] : cleanRepo.split('/')[0] || '';
        const repo = repoMatch ? repoMatch[2] : cleanRepo.split('/')[1] || '';
        return {
          owner,
          repo,
          repoFullName: owner && repo ? `${owner}/${repo}` : '',
          number: item.number,
          title: item.title,
          state: item.state,
          isPR: false,
          hasAssignee: Boolean(item.assignee || (item.assignees && item.assignees.length > 0)),
          labels: (item.labels || []).map((l) => l.name),
          comments: item.comments || 0,
          updatedAt: (item.updated_at || item.created_at || '').slice(0, 10),
          url: item.html_url
        };
      });
  };

  try {
    const firstBatch = await runApiSearch(usedQuery);
    for (const item of firstBatch) {
      if (!seenUrls.has(item.url)) {
        seenUrls.add(item.url);
        collected.push(decorateDiscoveryItem(item));
      }
    }

    // Progressive relaxation if strict label filter returned too few matches
    if (!rateLimited && collected.length < 3 && difficulty !== 'any') {
      const relaxedQuery = buildSearchQuery(false);
      usedQuery = relaxedQuery;
      const secondBatch = await runApiSearch(relaxedQuery);
      for (const item of secondBatch) {
        if (!seenUrls.has(item.url) && collected.length < limit) {
          seenUrls.add(item.url);
          collected.push(decorateDiscoveryItem(item));
        }
      }
    }

    // If repoScope + strict keywords still returned 0, show open unassigned issues in that repo
    if (!rateLimited && collected.length === 0 && hasValidRepoScope && keywordClause) {
      const repoAllOpenQuery = `is:issue is:open no:assignee repo:${cleanRepo}`;
      const repoFallbackBatch = await runApiSearch(repoAllOpenQuery);
      for (const item of repoFallbackBatch) {
        if (!seenUrls.has(item.url) && collected.length < limit) {
          seenUrls.add(item.url);
          collected.push(decorateDiscoveryItem(item));
        }
      }
    }
  } catch {
    // Fall through to web fallback if needed
  }

  // Web HTML Fallback when shared proxy IP hits api.github.com 60/hr unauthenticated limit
  if (collected.length === 0 && rateLimited) {
    const targetRepos = hasValidRepoScope ? [cleanRepo] : expanded.fallbackRepos.slice(0, 3);
    const simpleKw = (direction || '').match(/[a-zA-Z0-9]{2,}/g)?.join(' ') || '';

    const webLists = await Promise.all(
      targetRepos.map((full) => {
        const [o, r] = full.split('/');
        return scrapeRepoIssuesFromWeb(o, r, hasValidRepoScope ? simpleKw : '', Math.ceil(limit / targetRepos.length) + 2);
      })
    );

    for (const list of webLists) {
      for (const item of list) {
        if (!seenUrls.has(item.url) && collected.length < limit) {
          seenUrls.add(item.url);
          collected.push(decorateDiscoveryItem(item));
        }
      }
    }

    // Retry without keyword filter if scoped repo had Chinese query terms vs mixed issue titles
    if (collected.length === 0 && hasValidRepoScope && simpleKw) {
      const [o, r] = cleanRepo.split('/');
      const plainItems = await scrapeRepoIssuesFromWeb(o, r, '', limit);
      for (const item of plainItems) {
        if (!seenUrls.has(item.url) && collected.length < limit) {
          seenUrls.add(item.url);
          collected.push(decorateDiscoveryItem(item));
        }
      }
    }
  }

  return {
    items: collected.slice(0, limit),
    queryUsed: usedQuery,
    matchedLabels: expanded.matchedLabels,
    viaWebFallback: rateLimited,
    repoScope: hasValidRepoScope ? cleanRepo : null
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
      if ((res.status === 403 || res.status === 429) && kind !== 'pr') {
        const webItems = await scrapeRepoIssuesFromWeb(owner, repo, query || '', limit + 1);
        const filtered = webItems.filter((i) => Number(i.number) !== Number(excludeNumber)).slice(0, limit);
        if (filtered.length > 0) {
          return { items: filtered, totalCount: filtered.length, note: 'via_web_fallback' };
        }
      }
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
    if (issueRes.status === 403 || issueRes.status === 429) {
      const fb = await fetchIssuePayloadWithFallback(owner, repo, targetNumber, githubToken);
      if (fb) {
        return {
          number: fb.number,
          title: fb.title,
          state: 'open',
          stateReason: null,
          isPR: false,
          author: fb.extracted?.comments?.[0]?.author || '',
          labels: [],
          createdAt: '',
          closedAt: null,
          bodyExcerpt: (fb.extracted?.rawContent || '').slice(0, 2200),
          recentComments: [],
          url: `https://github.com/${owner}/${repo}/issues/${targetNumber}`
        };
      }
    }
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

/**
 * Pure fuzzy path ranking helper for token-free Git Tree file localization.
 */
export function rankRepoPathsByQuery(allPaths = [], query = '') {
  const cleaned = String(query || '').trim();
  if (!cleaned || !Array.isArray(allPaths)) return [];

  const lowerQuery = cleaned.toLowerCase();
  const terms = lowerQuery.split(/[\s/\\:._-]+/).filter((t) => t.length >= 2);

  const scored = [];
  for (const p of allPaths) {
    const lower = String(p).toLowerCase();
    const base = lower.split('/').pop() || '';
    let score = 0;
    if (base === lowerQuery) score += 20;
    if (lower.includes(lowerQuery)) score += 10;
    for (const term of terms) {
      if (lower.includes(term)) score += 3;
      if (base.includes(term)) score += 4;
    }
    if (score > 0) scored.push({ path: p, score });
  }

  scored.sort((a, b) => b.score - a.score || a.path.length - b.path.length);
  return scored;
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
    const scored = rankRepoPathsByQuery(allPaths, cleaned);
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

  let branch = await getDefaultBranch(owner, repo, githubToken);
  let fullText = null;

  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${cleanPath}?ref=${encodeURIComponent(branch)}`;
  try {
    const res = await fetch(url, { headers: buildHeaders(githubToken) });
    if (res.ok) {
      const data = await res.json();
      if (data?.content && data.encoding === 'base64') {
        fullText = decodeBase64Utf8(data.content);
      } else {
        return { error: `${cleanPath} is a directory or too large for contents API` };
      }
    } else if (res.status === 403 || res.status === 429) {
      const rawFallback = await fetchRawFromGithubCdn(owner, repo, cleanPath, githubToken);
      if (rawFallback) {
        fullText = rawFallback.text;
        branch = rawFallback.branch;
      } else {
        return { error: `Cannot read ${cleanPath} (${res.status})` };
      }
    } else {
      return { error: `Cannot read ${cleanPath} (${res.status})` };
    }
  } catch (err) {
    const rawFallback = await fetchRawFromGithubCdn(owner, repo, cleanPath, githubToken);
    if (rawFallback) {
      fullText = rawFallback.text;
      branch = rawFallback.branch;
    } else {
      return { error: err?.message || `Cannot read ${cleanPath}` };
    }
  }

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
