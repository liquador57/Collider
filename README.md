# Collider

Collider summarises the news article you're reading in the way you ask for, using free LLMs (Gemini, with Groq as an optional backup). It can save each summary to Obsidian.

**Bring your own keys.** This repo contains no API keys, tokens or accounts. To use it, create your own free Supabase project and Gemini key and follow the setup guide.

- **How to use it:** [docs/HOW-TO-USE.md](docs/HOW-TO-USE.md)
- **How to set it up:** [docs/SETUP.md](docs/SETUP.md) (about an hour the first time)

- **Laptop (Brave):** press Alt+Shift+S, or turn on auto-run, and the summary appears in the side panel.
- **iPhone (Safari):** tap Share → Collider and the summary pops up over the article.
- **Tablet (Firefox for Android):** tap ⋮ → Extensions → Collider and the summary slides up over the page.
- Saved notes go to your vault's `News/` folder the next time the laptop has Brave and Obsidian open.

Design notes: [docs/superpowers/specs/2026-11-27-collider-design.md](docs/superpowers/specs/2026-11-27-collider-design.md)

## Layout
- `supabase/functions/_shared/`: the prompt, the model chain (Gemini → Groq), URL dedupe and note format. It's shared by the backend and the extension.
- `supabase/functions/collider/`: the Edge Function (`/summarise`, `/save`, `/notes`, `/mark-synced`, `/settings`, `/ping`, `/extract.js`).
- `supabase/migrations/`: the database schema (row-level security on, no public access).
- `extension/`: one codebase built for Brave (side panel) and Firefox for Android (overlay).
- `shortcut/`: the iPhone article reader and the step-by-step Shortcut guide.
- `desktop/`: the laptop's on/off switch (a desktop shortcut and a tiny local server).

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
