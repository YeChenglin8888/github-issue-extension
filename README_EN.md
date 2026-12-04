<div align="center">

<img src="./icons/icon128.png" width="84" height="84" alt="GitHub Issue Triage Assistant Icon" />

# GitHub Issue Triage Assistant

**A Maintainer-First AI Chrome Extension (Manifest V3) for GitHub Issue Triage, Duplicate Detection & Actionable Reply Drafting**

[![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-4285F4?logo=googlechrome&logoColor=white)](./manifest.json)
[![Zero Build](https://img.shields.io/badge/Build-Zero--Build_Vanilla_JS-F7DF1E?logo=javascript&logoColor=black)](./background.js)
[![LLM BYOK](https://img.shields.io/badge/LLM-OpenAI_%7C_DeepSeek_%7C_Gemini-10A37F)](#configuration)
[![Privacy](https://img.shields.io/badge/Privacy-Local--First_BYOK-2EA44F)](#privacy--security)

[简体中文](./README.md) · **English**

</div>

---

## Motivation

Open-source maintainers spend a significant portion of their time triaging incoming GitHub Issues before any actual debugging happens:

- **Incomplete Reports**: Missing reproduction steps, OS/version details, or stack traces require repetitive back-and-forth comments.
- **Duplicate Submissions**: Searching historical open/closed issues and PRs to link duplicates is tedious.
- **Label Hallucinations**: Generic AI summarizers often invent label names that do not exist in the repository's actual taxonomy.
- **Repetitive Communication**: Writing polite, context-aware responses to request info, link duplicates, or confirm bugs takes constant effort.

**GitHub Issue Triage Assistant** is purpose-built around the **maintainer workflow**. Mounted right below the GitHub Issue header, it connects **repository-grounded context fetching (real repo labels + historical similar issues/PRs) → structured LLM triage → one-click label application & native comment-box insertion**.

---

## Key Features

| Module | Description |
| :--- | :--- |
| **Grounded Triage & One-Click Labels** | Fetches the repository's **actual label list** (`GET /repos/{owner}/{repo}/labels`) and injects it into the prompt so recommendations match real repo labels instead of hallucinating. Outputs issue type (`bug` / `feature` / `question` / `docs`), priority (`P0`–`P3`), recommended next action, and supports **one-click label application** with a GitHub PAT. |
| **Completeness Health Check (`0–100`)** | Evaluates whether reproduction steps, environment/version details, error logs, and expected vs. actual behavior are provided—highlighting `✓ Present` items alongside `⚠ Missing` essentials. |
| **Similar & Duplicate Issue / PR Search** | Sanitizes issue titles, filters stop words, and queries the GitHub Search API (`repo:{owner}/{repo}`) for related open/closed Issues and PRs, complete with **one-click duplicate citation insertion** into the comment box. |
| **Human-in-the-Loop Reply Drafts** | Generates scenario-tailored Markdown reply drafts (e.g., requesting missing info, pointing to duplicates, confirming bugs) that maintainers can **copy** or **insert directly into GitHub's native comment box** for review before posting. |
| **Multi-Provider BYOK** | Works out of the box with **OpenAI-compatible APIs** (OpenAI, DeepSeek, Qwen, or any custom Base URL) and **Google Gemini API**, supporting both English and Simplified Chinese triage outputs. |

---

## Architecture & Workflow

```mermaid
flowchart LR
    subgraph Page["GitHub Issue Page (Content Script)"]
        A["SPA / Turbo Route Listener"] --> B["Extract Title, Body & Thread"]
        B --> C["Compute Content Fingerprint"]
        G["Closed Shadow DOM Triage Panel"] --> H["Insert Reply / Apply Labels"]
    end

    subgraph SW["MV3 Background Service Worker"]
        D{"Local Cache Hit?"}
        E["Fetch Repo Context in Parallel"]
        F["Structured JSON LLM Orchestration"]
    end

    subgraph External["External APIs"]
        GH["GitHub REST API (Labels / Search / Apply)"]
        LLM["OpenAI-Compatible / Gemini API"]
    end

    C --> D
    D -- "Hit (24h TTL)" --> G
    D -- "Miss / Force Refresh" --> E
    E <--> GH
    E --> F
    F <--> LLM
    F --> G
    H -. "POST /issues/{n}/labels" .-> GH
```

### Engineering Highlights

1. **GitHub Turbo / SPA Navigation Support**
   - Listens to `turbo:load`, `popstate`, and URL transitions with retry-backed mount anchor resolution, seamlessly updating the triage panel when navigating between issues without full page reloads.
2. **Closed Shadow DOM Isolation & Safe Rendering**
   - Encapsulates UI inside `attachShadow({ mode: 'closed' })` to prevent style collisions with GitHub Primer CSS, while automatically adapting to GitHub's Light and Dark themes (`data-color-mode` & `prefers-color-scheme`).
   - Built strictly with safe DOM APIs (`createElement` + `textContent`, zero `innerHTML`) to prevent XSS from untrusted issue bodies or LLM responses.
3. **React / Catalyst Controlled Textarea Integration**
   - Writes reply drafts via the native `HTMLTextAreaElement.prototype.value` setter and dispatches bubbling `input` and `change` events so GitHub's controlled Markdown editor recognizes state updates immediately.
4. **Content-Fingerprint Caching**
   - Caches results in `chrome.storage.local` keyed by `owner/repo#number` with a 24-hour TTL and a content fingerprint (`commentCount + hash(title | body)`). Re-visiting an unchanged issue loads instantly at zero token cost, while new comments automatically invalidate stale cache entries.
5. **Reliable Structured JSON Output**
   - Enforces JSON schema compliance using OpenAI `response_format: { type: "json_object" }` and Gemini `responseMimeType: "application/json"`, backed by a fault-tolerant JSON extractor (`parseJsonResponse`).

---

## Quick Start (Zero Build Required)

Written in clean, auditable Vanilla JavaScript (ES Modules)—no bundler or build step required:

1. **Clone the repository**
   ```bash
   git clone https://github.com/<your-username>/github-issue-triage-assistant.git
   ```
2. **Load unpacked extension**
   - Open Chrome / Edge (or any Chromium browser) and navigate to `chrome://extensions/`.
   - Enable **Developer mode** in the top-right corner.
   - Click **Load unpacked** and select the `github-issue-triage-assistant` directory.
3. **Configure API Key**
   - Click the extension icon in the toolbar → **Settings** (or click **Settings** inside the in-page triage panel).
   - Select your preferred LLM provider, enter your API Key, and save.
4. **Triage an Issue**
   - Visit any GitHub Issue page (e.g., `https://github.com/facebook/react/issues/1`). The **Maintainer Triage Assistant** panel will automatically mount below the issue header.

---

## Configuration

| Option | Required | Details & Recommendations |
| :--- | :---: | :--- |
| **LLM Provider** | Yes | `OpenAI-Compatible` or `Google Gemini API` |
| **API Base URL** | Conditional | Defaults to `https://api.openai.com/v1` (e.g., use `https://api.deepseek.com/v1` for DeepSeek) |
| **Model** | Yes | Defaults to `gpt-4o-mini` (OpenAI-compatible) or `gemini-2.5-flash` (Gemini) |
| **LLM API Key** | Yes | API key for your chosen provider |
| **Output Language** | Optional | `English` or `简体中文` |
| **Auto-Analyze** | Optional | Automatically analyzes issues on page load (cache hits consume zero tokens); disable for manual trigger mode |
| **GitHub PAT** | Optional | Public repos work without a token. Adding a PAT raises GitHub API rate limits (60 → 5,000 req/hr), enables private repo support, and unlocks **One-Click Apply Labels** (recommended: Fine-grained PAT with `Issues: Read and write` permission only) |

---

## Project Structure

```text
github-issue-triage-assistant/
├── manifest.json          # Manifest V3 configuration & minimal permission declarations
├── background.js          # Service Worker: cache lookup, parallel GitHub/LLM orchestration & message routing
├── contentScript.js       # Content Script: SPA navigation listener, DOM extraction, Shadow DOM UI & comment box sync
├── utils/
│   ├── github.js          # GitHub REST API client (repo labels, keyword search for similar issues, apply labels)
│   ├── llm.js             # Prompt engineering, OpenAI-compatible & Gemini clients, resilient JSON parser
│   └── cache.js           # Fingerprint + TTL cache manager backed by chrome.storage.local
├── options/               # Extension options page (provider, Base URL, model, language, auto-analyze, PAT, cache reset)
├── popup/                 # Toolbar popup (current tab triage status summary, quick re-analyze & settings shortcut)
└── icons/                 # Extension icons (16 / 32 / 48 / 128 px)
```

---

## Privacy & Security

- **Local-First BYOK**: Your LLM API Key and GitHub Personal Access Token are stored exclusively in your browser's local `chrome.storage.sync`. No proxy servers, external databases, or telemetry are used.
- **Human-in-the-Loop**: All write actions require explicit user confirmation—comments are only inserted into the editor for manual review, and labels are applied only when you click **Apply Labels**.

---

## License

MIT License
