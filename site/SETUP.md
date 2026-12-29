# Put Financial Tracker on Cloudflare

Do [the Google Sheet setup](../apps-script/SETUP.md) first. You need two things from it: the **Web app URL** and the **API_SECRET**.

Run the commands in a terminal opened in this `site` folder.

## 1. Create the database

If there is no `wrangler.jsonc` in this folder yet, make it. It holds your database ID and address, and stays out of Git:

```powershell
Copy-Item wrangler.example.jsonc wrangler.jsonc
```

```powershell
npx wrangler login
```

```powershell
npx wrangler d1 create financial-tracker
```

If it offers to edit the configuration for you, answer no. Copy the `database_id` it prints into `wrangler.jsonc`, as the `database_id`, and put your site's address in `SITE_ORIGIN` once you have [chosen it](#3-choose-the-address). Leave `preview_database_id` as it is. Then create the tables:

```powershell
npm run db:live
```

Add your cards and tags, so old spellings in the sheet are still understood:

```powershell
npm run lists:live
```

## 2. Put the site online

```powershell
npm run deploy
```

It prints the site's address, such as `https://financial-tracker.yourname.workers.dev`. Opening it now shows only "SITE_ORIGIN is not set." That is expected.

## 3. Choose the address

**Do this before adding any keys.** A passkey works only on the address where it was made. If you change the address later, you have to add every key again.

Either keep the `workers.dev` address, or add your own under **Workers & Pages > financial-tracker > Settings > Domains & Routes**.

## 4. Add the settings

In Cloudflare, open **Workers & Pages > financial-tracker > Settings > Variables and Secrets**.

| Name | Type | Value | What it is for |
| --- | --- | --- | --- |
| `SITE_ORIGIN` | Text | The address from step 3, with `https://` and no `/` at the end | The only address where signing in works |
| `PASSKEY_SETUP_DONE` | Text | `false` for now. You change it to `true` in step 5 | The switch that turns adding keys on or off |
| `SETUP_CODE` | Secret | A long random code you make up, at least 16 characters | Typed once to add your first key, so nobody else can do it before you |
| `ENCRYPTION_KEY` | Secret | A long random text you make up, at least 32 characters | Encrypts each sheet's API secret and the OpenRouter key, which you save in Settings. Without it you can not link a sheet |

Type these only into Cloudflare. Do not paste them into a chat. Select **Deploy** to apply them.

The link to your Apps Script and its `API_SECRET` are not settings here. You add both on the website in step 6.

## 5. Add your keys, then turn registration off

1. Open `/setup` on your site, type the setup code, name the key and follow your device. The code works once.
   For a security key whose passkey storage is full, or that has only FIDO U2F, tick **Touch-only security key**. It takes no storage on the key. It has no PIN either, so anyone holding the key can sign in.
2. In **Settings > My keys**, choose **Add a key** for each of your other keys. Add at least two, so losing one does not lock you out.
3. In Cloudflare, change `PASSKEY_SETUP_DONE` to `true` and select **Deploy**.
4. Check it: open `/setup` in a private window. It should go to the sign-in page, which has only the sign-in buttons.

While it is `true`, no page, button or address on the site can add a key. Only the exact word `false` allows it: anything else, or no setting at all, keeps it shut.

## 6. Link your Google Sheet

1. On the website, open **Settings > Years > Link a year**.
2. Enter the year and the Apps Script link. This is the Web app URL, which ends in `/exec`.
3. Paste the **API secret**. It is the value of `API_SECRET` in the script, under **Project Settings > Script properties**.
4. Select **Link year**. The site checks the secret, and that the script can use its sheet, before it saves anything.

Both are kept in the site's D1 database, the secret only encrypted. Do this again for each new year, with a new sheet and its own script. See [Every new year](../apps-script/SETUP.md#every-new-year).

If it says the sheet refused the request, the secret you pasted is not the one in that sheet's script. Select the year and paste it again.

## 7. Connect Claude Code, Claude Desktop, Cursor or another agent

1. On the website, open **Settings > Coding agents > Connect an agent**.
2. Name it after the agent and device, and choose whether it may change entries or only read them. Make one token for each agent.
3. Copy the text shown for your agent. The token is shown only once.

Agents use `https://your-address/mcp`. They can read, add, change, delete and restore entries, set budgets, and edit cards and tags. They cannot delete anything for good, add passkeys or make tokens.

Then ask in your own words, for example:

- What was my most expensive transaction on 2 December?
- What are my five biggest expenses this month?
- Which day did I spend the most this year?
- How many times did I spend on 2 December, and what were my total income and spending?
- What was my lowest expense that day?
- How much was petrol on 15 December?
- How many times did I fill petrol in the 1234 bike in November, and how much was it altogether?
- How much did I spend between 5 and 12 December with my Axis Ace card?

To add something, say it the way you would to a person. The agent needs a token that can read and change:

- Add 200 rupees, Flipkart Internet, credit card Axis Ace Plus, negative, for myself.
- A friend asked me for shaving cream, 420 rupees on Amazon.in. I paid with the Flipkart credit card.
- I got a new Kotak Zen credit card. Add it, and draw the bank's logo.

A token works without your passkey, so treat it like a password. Do not put it in a project folder that you share or push to GitHub. If one may have leaked, remove it in Settings and it stops at once.

**Settings > Activity** shows which agent changed what. The agent's name is what the program calls itself. The token name beside it is the part that is proven.

## What is kept where

| Google Sheet only | Cloudflare |
| --- | --- |
| Income, expenses, budgets, upcoming payments, money to collect, card statements, change history, deleted entries | Passkeys, sign-ins, cards, tags, the OpenRouter key (encrypted), the link to each year's script and its API secret (encrypted), agent tokens (scrambled), and which agent used which tool and when |

Entries pass through Cloudflare on their way between the sheet and you, and are not saved there. The pages of a card statement that you approve pass through it to OpenRouter in the same way.

## Read card statements

This needs a key from [OpenRouter](https://openrouter.ai/settings/keys), with some credit on the account.

1. Create a key there. Give it a small credit limit, so a leaked key can do little harm.
2. Online, add `ENCRYPTION_KEY` in Cloudflare first, as in step 4 above. On this computer it is made for you when the site starts.
3. On the website, open **Settings > Statement reading > OpenRouter key**, paste the key and select **Save key**. It is checked with OpenRouter first, and a key that does not work is not saved.

How the key is kept:

- The database holds it only encrypted (AES-256-GCM). `ENCRYPTION_KEY`, which opens it, is a setting of the server and never in the database. A copy of the database alone is of no use to anyone.
- The server asks the database for it and opens it only when you select **Read with AI** and **Send**, and once when you save it.
- It is never sent back to the browser, shown again or logged. Coding agents cannot reach it.
- If you change `ENCRYPTION_KEY`, neither this key nor the sheets' API secrets can be opened. Add them again in Settings.

Never paste either key into a chat. The site uses `anthropic/claude-sonnet-5.6`. To use another model that reads pictures and supports structured outputs, set `OPENROUTER_MODEL` to its name.

## Later

- **Add a new key:** set `PASSKEY_SETUP_DONE` to `false`, sign in, choose **Settings > Add a key**, then set it back to `true`.
- **Lost every key:** change `SETUP_CODE` to a new code, set `PASSKEY_SETUP_DONE` to `false`, and start again from step 5. Then remove the lost keys, and any agent tokens on lost devices, in Settings.
- **Change the secret:** if a sheet's `API_SECRET` may have leaked, put a new one in its script's properties. Use a long random one, at least 32 characters. Then select the year under **Settings > Years** and paste it as the new API secret.
- **Update the site:** run `npm run db:live`, which does nothing if the database is up to date, then `npm run deploy`. Your Cloudflare settings are kept.

## Try it on this computer

```powershell
npm run dev
```

Open `http://localhost:3000/setup` in Chrome or Edge. The setup code is the `SETUP_CODE` line in the file `.dev.vars`. It starts with a practice copy of your workbook held in memory, which starts over each time and does not touch Google or your Excel file.

## Try it with your Google Sheet

1. Finish steps 1 to 5 in `apps-script/SETUP.md`.
2. On the website, open **Settings > Years** and select **2026**, which is the practice sheet. Replace the link with your Web app URL, paste the script's `API_SECRET`, then select **Save**.
3. Add an expense on the website and look for it in the sheet. Then type a row in the sheet and reload the website.

Everything you add or delete now changes your real Google Sheet. `.dev.vars` stays on this computer and is never put in version control.
