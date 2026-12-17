# Setting up Collider

Expect about an hour the first time. You'll set up the cloud backend, then each device. Everything stays on free tiers.

## 1. Get your free keys and accounts
1. **Gemini key:** go to aistudio.google.com, then **Get API key**, then create a key. Copy it.
2. **Groq key (optional backup):** go to console.groq.com, sign up, then **API Keys**, then create a key. Copy it. Without it, Collider stops for the day when Gemini's free limit runs out.
3. **Supabase:** sign up at supabase.com and create a **New project**. The free plan allows 2 active projects. Pick a region near you, such as Singapore. Note the **project ref**: it's the `xxxx` in `https://xxxx.supabase.co`.
4. **Your Collider token:** make one long random password. In PowerShell:

```powershell
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | % {[char]$_})
```

Keep the Gemini key, Groq key and token somewhere safe, such as a password manager. Never put them in your vault.

## 2. Deploy the backend (laptop, in this folder)

```powershell
npm install
```

```powershell
npm run build
```

```powershell
npx supabase login
```

```powershell
npx supabase link --project-ref YOUR-PROJECT-REF
```

```powershell
npx supabase db push
```

```powershell
npx supabase secrets set GEMINI_API_KEY=your-gemini-key COLLIDER_TOKEN=your-token
```

If you have a Groq key, add it too:

```powershell
npx supabase secrets set GROQ_API_KEY=your-groq-key
```

```powershell
npx supabase functions deploy collider --no-verify-jwt
```

Your **backend URL** is `https://YOUR-PROJECT-REF.supabase.co/functions/v1/collider`.

To check that it works (it should print `{"ok":true}`):

```powershell
curl.exe -H "x-collider-token: your-token" https://YOUR-PROJECT-REF.supabase.co/functions/v1/collider/ping
```

**Optional:** to switch models later (when Google or Groq rename them), run `npx supabase secrets set GEMINI_MODEL=... GROQ_MODEL=...`. You don't need to redeploy. The defaults are `gemini-3.5-flash-lite` and `openai/gpt-oss-120b`.

## 3. Laptop: Brave extension
1. Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the `dist/chrome` folder.
2. Pin Collider to the toolbar. Its settings page opens from the ⚙ in the panel, or from the extension's **Details → Extension options**.
3. Under **How Collider runs**, choose **Full**. Enter the backend URL and token, click **Save & test**, then write your **context paragraph** and click **Save context**. (If you only want summaries without saving anything, choose **Just summaries** instead and follow [INSTALL.md](INSTALL.md).)
4. The shortcut is **Alt+Shift+S**. To change it, open `brave://extensions/shortcuts`.
5. **Auto-run** is off. Turn it on in settings if you want summaries ready as soon as an article opens. A ✓ on the icon means one is waiting, and clicking the icon shows it.

After `npm run build` produces a new version, click the ↻ on Collider's card in `brave://extensions`.

### The desktop on/off switch
On the laptop, Collider is **off** until you turn it on. Double-click **Collider.cmd** in the `desktop` folder (or a desktop shortcut to it) to switch it. A small window appears, tells you the new state, and closes.
- **ON:** the window says *Collider is now ON*. `Alt+Shift+S` and the toolbar button summarise. Auto-summary can be ticked in settings, and it is off by default.
- **OFF:** the window says *Collider is now OFF*. `Alt+Shift+S` and auto-summary do nothing. The toolbar button only says Collider is off.

It never starts with Windows, so after a restart it's off again. Brave notices a switch within a few seconds; at most 30. Saved notes from your phone still sync into Obsidian while it's off. The switch needs Node.js, which is already installed.

For a desktop icon, right-click `Collider.cmd` → **Send to → Desktop (create shortcut)**; to give it the Collider picture, open the shortcut's **Properties → Change Icon** and pick `desktop\collider-on.ico`. Or run `desktop\install-shortcut.ps1`, which makes that icon shortcut for you.

## 4. Laptop: Obsidian
1. In Obsidian, open **Settings → Community plugins → Browse**, then install and enable **Local REST API**.
2. In the plugin's settings, turn on **Enable Non-encrypted (HTTP) Server**. It only listens on this laptop, on port 27123. Copy the **API Key**.
3. In Collider's settings, under **Obsidian**, paste the key. Leave the address as `http://127.0.0.1:27123` and the folder as `News`. Click **Save & sync now**.

Notes then arrive in `News/` within 15 minutes, or straight away when you save on the laptop. This happens whenever Brave and Obsidian are both open. A number on the Collider icon shows how many notes are waiting. Collider never changes or deletes a note after it's in your vault.

## 5. Tablet: Firefox for Android
Firefox only installs signed add-ons, and signing an **unlisted** (private) add-on is free:
1. Make a zip of the **contents** of `dist/firefox`, with `manifest.json` at the top level:

```powershell
Compress-Archive -Path dist\firefox\* -DestinationPath collider-firefox.zip -Force
```

2. Go to addons.mozilla.org/developers, sign in, choose **Submit a New Add-on**, then **On your own** (unlisted), and upload the zip. Within minutes you can download a signed `.xpi`.
3. Get the `.xpi` onto the tablet. For example, put it in Google Drive and download it in Firefox. Then in Firefox, open **⋮ → Settings → About Firefox** and tap the logo 5 times to enable the debug menu. Go back to **Settings → Install add-on from file** and pick the `.xpi`.
4. Open Collider's settings from **⋮ → Extensions → Collider → Settings**, and enter the backend URL and token.
5. To use it: on an article, tap **⋮ → Extensions → Collider**. The summary slides up over the page. Tap ✕ to close it.

Each new version needs a new upload and a reinstall: bump `version` in `extension/manifest.firefox.json` first.

## 6. iPhone
Follow `shortcut/SETUP-iPhone.md`.

## 7. Keep the backend awake (pick one)
Supabase pauses free projects after about a week with no use. A daily ping stops that.
- **GitHub Actions:** push this folder to your own GitHub repo and add the repository secrets `COLLIDER_BACKEND` (your backend URL) and `COLLIDER_TOKEN`. The included `.github/workflows/keepalive.yml` runs daily.
- **cron-job.org (free):** create a daily job that GETs `YOUR-BACKEND-URL/ping` with the header `x-collider-token: your-token`.

If a device ever says the backend is paused, open the Supabase dashboard and click **Restore project**.

## Writing your context paragraph
Describe **how** to summarise, not who you are. For example:

> Five bullet points, then one line on why it matters. Focus on economic and market impact, especially for Malaysia. Skip celebrity and sports gossip. Plain English.

On Gemini's free tier, Google may use what's sent, including human review, so keep personal details out.

## Troubleshooting
- **"Free limits reached — resets at …"**: both free tiers are used up for today. They reset at midnight Pacific time.
- **"via openai/gpt-oss-120b — Gemini limit reached"**: Gemini's daily limit ran out and Groq took over. Summaries may be slightly less precise.
- **"Couldn't find an article here"**: the page isn't a single article (a home page, video or gallery).
- **"Couldn't read this page. Reload it and try again."**: a few sites, such as the extension store, block extensions. On a normal article, reload the page and try again.
- **Notes not arriving in Obsidian**: Obsidian must be open with the Local REST API plugin's HTTP server on. Try Collider settings → **Save & sync now**, which shows the exact error.
