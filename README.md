# Collider

Collider summarises the news article you're reading, following a short paragraph you write about how you want summaries. It uses free AI: Gemini, with Groq as an optional backup. On a Windows laptop with LM Studio it can instead use a Qwen model running on the laptop itself. Summaries can be saved to Obsidian.

**Bring your own keys.** This repo contains no API keys, tokens or accounts.

It runs in one of two modes, chosen in its settings:

- **Just summaries:** paste your own free Gemini key and you're done. Nothing is saved anywhere. Install guide: [docs/INSTALL.md](docs/INSTALL.md) (about 5 minutes, using the ready-made download on the [Releases page](https://github.com/liquador57/Collider/releases/latest)).
- **Full:** your own free Supabase backend, notes synced across devices and saved to Obsidian, plus the phone and tablet versions. Setup guide: [docs/SETUP.md](docs/SETUP.md) (about an hour the first time).

How to use it day to day: [docs/HOW-TO-USE.md](docs/HOW-TO-USE.md)

- **Laptop (Brave or Chrome):** press Alt+Shift+S, or turn on auto-run, and the summary appears in the side panel.
- **iPhone (Safari):** tap Share → Collider and the summary pops up over the article.
- **Tablet (Firefox for Android):** tap ⋮ → Extensions → Collider and the summary slides up over the page.
- Saved notes go to your vault's `News/` folder the next time the laptop has Brave and Obsidian open.

Design notes: [docs/superpowers/specs/2026-11-27-collider-design.md](docs/superpowers/specs/2026-11-27-collider-design.md)

## Layout
- `supabase/functions/_shared/`: the prompt, the model chain (Gemini → Groq), URL dedupe and note format. It's shared by the backend and the extension.
- `supabase/functions/collider/`: the Edge Function (`/summarise`, `/save`, `/notes`, `/mark-synced`, `/settings`, `/ping`, `/extract.js`).
- `supabase/migrations/`: the database schema (row-level security on, no public access).
- `extension/`: one codebase built for Brave (side panel) and Firefox for Android (overlay). `extension/src/local.ts` is the on-laptop Qwen summariser that talks to LM Studio.
- `shortcut/`: the iPhone article reader and the step-by-step Shortcut guide.
- `desktop/`: the laptop's on/off switch. `Collider.cmd` runs `toggle.mjs` with Node, which starts or stops a tiny server that only listens on the laptop itself.

## Develop
```powershell
npm install
```
```powershell
npm test
```
```powershell
npm run build
```
