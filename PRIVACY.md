# Privacy Policy for Issue Triage Agent for GitHub

**Last Updated:** 2026-12-05

## 1. Overview
**Issue Triage Agent for GitHub** is a local-first browser extension that helps open-source maintainers and contributors evaluate, search, and draft responses for GitHub Issues. We do **not** operate any backend servers, analytics trackers, or telemetry collectors.

## 2. What Data We Handle & How It Is Stored
- **Extension Settings & API Keys (`chrome.storage.sync`)**: Your selected AI model provider, model name, language preference, custom triage rules, optional AI API key, and optional GitHub Personal Access Token (PAT) are saved in your browser's `chrome.storage.sync` storage (which may sync across your signed-in browser instances via your browser vendor's sync service). They are never sent to the extension developer.
- **Cached Issue Analysis & Conversation History (`chrome.storage.local`)**: Issue triage summaries, tool investigation traces, and side-panel follow-up notes are cached locally on your device in `chrome.storage.local` (auto-expiring after 24 hours) so revisiting an issue does not repeat network requests.
- **GitHub Issue Content**: When you open a GitHub Issue page (or click the scan/analyze button), the visible issue title, discussion text, and repository metadata are read solely to perform your requested analysis.

## 3. Third-Party Services & Off-Device Transmission
Data leaves your browser **only** to communicate directly with the APIs you configure and trigger:
- **GitHub REST API (`https://api.github.com`)**: Used to read public repository labels, guidelines, code lines, commits, and related issues/PRs (and, only when you explicitly click approve with your own GitHub PAT configured, to apply labels or assignees). Subject to [GitHub's Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
- **Your Chosen AI Provider API**: Issue text and repository context are sent directly from your browser to the AI endpoint you select in Settings (such as DeepSeek, OpenAI, Google Gemini, Alibaba Cloud DashScope, SiliconFlow, OpenRouter, or your own `localhost` Ollama instance) using your own API key. Subject to the privacy policy of the AI provider you choose.

## 4. Data Sharing & Monetization
- We do **not** collect, store, rent, or sell any personal data or browsing history.
- Data is **not** used for advertising, profiling, creditworthiness, or lending purposes.

## 5. User Controls & Data Deletion
- You can view, modify, or remove your API keys and preferences at any time on the extension's **Settings** page.
- Clicking **Clear Cache (清空缓存)** on the Settings page immediately deletes all locally cached issue analyses and conversation history, or you can uninstall the extension to remove all stored data.

## 6. Changes to This Policy
Any updates to this Privacy Policy will be committed to this public repository document with an updated revision date.

## 7. Contact
For privacy questions or support, please open an issue at:  
https://github.com/YeChenglin8888/github-issue-extension/issues
