# UTCI lead log (Apps Script version)

A phone form for logging every inquiry and order. Each submission:

1. is added as a row in your Google Sheet (the Sheet is the master record, Sales updates Status there),
2. posts to a Discord channel,
3. emails the assigned salesperson, with the manager copied.

No Google Cloud, no service account, no Gmail app password. The script lives inside your Sheet. Vercel only hosts the form.

## Files

- `apps-script/Code.gs` goes inside your Google Sheet (step 2)
- `index.html`, `config.js`, `vercel.json` are the form, hosted on Vercel (steps 4 and 5)

## Setup, about 20 minutes

### 1. Check your Sheet

Two tabs named exactly **Leads** and **Lists**.

- **Leads**, row 1, columns A to O in this order:
  `Date | Brand | Source | Promo | Name | Phone | Type | Product | Qty | Salesperson | Status | Next step | Order value | Contacted date | Notes`
  Tip: select column K from row 2 down, then Data > Data validation > Dropdown: `New, Contacted, Quoted, Won, Lost`.
- **Lists**, row 1 is a header: `Salesperson | Email | Promo code`. From row 2: names in A, their emails in B, promo codes in C. The three columns are independent lists, so they do not need to line up. Add a promo or person later by adding a row.

### 2. Add the script

1. In the Sheet: **Extensions > Apps Script**.
2. Delete what is there, paste all of `Code.gs`, press the save icon.

### 3. Set the team code and notifications

In Apps Script: **Project Settings** (gear) > **Script properties** > Add script property:

| Property | Value |
|---|---|
| `TEAM_CODE` | the code everyone types once on their phone (you make it up) |
| `DISCORD_WEBHOOK_URL` | optional. Discord channel settings > Integrations > Webhooks > New webhook > Copy URL |
| `MANAGER_EMAIL` | optional. Copied on every lead, and used if a salesperson has no email |

Discord and email are skipped if you leave their properties out.

### 4. Publish the script as a web app

1. **Deploy > New deployment** > gear icon > **Web app**.
2. Execute as: **Me**. Who has access: **Anyone**. Press Deploy.
3. First time only, Google asks you to authorize. Choose your account. If it says "Google hasn't verified this app", press **Advanced** > **Go to (project name)** > Allow. The script needs to edit this Sheet, send email as you, and call Discord.
4. Copy the **Web app URL** (starts with `https://script.google.com/macros/s/...`).
5. Open `config.js` and replace `PASTE_WEB_APP_URL_HERE` with that URL.

"Anyone" means anyone with the URL can reach the script, but it does nothing without the team code.

### 5. Put the form on Vercel

Push this folder to a GitHub repo and import it at vercel.com/new, or run `npx vercel` in the folder. It is a plain static site, so no build settings and no environment variables. Open the URL on a phone, enter the team code, log a test lead. Check the Sheet row, the Discord message and the email, then delete the test row. Add the page to each phone's home screen.

## When you change things later

- **Edited Lists tab** (new promo, new salesperson): nothing to do. The form reads it each time.
- **Edited Code.gs**: the live web app does NOT update until you go to Deploy > Manage deployments > pencil icon > Version: **New version** > Deploy. The URL stays the same.
- **Change the team code**: edit `TEAM_CODE` in Script properties. Everyone has to enter the new one.

## How it behaves

- The Sheet save must work. If it fails, nothing is logged and the form keeps what was typed.
- Discord or email failing does not lose the lead. The form tells the person to message the salesperson directly.
- A mobile number already in the Sheet shows a warning, with a "Log it anyway" button.
- Customer text is saved as plain text, so a name like `=SUM(1)` is never run as a formula. Discord messages cannot ping anyone.
- Emails come from your Google account. Google limits how many a day (about 100 on a free Gmail, about 1,500 on Google Workspace), which is plenty for lead logging.

## Privacy

The Sheet, the Discord channel and the emails all hold customers' names and numbers. Limit who can open them, use a private Discord channel, and check what your company needs under the Data Privacy Act.

## Not included

- Status updates from the form. Sales changes the Status column in the Sheet (Google Sheets phone app is fine).
- Reports. Add a tab with COUNTIFS and SUMIFS formulas on the Leads tab.
