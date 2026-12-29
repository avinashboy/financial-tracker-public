# Financial Tracker

A private website for one person's income, expenses and how each expense felt. The records live in a Google Sheet. You sign in with a passkey, and agents such as Claude Code can use it with a token.

- [How it works](#how-it-works)
- [Split an expense](#split-an-expense)
- [What is kept where](#what-is-kept-where)
- [How it is protected](#how-it-is-protected)
- [Run it on this computer](#run-it-on-this-computer)
- [Put it online the first time](#put-it-online-the-first-time)
- [Install it as an app](#install-it-as-an-app)
- [Update it later](#update-it-later)
- [Where to change things](#where-to-change-things)
- [When something goes wrong](#when-something-goes-wrong)

## How it works

```mermaid
flowchart LR
  B[Your browser] -- passkey --> W[Website on Cloudflare]
  A[Claude Code, Claude Desktop, Cursor] -- token --> W
  W -- cards, tags, logos, sign-ins --> D[(Cloudflare D1 database)]
  W -- signed request --> S[Google Apps Script]
  S --> G[(Your Google Sheet)]
  S -- budget alert --> E[Your email]
```

There are three parts:

| Part | What it does | Where its code is |
| --- | --- | --- |
| **Website** | The pages you see, sign-in, and the `/mcp` address for agents. Runs on a Cloudflare Worker, built with TanStack Start | `site/` |
| **Apps Script** | The only thing that reads and changes the sheet. Also sends budget emails and reminders to collect money, empties the trash and lays out a new year's sheet | `apps-script/Code.gs` |
| **Google Sheet** | The records themselves. One sheet for each year, with its own copy of the script inside, laid out like your Excel file | Your Google Drive |

When you add an expense:

1. The browser sends it to the website, which checks that you are signed in.
2. The website signs the request with a secret key and sends it to the Apps Script.
3. The script checks the signature, the time and that the request was not used before. Then it checks the date, card and tag.
4. It writes the row, adds a line to the **History** tab, and sends an email if the month's spending has reached your budget.

Agents follow the same path. Only the first step differs: they show a token instead of your passkey.

## Card forecast

The **Card forecast** page shows what your credit cards will take out of the next months' salary. For each credit card, enter three things: its **bill cycle** (the day the bill is made), its **due date** and its **credit limit**, on that page or with **Edit** in Settings.

With bill cycle 16th and due date 5th:

| Bought on | Bill cycle closes | Due date |
| --- | --- | --- |
| 15 December | 16 December | 5 January |
| 17 December | 16 January | 5 February |

- Only expenses with the payment type **Credit card** count. Debit cards, UPI and cash do not.
- What you buy on the bill cycle day itself goes on that day's bill.
- An expense with "cc bill", "bill cc" or "card bill" in its name is a payment, not something bought. It is taken off the next bill due on that card. One paid by UPI or from an account counts too, when its name has the card's name in it.
- **Paying for one thing early.** A payment made right after buying something can belong to a later bill than the next one. Add or open the payment, and under **What is this payment for?** choose what you bought. It is then taken off the bill that has it, also when that bill is in the next year. When something on the card has exactly the same amount, the form asks. Choose **The next bill** to undo it. The bank itself usually puts a payment towards the oldest open bill first, so its statement can split the same total differently.
- A payment from an account or by UPI that is marked as an EMI payment is not taken off the card's other spending.
- **Credit limits** shows how much of each limit is used: every bill still to be paid, made or not. It warns above 30%, and so does the expense form. A bill counts as paid once its due date has passed. To change the 30%, edit `SAFE` in `site/src/lib/cards.ts`.
- The salary is the latest one in your income (the **Salary** tag), until you set an amount.
- **Other bills** are the payments in [Recurring](#recurring) and [EMI](#emi) that you do not pay with a credit card. One on a credit card is added to that card's coming bills.
- On a phone, open this page and **Collect** from Settings or the Dashboard, and **Recurring** and **EMI** from Settings.

### Check a card statement

Select **PDF** on the Card forecast page to compare a bank's statement with the expenses you entered.

1. **Choose the PDF.** It opens in your browser, also when it has a password, and also without the internet once the page is open.
2. **Black out your details.** Card numbers, phone numbers and email addresses are covered for you. Type your name to cover it everywhere, and drag over your address and anything else. Use **Remove page** or **Remove all after** for offers and updates the bank attached. You can put a page back. **Save PDF** gives you a copy with the boxes.
3. **Read with AI.** You see the exact pages first, and nothing is sent until you select **Send**. Each page is sent as a new picture, so what was under a box is not in it. Only providers on OpenRouter that say they do not keep or train on what they get may answer.
4. **Compare.** The page shows what is on the statement and not in your sheet, what is in your sheet and not on the statement, and amounts that differ. **Add** puts a missing one in your sheet.
5. **Save to sheet.** The statement goes into the **Statements** tab. From then on, the forecast uses the bank's total and due date for that bill.

The AI can misread a figure. The page warns you when the lines do not add up to the total. It needs an OpenRouter key, which you add under **Settings > Statement reading**. The key is kept encrypted, see `site/SETUP.md`. The PDF itself is never saved or uploaded. In OpenRouter's activity list these requests show the app name **Financial Tracker**. For that, the website's address is sent along, with a request to keep the app out of OpenRouter's public lists.

## EMI

The **EMI** page lists your EMIs and loans: what to pay each month, how many months are left, and about how much that is.

1. **Add one.** Select **PDF** to choose a loan letter, a repayment schedule or a card statement with EMIs on it. You black out your details and approve the pages, as for a [card statement](#check-a-card-statement), and the AI fills in the amount and the months. Check them against your PDF before you add it. Or select **Add** and type it yourself.
   - **More than one PDF?** Choose them together, or select **Add another PDF** while you black out your details. The AI reads them as one, up to 15 pages in all.
   - **Another PDF later?** Open the EMI and select **Add a PDF**. What it says is filled in over what you saved, and the rest stays. Check it, then save. The PDFs themselves are not kept.
2. **Pay it.** Select **Pay** and enter the exact amount. It is added to your expenses with the tag **EMI**, and that month is marked as paid. The tag is made the first time.

- **Close early.** When you pay off the rest of a loan at once, open the EMI and select **Close early**. Enter the exact amount you paid the bank, the foreclosure charge if there was one, and the day you paid. The charge becomes an expense of its own, also with the tag **EMI**. Both are added to your expenses, and the months after it are taken off this page and **Card forecast**. If you paid that month's EMI separately, select **Pay** for it first. What you paid on top of the loan counts as interest. **Undo** puts everything back.
- **Did this close the EMI?** The website asks this when a monthly payment is about as large as everything still open, in the expense form and on this page. Select **Yes, it closed** to turn it into the closing payment. For a part payment, leave it. The plan for the later months then stays as it was.
- **From the expense form.** Add an expense and tick **This is for an EMI**. Choose the EMI, then **Monthly payment** or **Closes it early**. It does the same as the buttons on this page.
- **Already in your expenses?** Find it with the search in **Expenses**, open it, tick **This is for an EMI** and save. Its name, amount and date stay as they are. The website guesses the EMI from the name or the amount, so check it, and the month shown below it. Untick it to undo the link later. In the sheet's **History** tab this is one expense removed and one added. An expense with money to collect cannot be linked.
- **EMI and other spending on the same card.** Petrol or food bought with the card is a normal expense on that card, and paying for it is a payment with "cc bill" in its name. An EMI you pay separately, by UPI or from an account, is an expense for that EMI. **Card forecast** then no longer counts that month's EMI, and takes it off the bank's statement if it is on there. Do not enter the same money as both.
- An expense you type yourself with the same name as an EMI, in the month it is due, gets the tag and counts as that month's payment too. Deleting the expense makes the month unpaid again.
- Months before this one count as paid, also when they are not in your expenses.
- **Card forecast** counts the usual amount until you pay, then the exact one. For an EMI on a credit card, choose the card, so it goes on the right bill. Once the bank's statement for a bill is saved, its total is used instead.
- **Interest and charges** shows what the loan costs: the interest, the GST on it, the processing fee, and how much more you pay than you borrowed. They come from the PDF's repayment schedule. Without one, enter the loan amount and the interest rate, or leave the rate empty to have it worked out from the monthly amount. The rate is saved for a month.
- Each month's amount then has the GST on its interest in it. For an EMI on a credit card, the first month also has the processing fee.
- If the full price of what you bought is already in your expenses, the EMI's payments are counted on top of it.
- They are kept in the sheet's **Upcoming** tab. An EMI on a named card, or with interest, needs the latest `Code.gs`. [How to update it](apps-script/SETUP.md#good-to-know)

## Recurring

The **Recurring** page is for what you have to pay again and again: subscriptions, the net bill, the phone bill, a website domain. For each one, enter the amount, the next due date and how often it comes: every 1, 2, 3, 6 or 12 months, or **Custom** for any other number up to 120, such as a plan that lasts 15 months. Custom needs version 12 of `Code.gs`.

- It shows the upcoming amount **this month**, which is what is still to pay in it, **next month**, and in the next **3 months**, **6 months** and **year**. The last three start with next month and do not include this one. The form and the message after saving show the new amount for the month too.
- Give each one a **tag** for what it is for, such as Internet or Learning. These tags are only for this page and are separate from your expense tags. Select one to see its payments and amounts alone, then **Edit** to rename or remove it. A tag is gone when no payment has it.
- **Put aside each month** spreads every payment evenly, so a yearly bill of ₹1,200 counts as ₹100.
- Tick **I pay this with a credit card** and choose which card. Leave it off for UPI or a bank account. **Paid with** then shows how much goes on each card.
- Card forecast adds a payment on a card to that card's coming bill, and leaves it out of **Other bills**. It counts until its due date, or until an expense with the same name is entered that month. From then on only your expenses count, so it is not counted twice.
- Adding one here does not add an expense. Enter that when you pay.
- They are kept in the sheet's **Upcoming** tab, with the salary you set.

## Hide what you don't use

Under **Settings > Sections**, untick **Card forecast**, **Recurring**, **EMI** or **Collect** to hide it. It leaves the menu, the Dashboard, the links on other pages and, for Collect, the expense form. Tick it to bring it back.

- Nothing is deleted from your sheet. EMIs and recurring payments you saved still count in Card forecast, so its figures stay right. Remove them first if you no longer pay them.
- The email on the 1st still lists the money to collect that you saved.
- It is kept in each browser, so set it on your phone too.

## Fake data

To show the website to someone without showing your records, select **Show fake data** at the top of **Settings**. Every page then has made-up income, expenses, cards, recurring payments, EMIs and money to collect, with different figures each time you turn it on. **Show my records** brings yours back.

- The records are made in your browser. While it is on, the website does not ask the server or your sheet for anything.
- What you add or change is only for show. It is not saved, and is gone when the page is loaded again. Keys, tokens, links and reading a PDF with AI are switched off.
- It stays on in that browser, also after you sign out, until you turn it off. An orange dot beside the version number in the sidebar reminds you.
- It hides your records from view, but does not lock them. Anyone using your signed-in browser can turn it off. To keep someone out, sign out.

## Money to collect

Set an expense's tag to the person, such as Ravi, and tick **Collect this money back**. Then choose how much and in which month. Or use **Add** on the **Collect** page for money that is not an expense.

- The **Collect** page lists who owes you. The number beside it in the menu, and a panel on the Dashboard, show what to ask for by now.
- On the 1st of each month, from 8 in the morning, you get one email with the money to collect by then.
- Tick someone when they pay. The money is added to that day's income as "Ravi repaid", with everything about it in the notes. **Undo**, or clearing the tick, takes the income away again.
- Money spent in December and paid back in January goes into the new year's sheet, so link that year first.
- The list is kept in the **Collect** tab of the sheet for the year you spent the money.

## Split an expense

When you add an expense, tick **Split with others**. Then set how many people there are, and choose how to divide it:

| Way | What it does |
| --- | --- |
| **Equally** | Everyone pays the same. In ₹500 between three people, the odd paise go to the others: ₹166.66, ₹166.67 and ₹166.67 |
| **Amount** | Type what someone pays. Everyone you did not type for shares the rest |
| **Shares** | Use + and −. Someone with 2 shares pays twice as much as someone with 1 |
| **Percent** | Type someone's percentage. Everyone you did not type for shares the rest |

Untick a person to leave them out. Type each person's name. Names you already have are suggested, and a new name is added to your tags when you save. Then choose what to save:

- **I paid for everyone** saves the whole amount as your expense, and puts each person on your [Collect](#money-to-collect) list with their part. This needs a name for each person, and version 14 of the script in that year's sheet.
- **Save only my share** saves just your part. Names are not needed, and nothing goes on the Collect list.

Edit the expense to change the split. Once someone has paid you back, change the others on the **Collect** page.

## What is kept where

| Google Sheet | Cloudflare database |
| --- | --- |
| Income, expenses, budgets, upcoming payments, money to collect, change history, deleted entries | Passkeys, sign-ins, cards with their bill cycles, due dates and limits, tags, bank logos, the link to each year's script, agent tokens (scrambled), and which agent used which tool and when |

The installed app also keeps a copy on the device, encrypted. The key is made by the server from `ENCRYPTION_KEY` after you sign in and is never saved on the device.

Financial records pass through Cloudflare on their way to you and are never saved there. Keep it that way in any future change: no saving entries in the database and no writing them to logs.

Cards and tags are managed on the website. The sheet's **Lists** tab is a copy.

## How it is protected

- **Sign-in:** passkey only. There is no password. Each key checks a PIN, face or fingerprint, except a security key you add as touch-only (FIDO U2F). Anyone holding that key can sign in.
- **Automatic sign-out:** after 30 minutes without activity, unless you choose another time in **Settings > Automatic sign-out**: 15 minutes, 1 hour or your own, up to 24 hours. The server checks it too, so it also works when the website is closed or the computer sleeps. After 30 days you always sign in again. Agents are not affected.
- **Adding keys:** `PASSKEY_SETUP_DONE` is the switch. Only the exact word `false` allows it. With `true`, or anything else, the website has no way to add a key.
- **The sheet:** the script's address is open to the internet, so the script refuses every request that is not signed with `API_SECRET`. Only the website and the script know it. [More about the secret](apps-script/SETUP.md#what-the-api_secret-is-for)
- **Agents:** each has its own token, which can be read-only and can be removed at any time in **Settings**.
- **Deleted entries:** they can be restored for 30 days.

The secrets are each sheet's `API_SECRET`, `SETUP_CODE`, `ENCRYPTION_KEY` and the agent tokens. Never put them in the code, in Git or in a chat.

## Which version is this?

The website's version is at the bottom of the sidebar, and on a phone at the bottom of **Settings**. Its second number goes up by one with every commit. The script in each Google Sheet has its own version, shown under **Settings > Years**.

## Run it on this computer

You need [Node.js](https://nodejs.org). Open a terminal in the `site` folder.

```powershell
npm install
```

```powershell
npm run dev
```

Open <http://localhost:3000>. The first time, go to `/setup` and use the `SETUP_CODE` line in `site/.dev.vars`.

It reads the newest `.xlsx` file in `data/` and holds it in memory. Nothing you do there reaches Google or changes the file. After you replace the file, stop the site and run `npm run dev` again. To use the real sheet, follow [Try it with your Google Sheet](site/SETUP.md#try-it-with-your-google-sheet).

The `data/` folder is private and not in Git.

## Put it online the first time

For a short version, or to set it up for a friend, see [QUICKSTART.md](QUICKSTART.md).

Do these in order. Each guide has every click.

1. **Google Sheet:** [apps-script/SETUP.md](apps-script/SETUP.md). Upload the workbook, paste in the script, run `setup` and publish it. You end with a Web app URL and an `API_SECRET`.
2. **Try it here:** [Try it with your Google Sheet](site/SETUP.md#try-it-with-your-google-sheet). Make sure the real sheet works before going online.
3. **Cloudflare:** [site/SETUP.md](site/SETUP.md). Create the database, deploy, enter the settings, add your keys, set `PASSKEY_SETUP_DONE` to `true`, then link your script under **Settings > Years**.

Choose the website's final address before adding keys. A passkey works only on the address where it was made.

## Install it as an app

The live site can be installed, so it opens from its own icon without the browser's bars.

- **iPhone or iPad:** open the site in Safari, then **Share > Add to Home Screen**.
- **Android:** open it in Chrome, then **menu > Add to home screen > Install**.
- **Computer:** open it in Chrome or Edge and select the install icon in the address bar.

The iPhone app keeps its own sign-in, so sign in once more the first time you open it. Your passkeys work as before.

Opening the app needs the internet. Without a connection it shows a "No connection" page. It keeps your records on the device, see [Backups](#backups-from-the-installed-app). A new version of the site reaches the app by itself. The code is in `site/public/sw.js`.

## Backups from the installed app

In a browser, the website works straight with your Google Sheet. The installed app keeps your records on the device instead, so it does not ask the sheet each time:

- **Saving** is instant and needs no connection while the app is open. Opening the app needs the internet, because your sign-in is checked first.
- **Settings > Backup** sends your changes to the sheet daily, weekly or monthly, or when you select **Back up now**. A backup that is due runs when the app is opened, comes back to the front, is online again, or saves a change. It cannot run while the app is closed.
- Many changes go in one request. If the connection is lost half way, the rest is sent next time and nothing is added twice.
- After each backup the app reads the sheets again. **Refresh** does that at any time. Until then, the app does not show what was changed in the sheet, in a browser or by a coding agent, and those do not show what is waiting in the app.
- If the sheet refuses a change, it is listed under **Backup** with the reason. When an entry was changed in both places, choose **Use mine** or **Discard**.
- Back up before you remove the app, clear its data or change `ENCRYPTION_KEY`. Changes that are not backed up exist only on that device.

This needs version 15 of the script in every linked sheet. With an older one, the app works like the website.

## Update it later

### 1. Save a starting point

```powershell
git status
```

If it lists changes, save them first with `git add -A` and `git commit -m "What changed"`.

### 2. Make the change and try it

Run `npm run dev` in the `site` folder. Pages refresh as you edit.

### 3. Check it

```powershell
npm run check
```

```powershell
npm run build
```

Both must finish without an error.

### 4. Put it online

What you do depends on what changed. If several did, go from top to bottom.

| What changed | What to do |
| --- | --- |
| `apps-script/Code.gs` | Paste all of it into the script editor and save. Then **Deploy > Manage deployments > Edit > Version: New version > Deploy**. Do not choose "New deployment", because that makes a new URL. Then run `setup` once. Do this in every year's script |
| A new file in `site/migrations/` | `npm run db:live` |
| Anything else in `site/` | `npm run deploy` |
| A setting or secret | Change it in Cloudflare under **Workers & Pages > financial-tracker > Settings > Variables and Secrets**, then select **Deploy**. No code is needed |

Saving the script is not enough by itself: the website keeps using the old version until you publish a new one. Run `setup` again only if the change says so. It is safe to repeat.

`npm run deploy` repeats the checks, and keeps your settings, keys and tokens.

### 5. Try the live site, then save

Sign in, add a small expense, look for it in the sheet and delete it. Then:

```powershell
git add -A
```

```powershell
git commit -m "What changed"
```

### Undo a bad update

- **Website:** in the `site` folder, run `npx wrangler rollback`. It puts the previous version back online.
- **Apps Script:** **Deploy > Manage deployments > Edit**, choose the earlier version, then **Deploy**.
- **Code on this computer:** `git log --oneline` lists the saved versions, and `git revert` followed by an ID undoes one.

None of these change the records in your sheet. For those, use the website's trash, or **File > Version history** in Google Sheets.

### Things to do now and then

- **A new or older year:** make a blank Google Sheet, add the script inside it and link that script on the website. See [Every new year](apps-script/SETUP.md#every-new-year).
- **Packages:** `npm outdated` shows newer versions, and `npm update` installs the safe ones. Check and try the site before deploying. `@cloudflare/vite-plugin` stays at version 1 on purpose.
- **Backup:** Git does not hold your private files. Keep a copy of the `data` folder and `site/dev/data` somewhere safe. For the sheet, use **File > Make a copy**.

## Where to change things

| To change | Open |
| --- | --- |
| Cards, tags, keys, budgets, agent tokens | The website. No code needed |
| Colours, spacing, screen sizes | `site/src/styles/app.css` |
| A page | `site/src/routes/`, one file for each: `index.tsx` is the Dashboard |
| Sidebar and what surrounds every page | `site/src/routes/__root.tsx` |
| Charts | `site/src/ui/charts.tsx` |
| Bank logos | No code needed: **Settings > Bank logos** for a bank, **Edit > Change logo** for one card, or ask an agent to draw one. How a card finds its logo, and the SVG safety check, are in `site/src/lib/logos.ts` |
| Expense and income tables, filters, pages of 30, 50 or 100 | `site/src/ui/EntryTable.tsx` |
| Add and edit forms | `site/src/ui/forms.tsx`. The tag search is in `TagPicker.tsx` |
| Card statements | `site/src/routes/statement.tsx`, `site/src/ui/pdf.tsx` and `site/src/ui/statement.tsx`. Opening and blacking out a PDF is in `site/src/lib/pdf.ts`, the comparison in `site/src/lib/statement.ts`, and the request to the AI in `site/src/server/statement.server.ts` |
| Sections that can be hidden | `site/src/ui/sections.ts`, and the last line of `site/src/styles/app.css` |
| Card forecast | `site/src/routes/forecast.tsx` and `site/src/ui/bills.tsx`. Bill dates and amounts are worked out in `site/src/lib/cards.ts`, and other bills in `site/src/lib/bills.ts` |
| Money to collect | `site/src/routes/collect.tsx`, `site/src/ui/owe.tsx` and `owe-fields.tsx` |
| Sign-in and set-up pages | `site/src/server/pages.server.ts` |
| Passkeys and the registration switch | `site/src/server/auth.server.ts` |
| What agents can search and do | `site/src/server/agents.server.ts`. New searches go in `filters` and `find`, new ways to total in `GROUPS` |
| What the website may ask the server to do | `site/src/api.ts` |
| Reading and writing the sheet from the website | `site/src/server/store.server.ts` and `sheet.server.ts` |
| Budget email, collect reminder, trash, sheet layout | `apps-script/Code.gs` |
| Database tables | Add a new numbered file in `site/migrations/`, such as `0007_name.sql`. Never edit one that has already run |

Payment types and emotions are listed in both `site/src/lib/types.ts` and `apps-script/Code.gs`. Change them together.

You can also ask Claude Code to make the change. Open it in this folder, say what you want, and ask it to read this file first.

## When something goes wrong

| You see | Likely reason |
| --- | --- |
| `SITE_ORIGIN is not set.` | The settings are not in Cloudflare yet |
| `Not found` on every page | `SITE_ORIGIN` does not match the address exactly. It needs `https://` and no `/` at the end |
| "Your entries could not be loaded" | Check the link and the API secret under **Settings > Years** |
| "The sheet refused the request" | The API secret under **Settings > Years** is not the `API_SECRET` in that sheet's script |
| "Nothing is recorded" for this year | The year is not linked. Link its script under **Settings > Years** |
| A script change has no effect | It was saved but not published as a new version |
| The passkey is not accepted | The address changed, or the key was removed. See **Lost every key** in [site/SETUP.md](site/SETUP.md#later) |
| No budget email | Run `setup` in the script editor again and allow the permissions |
| An agent lacks a new search | Restart the agent so it reads the list again |
| `The site is already running` | It is already open at <http://localhost:3000> |

For anything else, `npx wrangler tail` in the `site` folder shows the live website's errors as they happen, and **Executions** in the Apps Script editor shows the script's.
