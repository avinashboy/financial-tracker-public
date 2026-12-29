# Quick setup

| You want to | Do |
| --- | --- |
| Start a new year on your own website | [Part A](#a-a-new-sheet) only |
| Give the app to a friend | [Part B](#b-a-new-website-for-a-friend), which uses Part A near the end |

The longer guides, with the reasons, are [apps-script/SETUP.md](apps-script/SETUP.md) and [site/SETUP.md](site/SETUP.md).

## Make a random code

You need [Node.js](https://nodejs.org) for this. Run it once for each code you need, and never use one code twice:

```powershell
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

It prints 48 letters and numbers.

| Name | Who makes it | Where it goes |
| --- | --- | --- |
| `SETUP_CODE` | You, with the command above | Cloudflare. You type it once, to add your first key |
| `ENCRYPTION_KEY` | You, with the command above | Cloudflare. Keep a copy in a password manager: if it changes, every saved API secret has to be pasted again |
| `API_SECRET` | The script makes it when you run `setup` | From the script to the website, under **Settings > Years** |

Never put these in a chat, an email or a file you share.

## A. A new sheet

Do this once for each year.

1. Open a blank Google Sheet at [sheets.new](https://sheets.new). It must be empty, and a Google Sheet, not an Excel file.
2. Choose **Extensions > Apps Script**. Delete what is there, paste in all of [apps-script/Code.gs](apps-script/Code.gs), and save.
3. Choose **setup** in the toolbar and select **Run**. Allow the permissions. If Google says the app isn't verified, check that it shows your own email address, then choose **Advanced > Go to** your project.
4. Choose **Deploy > New deployment > Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**. Deploy, then copy the link that ends in `/exec`.
5. Open **Project Settings** (the gear) **> Script properties** and copy the value of `API_SECRET`.
6. On the website, open **Settings > Years > Link a year**. Enter the year, the link and the API secret, then select **Link year**.

The tabs, headings, colours and totals are made now. It can take a minute.

## B. A new website for a friend

Your friend gets their own website, database and sheet. Nothing is shared with yours, so neither of you can see the other's records.

They need a Google account, a [Cloudflare](https://dash.cloudflare.com/sign-up) account, [Node.js](https://nodejs.org), and a phone, computer or security key that can hold a passkey. The app shows amounts in rupees and uses India's time.

### 1. You: send the files

In this folder, run:

```powershell
git archive --format=zip -o ../financial-tracker.zip HEAD
```

This makes `financial-tracker.zip` beside this folder. Send that file. It has everything you have committed, and leaves out your workbook, records and secrets.

**Do not zip the folder yourself.** That would include your private `data` folder and `.dev.vars`.

You can send this with it:

> Unzip this, open QUICKSTART.md and follow part B from step 2. Use your own Google and Cloudflare accounts. Make your own codes and do not send them to anyone, not even me.

### 2. Friend: install it and make a database

Unzip the file and open a terminal in its `site` folder.

```powershell
npm install
```

Make your own copy of the settings file. If there already is a `wrangler.jsonc`, this replaces it:

```powershell
Copy-Item wrangler.example.jsonc wrangler.jsonc
```

```powershell
npx wrangler login
```

```powershell
npx wrangler d1 create financial-tracker
```

If it offers to change the configuration for you, answer no. Copy the `database_id` it prints.

### 3. Friend: change three values

Open `site/wrangler.jsonc`. It is your own copy, and stays out of Git.

| Find | Change it to |
| --- | --- |
| `database_id` | The one you just copied. Leave `preview_database_id` as it is |
| `PASSKEY_SETUP_DONE` | `"false"`, so you can add your first key |
| `SITE_ORIGIN` | Your website's address. You get it in the next step |

### 4. Friend: put it online

```powershell
npm run db:live
```

```powershell
npm run deploy
```

It prints your address, such as `https://financial-tracker.yourname.workers.dev`. Put that in `SITE_ORIGIN`, with `https://` and no `/` at the end.

To use your own domain instead, add it now in Cloudflare under **Workers & Pages > financial-tracker > Settings > Domains & Routes**, and put that address in `SITE_ORIGIN`. Decide before you add a key: a passkey works only on the address where it was made.

Then deploy again:

```powershell
npm run deploy
```

### 5. Friend: add the two secrets

[Make two random codes](#make-a-random-code). Each command asks for the value. Paste one code into each:

```powershell
npx wrangler secret put SETUP_CODE
```

```powershell
npx wrangler secret put ENCRYPTION_KEY
```

### 6. Friend: add your keys, then close the door

1. Open `/setup` on your website. Type the `SETUP_CODE`, name your key and follow your device.
2. In **Settings > My keys**, add a second key, so losing one does not lock you out.
3. In `site/wrangler.jsonc`, change `PASSKEY_SETUP_DONE` to `"true"`, then deploy again:

```powershell
npm run deploy
```

**Do not skip the last one.** To check it, open `/setup` in a private window. It should go to the sign-in page.

### 7. Friend: add cards and tags, then the sheet

1. In **Settings**, add your cards and ways to pay, such as UPI and Cash. For a credit card, choose its bill cycle day.
2. Add your tags, such as Self, Salary and Mom.
3. Now do [Part A](#a-a-new-sheet).

Cards and tags come first because the sheet's Dashboard tab gives a line only to the ones that exist when it is made. Later ones still work everywhere, but that tab counts them under **Other**.

### 8. Friend: try it

Add a small expense on the website, look for it in the Google Sheet, then delete it.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| "SITE_ORIGIN is not set." or "Not found" on every page | `SITE_ORIGIN` must be exactly the address you open. Correct it and deploy again |
| `/setup` goes to the sign-in page | `PASSKEY_SETUP_DONE` is not `"false"`. Change it and deploy again |
| The setup code is refused | It works once. Run `npx wrangler secret put SETUP_CODE` with a new one |
| The website says `ENCRYPTION_KEY` is missing | Add it as in step 5. It needs at least 32 characters |
| The sheet refused the request | Copy `API_SECRET` from that sheet's own script again |
| The sheet is not accepted | It has something in it. Start with a blank one |
| PowerShell says running scripts is disabled | Type `npm.cmd` and `npx.cmd` in place of `npm` and `npx` |
