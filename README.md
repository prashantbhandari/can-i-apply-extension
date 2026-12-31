# Can I Apply

A Chrome extension (Manifest V3) that reads the job posting you're looking at
and tells you whether you can **actually take the role**, not how well your
skills match. It works on its own: you bring your own model API key, there is
no server in between and no analytics. Syncing with the Can I Apply web app is
optional and off by default.

This is a personal project I build to quickly analyse the deal breakers of a job, so I can save time only reading and apply the jobs that fit for me. It turned out to be really helpful saving a lot of time and effort. I made this public because it could be help for others too.

It was built with remote job hunting in mind. You can also tell it which places
you would work on-site or hybrid, and whether you can relocate.

## Supported job sites

A **"Can I take this job?"** button appears on postings from:

- **Greenhouse**: `boards.greenhouse.io`, `job-boards.greenhouse.io`,
  regional hosts (e.g. `job-boards.eu.greenhouse.io`), and Greenhouse
  boards embedded in company career pages via iframe
- **Workable**: `apply.workable.com`
- **LinkedIn**: `linkedin.com/jobs/*` (direct job links and the search view)
- **Seek**: `seek.com.au`, `seek.co.nz`, `nz.seek.com`

On **any other page**, including Indeed, right-click and choose **Can I take
this job?** Details are in [Supported sites](#supported-sites) below.

---

## What it checks

When you analyse a posting, the extension sends the job text plus
your saved profile to an LLM of your choice and shows a single verdict:

| Verdict | Meaning |
|---|---|
| 🟢 **apply** | No hard blockers; core requirements broadly met. |
| 🟡 **caution** | A blocker is likely but not certain, or a soft constraint is in play, or the posting looks evergreen. |
| 🔴 **skip** | A certain, non-negotiable blocker. |

Alongside the verdict:

- **Blockers**  non-negotiable issues (work authorization, citizenship,
  clearance, a language you don't speak, an impossible timezone overlap),
  each with the **exact quote** from the posting that establishes it.
  Inferred blockers are marked as such.
- **Concerns**  things you said you'd *prefer* to avoid (salary floor,
  employment type, remote arrangement, industries), kept visually separate
  so a salary 10% under your floor never looks like a visa wall.
- **Timezone note**  required hours converted into your local time
  ("09:00–17:00 CET is 13:45–21:45 for you").
- **Evergreen warning**  flags "expressions of interest" / talent-pool
  pages that rarely produce a reply.
- **Notes**  neutral observations (travel to HQ, on-call rotations, unusual
  interview processes).
- **Matches / Gaps**  collapsed by default; skills fit is secondary here.

### Ask about the job

Below the result, open **Ask about this job** (collapsed by default) to ask
quick questions about the posting ("What is the salary range?"), or pick one
of the suggested questions. Answers use the posting, your profile, your resume if you
uploaded one, and the analysis. The
conversation is kept only in the open page: it is not saved, synced or sent to
the web app, and is gone on reload.

---

## How it works

```
posting page ──(button or right-click)──▶ content script ──▶ background worker
                                                  │  builds the prompt from
                                                  │  your profile + job text
                                                  ▼
                                          your chosen LLM provider
                                                  │
                                                  ▼
                                    shadow-DOM modal renders the verdict
```

- **No server of its own.** Analysis runs in your browser and goes straight to
  the model provider you picked.
- **You bring your own API key.** It's stored in `chrome.storage.local` on your
  machine, sent only to that provider, and never synced.
- API calls happen only in the background service worker, never in the page.

---

## Requirements

- Google Chrome (or any Chromium browser) with **Developer mode**.
- An API key for **one** of:
  - **Anthropic** (Claude)
  - **Google Gemini**
  - Any **OpenAI-compatible** endpoint  OpenAI, OpenRouter, Groq, DeepSeek,
    Together, Mistral, xAI, or a local Ollama / LM Studio server.

> **Model choice matters.** The tool does careful inference over ambiguous
> prose  spotting "Brisbane-based" tucked into a personality section, or
> inferring a location rule from "in-house team". Small / "flash" / "lite"
> models often get these wrong while still returning clean JSON, which is the
> worst failure mode. Prefer a capable, current model  a "pro"/"sonnet"
> tier rather than "flash"/"mini"/"lite". Verify model names in the
> provider's docs; they change often, and some (e.g. Gemini's pro tier)
> aren't on the free plan.

---

## Install

1. Download or clone this repository.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the project folder.
5. The extension loads with no build step  it's plain JavaScript.

---

## Set up

Open the extension's **Options** page by clicking its toolbar icon.

### 1. Model provider

- Pick your **Provider**.
- Paste your **API key**.
- The **Model** field is prefilled with a sensible default; edit it to any
  model name your key can use.
- For **OpenAI-compatible**, choose a **Preset** to fill the base URL (it
  stays editable for self-hosted endpoints).
- Click **Test connection** to confirm the key works.

### 2. Your profile

A structured form you fill in once. Fields marked **required** decide almost
every verdict; saving tells you if any are still missing.

- **Country of residence** and **timezone**
- **How could you legally do this job?**  tick *every* route that would
  work for you (fully remote from anywhere; remote within a region; visa
  sponsorship + relocation; existing work authorization; relocate without
  sponsorship). This is an OR group: a job is only blocked if it satisfies
  **none** of your ticked routes.
- **Primary stack**, **years of experience**
- **Languages** and proficiency  this is what lets the tool tell "fluent
  German required" from "German is a plus".
- **Employment types** and **work arrangement** you accept  each has a
  "This is a hard requirement" toggle. Left soft (the default), a mismatch
  shows as a *concern*; marked hard, it becomes a *blocker*.
- **Minimum compensation**, **industries to avoid**, and free-text
  **custom dealbreakers**  also with hard/soft toggles.

A completeness meter and warnings flag anything important left blank.
Press **Save**. Everything is stored in `chrome.storage.local`.

### 3. Resume (optional)

Upload a PDF or TXT resume (up to 5 MB). It fills in experience, stack,
education, country and languages for you to review and save (**Autofill from
resume** runs it again); it never guesses work authorization or preferences.
Questions about a job also use the resume text. Only the text is stored
(`chrome.storage.local`), and it goes to your model provider on upload, on
autofill, and when you ask a question.

### 4. Sync with the web app (optional)

Turn on **Sync with web app** and enter the web app's URL
(`http://localhost:8080` by default) and the `SYNC_TOKEN` from its `.env`.

- Your profile comes from the web app and is read-only in the extension. The
  extension never sends its profile to the web app. Your local profile is kept
  and comes back when you turn sync off.
- Model settings (provider, model, preset, base URL) sync both ways. If both
  copies changed, you choose which one wins. The API key is never synced.
- Resume upload is hidden, and the web app's resume is not synced yet, so
  questions are answered without a resume.
- Each result gets a **Save to web app** button.

---

## Use it

1. Open a job posting.
2. Click the **"Can I take this job?"** button (bottom-right of the page), or
   right-click the page and choose **Can I take this job?** If you highlight
   the posting text first (at least 200 characters), only that is analysed.
3. The modal opens immediately with a spinner, then fills in the verdict
   after a few seconds.
4. Close it with **Escape**, a click outside, or the **Close** button.
5. **Re-analyse** (modal footer) forces a fresh run, ignoring the cache.

### Caching

Results are cached in `chrome.storage.local`, keyed by site + job ID (the page
URL on sites without an adapter), for 30 days, so re-opening the same posting
is instant and free. Highlighted text is never cached. The cache invalidates
automatically when your profile, provider, model or the analysis prompt changes.

---

## Supported sites

| Site | Coverage |
|---|---|
| **Greenhouse** | `boards.greenhouse.io`, `job-boards.greenhouse.io`, regional hosts (`job-boards.eu.…`), and embedded iframes. Thousands of employers. |
| **Workable** | `apply.workable.com` job pages. |
| **LinkedIn** | `linkedin.com/jobs/*`  direct job links and the search view. Expands "See more" before reading. Selectors are brittle; may need updates over time. |
| **Seek** | `seek.com.au`, `seek.co.nz`, `nz.seek.com`  `/job/<id>` pages and search pages with a job selected. |
| **Indeed** | `/viewjob` pages and search pages with a job selected. Right-click only, no button. |
| **Anything else** | Right-click only. Uses the page's structured job data or description block, falling back to the main page text, which may include unrelated content. |

---

## Privacy

- No analytics, and no account needed.
- Your API key, settings, profile, resume text and cached results are stored in
  `chrome.storage.local` on this machine.
- The only network requests go to these two places:
  - **Your model provider** gets the job text and your profile to analyse a
    posting; your question, resume and the earlier analysis when you ask about
    a job; and your resume text when you autofill.
  - **The web app**, only with sync on: your sync token and model settings, and
    when you press **Save to web app**, the page URL, job text, analysis,
    provider and model.
- The extension never submits forms or applies to jobs for you. On LinkedIn it
  clicks "See more" to read the full description.

---

## Development

No build step, no bundler, no npm. Plain ES5-ish vanilla JS, loadable via
"Load unpacked".

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest |
| `background.js` | service worker; model calls, right-click menu, caching orchestration |
| `providers.js` | per-provider request/response adapters + JSON recovery |
| `prompt.js` | renders the profile into prose; builds the analysis, question and resume prompts |
| `profile.js` | profile + settings schema, defaults, validation, storage |
| `sync.js` | optional web app sync and saving analyses |
| `cache.js` | `chrome.storage.local` caching by job ID, 30-day TTL |
| `resume.js` | reads an uploaded PDF/TXT resume (PDF via `vendor/pdfjs`) |
| `adapters.js` | per-site text extraction (Greenhouse, Workable, LinkedIn, Seek, Indeed) plus a generic fallback |
| `content.js` | button injection, right-click analysis, adapter dispatch |
| `modal.js` / `modal.css.js` | shadow-DOM modal rendering |
| `options.html` / `options.js` | provider settings + profile form |

