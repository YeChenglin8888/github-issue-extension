// options/options.js

import { PROVIDER_PRESETS, DEFAULT_SETTINGS, getSettings } from '../agent/llmClient.js';

document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('optionsForm');
  const presetEl = document.getElementById('preset');
  const providerEl = document.getElementById('provider');
  const baseUrlGroup = document.getElementById('baseUrlGroup');
  const baseUrlEl = document.getElementById('baseUrl');
  const modelEl = document.getElementById('model');
  const apiKeyEl = document.getElementById('apiKey');
  const defaultRoleEl = document.getElementById('defaultRole');
  const defaultModeEl = document.getElementById('defaultMode');
  const maxAgentStepsEl = document.getElementById('maxAgentSteps');
  const languageEl = document.getElementById('language');
  const autoAnalyzeEl = document.getElementById('autoAnalyze');
  const customRulesEl = document.getElementById('customRules');
  const githubTokenEl = document.getElementById('githubToken');
  const testConnBtn = document.getElementById('testConnBtn');
  const clearCacheBtn = document.getElementById('clearCacheBtn');
  const exportConfigBtn = document.getElementById('exportConfigBtn');
  const importConfigBtn = document.getElementById('importConfigBtn');
  const statusEl = document.getElementById('status');

  const showStatus = (msg, isErr = false) => {
    statusEl.style.color = isErr ? '#dc2626' : '';
    statusEl.textContent = msg;
    setTimeout(() => {
      if (statusEl.textContent === msg) statusEl.textContent = '';
    }, 3500);
  };

  const syncProviderVisibility = () => {
    baseUrlGroup.style.display = providerEl.value === 'gemini' ? 'none' : 'flex';
  };

  const applyPreset = (presetKey) => {
    const p = PROVIDER_PRESETS[presetKey];
    if (!p) return;
    providerEl.value = p.provider;
    if (p.baseUrl) baseUrlEl.value = p.baseUrl;
    modelEl.value = p.model;
    syncProviderVisibility();
  };

  const collectFormValues = () => {
    const steps = Math.min(Math.max(Number(maxAgentStepsEl.value) || 5, 2), 7);
    maxAgentStepsEl.value = steps;
    return {
      preset: presetEl.value,
      provider: providerEl.value,
      baseUrl: baseUrlEl.value.trim() || DEFAULT_SETTINGS.baseUrl,
      model: modelEl.value.trim() || (providerEl.value === 'gemini' ? 'gemini-2.5-flash' : 'deepseek-chat'),
      apiKey: apiKeyEl.value.trim(),
      defaultRole: defaultRoleEl.value,
      defaultMode: defaultModeEl.value,
      maxAgentSteps: steps,
      language: languageEl.value,
      autoAnalyze: autoAnalyzeEl.checked,
      customRules: customRulesEl.value.trim(),
      githubToken: githubTokenEl.value.trim()
    };
  };

  const populateForm = (cfg) => {
    presetEl.value = cfg.preset || 'custom';
    providerEl.value = cfg.provider || 'openai';
    baseUrlEl.value = cfg.baseUrl || DEFAULT_SETTINGS.baseUrl;
    modelEl.value = cfg.model || DEFAULT_SETTINGS.model;
    apiKeyEl.value = cfg.apiKey || '';
    defaultRoleEl.value = cfg.defaultRole || 'maintainer';
    defaultModeEl.value = cfg.defaultMode || 'deep';
    maxAgentStepsEl.value = cfg.maxAgentSteps || 5;
    languageEl.value = cfg.language || 'zh';
    autoAnalyzeEl.checked = cfg.autoAnalyze !== false;
    customRulesEl.value = cfg.customRules || '';
    githubTokenEl.value = cfg.githubToken || '';
    syncProviderVisibility();
  };

  const saved = await getSettings();
  populateForm(saved);

  const params = new URLSearchParams(window.location.search);
  const welcomeBanner = document.getElementById('welcomeBanner');
  const welcomeText = document.getElementById('welcomeText');
  if (params.get('installed') === '1' && welcomeBanner && welcomeText) {
    welcomeBanner.style.display = 'block';
    if (saved.apiKey || saved.preset === 'ollama') {
      welcomeText.textContent =
        '✓ 已成功添加至浏览器插件中心并完成模型预配置！点击右上角插件中心即可固定图标，或点击下方按钮直接体验。';
    } else {
      welcomeText.textContent =
        '✓ 已成功添加至浏览器插件中心！在下方粘贴你的 API Key（或选择免 Key 的本地 Ollama）保存后，点击下方按钮即可开箱体验。';
      setTimeout(() => apiKeyEl.focus(), 120);
    }
  }

  presetEl.addEventListener('change', () => applyPreset(presetEl.value));
  providerEl.addEventListener('change', () => {
    presetEl.value = 'custom';
    syncProviderVisibility();
  });

  async function ensureCustomHostPermission(cfg) {
    if (cfg.provider !== 'openai' || !cfg.baseUrl) return;
    try {
      const parsed = new URL(cfg.baseUrl);
      const originPattern = `${parsed.protocol}//${parsed.host}/*`;
      const hasPerm = await chrome.permissions.contains({ origins: [originPattern] });
      if (!hasPerm) {
        await chrome.permissions.request({ origins: [originPattern] }).catch(() => {});
      }
    } catch {
      // Ignore malformed URL
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cfg = collectFormValues();
    await ensureCustomHostPermission(cfg);
    await chrome.storage.sync.set(cfg);
    showStatus('配置已保存');
  });

  testConnBtn.addEventListener('click', async () => {
    const cfg = collectFormValues();
    await ensureCustomHostPermission(cfg);
    testConnBtn.disabled = true;
    testConnBtn.textContent = '连接测试中...';
    chrome.runtime.sendMessage({ action: 'testConnection', payload: cfg }, (res) => {
      testConnBtn.disabled = false;
      testConnBtn.textContent = '测试模型连通性';
      if (res?.ok) {
        showStatus(`连通成功 (${res.latencyMs}ms): ${res.reply}`);
      } else {
        showStatus(res?.error === 'NO_API_KEY' ? '请先填写 API Key' : `连接失败: ${res?.error || ''}`, true);
      }
    });
  });

  exportConfigBtn.addEventListener('click', async () => {
    const cfg = collectFormValues();
    await navigator.clipboard.writeText(JSON.stringify(cfg, null, 2));
    showStatus('已复制配置 JSON 到剪贴板');
  });

  importConfigBtn.addEventListener('click', async () => {
    try {
      const clip = await navigator.clipboard.readText();
      const parsed = JSON.parse(clip);
      const merged = { ...DEFAULT_SETTINGS, ...parsed };
      populateForm(merged);
      await ensureCustomHostPermission(merged);
      await chrome.storage.sync.set(merged);
      showStatus('已从剪贴板导入并保存配置');
    } catch {
      showStatus('剪贴板中未检测到有效的配置 JSON', true);
    }
  });

  clearCacheBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'clearCache' }, (res) => {
      if (res?.ok) showStatus(`已清理 ${res.count} 条缓存与会话记录`);
      else showStatus('清理失败', true);
    });
  });
});
