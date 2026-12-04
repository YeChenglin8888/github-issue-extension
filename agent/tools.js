// agent/tools.js

import {
  fetchRepoLabels,
  fetchRepoGuidelines,
  searchIssuesAndPRs,
  getIssueOrPRDetail,
  searchRepoFiles,
  readRepoFile,
  listRecentCommits,
  getAuthorContext
} from '../utils/github.js';

export const TOOL_LABELS = {
  get_repo_labels: '获取仓库标签体系',
  get_repo_guidelines: '读取仓库规范与 CODEOWNERS',
  search_issues_and_prs: '检索历史相似 Issue / PR',
  get_issue_or_pr_detail: '核验候选单据详情与结论',
  search_repo_files: '定位仓库源码文件路径',
  read_repo_file: '读取目标源码行段',
  list_recent_commits: '排查近期 Commit 变更',
  get_author_context: '查询提问者背景与状态'
};

export const AGENT_TOOLS = [
  {
    name: 'get_repo_labels',
    description:
      'Fetch the list of real labels configured in this GitHub repository (names and descriptions). Call this before recommending labels so you never invent non-existent labels.',
    parameters: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'get_repo_guidelines',
    description:
      'Read repository maintainer metadata such as CODEOWNERS (to suggest module assignees), CONTRIBUTING.md, and .github/ISSUE_TEMPLATE.',
    parameters: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'search_issues_and_prs',
    description:
      'Search historical open/closed issues and pull requests in this repository. Craft concise keyword queries (error messages, function names, module names). If a query returns 0 items, try broader keywords.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Concise search keywords (2-6 words, e.g. "fetchClient TypeError" or "dark mode flicker").'
        },
        state: {
          type: 'string',
          enum: ['all', 'open', 'closed'],
          description: 'Filter by state. Default "all".'
        },
        kind: {
          type: 'string',
          enum: ['all', 'issue', 'pr'],
          description: 'Filter to issues, pull requests, or all.'
        }
      },
      required: ['query']
    }
  },
  {
    name: 'get_issue_or_pr_detail',
    description:
      'Read the body and latest maintainer comments of a specific issue or PR number in this repository. Use this to VERIFY whether a candidate issue is truly a duplicate or whether a PR fixed/introduced the issue.',
    parameters: {
      type: 'object',
      properties: {
        target_number: {
          type: 'integer',
          description: 'The issue or PR number to inspect (e.g. 142).'
        }
      },
      required: ['target_number']
    }
  },
  {
    name: 'search_repo_files',
    description:
      'Search file paths or code symbols in the repository to locate relevant modules when an issue mentions stack traces, components, or feature areas.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'File name, path fragment, or symbol to locate (e.g. "http.ts" or "parseConfig").'
        }
      },
      required: ['query']
    }
  },
  {
    name: 'read_repo_file',
    description:
      'Read numbered source code lines from a file in the repository and obtain a GitHub line permalink. Use this to inspect stack trace locations or verify root causes.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Repository-relative file path (e.g. "src/core/http.ts").'
        },
        start_line: {
          type: 'integer',
          description: '1-based start line (default 1).'
        },
        end_line: {
          type: 'integer',
          description: '1-based inclusive end line (max 160 lines per call).'
        }
      },
      required: ['path']
    }
  },
  {
    name: 'list_recent_commits',
    description:
      'List recent commits in the repository (optionally filtered to a specific file/directory path) to check if a bug might be a recent regression or identify active maintainers of a file.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Optional file or directory path filter (e.g. "src/core/http.ts"). Omit for repo-wide recent commits.'
        },
        limit: {
          type: 'integer',
          description: 'Max commits to return (1-10, default 5).'
        }
      }
    }
  },
  {
    name: 'get_author_context',
    description:
      'Check the issue author association (e.g. FIRST_TIME_CONTRIBUTOR, MEMBER), existing labels/assignees on this issue, and recent issues filed by the same author in this repo.',
    parameters: {
      type: 'object',
      properties: {}
    }
  }
];

export function formatToolArgsSummary(name, args = {}) {
  switch (name) {
    case 'search_issues_and_prs':
      return `"${args.query || ''}" (${args.state || 'all'})`;
    case 'get_issue_or_pr_detail':
      return `#${args.target_number}`;
    case 'search_repo_files':
      return `"${args.query || ''}"`;
    case 'read_repo_file':
      return `${args.path || ''} (L${args.start_line || 1}-L${args.end_line || (args.start_line || 1) + 119})`;
    case 'list_recent_commits':
      return args.path ? `path: ${args.path}` : '全仓最近提交';
    default:
      return '';
  }
}

function summarizeToolResult(name, result) {
  if (!result || result.error) {
    return `受限或未命中 (${result?.error || 'empty'})`;
  }
  switch (name) {
    case 'get_repo_labels':
      return Array.isArray(result.labels) ? `读取到 ${result.labels.length} 个仓库标签` : '无标签数据';
    case 'get_repo_guidelines':
      return result.foundCount > 0
        ? `命中 ${result.files.map((f) => f.path).join(', ')}`
        : '仓库未配置显式模板/CODEOWNERS';
    case 'search_issues_and_prs':
      return result.items?.length
        ? `命中 ${result.items.length} 条记录 (${result.items.map((i) => `#${i.number}`).join(', ')})`
        : '未检索到匹配单据';
    case 'get_issue_or_pr_detail':
      return `已核验 #${result.number} [${result.state}]`;
    case 'search_repo_files':
      return result.matches?.length
        ? `定位到 ${result.matches.slice(0, 3).map((m) => m.path).join(', ')}`
        : '未找到匹配路径';
    case 'read_repo_file':
      return `读取 ${result.path} L${result.range?.[0]}-L${result.range?.[1]}`;
    case 'list_recent_commits':
      return result.commits?.length ? `获取 ${result.commits.length} 条近期提交` : '无近期提交记录';
    case 'get_author_context':
      return `@${result.author || 'unknown'} (${result.authorAssociation || 'NONE'})`;
    default:
      return '已完成';
  }
}

export async function executeAgentTool(name, args = {}, repoCtx, githubToken) {
  const { owner, repo, number } = repoCtx;
  const started = Date.now();

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Tool timeout (10s)')), 10000)
  );

  try {
    const workPromise = (async () => {
      switch (name) {
        case 'get_repo_labels': {
          const labels = await fetchRepoLabels(owner, repo, githubToken);
          return {
            count: labels.length,
            labels: labels.slice(0, 80).map((l) => (l.description ? `${l.name}: ${l.description}` : l.name))
          };
        }
        case 'get_repo_guidelines':
          return await fetchRepoGuidelines(owner, repo, githubToken);
        case 'search_issues_and_prs':
          return await searchIssuesAndPRs(
            owner,
            repo,
            args.query || '',
            {
              state: args.state || 'all',
              kind: args.kind || 'all',
              excludeNumber: number,
              limit: 6
            },
            githubToken
          );
        case 'get_issue_or_pr_detail':
          return await getIssueOrPRDetail(owner, repo, args.target_number, githubToken);
        case 'search_repo_files':
          return await searchRepoFiles(owner, repo, args.query || '', githubToken);
        case 'read_repo_file':
          return await readRepoFile(
            owner,
            repo,
            args.path || '',
            { startLine: args.start_line || 1, endLine: args.end_line || (args.start_line || 1) + 119 },
            githubToken
          );
        case 'list_recent_commits':
          return await listRecentCommits(
            owner,
            repo,
            { path: args.path || '', limit: args.limit || 5 },
            githubToken
          );
        case 'get_author_context':
          return await getAuthorContext(owner, repo, number, githubToken);
        default:
          return { error: `Unknown tool: ${name}` };
      }
    })();

    const result = await Promise.race([workPromise, timeoutPromise]);
    return {
      ok: !result?.error,
      durationMs: Date.now() - started,
      summary: summarizeToolResult(name, result),
      result
    };
  } catch (err) {
    return {
      ok: false,
      durationMs: Date.now() - started,
      summary: `调用异常: ${err?.message || 'error'}`,
      result: { error: err?.message || 'Tool execution error' }
    };
  }
}
