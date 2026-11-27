# Collider on iPhone (Safari Shortcut)

You build this Shortcut once on your iPhone. It takes about 15 minutes, and no Mac is needed. Afterwards, in Safari you tap **Share → Collider** and the summary pops up over the article.

You need two values from your laptop setup (see `docs/SETUP.md`):
- **BACKEND**: `https://YOUR-PROJECT.supabase.co/functions/v1/collider`
- **TOKEN**: your Collider token

## 1. Allow the Shortcut to read web pages (one time)
Open **Settings → Apps → Shortcuts → Advanced** and turn on **Allow Running Scripts**.

## 2. Create the Shortcut
Open the **Shortcuts** app, tap **+**, and name it **Collider**. Tap the **ⓘ** (Details) button:
- Turn on **Show in Share Sheet**.
- Under **Share Sheet Types**, deselect everything except **Safari web pages**.

Then add these actions in order. Each **bold** name is what you type in the action search box.

1. **Text**: paste your BACKEND. Then add **Set Variable**, named `Backend`.
2. **Text**: paste your TOKEN. Then add **Set Variable**, named `Token`.
3. **Get Contents of URL**: the URL is `Backend` followed by `/extract.js`. To build it, tap the URL field, insert the `Backend` variable, then type `/extract.js`. Leave Method as GET.
4. **Run JavaScript on Web Page**: the input is **Shortcut Input**. Delete all the sample code in the script box, then insert the variable **Contents of URL** (the result of step 3) as the entire script.
5. **Get Dictionary from Input**: the input is **JavaScript Result**. Then add **Set Variable**, named `Article`.
6. **Get Dictionary Value**: key `error`, from `Article`. Then **If**: *Dictionary Value* **has any value**. Inside the If, put **Show Alert** with *Dictionary Value*, then **Stop This Shortcut**. Put nothing in **Otherwise**.
7. **Get Contents of URL**:
   - URL: `Backend` + `/summarise`
   - Method: **POST**
   - Headers: `x-collider-token` = `Token`, and `content-type` = `application/json`
   - Request Body: **File**, set to **JavaScript Result**
8. **Get Dictionary from Input**, with the result of step 7. Then add **Set Variable**, named `Result`.
9. **Get Dictionary Value**: key `error`, from `Result`. Then **If**: *Dictionary Value* **has any value**. Inside the If, put **Show Alert** with *Dictionary Value*, then **Stop This Shortcut**.
10. **Get Dictionary Value**: key `summary_md` from `Result`. Then add **Make Rich Text from Markdown**, then **Quick Look**. The summary now appears over Safari. Swipe it down or tap Done when you've read it.
11. **Choose from Menu**, with the prompt `Collider`, and four options:
    - **Save to Obsidian**: add **Get Contents of URL**.
      - URL: `Backend` + `/save`
      - Method: POST
      - Headers: the same two as step 7
      - Request Body: **JSON**, with these Text fields:
        - `url` = `Article`→url
        - `title` = `Article`→title
        - `source` = `Article`→source
        - `author` = `Article`→author
        - `published_at` = `Article`→published_at
        - `summary_md` = `Result`→summary_md
        - `model` = `Result`→model
        - `device` = `iphone`

      Then add **Show Notification**: `Saved — it'll be in Obsidian next time your laptop's Brave and Obsidian are open.`
    - **Regenerate**: add **Run Shortcut** `Collider`, with input **Shortcut Input**.
    - **Edit context**:
      1. Add **Get Contents of URL**: `Backend` + `/settings`, GET, with the `x-collider-token` header.
      2. Add **Get Dictionary Value** `context_paragraph`.
      3. Add **Ask for Input**: type Text, prompt `How should Collider summarise?`, default answer = that value.
      4. Add **Get Contents of URL**: `Backend` + `/settings`, method **PUT**, both headers, Request Body **JSON** with `context_paragraph` = **Provided Input**.
      5. Add **Show Notification**: `Context saved for all devices.`
    - **Done**: leave it empty.

## 3. Try it
Open a news article in **Safari**, tap **Share**, and choose **Collider**. The first time, iOS asks for permission to run the script on that site and to connect to your backend. Tap **Allow** (or **Always Allow**).

## If step 4 won't accept a variable as the script
Some iOS versions only take typed text in that box. In that case, paste this short reader into the script box instead. It's less precise than the full reader but works on most news sites:

```js
var t = document.querySelector('article') || document.querySelector('main') || document.body;
var text = Array.from(t.querySelectorAll('p')).map(function (p) { return p.textContent.trim(); })
  .filter(function (s) { return s.length > 40; }).join('\n\n');
var site = (document.querySelector('meta[property="og:site_name"]') || {}).content || location.hostname.replace(/^www\./, '');
completion(JSON.stringify(text.length > 200
  ? { url: location.href, title: document.title, text: text, source: site }
  : { error: "Couldn't find an article here" }));
```

Then delete step 3, because it isn't needed.

## If something goes wrong
- **An error about "dictionary", or a web page appears instead of a summary:** the backend is probably paused. Open the Supabase dashboard and click **Restore project**.
- **"Free limits reached":** both free tiers are used up for today. They reset at midnight Pacific time.

## Privacy note
Keep personal details out of your context paragraph. On Gemini's free tier, Google may read what's sent.
