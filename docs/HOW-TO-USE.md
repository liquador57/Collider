# How to use Collider

Collider summarises the news article you're reading, in the style **you** describe, using free AI models. You can keep any summary as a note in Obsidian.

It works on three kinds of device, all sharing one backend and one set of instructions:

| Device | Browser | How you start it |
|---|---|---|
| Windows laptop | Brave (Chrome should also work) | `Alt+Shift+S`, the toolbar button, or automatically |
| iPhone | Safari | **Share → Collider** |
| Android tablet | Firefox | **⋮ → Extensions → Collider** |

Everything runs on free tiers. Nothing here costs money.

---

## Before you start: bring your own keys

This repository holds **no keys, tokens or accounts**. Everyone who uses it sets up their own copy, and none of it is shared with the author. You need:

| What | Needed? | Where to get it | What it's for |
|---|---|---|---|
| Supabase project | **Yes** | supabase.com (free plan) | The small cloud backend every device talks to |
| Gemini API key | **Yes** | aistudio.google.com → **Get API key** | The AI that writes the summaries |
| Collider token | **Yes** | You make it up (a long random password) | Stops anyone else using your backend |
| Groq API key | Optional | console.groq.com → **API Keys** | Backup AI for when Gemini's free daily limit runs out |
| Obsidian + Local REST API plugin | Optional | obsidian.md | Saving summaries as notes |
| Node.js 20+ | **Yes** (laptop) | nodejs.org | Building the extension and running the on/off switch |

The full step-by-step install is in **[SETUP.md](SETUP.md)**. It takes about an hour the first time. This page covers day-to-day use.

> **Keep your keys private.** Never commit them, paste them into an issue, or put them in your Obsidian vault. They live only in Supabase's secret store, in each browser's Collider settings, and in your password manager.

---

## How it works

```
 Article in your browser
        │  (Collider reads the text on the page; nothing else)
        ▼
 Your Supabase backend ── your context paragraph
        │
        ▼
 Gemini (free)  ──if the daily limit is used up──▶  Groq (free, optional)
        │
        ▼
 Summary appears beside / over the article
        │  (only if you press Save)
        ▼
 Note waits in Supabase ──▶ written into Obsidian's News/ folder
                            next time the laptop has Brave + Obsidian open
```

- Collider sends the **article text only** to the AI, and only when you ask for a summary.
- A saved note holds **the summary and a link** to the original, never the full article.
- Summaries are remembered per page, so reopening an article doesn't use up your free allowance again. **Regenerate** asks for a fresh one.

---

## 1. Tell Collider how to summarise (your context paragraph)

This is the most important setting. It's one paragraph of plain instructions that applies on **every** device.

Set it in the extension's settings (**⚙** in the panel) under **How to summarise**, or on iPhone via **Share → Collider → Edit context**.

Describe **how** to summarise, not who you are:

> Keep the wording concise, no jargon unless needed. Don't repeat any points. One compact paragraph.

> Five bullet points, then one line on why it matters. Focus on the economic impact. Skip celebrity and sports gossip. Plain English.

Tips:
- Format words are followed exactly: "one paragraph", "3 bullets", "under 80 words", "a table".
- If you give no format, you get a bold one-line takeaway followed by the summary.
- Collider is always told to stick to what the article says and not add facts.
- On Gemini's free tier Google may read what's sent, so keep personal details out of the paragraph.

---

## 2. Laptop (Brave)

### Turn it on
Collider on the laptop has an **on/off switch**: **Collider.cmd** in the `desktop` folder (or a desktop shortcut to it).

- **Double-click it** to turn Collider on. A small window appears, says *Collider is now ON*, and closes.
- **Double-click again** to turn it off. The window says *Collider is now OFF*.
- It's **off** after every restart and never starts with Windows. That's deliberate.

While it's off, `Alt+Shift+S`, the toolbar button and auto-summary do nothing, so Collider never runs unless you want it to. Notes saved on your phone still sync into Obsidian either way.

(For a desktop icon: right-click `Collider.cmd` → **Send to → Desktop (create shortcut)**, or run `desktop\install-shortcut.ps1` to get one with the Collider picture.)

### Summarise an article
1. Open a news article.
2. Press **`Alt+Shift+S`**, or click the Collider button in the toolbar.
3. The side panel opens beside the article and the summary fades in, usually within a couple of seconds.

In the panel:
- **Save to Obsidian** keeps it as a note.
- **Regenerate** asks the AI for a new version, for example after you change your context paragraph.
- **⚙** opens settings.
- The small label at the bottom shows which AI wrote it. If it says *Gemini limit reached*, Groq stepped in.

Change the keyboard shortcut at `brave://extensions/shortcuts`.

### Key passages highlighted in the article
With each summary, Collider also picks the article's most important sentences (as many as the article really has: a couple for a short piece, up to ten for a long one) and highlights them in soft yellow right on the page (the page itself isn't changed; reloading clears it).

In the panel, under the summary:
- **Key points in the article** lists those sentences. **Hover** over one (or click it) and the article scrolls to that sentence and briefly deepens its highlight.
- **Next ↓** steps through the highlights in order.
- **Hide / Show** turns highlighting off or on. Collider remembers your choice.
- A point shown in grey couldn't be found on the page (for example, if the site changed the text); it's still listed for reference.

On the tablet the same list appears in the pop-up; tap a point to jump to it.

### Underlined terms in the summary

Words in the summary that you need to know to follow the story, such as names, places, organisations, jargon or earlier events, get a dotted underline. Hover over one, or tab to it with the keyboard, to see a short note on who or what it is and why it matters in this story, taken only from the article. How many get underlined depends on the summary: none if it's self-explanatory, up to about eight if it's dense. The notes come with the summary, so they show instantly and cost no extra quota.

### Explaining words

Don't know a word or name in the article? There are two ways to look it up:

- **Select it.** Highlight one to eight words on the page and a small **Explain** chip appears beside them. Click it to see a short explanation under the words: what the term means in general, then what it means in this article. Press Esc, click elsewhere, or scroll away to close it. The chip works on pages Collider has already summarised, and on the laptop only while Collider is switched on.
- **Type it.** Under the summary there's an **Explain a word, or ask a question** box. Type a word or short phrase and press Enter for the short explanation. Every word you look up for the article stays in a small **Glossary** list below it.
- **Ask a question.** Type a question in the same box, such as "Why did Estonia close the border?" or "how many people died". Collider treats it as a question when it ends with "?", starts with a question word (who, what, why, how, is, does, explain, tell…), or runs longer than eight words. The answer comes from the article, in at most about 120 words. If the article doesn't cover it, the answer says so. Any general background is clearly labelled "Background (not from the article)". Questions need the article itself, so for these Collider sends the article text, just as it does for a summary. Answers are remembered, and questions appear in the Glossary in italics.

Each explanation is at most 60 words. Collider sends the model only the word, the sentence it's in, the article's title and its address, never the whole article. Explanations are remembered, so looking up the same word again in the same article uses no free quota.

### Your own thoughts

Below the Explain box there's a **My thoughts** box. Whatever you write there is kept with the article (it survives closing the panel and Regenerate) and saved into the Obsidian note under **My thoughts**. If the note is already in your vault, edit your thoughts and click **Save thoughts to note**: Collider updates just that section of the note on the laptop and leaves the rest alone.

### Auto-summary (optional, off by default)
Tick **Auto-summary** in settings (only possible while Collider is switched on) and every article you open is summarised in the background. A **✓** on the toolbar icon means a summary is ready; click the icon to read it. Leave it off if you want to save your free daily allowance for the articles you choose.

### Summarising on the laptop itself (Qwen in LM Studio)
Instead of Gemini, the laptop can summarise with **Qwen** (`qwen3-vl-4b-instruct`) running in LM Studio. The article never leaves the laptop and there's no daily limit, but each summary takes about 30 to 70 seconds instead of a few seconds. Collider loads Qwen when you summarise and unloads it afterwards, because LM Studio otherwise keeps using more memory with every summary.

1. Open LM Studio, load `qwen3-vl-4b-instruct` and start its server (Developer tab, or run `lms server start`).
2. In Collider's settings, under **Summariser on this laptop**, choose **Qwen in LM Studio** and click **Save & test**.

A small model can't follow Gemini's single long instruction reliably, so Collider uses Gemini's method in steps. First Qwen writes a draft: the main news first, then the cause, the key numbers and who said what. Then it checks each sentence against the lines of the article it came from. It corrects any wrong person, number or cause, or drops the sentence if it can't fix it. Plain code checks the numbers, picks the key points as exact sentences from the article, and bolds the key words. While it works, the panel shows each step. The line under the summary says **via qwen3-vl-4b-instruct (this laptop)**.

Word explanations, questions and choosing a category still use Gemini. The iPhone and tablet always use Gemini. Close other programs that use the graphics card (games, video exports), or Qwen will be much slower.

### Saving to Obsidian
Once the Obsidian **Local REST API** plugin is set up (see SETUP.md, step 4):
- Notes appear in your vault's `News/` folder straight away when you save on the laptop.
- Each note is filed into a category folder such as `News/Politics/` or `News/Conflict & Security/`. Collider asks the model to pick one of your existing category folders, and only creates a new one when none fits. The category is also added to the note as `category:` and as a tag. If the model can't be reached, the note goes into `News/` itself. You can rename or merge category folders in Obsidian at any time, and Collider will use whatever folders it finds.
- Notes saved on the iPhone or tablet arrive within 15 minutes, whenever Brave and Obsidian are both open on the laptop.
- A number on the Collider icon shows how many notes are still waiting.
- Each note is named `YYYY-MM-DD - Article title.md` and contains the summary, its **Key points** and **Key terms**, a **Read the original** link, and (folded away) the context paragraph that was used.
- Collider never edits or deletes a note once it's in your vault, except to update your **My thoughts** section when you ask it to.
- Key terms are saved as `[[links]]`, so in Obsidian's graph view (Ctrl+G, filter `path:News`; use **Groups** to colour each category tag) articles about the same person, place or topic connect to each other.

---

## 3. iPhone (Safari)

You build a small Shortcut once (about 15 minutes, no Mac needed): see **[shortcut/SETUP-iPhone.md](../shortcut/SETUP-iPhone.md)**.

Then, on any article in Safari:
1. Tap **Share** → **Collider**.
2. The summary pops up over the page. Swipe it down when you're done.
3. A menu then offers **Save to Obsidian**, **Regenerate**, **Edit context** or **Done**.

Because it runs inside Safari, it can read articles you're signed in to, including paywalled sites you subscribe to.

---

## 4. Android tablet (Firefox)

Install the signed add-on as described in SETUP.md, step 5. Then, on any article:
1. Tap **⋮ → Extensions → Collider**.
2. The summary slides up from the bottom of the page.
3. Use **Save to Obsidian**, **Regenerate**, or **✕** to close.

---

## Free limits

| Model | Free allowance | Resets |
|---|---|---|
| Gemini (main) | A daily request limit set by Google; see the rate limits page in AI Studio for your model | Midnight Pacific time |
| Groq (backup) | Its own daily and per-minute limits; long articles are shortened before they're sent | Midnight Pacific time |

For one person reading the news, Gemini's allowance is normally plenty, especially with auto-summary off.

If both run out you'll see **"Free limits reached — resets at …"**. Without a Groq key, Collider simply stops for the day when Gemini's limit is reached.

Supabase pauses free projects after about a week of no use. The included GitHub workflow (`.github/workflows/keepalive.yml`) pings your backend daily to prevent that. Add the repository secrets `COLLIDER_BACKEND` and `COLLIDER_TOKEN` to your own copy of the repo for it to work.

---

## Accessibility

All animations are short and stop once things settle. If your system asks for reduced motion (Windows: **Settings → Accessibility → Visual effects → Animation effects** off; iOS/Android: **Reduce motion**), Collider shows everything instantly instead. Light and dark mode follow your system.

---

## Troubleshooting

| You see | What it means / what to do |
|---|---|
| *Collider is off* | Double-click the Collider icon on your desktop. |
| *Couldn't find an article here* | The page isn't a single article (a home page, video, gallery or a `brave://` page). |
| *Couldn't read this page* | A few sites, like the extension store, block extensions. On a normal article, reload the page and try again. |
| *Wrong or missing Collider token* | The token in Collider's settings doesn't match the `COLLIDER_TOKEN` secret in Supabase. |
| *That address isn't Collider's backend* | The backend URL should look like `https://YOUR-PROJECT.supabase.co/functions/v1/collider`, not the Supabase dashboard address. |
| *Backend paused* | Open your Supabase dashboard and click **Restore project**. |
| *Free limits reached* | Wait until the reset time shown, or add a Groq key as a backup. |
| Notes not reaching Obsidian | Obsidian must be open with the Local REST API plugin's HTTP server on. Click **Save & sync now** in settings to see the exact error. |
| Nothing happens on `Alt+Shift+S` | Check Collider is switched on, the extension is loaded in `brave://extensions`, and the shortcut isn't taken by another extension (`brave://extensions/shortcuts`). |

After pulling a new version, run `npm run build` and press **↻** on Collider in `brave://extensions`.
