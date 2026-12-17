# Installing Collider on a Windows laptop

This guide is for someone setting up Collider on their own Windows laptop with Brave or Chrome. It takes about an hour the first time, and everything uses free accounts.

Collider summarises the news article you have open, following a short paragraph you write about how you like summaries. It runs on your own free backend, so your summaries, settings and keys stay yours.

## What you need

- A Windows laptop with Brave or Google Chrome.
- Node.js (the LTS version) from https://nodejs.org. Install it with the default options.
- A Google account, for the free Gemini key.
- An email address, for a free Supabase account.

## 1. Download Collider

1. Go to https://github.com/liquador57/Collider.
2. Click the green **Code** button, then **Download ZIP**.
3. Extract the ZIP somewhere you'll keep it, such as `Documents\Collider`. Don't delete this folder later: the browser loads Collider from it.

## 2. Build it

Open the extracted folder in File Explorer, click the address bar, type `powershell` and press Enter. A PowerShell window opens in that folder. Run these two commands, one after the other:

```powershell
npm install
```

```powershell
npm run build
```

When it finishes you'll see `built dist/chrome`. That folder is the browser extension.

## 3. Set up your free backend

Follow sections 1 and 2 of [SETUP.md](SETUP.md). In short, you'll:

1. Get a free Gemini key from aistudio.google.com.
2. Create a free Supabase project at supabase.com.
3. Make your own Collider token (a long random password; SETUP.md has a command that makes one).
4. Run the `npx supabase ...` commands from SETUP.md in the same PowerShell window.

At the end you'll have a backend URL that looks like `https://xxxx.supabase.co/functions/v1/collider`, plus your token. Keep both somewhere safe, such as a password manager. Don't share the token: anyone who has it can use your backend.

## 4. Add Collider to your browser

1. Open `brave://extensions` in Brave, or `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `dist\chrome` folder inside your Collider folder.
4. Pin Collider to the toolbar so you can see its icon.
5. Open Collider's settings (right-click the icon, then **Options**). Paste your backend URL and token and click **Save & test**.
6. Write your context paragraph and click **Save context**. It describes how you want summaries, not who you are. For example: "Five bullet points, then one line on why it matters. Plain English. Skip sports gossip."

## 5. Turn it on

Collider is off until you switch it on, and it switches off again whenever you restart Windows.

1. In your Collider folder, open the `desktop` folder.
2. Double-click `Collider.cmd`. A small window says *Collider is now ON* and closes after a few seconds.
3. Open a news article and press **Alt+Shift+S**. The summary appears in a side panel.

Double-click `Collider.cmd` again to turn it off.

For a desktop icon, right-click `Collider.cmd` and choose **Send to → Desktop (create shortcut)**. On Windows 11 you may need **Show more options** first.

## If your antivirus complains

Some antivirus programs, 360 Total Security in particular, warn about any new script they haven't seen before. Collider is a small open-source project, so its files are new to them and they aren't signed.

What `Collider.cmd` does: it runs `desktop\toggle.mjs` with Node. That script starts a tiny local server on your own laptop (`127.0.0.1`, port 27150) that answers one question from the browser: "is Collider on?". Double-clicking again asks that server to close. Nothing is added to Windows startup, and nothing listens beyond your own laptop. Both files are short and readable, so you can open them in Notepad and check.

If you still get a warning, you can:

- Upload the file to https://www.virustotal.com to see what dozens of other scanners say.
- Mark the Collider folder as trusted in your antivirus.
- Report it to your antivirus maker as a false positive.

## Optional extras

- **Saving to Obsidian:** see section 4 of [SETUP.md](SETUP.md).
- **Summarising on your own laptop instead of Gemini**, using a Qwen model in LM Studio: see [HOW-TO-USE.md](HOW-TO-USE.md). It was tuned on a laptop with a 4 GB graphics card, where each summary takes about a minute.
- **Phone or tablet:** sections 5 and 6 of [SETUP.md](SETUP.md).

## Updating later

Download the ZIP again and extract it over your old folder, then run `npm run build` again. Then click the ↻ on Collider's card in `brave://extensions` (or `chrome://extensions`).
