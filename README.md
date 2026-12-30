# Can I Apply

A Chrome extension (Manifest V3) that reads the job posting you're looking at
and tells you whether you can **actually take the role**  not how well your
skills match. Install in chrome, No backend, no accounts, no analytics. 

This is a personal project I build to quickly analyse the deal breakers of a job, so I can save time only reading and apply the jobs that fit for me. It turned out to be really helpful saving a lot of time and effort. I made this public because it could be help for others too.

Currently, It is focus on remote job hunting only, but I will soon make it compatible for onsite jobs preferences as well.

## Supported job sites

- **Greenhouse**  `boards.greenhouse.io`, `job-boards.greenhouse.io`,
  regional hosts (e.g. `job-boards.eu.greenhouse.io`), and Greenhouse
  boards embedded in company career pages via iframe
- **Workable**  `apply.workable.com`
- **LinkedIn**  `linkedin.com/jobs/*` (direct job links and the search view)
- **Seek**  `seek.com.au`, `seek.co.nz`, `nz.seek.com`

Anywhere else is not supported yet  a generic extractor and more
ATS / job-board adapters are planned. Details and caveats
for each site are in [Supported sites](#supported-sites) below.

---

## What it checks

When you click the button on a posting, the extension sends the job text plus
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

Below the result you can ask quick questions about the posting ("What is the
salary range?"). Answers use the posting, your profile, your resume if you
uploaded one, and the analysis. The
conversation is kept only in the open page: it is not saved, synced or sent to
the web app, and is gone on reload.

---

## How it works

```
posting page ──(button)──▶ content script ──▶ background service worker
                                                  │  builds the prompt from
                                                  │  your profile + job text
                                                  ▼
                                          your chosen LLM provider
                                                  │
                                                  ▼
                                    shadow-DOM modal renders the verdict
```

- **No backend.** Everything runs in the browser.
- **You bring your own API key.** It's stored in `chrome.storage.local` on
  your machine and used only to call the provider you pick. Nothing else
  leaves your browser.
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

Open the extension's **Options** page (right-click the toolbar icon →
*Options*, or click the icon).

### 1. Model provider

- Pick your **Provider**.
- Paste your **API key**.
- The **Model** field is prefilled with a sensible default; edit it to any
  model name your key can use.
- For **OpenAI-compatible**, choose a **Preset** to fill the base URL (it
  stays editable for self-hosted endpoints).
- Click **Test connection** to confirm the key works.

### Resume (optional)

Upload a PDF or TXT resume on the Options page. It fills in experience, stack,
country and languages for you to review and save (**Autofill from resume** runs
it again); it never guesses work authorization or preferences. Questions about a job also
use the resume text. Only the text is stored (`chrome.storage.local`), and it
goes to your model provider on upload and when you ask a question.

### Sync with the web app (optional)

With sync on, the profile comes from the web app and is read-only in the
extension, and resume upload is hidden. The extension never sends its profile
to the web app. Your own local profile and resume are kept and come back when
you turn sync off. Model settings still sync both ways.

### 2. Your profile

A structured form  fill it once. The fields that decide almost every
verdict are **required**:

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
Everything saves to `chrome.storage.local`.

---

## Use it

1. Open a job posting on a supported site (see below).
2. Click the **"Can I take this job?"** button (bottom-right of the page).
3. The modal opens immediately with a spinner, then fills in the verdict
   after a few seconds.
4. Close it with **Escape**, a click outside, or the **Close** button.
5. **Re-analyse** (modal footer) forces a fresh run, ignoring the cache.

### Caching

Results are cached in `chrome.storage.local`, keyed by site + job ID, for 30
days  re-opening the same posting is instant and free. The cache
invalidates automatically when you change your profile, provider, or model.

---

## Supported sites

| Site | Coverage |
|---|---|
| **Greenhouse** | `boards.greenhouse.io`, `job-boards.greenhouse.io`, regional hosts (`job-boards.eu.…`), and embedded iframes. Thousands of employers. |
| **Workable** | `apply.workable.com` job pages. |
| **LinkedIn** | `linkedin.com/jobs/*`  direct job links and the search view. Expands "See more" before reading. Selectors are brittle; may need updates over time. |
| **Seek** | `seek.com.au`, `seek.co.nz`, `nz.seek.com`  `/job/<id>` pages and search pages with a job selected. |

Other sites are **not yet supported**  a generic fallback extractor and more
ATS / job-board adapters are planned.

---

## Privacy

- No backend, no accounts, no analytics.
- Your API key and profile live only in `chrome.storage.local` on this
  machine.
- The only network requests are from the background worker to the model
  provider you configured. The job text and your profile are sent there as
  the analysis prompt.
- The extension reads posting pages' DOM only; it never submits forms or
  makes requests as you.

---

## Development

No build step, no bundler, no npm. Plain ES5-ish vanilla JS, loadable via
"Load unpacked".

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest |
| `background.js` | service worker; owns all API calls + caching orchestration |
| `providers.js` | per-provider request/response adapters + JSON recovery |
| `prompt.js` | renders the profile into prose, builds the analysis prompt |
| `profile.js` | profile + settings schema, defaults, validation, storage |
| `cache.js` | `chrome.storage.local` caching by job ID, 30-day TTL |
| `resume.js` | reads an uploaded PDF/TXT resume (PDF via `vendor/pdfjs`) |
| `adapters.js` | per-site text extraction (Greenhouse, Workable, LinkedIn, Seek) |
| `content.js` | button injection, modal mount, adapter dispatch |
| `modal.js` / `modal.css.js` | shadow-DOM modal rendering |
| `options.html` / `options.js` | provider settings + profile form |

