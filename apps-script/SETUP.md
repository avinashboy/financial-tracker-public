# Set up the Google Sheet backend

This takes about 10 minutes, once. Your original Excel file is not changed.

## 1. Make the Google Sheet

1. Upload `Annual Budget Emotion Tracker 2026.xlsx` to [Google Drive](https://drive.google.com).
2. Open it, then choose **File > Save as Google Sheets**. This makes a new copy.
3. Do not share the sheet. It only needs to be open to you.

## 2. Add the script

1. In that Google Sheet, choose **Extensions > Apps Script**. Name the project `Financial Tracker`.
   Start from the sheet, not from script.google.com: a script made this way belongs to the sheet, so the website never needs the sheet's own link.
2. Delete what is in the editor, paste in everything from `Code.gs`, and save.

## 3. Run setup

1. Back in the **Editor**, choose `setup` in the toolbar and select **Run**.
2. Google asks for permission. Because this is your own private script, it may warn that the app isn't verified. Check that it shows your own email address, then choose **Advanced > Go to Financial Tracker**.
   It asks to:
   - see and edit your Google Sheets
   - run when you are not there (this checks your budget, reminds you what to collect and empties old trash)
   - send email as you, and see your email address (this sends budget alerts and reminders to yourself)
3. Wait for a line that starts with `Ready.` in the log.

### What linking changes in the sheet

When you link the script on the website, it:

- Adds a **Payment type** column (G) to the expense tabs and fills it in.
- Adds an empty **Lists** tab. The website fills it with your cards, payment types and tags the first time it connects, and keeps your monthly budgets there. Until then, some payment types are blank.
- Adds a hidden ID column (Z). Leave it alone.
- Adds a **History** tab (who added, changed or deleted what) and a **Trash** tab (deleted entries).
- Colours every expense row by its emotion (green for Positive, red for Negative, white for Neutral) however long the list gets, and each card in its own colour.
- Adds no dropdowns. It writes plain values, and takes the dropdown out of a row when it writes to it, so a dropdown can never refuse an entry. Dropdowns in your other rows stay as they are. To change a card's colour, edit `CARD_COLOURS` in `Code.gs`.
- Gives every source in use a line under **By Source** on the income tabs, so the list adds up to **Total Income**. A new source gets its line when you add it on the website.
- Adds a **By Tag** list under the **Summary** of each expense tab, with what you spent for each tag. It adds up to **Total Spent**, and a new tag gets its line when you add it on the website. If you already have something of your own in H10 or below, it is left alone and that tab gets no list.
- Checks every hour for tags you typed straight into the sheet, and gives them their line in both lists. Until then they count under **Other**.
- Corrects the totals so they cover every row. On the Dashboard, **Other** now also holds any card, source or tag without a line of its own, so each breakdown adds up to the full total.

### Check it

After linking it in step 6, the totals on the **Dashboard** tab should match the ones in `data/expected-totals.txt`. That file stays on your computer and is never put in version control.

## 4. Publish the script

1. Choose **Deploy > New deployment**, then the gear, then **Web app**.
2. Set **Execute as** to **Me**, and **Who has access** to **Anyone**.
3. Choose **Deploy** and copy the **Web app URL**, which ends in `/exec`.

"Anyone" is needed so your website's server can reach the script. It does not open your sheet to everyone: the script refuses every request that is not signed with your `API_SECRET` (see step 5). To test it, open the URL in your browser. It should show only:

`{"ok":false,"error":"not_found"}`

## 5. Find the two things the website needs

| | What it is | Where it goes |
| --- | --- | --- |
| **Web app URL** | The script's address | On the website, under **Settings > Years** |
| **API_SECRET** | The password between the website and the script | On the website, in the same form as the address |

You do not make up the `API_SECRET`. Running `setup` created it. To see it, open **Project Settings** (the gear) and look under **Script properties**.

### What the API_SECRET is for

The script's address is open to the internet, because the website has no other way to reach it. An address can leak. Without a secret, anyone who had it could read, change or delete your records.

So the website signs every request with the `API_SECRET`, and the script refuses any request whose signature is missing or wrong. The secret itself is never sent. After you save it, your browser never gets it back.

You paste it once, when you link the script. The website keeps it in its database only encrypted. What opens it, `ENCRYPTION_KEY`, is a setting in Cloudflare and never in the database, so a copy of the database alone opens nothing. It is never shown again.

Each year's script has its own secret. Do not send one to anyone or paste it into a chat.

## 6. Link the script on the website

1. Follow **Try it with your Google Sheet** in `site/SETUP.md`, so you can check it on this computer first.
2. When the site is online, link the script there too. The two have separate databases.

## Every new year

Each year has its own sheet, with its own script inside.

1. Make a blank Google Sheet. [sheets.new](https://sheets.new) opens one.
2. In it, choose **Extensions > Apps Script**, paste in everything from `Code.gs`, and save.
3. Run `setup` and publish it, as in steps 3 and 4 above.
4. On the website, choose **Settings > Years > Link a year**. Paste the new Web app URL and the new sheet's `API_SECRET`.

The script adds the tabs, headings, totals, cards and tags in the same layout and colours as your 2026 sheet, and starts with last December's budget. It can take a minute. If it stops before it is done, link the year again and it carries on.

## Good to know

- **Budget alerts:** you get one email when the month's spending reaches your budget. It goes to the Google account that owns the script. To use another address, add a script property named `ALERT_EMAIL`.
- **Recurring, EMI and Card forecast:** recurring payments (subscriptions, bills, EMIs, insurance) and the salary you set are kept in an **Upcoming** tab, made the first time you use it. Keep that year linked, because the list is read from there in later years too.
- **Card statements:** the ones you save on the website are in a **Statements** tab, one row for each line, made the first time you save one.
- **Money to collect:** it is kept in a **Collect** tab, made the first time you use it. On the 1st of each month, from 8 in the morning, you get one email with what to ask for. It goes to the same address as budget alerts.
- **Links:** the website keeps each year's script link in its Cloudflare database, with the sheet's ID, which the script reports so that **Open** works. The script refuses a sheet that already holds something else, and an Excel file has to be saved as a Google Sheet first.
- **Older years:** link them the same way. Years without a sheet can be chosen on the website, and show that nothing is recorded.
- **Typing in the sheet:** this still works. New rows appear on the website when you select the refresh button on the Dashboard, or reload the page.
- **Deleted entries:** they wait in the Trash tab for 30 days and can be restored on the website. After that they are removed, along with their details in the History tab. Google's own **File > Version history** may keep older copies of the sheet for longer.
- **History:** it records changes made on the website or by an agent. Rows you type or delete directly in the sheet are not listed there, but Google's version history has them.
- **Cards and tags:** change these on the website. The Lists tab is a copy, and the website replaces it whenever you save a change there.
- **Which version you have:** the first line of `Code.gs` has its version number. **Settings > Years** on the website shows the version each sheet has published, and says when it is not the latest. Opening the Web app URL in a browser shows it too.
- **Updating the script later:** paste the new code, then use **Deploy > Manage deployments > Edit > New version**. This keeps the same URL. Then run `setup` once in the editor, so the sheet itself gets any new colours and totals. Do it in every year's script.
