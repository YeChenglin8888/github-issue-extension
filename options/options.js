// options/options.js

const DEFAULTS = {
  provider: 'openai',
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  language: 'zh',
  githubToken: '',
  autoAnalyze: true,
  defaultMode: 'deep',
  maxAgentSteps: 5,
  customRules: ''
};

document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('optionsForm');
  const providerEl = document.getElementById('provider');
  const baseUrlGroup = document.getElementById('baseUrlGroup');
  const baseUrlEl = document.getElementById('baseUrl');
  const modelEl = document.getElementById('model');
  const apiKeyEl = document.getElementById('apiKey');
  const defaultModeEl = document.getElementById('defaultMode');
  const maxAgentStepsEl = document.getElementById('maxAgentSteps');
  const languageEl = document.getElementById('language');
  const autoAnalyzeEl = document.getElementById('autoAnalyze');
  const customRulesEl = document.getElementById('customRules');
  const githubTokenEl = document.getElementById('githubToken');
  const clearCacheBtn = document.getElementById('clearCacheBtn');
  const statusEl = document.getElementById('status');

  const showStatus = (msg) => {
    statusEl.textContent = msg;
    setTimeout(() => {
      if (statusEl.textContent === msg) statusEl.textContent = '';
    }, 2800);
  };

  const syncProviderUI = (isUserChange = false) => {
    const isGemini = providerEl.value === 'gemini';
    baseUrlGroup.style.display = isGemini ? 'none' : 'flex';
    if (isUserChange) {
      if (isGemini && (!modelEl.value || modelEl.value === 'gpt-4o-mini')) {
        modelEl.value = 'gemini-2.5-flash';
      } else if (!isGemini && (!modelEl.value || modelEl.value === 'gemini-2.5-flash')) {
        modelEl.value = 'gpt-4o-mini';
      }
    }
  };

  const saved = await chrome.storage.sync.get(DEFAULTS);
  providerEl.value = saved.provider || 'openai';
  baseUrlEl.value = saved.baseUrl || DEFAULTS.baseUrl;
  modelEl.value = saved.model || DEFAULTS.model;
  apiKeyEl.value = saved.apiKey || '';
  defaultModeEl.value = saved.defaultMode || 'deep';
  maxAgentStepsEl.value = saved.maxAgentSteps || 5;
  languageEl.value = saved.language || 'zh';
  autoAnalyzeEl.checked = saved.autoAnalyze !== false;
  customRulesEl.value = saved.customRules || '';
  githubTokenEl.value = saved.githubToken || '';
  syncProviderUI(false);

  providerEl.addEventListener('change', () => syncProviderUI(true));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const baseUrl = baseUrlEl.value.trim() || DEFAULTS.baseUrl;

    // Request host permission if user configured a custom OpenAI-compatible domain
    if (providerEl.value === 'openai') {
      try {
        const parsed = new URL(baseUrl);
        const originPattern = `${parsed.protocol}//${parsed.host}/*`;
        const alreadyGranted = await chrome.permissions.contains({ origins: [originPattern] });
        if (!alreadyGranted) {
          await chrome.permissions.request({ origins: [originPattern] }).catch(() => {});
        }
      } catch {
        // Ignore invalid URL format; form type="url" already validates
      }
    }

    const steps = Math.min(Math.max(Number(maxAgentStepsEl.value) || 5, 2), 7);
    maxAgentStepsEl.value = steps;

    await chrome.storage.sync.set({
      provider: providerEl.value,
      baseUrl,
      model: modelEl.value.trim() || (providerEl.value === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'),
      apiKey: apiKeyEl.value.trim(),
      defaultMode: defaultModeEl.value,
      maxAgentSteps: steps,
      language: languageEl.value,
      autoAnalyze: autoAnalyzeEl.checked,
      customRules: customRulesEl.value.trim(),
      githubToken: githubTokenEl.value.trim()
    });

    showStatus('配置已保存');
  });

  clearCacheBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'clearCache' }, (res) => {
      if (res?.ok) {
        showStatus(`已清理 ${res.count} 条缓存与会话记录`);
      } else {
        showStatus('清理失败');
      }
    });
  });
});
