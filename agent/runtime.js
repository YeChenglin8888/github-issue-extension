// agent/runtime.js

import { AGENT_TOOLS, TOOL_LABELS, formatToolArgsSummary, executeAgentTool } from './tools.js';
import {
  invokeAgentStep,
  createConversationState,
  appendOpenAIToolResults,
  appendGeminiToolResults,
  appendUserPrompt,
  extractJsonObject
} from './llmClient.js';
import {
  buildTriageAgentSystemPrompt,
  buildSidePanelChatSystemPrompt,
  buildBatchListSystemPrompt
} from './prompts.js';
import { compressIssueThread } from '../utils/compressor.js';
import { fetchRepoLabels } from '../utils/github.js';

/**
 * Runs the autonomous ReAct Triage Agent loop with real-time trace streaming.
 */
export async function runIssueTriageAgent({
  issuePayload,
  settings,
  mode = 'deep',
  role = 'maintainer',
  signal,
  onEvent = () => {}
}) {
  const { owner, repo, number, title, extracted } = issuePayload;
  const repoCtx = { owner, repo, number };

  onEvent({ type: 'phase', message: '正在智能压缩长讨论上下文...' });
  const compressedThread = compressIssueThread(extracted, 14500);

  const initialPrompt = `Repository: ${owner}/${repo}
Issue #${number}: ${title}
URL: https://github.com/${owner}/${repo}/issues/${number}
Active Persona: ${role === 'contributor' ? 'Open-Source Contributor (PR Seeker)' : 'Repository Maintainer'}

Structured & Compressed Issue Thread:
${compressedThread}`;

  const systemPrompt = buildTriageAgentSystemPrompt(settings, mode, role);
  const conversation = createConversationState(initialPrompt);
  const maxSteps = mode === 'fast' ? 2 : Math.min(Math.max(Number(settings.maxAgentSteps) || 5, 2), 7);
  const trace = [];

  for (let step = 1; step <= maxSteps; step++) {
    if (signal?.aborted) throw new Error('已取消分析');

    onEvent({
      type: 'phase',
      step,
      maxSteps,
      message: mode === 'fast' ? '正在执行快速分诊...' : `Agent 调查推理中（第 ${step}/${maxSteps} 步）...`
    });

    const stepResult = await invokeAgentStep({
      systemPrompt,
      conversation,
      tools: AGENT_TOOLS,
      allowTools: true,
      expectJson: false,
      settings,
      signal
    });

    if (stepResult.toolCalls.length === 0) {
      const report = extractJsonObject(stepResult.text);
      return { report, trace, mode };
    }

    if (stepResult.text) {
      trace.push({
        kind: 'thought',
        step,
        text: stepResult.text.slice(0, 240)
      });
      onEvent({ type: 'thought', step, text: stepResult.text.slice(0, 240) });
    }

    // Execute all requested tool calls for this step concurrently
    const toolOutputs = await Promise.all(
      stepResult.toolCalls.map(async (tc) => {
        const label = TOOL_LABELS[tc.name] || tc.name;
        const argsSummary = formatToolArgsSummary(tc.name, tc.args);

        onEvent({
          type: 'tool_start',
          step,
          callId: tc.id,
          name: tc.name,
          label,
          argsSummary
        });

        const execRes = await executeAgentTool(tc.name, tc.args, repoCtx, settings.githubToken);

        const traceItem = {
          kind: 'tool',
          step,
          callId: tc.id,
          name: tc.name,
          label,
          argsSummary,
          ok: execRes.ok,
          durationMs: execRes.durationMs,
          summary: execRes.summary
        };
        trace.push(traceItem);

        onEvent({
          type: 'tool_end',
          ...traceItem
        });

        return {
          id: tc.id,
          name: tc.name,
          payload: execRes.result
        };
      })
    );

    if (settings.provider === 'gemini') {
      appendGeminiToolResults(conversation, toolOutputs);
    } else {
      appendOpenAIToolResults(conversation, toolOutputs);
    }
  }

  // Budget reached: force final structured JSON synthesis without tools
  onEvent({ type: 'phase', message: '已完成全部取证，正在汇总结构化分诊报告...' });
  appendUserPrompt(
    conversation,
    'Tool step budget reached. Based on all evidence gathered above, output the final JSON triage report now (ONLY valid JSON).'
  );

  const finalTurn = await invokeAgentStep({
    systemPrompt,
    conversation,
    tools: [],
    allowTools: false,
    expectJson: true,
    settings,
    signal
  });

  const report = extractJsonObject(finalTurn.text);
  return { report, trace, mode, role };
}

/**
 * Multi-turn interactive Copilot loop for the Chrome Side Panel.
 */
export async function runSidePanelChatTurn({
  issuePayload,
  existingSession,
  userMessage,
  role = 'maintainer',
  settings,
  signal,
  onEvent = () => {}
}) {
  const { owner, repo, number, title, extracted } = issuePayload;
  const repoCtx = { owner, repo, number };

  const systemPrompt = buildSidePanelChatSystemPrompt(
    settings,
    { owner, repo, number, title },
    existingSession?.report || null,
    role
  );

  const compressedThread = compressIssueThread(extracted, 9000);
  const historyBlock = (existingSession?.chatHistory || [])
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'Maintainer' : 'Copilot'}: ${m.content}`)
    .join('\n\n');

  const promptText = `Issue Thread Context (compressed):
${compressedThread}

${historyBlock ? `Recent Conversation:\n${historyBlock}\n\n` : ''}Maintainer's New Request:
${userMessage}`;

  const conversation = createConversationState(promptText);
  const turnTrace = [];
  const maxChatToolSteps = 4;

  for (let step = 1; step <= maxChatToolSteps; step++) {
    if (signal?.aborted) throw new Error('已取消对话请求');

    onEvent({ type: 'phase', message: step === 1 ? '思考中...' : `进一步核查仓库信息（第 ${step} 步）...` });

    const res = await invokeAgentStep({
      systemPrompt,
      conversation,
      tools: AGENT_TOOLS,
      allowTools: true,
      expectJson: false,
      settings,
      signal
    });

    if (res.toolCalls.length === 0) {
      return { answer: res.text || '（未生成文本回复）', trace: turnTrace };
    }

    const toolOutputs = await Promise.all(
      res.toolCalls.map(async (tc) => {
        const label = TOOL_LABELS[tc.name] || tc.name;
        const argsSummary = formatToolArgsSummary(tc.name, tc.args);
        onEvent({ type: 'tool_start', step, callId: tc.id, name: tc.name, label, argsSummary });

        const execRes = await executeAgentTool(tc.name, tc.args, repoCtx, settings.githubToken);
        const item = {
          kind: 'tool',
          step,
          callId: tc.id,
          name: tc.name,
          label,
          argsSummary,
          ok: execRes.ok,
          durationMs: execRes.durationMs,
          summary: execRes.summary
        };
        turnTrace.push(item);
        onEvent({ type: 'tool_end', ...item });

        return { id: tc.id, name: tc.name, payload: execRes.result };
      })
    );

    if (settings.provider === 'gemini') {
      appendGeminiToolResults(conversation, toolOutputs);
    } else {
      appendOpenAIToolResults(conversation, toolOutputs);
    }
  }

  appendUserPrompt(conversation, 'Please provide your concise final response to the maintainer now.');
  const finalRes = await invokeAgentStep({
    systemPrompt,
    conversation,
    tools: [],
    allowTools: false,
    expectJson: false,
    settings,
    signal
  });

  return { answer: finalRes.text || '', trace: turnTrace };
}

/**
 * Batch quick-triage for /owner/repo/issues list page.
 */
export async function runBatchListTriage({ owner, repo, issues, role = 'maintainer', settings, signal }) {
  const labels = role === 'maintainer' ? await fetchRepoLabels(owner, repo, settings.githubToken) : [];
  const labelNames = labels.map((l) => l.name);

  const systemPrompt = buildBatchListSystemPrompt(settings, labelNames, role);
  const userText = `Repository: ${owner}/${repo}\nOpen Issues to Quick-Triage:\n${JSON.stringify(
    issues.slice(0, 12),
    null,
    2
  )}`;

  const conversation = createConversationState(userText);
  const res = await invokeAgentStep({
    systemPrompt,
    conversation,
    tools: [],
    allowTools: false,
    expectJson: true,
    settings,
    signal
  });

  const parsed = extractJsonObject(res.text);
  return Array.isArray(parsed.items) ? parsed.items : [];
}
