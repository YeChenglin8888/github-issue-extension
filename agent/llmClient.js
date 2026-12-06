// agent/llmClient.js

export const PROVIDER_PRESETS = {
  deepseek: {
    label: 'DeepSeek (推荐高性价比)',
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat'
  },
  openai: {
    label: 'OpenAI 官方',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini'
  },
  gemini: {
    label: 'Google Gemini',
    provider: 'gemini',
    baseUrl: '',
    model: 'gemini-2.5-flash'
  },
  qwen: {
    label: '阿里云百炼 / 通义千问',
    provider: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus'
  },
  siliconflow: {
    label: '硅基流动 SiliconFlow',
    provider: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3'
  },
  openrouter: {
    label: 'OpenRouter',
    provider: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini'
  },
  ollama: {
    label: '本地 Ollama (免 Key)',
    provider: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b'
  }
};

export const DEFAULT_SETTINGS = {
  preset: 'deepseek',
  provider: 'openai', // 'openai' | 'gemini'
  apiKey: '',
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  language: 'zh', // 'zh' | 'en'
  githubToken: '',
  autoAnalyze: true,
  defaultMode: 'deep', // 'fast' | 'deep'
  defaultRole: 'maintainer', // 'maintainer' | 'contributor'
  maxAgentSteps: 5,
  customRules: ''
};

export async function getSettings() {
  const data = await chrome.storage.sync.get({ ...DEFAULT_SETTINGS, _localSeedChecked: false });
  const { _localSeedChecked, ...merged } = { ...DEFAULT_SETTINGS, ...data };

  // Support zero-click pre-seeded localConfig.json written by scripts/install.mjs
  // Persists _localSeedChecked in chrome.storage.sync (no ephemeral SW global variable)
  if (!merged.apiKey && !_localSeedChecked) {
    try {
      const url = chrome.runtime.getURL('localConfig.json');
      const res = await fetch(url);
      if (res.ok) {
        const seed = await res.json();
        if (seed && typeof seed === 'object') {
          const next = { ...merged, ...seed };
          await chrome.storage.sync.set({ ...next, _localSeedChecked: true });
          return next;
        }
      }
      await chrome.storage.sync.set({ _localSeedChecked: true });
    } catch {
      await chrome.storage.sync.set({ _localSeedChecked: true }).catch(() => {});
    }
  }

  return merged;
}

export function extractJsonObject(rawText) {
  const trimmed = (rawText || '').trim();
  if (!trimmed) throw new Error('模型返回内容为空。');
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fenced && fenced[1]) {
      return JSON.parse(fenced[1]);
    }
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error('模型未返回有效 JSON 结构，请重试或切换模型。');
  }
}

function safeParseArgs(rawArgs) {
  if (!rawArgs) return {};
  if (typeof rawArgs === 'object') return rawArgs;
  try {
    return JSON.parse(rawArgs);
  } catch {
    return {};
  }
}

/**
 * Unified single-step LLM invocation supporting tool calling across:
 * 1) OpenAI-compatible Chat Completions (`tools` + `tool_calls`)
 * 2) Google Gemini (`functionDeclarations` + `functionCall`/`functionResponse`, preserving `thoughtSignature`)
 */
export async function invokeAgentStep({
  systemPrompt,
  conversation,
  tools = [],
  allowTools = true,
  expectJson = false,
  settings,
  signal
}) {
  const isLocalOllama =
    settings.provider === 'openai' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(settings.baseUrl || '');
  if (!isLocalOllama && (!settings.apiKey || !settings.apiKey.trim())) {
    throw new Error('NO_API_KEY');
  }

  if (settings.provider === 'gemini') {
    return await invokeGeminiStep({
      systemPrompt,
      conversation,
      tools,
      allowTools,
      expectJson,
      settings,
      signal
    });
  }

  return await invokeOpenAIStep({
    systemPrompt,
    conversation,
    tools,
    allowTools,
    expectJson,
    settings,
    signal
  });
}

async function invokeOpenAIStep({
  systemPrompt,
  conversation,
  tools,
  allowTools,
  expectJson,
  settings,
  signal
}) {
  const base = (settings.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const url = `${base}/chat/completions`;
  const model = settings.model || 'gpt-4o-mini';

  const messages = [{ role: 'system', content: systemPrompt }, ...conversation.openaiMessages];

  const body = {
    model,
    temperature: 0.2,
    messages
  };

  if (allowTools && tools.length > 0) {
    body.tools = tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters
      }
    }));
    body.tool_choice = 'auto';
  } else if (expectJson) {
    body.response_format = { type: 'json_object' };
  }

  const headers = { 'Content-Type': 'application/json' };
  const cleanKey = (settings.apiKey || '').trim();
  if (cleanKey) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }

  let res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal
  });

  // Auto-degrade gracefully if selected model does not support Function Calling (`tools`)
  // (e.g., reasoning-only models like deepseek-reasoner or lightweight local Ollama models)
  if (!res.ok && res.status === 400 && body.tools) {
    delete body.tools;
    delete body.tool_choice;
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal
    });
  }

  // Fallback for OpenAI-compatible providers that reject response_format
  if (!res.ok && body.response_format) {
    delete body.response_format;
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal
    });
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`LLM 请求失败 (${res.status}): ${errText.slice(0, 280) || res.statusText}`);
  }

  const data = await res.json();
  const msg = data?.choices?.[0]?.message;
  if (!msg) {
    throw new Error('LLM 返回消息为空。');
  }

  const rawToolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
  const toolCalls = rawToolCalls.map((tc, i) => ({
    id: tc.id || `call_${Date.now()}_${i}`,
    name: tc.function?.name || '',
    args: safeParseArgs(tc.function?.arguments)
  }));

  conversation.openaiMessages.push({
    role: 'assistant',
    content: msg.content || '',
    ...(rawToolCalls.length > 0 ? { tool_calls: rawToolCalls } : {})
  });

  return {
    text: msg.content || '',
    toolCalls
  };
}

export function appendOpenAIToolResults(conversation, toolOutputs) {
  for (const out of toolOutputs) {
    conversation.openaiMessages.push({
      role: 'tool',
      tool_call_id: out.id,
      content: JSON.stringify(out.payload)
    });
  }
}

async function invokeGeminiStep({
  systemPrompt,
  conversation,
  tools,
  allowTools,
  expectJson,
  settings,
  signal
}) {
  const model = settings.model || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.apiKey.trim())}`;

  const payload = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents: conversation.geminiContents,
    generationConfig: {
      temperature: 0.2
    }
  };

  if (allowTools && tools.length > 0) {
    payload.tools = [
      {
        functionDeclarations: tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parameters
        }))
      }
    ];
  } else if (expectJson) {
    payload.generationConfig.responseMimeType = 'application/json';
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini 请求失败 (${res.status}): ${errText.slice(0, 280) || res.statusText}`);
  }

  const data = await res.json();
  const modelContent = data?.candidates?.[0]?.content;
  if (!modelContent || !Array.isArray(modelContent.parts)) {
    throw new Error('Gemini 返回内容为空。');
  }

  // Preserve exact modelContent (including any thoughtSignature on parts)
  conversation.geminiContents.push(modelContent);

  const textParts = [];
  const toolCalls = [];

  modelContent.parts.forEach((part, idx) => {
    if (part.text && !part.thought) {
      textParts.push(part.text);
    }
    if (part.functionCall) {
      toolCalls.push({
        id: `gemini_call_${Date.now()}_${idx}`,
        name: part.functionCall.name,
        args: part.functionCall.args || {}
      });
    }
  });

  return {
    text: textParts.join('\n').trim(),
    toolCalls
  };
}

export function appendGeminiToolResults(conversation, toolOutputs) {
  conversation.geminiContents.push({
    role: 'user',
    parts: toolOutputs.map((out) => ({
      functionResponse: {
        name: out.name,
        response: { result: out.payload }
      }
    }))
  });
}

export function createConversationState(initialUserText) {
  return {
    openaiMessages: [{ role: 'user', content: initialUserText }],
    geminiContents: [{ role: 'user', parts: [{ text: initialUserText }] }]
  };
}

export function appendUserPrompt(conversation, text) {
  conversation.openaiMessages.push({ role: 'user', content: text });
  conversation.geminiContents.push({ role: 'user', parts: [{ text }] });
}

export async function testLLMConnection(candidateSettings) {
  const started = Date.now();
  const conv = createConversationState('Reply with ONLY the word: OK');
  const res = await invokeAgentStep({
    systemPrompt: 'You are a connectivity check endpoint.',
    conversation: conv,
    tools: [],
    allowTools: false,
    expectJson: false,
    settings: candidateSettings
  });
  return {
    latencyMs: Date.now() - started,
    reply: (res.text || 'OK').slice(0, 60)
  };
}
