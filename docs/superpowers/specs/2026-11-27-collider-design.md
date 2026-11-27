# Collider — Design

Date: 2026-11-27 (rev 3: owner decisions and review-panel cuts applied)

**Collider** is the name of the whole tool: the cloud backend, the browser extension (Brave on the laptop, Firefox on the tablet) and the iPhone Shortcut.

Status: draft, awaiting owner approval

## 1. Intent

The owner reads news in a browser on a laptop (Brave, Windows), an iPhone (Safari) and an Android tablet (Firefox). They want to open an article and get a summary written the way they ask for, in a paragraph of their own ("the context paragraph"), using a **free LLM** rather than a paid Claude plan. They read the summary and can **save it to Obsidian**, so the vault becomes a searchable history of articles they've read.

They must **never have to switch apps or screens**: the summary appears on top of or beside the article.

The iPhone and tablet must work while the laptop is **off**. Notes saved there arrive in the Obsidian vault the next time the laptop has **Brave and Obsidian open**.

### Success looks like
- **Laptop:** pressing a shortcut, or with auto-run on just opening an article, shows the summary in Brave's side panel beside the article within a few seconds.
- **iPhone:** in Safari, Share, then **Collider**, shows the summary in a pop-up over the article. **Save**, **Edit context** and **Done** are in the pop-up's menu.
- **Tablet:** in Firefox, Collider's menu entry shows the summary as a panel over the article.
- Every saved summary appears as a note in the vault's `News/` folder exactly once.
- Everything runs on free tiers.

### Goals (v1)
- No app or screen switching on any device.
- One context paragraph, editable from the extension's settings (laptop and tablet) and from the iPhone Shortcut, and applied everywhere.
- Summaries from **Gemini's free tier**, switching automatically to **Groq's free tier** when Gemini's limit is hit.
- Save to Obsidian from any device, with notes containing the **summary and link only**.
- On the laptop, a keyboard shortcut plus an optional auto-run. On the iPhone and tablet, Collider runs **only when the owner triggers it**.

### Non-goals (v1, may come later)
- A web app (history, search, settings pages). **Obsidian is the history.**
- A bookmarklet, or an Android share-to-app option.
- A local model (Ollama), and an offline save queue.
- Note versions, deleting notes from the cloud, a copy button, a per-site blocklist, a model picker, and a desktop Firefox build.
- Multiple users, native apps, a Safari extension (needs a Mac and a paid Apple account), multiple context presets, and per-article questions.
- Multi-page articles (only the loaded page is read), video-only pages, galleries, live blogs.

### Anti-goals (a failure even if it "works")
- Having to leave the article to see or save a summary.
- Summaries that invent facts not in the article.
- The API keys, or the ability to use the backend, leaking to anyone else.
- Auto-run burning the free quota on non-article pages, or re-summarising the same URL repeatedly.
- Duplicate notes in the vault, or saved notes silently lost.

## 2. Constraints
- **Free only:** Gemini API free tier, Groq free tier, Supabase free tier, free Firefox add-on signing (an unlisted add-on on addons.mozilla.org), and a free scheduled keep-alive ping.
- **Privacy, accepted by the owner:**
  - On Gemini's free tier, Google may use what's sent (article text and the context paragraph) to improve its products, and human reviewers may read samples.
  - The owner should keep personal details out of the context paragraph. Setup instructions must say so.
  - No full article text is stored, in Supabase or in the vault.
- **Brave desktop** runs Chrome (Manifest V3) extensions. **Brave and Chrome on mobile have no extensions**, so the iPhone uses Safari with a Shortcut and the tablet uses Firefox for Android.
- **The iPhone Shortcut** can read the page as rendered in Safari and show a pop-up over Safari. It needs **Settings → Apps → Shortcuts → Advanced → "Allow Running Scripts"** switched on. A Shortcut can't start by itself when a page opens, so the iPhone has no auto-run.
- **Supabase free projects pause after about 7 days with no activity.** A free scheduled job pings the backend daily, so it stays awake even if every device is idle. If it is paused anyway, clients show "backend paused — open the Supabase dashboard to resume".
- **Gemini free tier has per-minute and per-day limits.** They are applied per Google project, the daily limit resets at midnight Pacific time (about 3–4pm in Malaysia), and the exact numbers are shown in AI Studio. Groq's free tier has its own separate limits.
- **Model names change several times a year.** All model IDs live in one config file.

## 3. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | **Shared cloud backend** (Supabase: DB and Edge Functions). Every device sends article text to it; it summarises and stores saved notes; the laptop pulls saved notes into Obsidian. | One place for the logic, the keys and the context. Works with the laptop off. One-time setup, and it depends on free tiers. |
| B | No backend: each device calls Gemini directly and writes into a vault synced by iCloud and Syncthing. | No server, but keys on every device, duplicated logic, awkward tablet sync, possible conflicts. |
| C | Like B, with paid Obsidian Sync. | Reliable, but not free. |

**Tablet:** Firefox for Android with the same extension was chosen. A share-to-web-app option and a bookmarklet were considered and cut: one breaks the no-switching rule, and the other fails on many news sites.

**LLM provider:** the owner chose Gemini free tier, then Groq. The alternatives were Groq only (more private, weaker summaries) and Gemini's paid tier (private, but not free).

Research behind the choice: the Vectara Hallucination Leaderboard (2026-11-24) tests summaries of real documents for invented facts. Gemini 2.5 Flash-Lite scored 3.3%, Gemini 2.5 Flash 7.8% and Gemini 3 Flash (preview) 13.5%. Groq's GPT-OSS 120B scored 14.2%. The Artificial Analysis quality index puts Gemini 3.8 Flash at 54.5 and Qwen 3.8 27B at 42.3.

## 4. Architecture

```
 Laptop (Brave extension, side panel) ─┐
 Tablet (Firefox extension, overlay)  ─┼──► Supabase Edge Functions ──► Gemini free ─(limit hit)─► Groq free
 iPhone (Safari Shortcut, pop-up)     ─┘            │
                                                     ▼
                                          Postgres: settings, notes
   Laptop extension sync ◄── unsynced notes ──► Obsidian Local REST API ──► vault/News/*.md
   Daily keep-alive ping ──► backend
```

Every client extracts the **article text on the device, as rendered**, so logged-in and paywalled pages work. The server never fetches articles itself.

### 4.1 Backend (Supabase)

**Tables**
- `settings`: one row. Holds `context_paragraph` and `updated_at`. Designed so a later `context_presets` table can be added.
- `notes`: saved notes only. Holds `id`, `url`, `url_hash` (unique), `title`, `source`, `author`, `published_at`, `summary_md`, `context_used` (snapshot), `model`, `device` (`laptop` / `iphone` / `tablet`), `saved_at` and `synced_to_obsidian_at` (null until written to the vault). **No article text is stored.**

**Edge Functions** (each requires the owner's token, see §4.6)
- `POST /summarise`: takes `{url, title, text, source?, author?, published_at?, device}`. It runs the model chain (§4.8) with the prompt (§4.7) and returns `{summary_md, model, fell_back}`. It is stateless: nothing is stored. The article text passes through and is discarded.
- `POST /save`: takes the summary result plus its metadata. If `url_hash` already exists, it updates that row's summary while it is still unsynced, or returns the existing note if it has already synced. This keeps the vault free of duplicates.
- `GET /notes?unsynced=1` and `POST /mark-synced` `{ids}`: used by laptop sync.
- `GET /settings` and `PUT /settings`: the context paragraph.
- `GET /ping`: a cheap call for the keep-alive job.

API keys (Gemini, Groq) are stored only in Supabase secrets. Tables are locked with row-level security; only the Edge Functions (using the service role) read and write.

### 4.2 Shared extension (Brave and Firefox for Android)
One WebExtension codebase, built for Chromium MV3 (Brave) and Firefox MV3 (Firefox for Android).
- **Extraction:** a content script runs Mozilla Readability on the rendered page. `isProbablyReaderable` decides whether a page counts as an article. If it doesn't, the panel shows "Couldn't find an article here".
- **Panel:** title, source, the summary, and a small "via <model>" note (for example "via Groq — Gemini limit reached"). Buttons: **Save to Obsidian** and **Regenerate**. Errors are shown plainly.
- **Cache:** summaries are kept in extension storage per URL, so reopening an article doesn't spend quota. Regenerate bypasses the cache.
- **Settings page:** backend URL and token, the **context paragraph** (read from and written to `/settings`), the auto-run toggle, and, on the laptop only, Obsidian settings.

### 4.3 Laptop: Brave
- **Display:** the Chromium Side Panel API, beside the article. If it misbehaves, the fallback is a panel injected on the page.
- **Trigger:** a keyboard shortcut (default `Alt+Shift+S`, changeable on Brave's extension shortcuts page) and the toolbar button.
- **Auto-run (owner request):** off by default; when switched on, it summarises automatically when a page is detected as an article. It never runs twice for a cached URL.
- **Obsidian sync:** see §4.5.

### 4.4 Tablet: Firefox for Android
- The same code, signed as an **unlisted** add-on on addons.mozilla.org (free) and installed on the tablet. The builder confirms the current install route for unlisted add-ons on Firefox for Android and writes step-by-step instructions.
- **Display:** an overlay on the page, a bottom sheet that expands to full screen and closes with ✕.
- **Trigger:** Collider's entry in Firefox's menu, **manual only**. The auto-run toggle is hidden on the tablet.
- No Obsidian sync on the tablet. It saves to the backend, and the laptop syncs.

### 4.5 Obsidian sync (laptop extension)
- Runs at browser start, every 15 minutes, right after a save, and from a "Sync now" button.
- It fetches unsynced notes, writes each through the **Obsidian Local REST API** community plugin, then calls `mark-synced`. A note is only marked synced after the write succeeds.
- **Needs Brave and Obsidian both open** (Obsidian can be minimised). If Obsidian is closed, notes wait, and the toolbar icon shows a badge with the number pending.
- **Write-once:** sync never rewrites or deletes a vault file, so the owner's edits in Obsidian are always safe.
- The plugin's HTTPS port uses a self-signed certificate. The builder can use the plugin's plain-HTTP option on `127.0.0.1` if needed; it only listens on the laptop itself.
- Obsidian settings: the REST API key and port, and the folder (default `News/`).

### 4.6 iPhone: Apple Shortcut "Collider"
- Appears in Safari's Share menu.
- It runs JavaScript on the page to get the rendered text, title and site name, then calls `/summarise` with `device: iphone`.
- It shows the summary **as a pop-up over Safari**: Markdown converted to rich text in Quick Look, followed by a menu with **Save to Obsidian**, **Regenerate**, **Edit context** and **Done**.
  - **Edit context** shows the current paragraph in a text box and sends the edit to `/settings`.
  - **It never opens another app or page.**
- The owner builds the Shortcut once on the iPhone from written step-by-step instructions (no Mac needed). The token is stored inside the Shortcut. The instructions include switching on "Allow Running Scripts".
- Getting the article-reading code into the Shortcut's "Run JavaScript" step is the biggest unknown. It is the first thing to test (§9).

### 4.7 Summarising prompt
- System prompt: a fixed instruction ("Summarise only what the article says; don't add facts; if something is unclear, say so"), then the owner's **context paragraph**, then the article's title, source, date and text.
- Output is Markdown. The default shape is a 1-line takeaway followed by the body, which the context paragraph can override.

### 4.8 Model chain
1. **Gemini (free tier):** the primary model is picked on test day by comparing a few real articles. Candidates are the newest free Flash model and Gemini 2.5 Flash-Lite, which the research found the most faithful.
2. **Groq (free tier):** used if Gemini returns a rate-limit or quota error (HTTP 429 / `RESOURCE_EXHAUSTED`), a server error (5xx) or a timeout. The model is GPT-OSS 120B or Qwen 3.8 27B, also picked on test day.
3. If both fail, the client shows "Free limits reached — resets at <local time>".

Other errors, such as a bad request or an article that's too long, don't trigger the fallback; they are shown as they are. The panel and the iPhone pop-up always show which model wrote the summary, and the note records it too.

### 4.9 Security
- Single owner. One long random **personal token** is stored as a Supabase secret and checked in an `Authorization` header by every function. The same token is entered in the Brave extension, the Firefox extension and the Shortcut.
- To rotate the token: change the secret, then re-enter it on all three.
- Nothing in the repo contains real keys. An `.env.example` lists the variable names only.

## 5. Obsidian note format

File: `News/YYYY-MM-DD - <sanitised title>.md`. A name clash gets ` (2)`.

```markdown
---
title: "<title>"
url: <url>
source: <site name>
author: <author or empty>
published: <date or empty>
saved: <ISO datetime>
device: laptop | iphone | tablet
model: <model id>
tags: [news]
---

# <title>

<summary_md>

[Read the original](<url>)

> [!note]- Context used
> <context paragraph snapshot>
```

The vault is the owner's existing one, `C:\Users\USER\Documents\Obsidian Vault`. Its Claude mirror script only manages `Projects/`, `Memories/`, `Instructions/` and `Setup/`, so `News/` doesn't collide.

## 6. Known limits (accepted)
- **Sync timing:** notes reach the vault only when Brave and Obsidian are both open on the laptop.
- **iPhone has no auto-run.** It runs only when the owner taps Share → Collider. The pop-up is plain rich text, less polished than the extension panel.
- **Hard pages** (multi-page, live blogs, galleries, video): Collider shows "couldn't find an article here" rather than guessing.
- **Fallback quality:** Groq's models are about twice as likely as Gemini to add something that isn't in the article. The "via Groq" note makes this visible.
- **Upkeep:** about 1–2 hours a month. Model IDs change, add-on updates need re-signing and reinstalling on the tablet, and iOS updates may need a Shortcut fix.

## 7. Decided by the owner
- Context is one free-text paragraph they write; one paragraph for all devices.
- They read the summary and can save it to Obsidian, in the `News/` folder of the existing vault. Notes hold the summary and link only.
- On the laptop: a shortcut plus an optional auto-run. On the iPhone: manual trigger only.
- Laptop: Brave. iPhone: Safari. Tablet: Firefox.
- No app or screen switching on any device.
- The iPhone and tablet work with the laptop off; notes sync to the vault later.
- Approach A (shared cloud backend).
- Gemini's free tier first, with Groq's free tier as the automatic backup, accepting Gemini's free-tier data use.
- No web app in v1.

## 8. Accounts the owner creates
Google (for a Gemini key in AI Studio), Groq, Supabase (the free plan allows 2 active projects), a Firefox account (to sign the add-on), and, if the builder's chosen keep-alive service needs one, an account there. The Obsidian Local REST API plugin is installed in Obsidian.

## 9. Order of work
1. **Test day**, before building anything for real:
   - The iPhone Shortcut reads an article in Safari and shows a pop-up from a test endpoint.
   - A hello-world add-on installs on the tablet's Firefox.
   - The Brave side panel opens with `Alt+Shift+S`.
   - Gemini and Groq calls work, and a few real articles are compared to pick the models.
   - **If the iPhone test fails,** stop and decide with the owner. The no-switching promise on the iPhone depends on it.
2. **Backend:** `/summarise` with the model chain, `/save`, `/settings`, and the keep-alive.
3. **Brave extension:** side panel, shortcut, auto-run, Save, settings.
4. **Obsidian sync** on the laptop.
5. **iPhone Shortcut** with Save, Regenerate, Edit context and Done, plus install instructions.
6. **Firefox tablet add-on**, plus install instructions.

## 10. Left to the builder
- Repo layout (suggested: `backend/`, `extension/` building for Chromium and Firefox, `shortcut/` holding the instructions and JavaScript).
- The keep-alive service (free; GitHub Actions or a free cron service).
- UI styling, and the default shortcut key if `Alt+Shift+S` conflicts.
- How to bundle Readability for the Shortcut's JavaScript step.
- Test approach (unit tests for extraction, prompt building, the fallback chain and sync dedup; a manual checklist for the Shortcut and Firefox for Android).
