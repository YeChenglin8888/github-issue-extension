# Store Publishing Kit — Issue Triage Agent for GitHub

> Last Updated: 2026-12-05  
> Ready-to-copy metadata for **Microsoft Edge Add-ons (Free)** and **Chrome Web Store ($5 one-time fee)**.  
> Upload package: `dist/github-issue-extension.zip` (generate via `npm run pack`).

---

## Store Listing

**Extension Name** `[REQUIRED]` *(Matches `manifest.json` "name" — uses compliant "for GitHub" suffix to pass trademark review)*
```text
Issue Triage Agent for GitHub
```

**Short Description** `[REQUIRED]` *(127 chars, ≤ 132 char limit)*
```text
Triage GitHub issues with completeness checks, duplicate search, code links, and reply drafts for maintainers and contributors.
```

**Detailed Description** `[REQUIRED]` *(User-benefit focused, zero implementation jargon)*
```text
Issue Triage Agent for GitHub helps open-source maintainers and contributors evaluate, investigate, and respond to GitHub issues in seconds—right inside the issue page and a side-by-side workspace.

Whether you maintain a busy repository or want to submit a high-quality pull request, switch between two dedicated views tailored to your goal:

For Repository Maintainers:
• Report Completeness Score: Instantly see whether an issue includes reproduction steps, environment details, and error logs, along with a checklist of missing items.
• Verified Duplicate & Related PR Search: Finds related open and closed issues or pull requests in the same repository and checks whether they share the same root cause.
• Source File & Regression Hints: Locates relevant repository files with direct line links and highlights recent commits on those files to spot regressions faster.
• Grounded Label & Assignee Suggestions: Suggests labels that actually exist in your repository and owners listed in repository guidelines, with optional one-click approval.
• Ready-to-Edit Reply Drafts: Generates polite, scenario-specific replies that insert directly into the GitHub comment box for your review before posting.

For Open-Source Contributors:
• Collision & Readiness Check: Checks whether an issue already has competing pull requests, active assignees, or unresolved design questions before you invest coding time.
• Implementation Blueprint: Pinpoints which files and line ranges to inspect, estimates difficulty, and extracts repository test commands and contribution rules.
• Professional Claim Drafts: Helps you draft thoughtful, context-aware comments when offering to work on an issue.

How to Use:
1. Click the extension icon in your toolbar (or open any GitHub issue page).
2. Choose your preferred AI model preset (supports DeepSeek, OpenAI, Google Gemini, Qwen, SiliconFlow, OpenRouter, or local keyless Ollama) and save your API key.
3. Browse any GitHub issue or repository issues list to view structured insights, switch between Maintainer and Contributor views, or ask follow-up questions in the side workspace.

Privacy & Your Control:
Your API keys and settings stay in your browser and connect directly to GitHub and your chosen AI provider—no middleman servers, no tracking, and no automatic comment posting without your confirmation.

Support & Feedback:
https://github.com/YeChenglin8888/github-issue-extension/issues
```

**Category** `[REQUIRED]`
```text
Developer Tools
```

**Single Purpose** `[REQUIRED]`
```text
Analyzes GitHub issues and repositories to provide triage insights, code references, and comment drafts for maintainers and contributors.
```

**Primary Language** `[REQUIRED]`
```text
Chinese (Simplified) / English
```

---

## Graphics & Assets Checklist

| Asset | Dimensions | Status | Filename / Note |
| :--- | :--- | :--- | :--- |
| Store Icon `[REQUIRED]` | 128×128 PNG | ✅ Ready | `icons/icon128.png` |
| Screenshot 1 `[REQUIRED]` | 1280×800 | ⬜ Capture before submit | Open a GitHub Issue showing the inline Maintainer card + right-hand Side Panel |
| Screenshot 2 `[RECOMMENDED]` | 1280×800 | ⬜ Capture before submit | Switch to Contributor Mode showing Collision Check + Implementation Blueprint |
| Small Promo Tile `[RECOMMENDED]` | 440×280 | ⬜ Optional | Optional promotional banner |

---

## Permissions Justification (Copy-Paste into Store Review Form)

| Permission | Type | Plain-English Justification for Reviewers |
| :--- | :--- | :--- |
| `storage` | `permissions` | Saves the user's selected AI provider preferences, API keys, and short-lived local cache of analyzed GitHub issues so revisiting an issue does not repeat API calls. |
| `tabs` | `permissions` | Reads the active tab's URL in the side workspace to detect which GitHub issue is currently open and allows jumping to sample or user-entered GitHub issue URLs. |
| `sidePanel` | `permissions` | Displays the persistent side-by-side issue investigation and follow-up Q&A workspace alongside GitHub pages when the user clicks the toolbar icon. |
| `https://github.com/*` | `host_permissions` | Displays the inline issue analysis card on GitHub issue pages, adds optional batch scan badges on repository issue lists, and inserts user-approved reply drafts into GitHub's comment box. |
| `https://api.github.com/*` | `host_permissions` | Queries repository labels, contribution guidelines, related issues/PRs, source file lines, and recent commits to ground issue analysis in real repository data. |
| `https://generativelanguage.googleapis.com/*` | `host_permissions` | Sends issue context directly from the user's browser to Google Gemini API when the user selects Gemini as their AI provider. |
| `https://api.openai.com/*` | `host_permissions` | Sends issue context directly from the user's browser to OpenAI API when selected by the user. |
| `https://api.deepseek.com/*` | `host_permissions` | Sends issue context directly from the user's browser to DeepSeek API when selected by the user. |
| `https://dashscope.aliyuncs.com/*` | `host_permissions` | Sends issue context directly from the user's browser to Alibaba Cloud Qwen API when selected by the user. |
| `https://api.siliconflow.cn/*` | `host_permissions` | Sends issue context directly from the user's browser to SiliconFlow API when selected by the user. |
| `https://openrouter.ai/*` | `host_permissions` | Sends issue context directly from the user's browser to OpenRouter API when selected by the user. |
| `https://*/*`, `http://localhost/*` | `optional_host_permissions` | Requested at runtime only when a user explicitly configures a custom self-hosted AI proxy URL or local Ollama server (`localhost:11434`) on the Settings page. |

---

## Privacy & Data Use Disclosure (Matches `PRIVACY.md`)

**Does the extension collect/transmit user data off-device?** Yes *(Direct client-to-API calls configured by the user + `chrome.storage.sync`)*

| Data Type | Collected / Handled? | Transmitted Off-Device? | Purpose | Shared with Third Parties? |
| :--- | :--- | :--- | :--- | :--- |
| Personally identifiable info | No | No | — | No |
| Health / Financial / Location | No | No | — | No |
| Authentication info | Yes (User's own API Key / optional GitHub PAT) | Sent only in `Authorization` headers to GitHub / user's chosen AI API, and stored in `chrome.storage.sync` | Authenticates the user's own API requests | Never shared with developer or third-party brokers |
| Website content | Yes (GitHub Issue text on `github.com`) | Sent directly to user's chosen AI API endpoint for analysis | Generates issue triage insights and reply drafts | Only sent to the AI API endpoint chosen by the user |
| Web history / User activity | No | No | — | No |

### Data Use Certifications (Check all 3 boxes in dashboard)
- [x] Data is NOT sold to third parties
- [x] Data is NOT used or transferred for purposes unrelated to the extension's single purpose
- [x] Data is NOT used or transferred to determine creditworthiness or for lending purposes

**Privacy Policy URL** `[REQUIRED]`
```text
https://github.com/YeChenglin8888/github-issue-extension/blob/main/PRIVACY.md
```

**Homepage / Support URL**
```text
https://github.com/YeChenglin8888/github-issue-extension
```

---

## Version History

| Version | Date | Changes | Status |
| :--- | :--- | :--- | :--- |
| `1.0.0` | 2026-12-05 | Initial public release with Dual-Persona (Maintainer & Contributor) analysis, 8 repository investigation tools, inline dashboard, list scanner, and Side Panel workspace. | Ready to Submit |
