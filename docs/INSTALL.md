# Installing Collider: just summaries

This guide is for anyone who wants Collider to summarise news articles in Brave or Chrome, and nothing else. It takes about 5 minutes. The only account you need is a Google account, for a free Gemini key. Nothing gets saved anywhere, and there's no program to install outside the browser.

## 1. Get a free Gemini key

1. Go to https://aistudio.google.com/apikey and sign in with your Google account.
2. Click **Create API key**, then copy the key.

Treat the key like a password and don't share it. The free key has a daily limit. If you reach it, Collider tells you, and the limit resets the next day.

## 2. Download Collider

1. Go to https://github.com/liquador57/Collider/releases/latest.
2. Under **Assets**, click the file whose name ends in `-chrome.zip`.
3. Unzip it somewhere you'll keep it, such as your Documents folder. You'll get a folder called `Collider`. Don't delete it later: the browser runs Collider from that folder.

## 3. Add it to your browser

1. Open `brave://extensions` in Brave, or `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `Collider` folder you just unzipped (the one with `manifest.json` inside).
4. Collider's settings page opens. Paste your Gemini key and click **Save & test**. You should see *Your key works ✓*.
5. Optional: under **How to summarise**, write how you like your summaries, then click **Save context**. For example: "Five bullet points, then one line on why it matters. Plain English."
6. Click the puzzle-piece icon in the toolbar and pin Collider, so its button is always visible.

## 4. Use it

1. Open a news article.
2. Press **Alt+Shift+S**, or click Collider's button. A side panel opens next to the article with the summary.
3. To understand a word or phrase, type it in the box under the summary. You can also type a question about the article there.
4. **Regenerate** writes a fresh summary, for example after you change how you want it summarised.

To pause Collider, turn it off on the extensions page. Turn it back on there whenever you want it again.

## Good to know

- **What gets sent where:** to write a summary, the article's text goes to Google's Gemini. On the free tier, Google may use what you send to improve its products, and people there may review it. Your key and your summary preferences stay in your browser.
- **Developer mode:** extensions that don't come from the Chrome Web Store need it. If the browser ever asks whether to keep a developer-mode extension, keep Collider.
- **Antivirus:** the download is just the browser extension's own files (scripts, a page and icons). Nothing runs outside the browser.

## Updating

Download the newer ZIP from the same page and unzip it into the same place, replacing the old files. Then click the ↻ on Collider's card on the extensions page. Your key and settings are kept.

## Want more?

Collider can also save summaries to Obsidian, sync between devices, run on a phone or tablet, and summarise with a model on your own laptop. That needs the full setup in [SETUP.md](SETUP.md), which takes about an hour.
