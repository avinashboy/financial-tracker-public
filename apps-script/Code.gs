const VERSION = 15; // 28 December 2026. Raise it with every change to this file. The website shows it under Settings > Years.
/*
 * What changed:
 *   15  Takes many changes in one request, for the backups of the installed app.
 *   14  Several people can owe you for one expense, so it can be split.
 *   13  Expense tabs get a By Tag list beside the entries, and tags typed straight into the sheet get their line within the hour.
 *   12  A recurring payment can come back after any number of months, up to 120.
 *   11  Reports its version to the website.
 *   10  Keeps the interest, GST and processing fee of an EMI.
 *    9  Keeps which credit card an EMI is on.
 *    8  Each year's script has its own API secret.
 *    7  Recurring payments and their tags.
 */

/**
 * Financial Tracker backend.
 *
 * This script lives inside one year's Google Sheet, which is the database: open the
 * sheet and choose Extensions > Apps Script. The website's server sends signed
 * requests to doPost. Anything unsigned, changed, old or repeated is refused.
 *
 * Script properties (Project Settings > Script properties):
 *   YEAR         the year this sheet is for. The website sets it when you link the script in Settings.
 *   ALERT_EMAIL  optional. Budget alerts go here instead of to your own Google address.
 *   API_SECRET   created by setup(). Paste it on the website with this script's link, under Settings > Years. The
 *                website's server signs every request with it. Anyone can reach this script's address, so this
 *                is what keeps other people out of your sheet. Each year's script can have its own.
 *
 * There are no cards or tags in this script. They are managed on the website,
 * which sends them to the Lists tab of every year, so the sheets are always
 * complete on their own.
 *
 * Every change made through the website or a coding agent is written to the
 * History tab with who made it. Deleted entries wait 30 days in the Trash tab.
 * Money that other people still have to pay back is in the Collect tab.
 * Payments that come back, such as EMIs and subscriptions, are in the Upcoming tab.
 * Credit card statements that were checked on the website are in the Statements tab.
 */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EMOTIONS = ['Positive', 'Neutral', 'Negative'];
const TYPES = ['Credit card', 'Debit card', 'UPI', 'Account transfer', 'Cash', 'Other'];
const FIRST = 4;      // first row of entries on every month tab
const TYPE_COL = 7;   // G: payment type, expense tabs only
const ID_COL = 26;    // Z: hidden ID
const LISTS = 'Lists';
const HISTORY = 'History';
const TRASH = 'Trash';
const COLLECT = 'Collect';
const UPCOMING = 'Upcoming';
const STATEMENTS = 'Statements';
// What a line of a statement is. The first three are about the whole bill, and the rest are single transactions.
const BILL_LINES = { total: 'Total due', minimum: 'Minimum due', before: 'Previous balance' };
const LINES = { purchase: 'Purchase', fee: 'Fee', refund: 'Refund', payment: 'Payment' };
// Salary is what you expect to be paid each month. The rest are payments you have to make.
const BILL_KINDS = ['Bill', 'EMI', 'Subscription', 'Insurance', 'Other', 'Salary'];
const KEEP_DAYS = 30; // how long a deleted entry can be restored
const DAY_MS = 24 * 60 * 60 * 1000;
const BUDGET_COL = 10; // J on the Lists tab
const ZONE = 'Asia/Kolkata';
const MAX_AGE_MS = 5 * 60 * 1000;
const BATCH_MS = 25 * 1000; // a backup starts no new change after this long. The website sends the rest again.
// What a backup may contain.
const IN_BATCH = ['add', 'update', 'remove', 'restore', 'saveCollect', 'dropCollect', 'saveBill', 'dropBill', 'saveStatement', 'dropStatement', 'setBudget'];

/* ---------- web entry points ---------- */

function doGet() {
  return reply({ ok: false, error: 'not_found', version: VERSION });
}

function doPost(e) {
  let request;
  try {
    request = verify(e);
  } catch (err) {
    return reply({ ok: false, error: 'not_allowed' });
  }
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
  } catch (err) {
    return reply({ ok: false, error: 'busy' });
  }
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get('n:' + request.nonce)) return reply({ ok: false, error: 'not_allowed' });
    cache.put('n:' + request.nonce, '1', 900);
    const action = Object.prototype.hasOwnProperty.call(ACTIONS, request.action) ? ACTIONS[request.action] : null;
    if (!action) fail('bad_request');
    const d = request.data || {};
    // The website's list of years decides which year this is, so a change there takes effect here too.
    if (d.year && request.action !== 'link' && request.action !== 'unlink' && years()[0] !== d.year) connect(d.year);
    const data = action(d, str(request.by).slice(0, 120) || 'Website');
    SpreadsheetApp.flush();
    if (['list', 'activity', 'collect', 'bills', 'statements'].indexOf(request.action) < 0) checkBudget();
    return reply({ ok: true, data: data });
  } catch (err) {
    if (!err.code) console.error(err && err.stack || err);
    return reply({ ok: false, error: err.code || 'server_error' });
  } finally {
    lock.releaseLock();
  }
}

/** Body: {"payload":"<json text>","sig":"<hex>"}. sig = HMAC-SHA256(API_SECRET, payload). */
function verify(e) {
  const secret = PropertiesService.getScriptProperties().getProperty('API_SECRET');
  if (!secret || secret.length < 32) throw new Error('no secret');
  const body = JSON.parse(e.postData.contents);
  if (typeof body.payload !== 'string' || typeof body.sig !== 'string') throw new Error('shape');
  const mac = Utilities.computeHmacSha256Signature(body.payload, secret, Utilities.Charset.UTF_8)
    .map(function (b) { return ((b + 256) % 256).toString(16).padStart(2, '0'); }).join('');
  let diff = mac.length ^ body.sig.length;
  for (let i = 0; i < mac.length; i++) diff |= mac.charCodeAt(i) ^ (body.sig.charCodeAt(i) || 0);
  if (diff !== 0) throw new Error('signature');
  const request = JSON.parse(body.payload);
  if (typeof request.ts !== 'number' || Math.abs(Date.now() - request.ts) > MAX_AGE_MS) throw new Error('old');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(request.nonce)) throw new Error('nonce');
  return request;
}

function reply(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function fail(code) {
  const err = new Error(code);
  err.code = code;
  throw err;
}

/* ---------- actions the website can ask for ---------- */

const ACTIONS = {
  /** Which version of this script is published. */
  version: function () {
    return VERSION;
  },

  /** The year this script already has, for a website that has none yet. */
  years: function () {
    return years().map(function (year) { return { year: year, sheet: here().getId() }; });
  },

  /** d: {year, budget, cards, tags, aliases}. Uses this script's own sheet for that year. A blank one gets its tabs first. budget is the one to start with. */
  link: function (d) {
    connect(d.year, d.cards && d.cards.length + d.tags.length ? cleanLists(d) : null, d.budget);
    return { year: d.year, sheet: here().getId() };
  },

  /** d: {year}. Stops the hourly work for that year. The sheet itself is not changed. */
  unlink: function (d) {
    if (years()[0] === d.year) PropertiesService.getScriptProperties().deleteProperty('YEAR');
    return { year: d.year };
  },

  list: function (d) {
    const book = open(d.year);
    const lists = readLists(book);
    const entries = [];
    MONTHS.forEach(function (name, i) {
      ['ex', 'inc'].forEach(function (kind) {
        readTab(tab(book, kind, i + 1), kind, lists).forEach(function (row) {
          row.m = i + 1;
          entries.push(row);
        });
      });
    });
    return { cards: lists.cards, tags: lists.tags, aliases: lists.aliases, budgets: readBudgets(book), entries: entries };
  },

  /** d: {year, entry, collect}. entry.id comes from the website, so a retry never adds the entry twice. collect is what someone owes you for it, a list when it is split between several people, or null for nothing. */
  add: function (d, by) {
    const book = open(d.year);
    const lists = readLists(book);
    const entry = clean(d.entry, d.year, lists);
    const owed = cleanOwed(book, d.collect, lists, entry);
    if (!find(book, entry.k, entry.id)) {
      append(tab(book, entry.k, entry.m), entry, lists);
      note(book, by, 'Added', describe(entry), '', entry.id);
    }
    saveOwed(book, d.collect, owed, entry.id, by);
    return { id: entry.id };
  },

  /** d: {year, entry, was:{m,n,d,a}, collect}. "was" is what the website last saw, to catch edits made in the sheet. */
  update: function (d, by) {
    const book = open(d.year);
    const lists = readLists(book);
    const at = same(find(book, d.entry && d.entry.k === 'inc' ? 'inc' : 'ex', String(d.entry && d.entry.id || '')), d.was);
    const now = at.sheet.getRange(at.row, 1, 1, 6).getValues()[0];
    const entry = clean(d.entry, d.year, lists, at.kind === 'ex'
      ? { card: canonical(str(now[3]), lists, 'cards'), tag: canonical(str(now[5]), lists, 'tags') }
      : { tag: canonical(str(now[3]), lists, 'tags') });
    const owed = cleanOwed(book, d.collect, lists, entry);
    const before = describe(entryAt(at));
    if (at.m === entry.m) {
      write(at.sheet, at.row, [entry], lists);
    } else {
      append(tab(book, entry.k, entry.m), entry, lists);
      removeRow(at);
    }
    note(book, by, 'Changed', describe(entry), before, entry.id);
    saveOwed(book, d.collect, owed, entry.id, by);
    return { id: entry.id };
  },

  /** Moves the entry to the Trash tab. It can be restored for 30 days. "was" is left out only for income that goes back to the Collect tab. */
  remove: function (d, by) {
    if (d.kind !== 'ex' && d.kind !== 'inc') fail('bad_request');
    const book = open(d.year);
    const at = find(book, d.kind, String(d.id || ''));
    if (at) {
      const e = entryAt(d.was === undefined ? at : same(at, d.was));
      const trash = extra(book, TRASH);
      putRow(trash, [new Date(), plain(by), e.k === 'ex' ? 'Expense' : 'Income', e.m, plain(e.n), e.d, e.a, plain(e.card || ''), e.emo || '', plain(e.tag), e.type || '', plain(e.note || ''), plain(e.id)]);
      removeRow(at);
      note(book, by, 'Deleted', '', describe(e), e.id);
    }
    return { id: d.id };
  },

  /** d: {year, id}. Puts a deleted entry back on its month tab. */
  restore: function (d, by) {
    const book = open(d.year);
    const row = readTrash(book).find(function (t) { return t.entry.id === String(d.id || ''); });
    if (!row) fail('not_in_trash');
    const e = row.entry;
    if (!find(book, e.k, e.id)) append(tab(book, e.k, e.m), e, readLists(book));
    book.getSheetByName(TRASH).deleteRow(row.row);
    note(book, by, 'Restored', describe(e), '', e.id);
    return { entry: e };
  },

  /** Everything in the Collect tab. What is owed for a deleted expense is left out, and comes back if the expense does. */
  collect: function (d) {
    const book = open(d.year);
    const lists = readLists(book);
    const gone = {};
    readTrash(book).forEach(function (t) { gone[t.entry.id] = true; });
    return readCollect(book).filter(function (c) { return c.got || !c.ex || !gone[c.ex]; }).map(function (c) {
      delete c.row;
      c.tag = canonical(c.tag, lists, 'tags');
      return c;
    });
  },

  /** d: {year, item}. Adds or changes money to collect. */
  saveCollect: function (d, by) {
    const book = open(d.year);
    saveCollect(book, cleanCollect(book, d.item, readLists(book), str(d.item && d.item.ex)), by);
    return {};
  },

  /** d: {year, id}. Takes it off the list. No entry is changed. */
  dropCollect: function (d, by) {
    const book = open(d.year);
    const c = readCollect(book).find(function (x) { return x.id === d.id; });
    if (c) removeCollect(book, c, by);
    return {};
  },

  /** d: {year, id, on, inc}. The money came in on that day. The website has already added it as income with the ID inc. */
  collected: function (d, by) {
    if (!isDay(d.on) || !/^[A-Za-z0-9_-]{8,64}$/.test(d.inc)) fail('bad_request');
    const book = open(d.year);
    const c = readCollect(book).find(function (x) { return x.id === d.id; });
    if (!c || (c.got && c.inc !== d.inc)) fail('changed');
    if (!c.got) {
      const before = owes(c);
      c.got = d.on;
      c.inc = d.inc;
      writeCollect(book.getSheetByName(COLLECT), c.row, c);
      note(book, by, 'Collected', owes(c), before, c.id);
    }
    return {};
  },

  /** d: {year, id}. It was not received after all, so it is still to be collected. */
  uncollected: function (d, by) {
    const book = open(d.year);
    const c = readCollect(book).find(function (x) { return x.id === d.id; });
    if (!c) fail('changed');
    if (c.got) {
      const before = owes(c);
      c.got = c.inc = '';
      c.turn++; // the next income gets a new ID, because this one is in the trash
      writeCollect(book.getSheetByName(COLLECT), c.row, c);
      note(book, by, 'Not collected', owes(c), before, c.id);
    }
    return {};
  },

  /** Everything in the Upcoming tab. */
  bills: function (d) {
    return readBills(open(d.year)).map(function (b) { delete b.row; return b; });
  },

  /** d: {year, item}. Adds or changes a payment that comes back. */
  saveBill: function (d, by) {
    const book = open(d.year);
    const b = cleanBill(d.item);
    const old = readBills(book).find(function (x) { return x.id === b.id; });
    const before = old ? repeats(old) : '';
    const saved = { card: b.card, via: b.via, tag: b.tag, cost: !!b.cost }; // tells the website that this script knows about them
    if (before === repeats(b) && JSON.stringify(old.cost) === JSON.stringify(b.cost)) return saved;
    const sheet = extra(book, UPCOMING);
    // A tab made before the last columns were added gets their headings now.
    sheet.getRange(1, 1, 1, HEADS[UPCOMING].length).setValues([HEADS[UPCOMING]]);
    const cells = [plain(b.n), b.a, b.kind, plain(b.start), b.every, b.times || '', plain(b.id), b.card ? plain(b.via || 'Credit card') : '', plain(b.tag)]
      .concat(b.cost ? [b.cost.loan, b.cost.rate, b.cost.gst, b.cost.fee, plain(b.cost.pays.join(', ')), plain(b.cost.interest.join(', '))] : ['', '', '', '', '', '']);
    if (old) sheet.getRange(old.row, 1, 1, cells.length).setValues([cells]);
    else putRow(sheet, cells);
    note(book, by, 'Upcoming', repeats(b), before, b.id);
    return saved;
  },

  /** d: {year, id}. Takes it off the list. No entry is changed. */
  dropBill: function (d, by) {
    const book = open(d.year);
    const b = readBills(book).find(function (x) { return x.id === d.id; });
    if (b) {
      book.getSheetByName(UPCOMING).deleteRow(b.row);
      note(book, by, 'Off the upcoming list', '', repeats(b), b.id);
    }
    return {};
  },

  /** Every credit card statement in the Statements tab. */
  statements: function (d) {
    const book = open(d.year);
    const lists = readLists(book);
    return readStatements(book).map(function (s) {
      delete s.row;
      delete s.rows;
      s.card = canonical(s.card, lists, 'cards');
      return s;
    });
  },

  /** d: {year, item}. Saves a statement. One for the same card and bill date is replaced. */
  saveStatement: function (d, by) {
    const book = open(d.year);
    const lists = readLists(book);
    const s = cleanStatement(d.item, lists);
    const old = readStatements(book).filter(function (x) { return x.id === s.id || (key(canonical(x.card, lists, 'cards')) === key(s.card) && x.made === s.made); });
    const sheet = extra(book, STATEMENTS);
    const line = function (what, day, n, a) { return [plain(s.card), plain(s.made), plain(s.due), what, plain(day), plain(n), a, plain(s.from), plain(s.to), plain(s.id)]; };
    const rows = Object.keys(BILL_LINES).filter(function (k) { return s[k] !== null; }).map(function (k) { return line(BILL_LINES[k], '', '', s[k]); })
      .concat(s.lines.map(function (l) { return line(LINES[l.kind], l.day, l.n, l.a); }));
    // The new one is written before the old one goes, so a problem half way never loses both.
    const at = sheet.getLastRow() + 1;
    if (at + rows.length - 1 > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length + 100);
    sheet.getRange(at, 1, rows.length, rows[0].length).setValues(rows);
    old.reverse().forEach(function (x) { sheet.deleteRows(x.row, x.rows); });
    note(book, by, 'Statement', billed(s), old.length ? billed(old[0]) : '', s.id);
    return {};
  },

  /** d: {year, id}. Takes a statement out of the tab. No entry is changed. */
  dropStatement: function (d, by) {
    const book = open(d.year);
    const s = readStatements(book).find(function (x) { return x.id === d.id; });
    if (s) {
      book.getSheetByName(STATEMENTS).deleteRows(s.row, s.rows);
      note(book, by, 'Statement removed', '', billed(s), s.id);
    }
    return {};
  },

  /** What was deleted in the last 30 days, and the newest changes first. */
  activity: function (d) {
    const book = open(d.year);
    const sheet = extra(book, HISTORY);
    const last = sheet.getLastRow();
    const from = Math.max(2, last - 299);
    const rows = last < 2 ? [] : sheet.getRange(from, 1, last - from + 1, 6).getValues();
    return {
      trash: readTrash(book).map(function (t) { return { at: t.at, by: t.by, until: t.at + KEEP_DAYS * DAY_MS, entry: t.entry }; }).reverse(),
      history: rows.map(function (r) { return { at: Number(new Date(r[0])), by: str(r[1]), action: str(r[2]), now: str(r[3]), before: str(r[4]), id: str(r[5]) }; }).reverse(),
    };
  },

  /** d: {cards:[{name,type}], tags:[name], aliases:[[old, name]], what}. Replaces the Lists tab. */
  saveLists: function (d, by) {
    const lists = cleanLists(d);
    years().forEach(function (year) {
      const book = open(year);
      const before = JSON.stringify(readLists(book));
      writeLists(book.getSheetByName(LISTS), lists);
      const now = readLists(book);
      if (JSON.stringify(now) === before) return;
      fixDashboard(book.getSheetByName('Dashboard'), now);
      MONTHS.forEach(function (name, i) {
        colour(tab(book, 'ex', i + 1), now);
        summarize(tab(book, 'ex', i + 1), 'ex', now);
        summarize(tab(book, 'inc', i + 1), 'inc', now);
      });
    });
    const all = years();
    if (all.length && str(d.what)) note(open(all[all.length - 1]), by, 'Lists', str(d.what).slice(0, 200), '', '');
    return { cards: lists.cards.length, tags: lists.tags.length };
  },

  /** d: {year, month, amount}. Applies to that month and the ones after it, until another is set. 0 means no budget. */
  setBudget: function (d, by) {
    if (!Number.isInteger(d.month) || d.month < 1 || d.month > 12) fail('bad_date');
    if (typeof d.amount !== 'number' || !isFinite(d.amount) || d.amount < 0 || d.amount > 1e10) fail('bad_amount');
    const book = open(d.year);
    const words = function () { const b = budgetFor(book, d.month); return 'Budget for ' + MONTHS[d.month - 1] + ': ' + (b ? rupees(b) : 'none'); };
    const before = words();
    book.getSheetByName(LISTS).getRange(1 + d.month, BUDGET_COL).setValue(Math.round(d.amount * 100) / 100);
    note(book, by, 'Budget', words(), before, '');
    return { budgets: readBudgets(book) };
  },

  /**
   * d: {year, device, ops:[{seq, action, data}]}. A backup from the installed app, oldest change first.
   * seq only goes up on a device, and the last one handled is remembered. So a backup that is sent again,
   * because its answer was lost, changes nothing twice. One refused change does not stop the others.
   * Returns [{seq, error}] for the changes it got to. error is empty for one that is saved.
   */
  batch: function (d, by) {
    if (!/^[A-Za-z0-9_-]{16,40}$/.test(d.device) || !Array.isArray(d.ops) || !d.ops.length || d.ops.length > 200) fail('bad_request');
    if (d.ops.some(function (o, i) { return !o || !Number.isInteger(o.seq) || o.seq < 1 || (i && o.seq <= d.ops[i - 1].seq) || IN_BATCH.indexOf(o.action) < 0; })) fail('bad_request');
    const book = open(d.year);
    const props = PropertiesService.getScriptProperties();
    const mark = JSON.parse(props.getProperty('BACKUP_' + d.device) || '{"seq":0,"refused":[]}');
    // Only the refusals this request could ask about again are kept.
    mark.refused = mark.refused.filter(function (x) { return x[0] >= d.ops[0].seq; });
    const results = [];
    const begin = Date.now();
    let i = 0;
    let fresh = 0; // changes handled now, and not in an earlier request
    const done = function (ops, errors) {
      SpreadsheetApp.flush(); // in the sheet first, and only then marked as handled
      ops.forEach(function (o, n) {
        results.push({ seq: o.seq, error: errors[n] });
        if (errors[n]) mark.refused.push([o.seq, errors[n]]);
        mark.seq = o.seq;
      });
      props.setProperty('BACKUP_' + d.device, JSON.stringify(mark));
      fresh += ops.length;
      i += ops.length;
    };
    while (i < d.ops.length) {
      const o = d.ops[i];
      if (o.seq <= mark.seq) {
        const no = mark.refused.find(function (x) { return x[0] === o.seq; });
        results.push({ seq: o.seq, error: no ? no[1] : '' });
        i++;
        continue;
      }
      if (fresh && Date.now() - begin > BATCH_MS) break;
      // New entries in a row are written together, which is much faster than one by one.
      let end = i;
      while (end < d.ops.length && d.ops[end].action === 'add' && !d.ops[end].data.collect) end++;
      try {
        if (end - i > 1) {
          const adds = d.ops.slice(i, end);
          done(adds, addMany(book, d.year, adds.map(function (a) { return a.data.entry; }), by));
        } else {
          let error = '';
          try {
            ACTIONS[o.action](Object.assign({}, o.data, { year: d.year }), by);
          } catch (err) {
            if (!err.code) throw err;
            error = err.code;
          }
          done([o], [error]);
        }
      } catch (err) {
        console.error(err && err.stack || err);
        // Google itself failed. The website sends it again, and if it then fails as the first one, it is refused so the rest can go on.
        if (fresh) break;
        done([o], ['server_error']);
      }
    }
    return results;
  },
};

/** Adds entries to their month tabs, each tab in one go. Returns an error code for each, or empty text. One that is already there is left alone. */
function addMany(book, year, entries, by) {
  const lists = readLists(book);
  const known = {};
  ['ex', 'inc'].filter(function (kind) { return entries.some(function (e) { return e && e.k === kind; }); }).forEach(function (kind) {
    MONTHS.forEach(function (name, i) {
      const sheet = tab(book, kind, i + 1);
      const rows = sheet.getLastRow() - FIRST + 1;
      if (rows > 0) sheet.getRange(FIRST, ID_COL, rows, 1).getValues().forEach(function (r) { if (r[0] !== '') known[kind + r[0]] = true; });
    });
  });
  const tabs = {};
  const added = [];
  const errors = entries.map(function (raw) {
    try {
      const e = clean(raw, year, lists);
      if (known[e.k + e.id]) return '';
      known[e.k + e.id] = true;
      (tabs[e.k + e.m] = tabs[e.k + e.m] || []).push(e);
      added.push(e);
      return '';
    } catch (err) {
      if (!err.code) throw err;
      return err.code;
    }
  });
  Object.keys(tabs).forEach(function (k) { appendMany(tab(book, tabs[k][0].k, tabs[k][0].m), tabs[k], lists); });
  if (added.length) putRows(extra(book, HISTORY), added.map(function (e) { return [new Date(), plain(by), 'Added', plain(describe(e)), '', plain(e.id)]; }));
  return errors;
}

/* ---------- history and trash ---------- */

const HEADS = {};
HEADS[HISTORY] = ['When', 'Who', 'Action', 'Now', 'Before', 'ID'];
HEADS[TRASH] = ['Deleted', 'Deleted by', 'Kind', 'Month', 'Name', 'Day', 'Amount', 'Card', 'Emotion', 'Tag', 'Payment type', 'Notes', 'ID'];
HEADS[COLLECT] = ['Who', 'Amount', 'For', 'Spent on', 'Paid with', 'Collect in', 'Received on', 'Expense ID', 'Income ID', 'Moved back', 'ID'];
HEADS[UPCOMING] = ['Name', 'Amount', 'Kind', 'First payment', 'Every how many months', 'Number of payments', 'ID', 'Paid with', 'Tag', 'Loan amount', 'Interest % a month', 'GST %', 'Processing fee', 'Instalments', 'Interest'];
HEADS[STATEMENTS] = ['Card', 'Bill date', 'Due date', 'What', 'Day', 'Name', 'Amount', 'From', 'To', 'ID'];

/** The History, Trash, Collect, Upcoming or Statements tab, made the first time it is needed. */
function extra(book, name) {
  let sheet = book.getSheetByName(name);
  if (!sheet) {
    sheet = book.insertSheet(name);
    sheet.getRange(1, 1, 1, HEADS[name].length).setValues([HEADS[name]]).setFontWeight('bold');
    if (name === HISTORY || name === TRASH) sheet.getRange(2, 1, sheet.getMaxRows() - 1, 1).setNumberFormat('d mmm yyyy, h:mm am/pm');
  }
  return sheet;
}

function putRow(sheet, cells) {
  putRows(sheet, [cells]);
}

function putRows(sheet, rows) {
  const row = sheet.getLastRow() + 1;
  const over = row + rows.length - 1 - sheet.getMaxRows();
  if (over > 0) sheet.insertRowsAfter(sheet.getMaxRows(), over + 199);
  sheet.getRange(row, 1, rows.length, rows[0].length).setValues(rows);
}

function note(book, by, action, now, before, id) {
  putRow(extra(book, HISTORY), [new Date(), plain(by), action, plain(now), plain(before), plain(id)]);
}

/** The entry exactly as its row has it. */
function entryAt(at) {
  const r = at.sheet.getRange(at.row, 1, 1, ID_COL).getValues()[0];
  const e = { id: str(r[ID_COL - 1]), k: at.kind, m: at.m, n: str(r[0]), d: Number(r[1]) || 0, a: typeof r[2] === 'number' ? r[2] : 0 };
  if (at.kind === 'inc') { e.tag = str(r[3]); e.note = str(r[4]); return e; }
  e.card = str(r[3]);
  e.emo = str(r[4]);
  e.tag = str(r[5]);
  e.type = str(r[TYPE_COL - 1]);
  return e;
}

function describe(e) {
  return [e.n || 'No name', e.d + ' ' + MONTHS[e.m - 1], rupees(e.a), e.k === 'inc' ? 'Income' : e.type, e.card !== e.type ? e.card : '', e.emo, e.tag, e.note].filter(Boolean).join(', ');
}

function readTrash(book) {
  const sheet = book.getSheetByName(TRASH);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const since = Date.now() - KEEP_DAYS * DAY_MS;
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADS[TRASH].length).getValues().map(function (r, i) {
    const e = { id: str(r[12]), k: r[2] === 'Income' ? 'inc' : 'ex', m: Number(r[3]), n: str(r[4]), d: Number(r[5]) || 0, a: Number(r[6]) || 0, tag: str(r[9]) };
    if (e.k === 'inc') e.note = str(r[11]);
    else { e.card = str(r[7]); e.emo = str(r[8]); e.type = str(r[10]); }
    return { row: i + 2, at: Number(new Date(r[0])), by: str(r[1]), entry: e };
  }).filter(function (t) { return t.entry.id && t.entry.m >= 1 && t.entry.m <= 12 && t.at > since; });
}

/** After 30 days the entry goes for good, and its details are taken out of the History tab too. */
function emptyTrash() {
  const since = Date.now() - KEEP_DAYS * DAY_MS;
  years().forEach(function (year) {
    let book;
    try { book = open(year); } catch (err) { return; }
    const trash = book.getSheetByName(TRASH);
    if (!trash || trash.getLastRow() < 2) return;
    const gone = {};
    const rows = trash.getRange(2, 1, trash.getLastRow() - 1, HEADS[TRASH].length).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (!str(rows[i][0]) || Number(new Date(rows[i][0])) > since) continue;
      const id = str(rows[i][12]);
      // Deleted, restored and deleted again: the history stays while a newer copy is still waiting or in use.
      if (!rows.some(function (r) { return str(r[12]) === id && Number(new Date(r[0])) > since; }) && !find(book, 'ex', id) && !find(book, 'inc', id)) gone[id] = true;
      trash.deleteRow(i + 2);
    }
    const ids = Object.keys(gone);
    if (!ids.length) return;
    readCollect(book).reverse().forEach(function (c) { if (gone[c.ex] && !c.got) book.getSheetByName(COLLECT).deleteRow(c.row); });
    const history = extra(book, HISTORY);
    if (history.getLastRow() > 1) {
      const range = history.getRange(2, 4, history.getLastRow() - 1, 3);
      range.setValues(range.getValues().map(function (r) { return gone[str(r[2])] ? ['', '', plain(str(r[2]))] : r.map(function (v) { return plain(str(v)); }); }));
    }
    ids.forEach(function (id) { note(book, '30-day cleanup', 'Deleted for good', '', '', id); });
  });
}

/* ---------- money to collect ---------- */

function isDay(v) {
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
}

function readCollect(book) {
  const sheet = book.getSheetByName(COLLECT);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADS[COLLECT].length).getValues().map(function (r, i) {
    return {
      row: i + 2, tag: str(r[0]), a: Number(r[1]) || 0, n: str(r[2]), on: str(r[3]), paid: str(r[4]), due: str(r[5]),
      got: str(r[6]), ex: str(r[7]), inc: str(r[8]), turn: Number(r[9]) || 0, id: str(r[10]),
    };
  }).filter(function (c) { return c.id; });
}

/** What is owed for an expense, checked before anything is written. A list has one line for each person. */
function cleanOwed(book, collect, lists, entry) {
  if (!collect || entry.k !== 'ex') return [];
  if (!Array.isArray(collect)) return [cleanCollect(book, collect, lists, entry.id, true)];
  const ids = collect.map(function (c) { return c && c.id; });
  if (!ids.length || ids.length > 20 || ids.some(function (id, i) { return !id || ids.indexOf(id) !== i; })) fail('bad_request');
  return collect.map(function (c) { return cleanCollect(book, c, lists, entry.id); });
}

/** A list, or null, also takes off the people who are no longer in it. Money that was received stays. */
function saveOwed(book, collect, owed, ex, by) {
  owed.forEach(function (c) { saveCollect(book, c, by); });
  if (collect !== null && !Array.isArray(collect)) return;
  // From the last row up, because deleting a row moves the ones below it.
  readCollect(book).reverse().forEach(function (c) {
    if (c.ex === ex && !c.got && !owed.some(function (o) { return o.id === c.id; })) removeCollect(book, c, by);
  });
}

/** The tag is the person who owes the money. ex is the ID of the expense it is for, or empty. With only, the expense has one line, whatever its ID. */
function cleanCollect(book, c, lists, ex, only) {
  const all = readCollect(book);
  const old = all.find(function (x) { return x.id === c.id; }) || (only && all.find(function (x) { return x.ex === ex; }));
  if (old && old.got) fail('changed');
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(c.id) || (ex && !/^[A-Za-z0-9_-]{8,64}$/.test(ex))) fail('bad_request');
  if (!isDay(c.on) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(c.due)) fail('bad_date');
  if (typeof c.a !== 'number' || !isFinite(c.a) || c.a <= 0 || c.a > 1e10) fail('bad_amount');
  return {
    row: old ? old.row : 0, id: old ? old.id : c.id, turn: old ? old.turn : 0, ex: ex, got: '', inc: '',
    n: text(c.n, 200), paid: str(c.paid) ? text(c.paid, 130) : '', on: c.on, due: c.due, a: Math.round(c.a * 100) / 100,
    tag: lists.tags.concat(old ? canonical(old.tag, lists, 'tags') : []).find(function (t) { return key(t) === key(c.tag); }) || fail('bad_tag'),
  };
}

function writeCollect(sheet, row, c) {
  const cells = [plain(c.tag), c.a, plain(c.n), plain(c.on), plain(c.paid), plain(c.due), plain(c.got), plain(c.ex), plain(c.inc), c.turn, plain(c.id)];
  if (row) sheet.getRange(row, 1, 1, cells.length).setValues([cells]);
  else putRow(sheet, cells);
}

function saveCollect(book, c, by) {
  const sheet = extra(book, COLLECT);
  const old = c.row ? readCollect(book).find(function (x) { return x.row === c.row; }) : null;
  const before = old ? owes(old) : '';
  if (before === owes(c)) return;
  writeCollect(sheet, c.row, c);
  note(book, by, 'To collect', owes(c), before, c.id);
}

function removeCollect(book, c, by) {
  book.getSheetByName(COLLECT).deleteRow(c.row);
  note(book, by, 'Off the collect list', '', owes(c), c.id);
}

/** 2027-01 becomes January 2027 */
function monthName(v) {
  return MONTHS[Number(v.slice(5, 7)) - 1] + ' ' + v.slice(0, 4);
}

function owes(c) {
  return [c.tag, rupees(c.a), c.n, 'spent on ' + c.on, c.paid, c.got ? 'received on ' + c.got : 'collect in ' + monthName(c.due)].filter(Boolean).join(', ');
}

/** One email a month, from 8 in the morning on the 1st, with the money to ask for by now. */
function remind() {
  try {
    const now = Utilities.formatDate(new Date(), ZONE, 'yyyy-MM-dd-HH');
    const month = now.slice(0, 7);
    const props = PropertiesService.getScriptProperties();
    if (!years().length || now.slice(8) < '01-08' || props.getProperty('REMINDED') === month) return;
    const due = ACTIONS.collect({ year: years()[0] }).filter(function (c) { return !c.got && c.due <= month; });
    if (due.length) {
      const total = rupees(due.reduce(function (t, c) { return t + c.a; }, 0));
      MailApp.sendEmail({
        to: props.getProperty('ALERT_EMAIL') || Session.getEffectiveUser().getEmail(),
        name: 'Financial Tracker',
        subject: 'Collect ' + total + ' this month',
        body: 'Money to collect in ' + monthName(month) + ':\n\n' + due.map(function (c) { return c.tag + ': ' + rupees(c.a) + ' for ' + c.n + ', spent on ' + c.on; }).join('\n')
          + '\n\nTotal: ' + total + '\n\nWhen someone pays you, tick them on the Collect page.\n\nFinancial Tracker',
      });
    }
    props.setProperty('REMINDED', month);
  } catch (err) {
    console.error(err && err.stack || err);
  }
}

/* ---------- payments that come back ---------- */

function readBills(book) {
  const sheet = book.getSheetByName(UPCOMING);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADS[UPCOMING].length).getValues().map(function (r, i) {
    return { row: i + 2, n: str(r[0]), a: Number(r[1]) || 0, kind: BILL_KINDS.indexOf(str(r[2])) < 0 ? 'Other' : str(r[2]), start: str(r[3]), every: Math.max(1, Math.round(Number(r[4])) || 1), times: Math.max(0, Math.round(Number(r[5])) || 0), id: str(r[6]), card: !!str(r[7]), via: key(r[7]) === 'credit card' ? '' : str(r[7]), tag: str(r[8]), cost: readCost(r, Math.round(Number(r[5])) || 0) };
  }).filter(function (b) { return b.id && isDay(b.start); });
}

/** What an EMI costs, or undefined. One that no longer fits its number of payments is left out. */
function readCost(r, times) {
  const list = function (v) { return str(v).split(',').filter(function (x) { return x.trim(); }).map(Number); };
  const c = { loan: Number(r[9]) || 0, rate: Number(r[10]) || 0, gst: Number(r[11]) || 0, fee: Number(r[12]) || 0, pays: list(r[13]), interest: list(r[14]) };
  const good = function (l) { return l.length === times && l.every(function (x) { return isFinite(x) && x >= 0; }); };
  return times && c.loan > 0 && good(c.pays) && good(c.interest) ? c : undefined;
}

/** pays is each instalment, and interest the part of it that is interest. */
function cleanCost(c, times) {
  const part = function (v, max, by) { if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > max) fail('bad_amount'); return Math.round(v * by) / by; };
  const list = function (l) { if (!Array.isArray(l) || !times || l.length !== times) fail('bad_request'); return l.map(function (x) { return part(x, 1e10, 100); }); };
  return { loan: part(c.loan, 1e10, 100), rate: part(c.rate, 100, 1e4), gst: part(c.gst, 100, 1e4), fee: part(c.fee, 1e10, 100), pays: list(c.pays), interest: list(c.interest) };
}

/** start is the day of the first payment, every how many months lie between two, and times how many there are, or 0 for no end. card is true for one paid with a credit card, and via is that card's name if it is known. tag is what it is for, and has nothing to do with the tags of the Lists tab. */
function cleanBill(b) {
  if (!b || !/^[A-Za-z0-9_-]{8,40}$/.test(b.id) || BILL_KINDS.indexOf(b.kind) < 0) fail('bad_request');
  if (!isDay(b.start)) fail('bad_date');
  if (typeof b.a !== 'number' || !isFinite(b.a) || b.a <= 0 || b.a > 1e10) fail('bad_amount');
  if (!Number.isInteger(b.every) || b.every < 1 || b.every > 120 || !Number.isInteger(b.times) || b.times < 0 || b.times > 600) fail('bad_request');
  return { id: b.id, kind: b.kind, n: text(b.n, 200), a: Math.round(b.a * 100) / 100, start: b.start, every: b.every, times: b.times, card: b.card === true, via: b.card === true && str(b.via) ? text(b.via, 60) : '', tag: str(b.tag) ? text(b.tag, 40) : '', cost: b.cost ? cleanCost(b.cost, b.times) : undefined };
}

function repeats(b) {
  return [b.n, rupees(b.a), b.kind !== b.n ? b.kind : '', b.every === 1 ? 'every month' : 'every ' + b.every + ' months', 'from ' + b.start, b.times ? b.times + (b.times === 1 ? ' payment' : ' payments') : '', b.card ? 'with ' + (b.via || 'a credit card') : '', b.tag ? 'tag ' + b.tag : '', b.cost ? 'loan of ' + rupees(b.cost.loan) + ' at ' + b.cost.rate + '% a month' : ''].filter(Boolean).join(', ');
}

/* ---------- credit card statements ---------- */

/** One statement is a block of rows with the same ID. row is where it starts and rows how many it has. */
function readStatements(book) {
  const sheet = book.getSheetByName(STATEMENTS);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const out = [];
  const named = function (names, label) { return Object.keys(names).find(function (k) { return names[k] === label; }); };
  sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADS[STATEMENTS].length).getValues().forEach(function (r, i) {
    const id = str(r[9]);
    let s = out[out.length - 1];
    if (!id) return;
    if (!s || s.id !== id || s.row + s.rows !== i + 2) {
      s = { row: i + 2, rows: 0, id: id, card: str(r[0]), made: str(r[1]), due: str(r[2]), from: str(r[7]), to: str(r[8]), total: null, minimum: null, before: null, lines: [] };
      out.push(s);
    }
    s.rows++;
    const a = Number(r[6]) || 0;
    const about = named(BILL_LINES, str(r[3]));
    const kind = named(LINES, str(r[3]));
    if (about) s[about] = a;
    else if (kind) s.lines.push({ day: str(r[4]), n: str(r[5]), a: a, kind: kind });
  });
  return out.filter(function (s) { return s.total !== null && isDay(s.made) && isDay(s.due) && isDay(s.from) && isDay(s.to); });
}

function cleanStatement(s, lists) {
  if (!s || !/^[A-Za-z0-9_-]{8,40}$/.test(s.id) || !Array.isArray(s.lines) || s.lines.length > 1000) fail('bad_request');
  const money = function (v) { return typeof v === 'number' && isFinite(v) && Math.abs(v) <= 1e10 ? Math.round(v * 100) / 100 : fail('bad_amount'); };
  const day = function (v) { return isDay(v) ? v : fail('bad_date'); };
  return {
    id: s.id, made: day(s.made), due: day(s.due), from: day(s.from), to: day(s.to),
    card: (lists.cards.find(function (c) { return key(c.name) === key(s.card); }) || fail('bad_card')).name,
    total: money(s.total), minimum: s.minimum === null ? null : money(s.minimum), before: s.before === null ? null : money(s.before),
    lines: s.lines.map(function (l) {
      if (!Object.prototype.hasOwnProperty.call(LINES, l.kind)) fail('bad_request');
      return { day: day(l.day), n: text(l.n, 200), a: money(l.a), kind: l.kind };
    }),
  };
}

function billed(s) {
  return [s.card, 'bill of ' + s.made, 'total due ' + rupees(s.total), 'pay by ' + s.due, s.lines.length + (s.lines.length === 1 ? ' line' : ' lines')].join(', ');
}

/* ---------- budget ---------- */

/** Twelve values, one per month: an amount, 0 for "no budget", or null when it follows the month before. */
function readBudgets(book) {
  return book.getSheetByName(LISTS).getRange(2, BUDGET_COL, 12, 1).getValues().map(function (r) {
    return typeof r[0] === 'number' ? r[0] : null;
  });
}

function budgetFor(book, month) {
  const all = readBudgets(book);
  for (let i = month - 1; i >= 0; i--) if (all[i] !== null) return all[i];
  return 0;
}

/** Sends one email when this month's spending reaches the budget. A new budget amount can alert again. */
function checkBudget() {
  try {
    const now = Utilities.formatDate(new Date(), ZONE, 'yyyy-M').split('-').map(Number);
    if (years().indexOf(now[0]) < 0) return;
    const book = open(now[0]);
    const budget = budgetFor(book, now[1]);
    if (!budget) return;
    const props = PropertiesService.getScriptProperties();
    const mark = 'ALERT_' + now[0] + '_' + now[1];
    if (Number(props.getProperty(mark)) === budget) return;
    const spent = grid(tab(book, 'ex', now[1])).reduce(function (t, r) { return t + (typeof r[2] === 'number' ? r[2] : 0); }, 0);
    if (spent < budget) return;
    const month = MONTHS[now[1] - 1] + ' ' + now[0];
    MailApp.sendEmail({
      to: props.getProperty('ALERT_EMAIL') || Session.getEffectiveUser().getEmail(),
      name: 'Financial Tracker',
      subject: 'You have reached your budget for ' + month,
      body: 'You have reached your budget for ' + month + '.\n\nBudget: ' + rupees(budget) + '\nSpent so far: ' + rupees(spent)
        + (spent > budget ? '\nOver by: ' + rupees(spent - budget) : '') + '\n\nFinancial Tracker',
    });
    props.setProperty(mark, String(budget));
  } catch (err) {
    console.error(err && err.stack || err); // a mail problem must never stop an entry from being saved
  }
}

/** 1234567.5 becomes ₹12,34,567.50 */
function rupees(n) {
  const parts = (Math.round(n * 100) / 100).toFixed(2).split('.');
  const whole = parts[0].replace(/(\d)(?=(\d\d)+\d$)/g, '$1,');
  return '₹' + whole + (parts[1] === '00' ? '' : '.' + parts[1]);
}

/* ---------- every hour ---------- */

/** Runs every hour (see setup). Empties old trash, catches spending and tags typed straight into the sheet, and reminds you what to collect. */
function hourly() {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    emptyTrash();
    checkBudget();
    remind();
    catchTags();
  } finally {
    lock.releaseLock();
  }
}

/* ---------- sheets ---------- */

/** The year this sheet is for, in a list that is empty until the website has linked it. */
function years() {
  const year = Number(PropertiesService.getScriptProperties().getProperty('YEAR'));
  return year ? [year] : [];
}

function open(year) {
  if (!Number.isInteger(year) || years()[0] !== year) fail('bad_year');
  return here();
}

/** The Google Sheet this script is inside. A script made on its own, at script.google.com, has none. */
function here() {
  return SpreadsheetApp.getActiveSpreadsheet() || fail('no_sheet');
}

/** Makes this sheet the one for that year. Safe to repeat, so a link that was cut short can be saved again. */
function connect(year, lists, budget) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) fail('bad_year');
  const book = here();
  build(book, lists);
  prepare(book, lists);
  PropertiesService.getScriptProperties().setProperty('YEAR', String(year));
  // A new year starts with last December's budget, which the website sends.
  if (typeof budget === 'number' && budget > 0 && budget <= 1e10 && readBudgets(book).every(function (b) { return b === null; })) {
    book.getSheetByName(LISTS).getRange(2, BUDGET_COL).setValue(budget);
  }
}

/* ---------- how the sheet looks ---------- */

const MONEY = '"₹"#,##0.00;[Red]"-₹"#,##0.00;"-"';
const BLUE = '#1f4e78';
const GREEN = '#2e7d32';
const LINE = '#bfbfbf';
const READY_ROWS = 90; // rows with borders on a new month tab. Later rows copy the one above.
// The whole row of an expense takes the colour of its emotion.
const ROW_COLOURS = { Positive: '#c6efce', Negative: '#ffc7ce', Neutral: '#ffffff' };
// Part of a card's name, then the background and text colour of its cell. Cards that are not here take the next one of MORE_COLOURS.
const CARD_COLOURS = [
  ['hdfc', '#bfe1f6', '#0a53a8'], ['amazon', '#ffc8aa', '#753800'], ['icici', '#b10202', '#ffcfc9'], ['indusind', '#3d3d3d', '#e8eaed'],
  ['yes ', '#0a53a8', '#bfe1f6'], ['onecard', '#e8eaed', '#3d3d3d'],
  ['cash', '#11734b', '#d4edbc'], ['upi', '#ffe5a0', '#473821'], ['account', '#c6dbe1', '#215a6c'], ['sbi', '#5a3286', '#e6cff2'],
];
const MORE_COLOURS = [['#e6cff2', '#5a3286'], ['#215a6c', '#c6dbe1'], ['#753800', '#ffc8aa'], ['#473821', '#ffe5a0']];
// The By Source list of a new income tab. Any other source is added when it is first used.
const SOURCES = ['Salary', 'Mom', 'Dad', 'Friend', 'Freelance', 'Gift', 'Refund', 'Bank', 'Other'];
// The list of totals beside the entries of each kind of month tab: its title, where it is, and the column that has the tags.
const SUMMARIES = {
  ex: { title: 'By Tag', row: 10, col: 8, tag: 6, start: [] },
  inc: { title: 'By Source', row: 6, col: 7, tag: 4, start: SOURCES },
};

/** Colours every row of an expense tab by its emotion, and the card cell by its card. Rules you made yourself stay. */
function colour(sheet, lists) {
  const mine = /^=(\$E4="(Positive|Negative|Neutral)"|OR\(LOWER\(TRIM\(\$D4\)\)=)/i;
  const rows = sheet.getMaxRows() - FIRST + 1;
  const rule = function (formula, range, back, front) {
    const r = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula).setBackground(back).setRanges([range]);
    return (front ? r.setFontColor(front) : r).build();
  };
  const kept = sheet.getConditionalFormatRules().filter(function (r) {
    const c = r.getBooleanCondition();
    return !c || !mine.test(String(c.getCriteriaValues()[0]));
  });
  let next = 0;
  const cards = lists.cards.filter(function (c) { return key(c.name) !== 'other'; }).map(function (c) {
    const names = spellings(c.name, c.name, lists);
    const own = CARD_COLOURS.find(function (x) { return key(c.name).indexOf(x[0]) >= 0; });
    const pair = own ? own.slice(1) : MORE_COLOURS[next++ % MORE_COLOURS.length];
    const formula = '=OR(' + names.map(function (n) { return 'LOWER(TRIM($D4))=' + quoted(n); }).join(',') + ')';
    return rule(formula, sheet.getRange(FIRST, 4, rows, 1), pair[0], pair[1]);
  });
  const feelings = EMOTIONS.map(function (e) { return rule('=$E4="' + e + '"', sheet.getRange(FIRST, 1, rows, TYPE_COL), ROW_COLOURS[e]); });
  // The first rule that fits wins, so the card's own colour comes before the row's.
  sheet.setConditionalFormatRules(cards.concat(feelings, kept));
}

/** The By Source list of an income tab, or the By Tag list of an expense tab. Every tag in use has a line, and "Other" holds what is left, so the list always adds up to the month's total. */
function summarize(sheet, kind, lists) {
  const at = SUMMARIES[kind], first = at.row + 1;
  const rows = Math.max(sheet.getLastRow() - at.row, 1);
  const there = sheet.getRange(at.row, at.col, rows + 1, 2).getValues();
  // Something of your own in that place stays, and the tab gets no list.
  if (kind === 'ex' && str(there[0][0]) !== at.title && there.some(function (r) { return str(r[0]) || str(r[1]); })) return;
  const old = [];
  there.slice(1).every(function (r) { return str(r[0]) && old.push(str(r[0])); });
  const seen = { other: true };
  const labels = [];
  const add = function (name) {
    const main = key(canonical(name, lists, 'tags'));
    if (!name || seen[main]) return;
    seen[main] = true;
    labels.push(name);
  };
  (old.length ? old : at.start).forEach(add);
  const entries = grid(sheet).filter(isEntry);
  entries.forEach(function (r) { add(canonical(str(r[at.tag - 1]), lists, 'tags')); });
  if (!old.length && !labels.length && !entries.length) return; // a month with nothing in it yet
  labels.push('Other');
  const last = at.row + labels.length;
  if (last > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 50);
  if (old.length > labels.length) sheet.getRange(last + 1, at.col, old.length - labels.length, 2).clearContent();
  sheet.getRange(at.row, at.col).setValue(at.title).setFontFamily('Calibri').setFontWeight('bold').setFontColor(BLUE);
  if (!old.length) {
    border(sheet.getRange(first, at.col, labels.length, 2)).setFontSize(11);
    sheet.getRange(first, at.col, labels.length, 1).setFontFamily('Cambria').setFontWeight('bold');
    sheet.getRange(first, at.col + 1, labels.length, 1).setFontFamily('Calibri').setNumberFormat(MONEY).setHorizontalAlignment('right');
  } else if (labels.length > old.length) {
    sheet.getRange(first, at.col, 1, 2).copyTo(sheet.getRange(first + old.length, at.col, labels.length - old.length, 2), { formatOnly: true });
  }
  sheet.getRange(first, at.col, labels.length, 1).setValues(labels.map(function (n) { return [plain(n)]; }));
  const letter = function (col) { return String.fromCharCode(64 + col); };
  const tags = letter(at.tag), sums = letter(at.col + 1);
  sheet.getRange(first, at.col + 1, labels.length, 1).setFormulas(labels.map(function (n) {
    if (n !== 'Other') return ['=SUMPRODUCT(--ISNUMBER(MATCH(LOWER(TRIM(' + tags + '$4:' + tags + ')),{' + spellings(n, canonical(n, lists, 'tags'), lists).map(quoted).join(',') + '},0)),C$4:C)'];
    return ['=SUM(C$4:C)' + (last > first ? '-SUM(' + sums + first + ':' + sums + (last - 1) + ')' : '')];
  }));
  if (kind === 'inc') sheet.getRange(4, 8).setFormula('=SUM(C$4:C)');
}

/** Whether a tag has its own line in that list. */
function listed(sheet, kind, lists, tag) {
  const at = SUMMARIES[kind];
  return column(sheet, at.col).slice(at.row - 1).some(function (n) { return key(canonical(n, lists, 'tags')) === key(tag); });
}

/** Gives a line to every tag that was typed straight into the sheet. */
function catchTags() {
  try {
    years().forEach(function (year) {
      const book = open(year), lists = readLists(book);
      MONTHS.forEach(function (name, i) {
        ['ex', 'inc'].forEach(function (kind) {
          const sheet = tab(book, kind, i + 1), used = {};
          grid(sheet).filter(isEntry).forEach(function (r) { used[canonical(str(r[SUMMARIES[kind].tag - 1]), lists, 'tags') || 'Other'] = true; });
          if (Object.keys(used).some(function (t) { return !listed(sheet, kind, lists, t); })) summarize(sheet, kind, lists);
        });
      });
    });
  } catch (err) {
    console.error(err && err.stack || err);
  }
}

/** Every way a card or tag is written in the sheet, in small letters. */
function spellings(label, main, lists) {
  const set = {};
  [label, main].concat(lists.aliases.filter(function (a) { return key(a[1]) === key(main); }).map(function (a) { return a[0]; }))
    .forEach(function (n) { set[key(n)] = true; });
  return Object.keys(set);
}

function quoted(n) {
  return '"' + n.replace(/"/g, '""') + '"';
}

function border(range) {
  return range.setBorder(true, true, true, true, true, true, LINE, SpreadsheetApp.BorderStyle.SOLID);
}

/** A coloured heading with white letters. */
function heading(range, back) {
  return border(range).setFontFamily('Calibri').setFontSize(12).setFontWeight('bold').setFontColor('#ffffff').setBackground(back).setHorizontalAlignment('center').setVerticalAlignment('middle');
}

/** A large title across several columns. */
function banner(range, ink, size) {
  return range.merge().setFontFamily('Calibri').setFontSize(size).setFontWeight('bold').setFontColor(ink).setHorizontalAlignment('center').setVerticalAlignment('middle');
}

/** The look both kinds of month tab share: title, entry rows and widths. */
function dress(sheet, columns, ink, widths) {
  banner(sheet.getRange(1, 1, 1, columns), ink, 16);
  sheet.setRowHeight(1, 37);
  sheet.setRowHeight(3, 29);
  const rows = sheet.getRange(FIRST, 1, READY_ROWS, columns === 6 ? TYPE_COL : columns);
  border(rows).setFontFamily('Calibri').setFontSize(11).setHorizontalAlignment('left').setVerticalAlignment('middle');
  sheet.getRange(FIRST, 3, sheet.getMaxRows() - FIRST + 1, 1).setNumberFormat(MONEY).setHorizontalAlignment('right');
  widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
  sheet.setFrozenRows(3);
}

/** Gives a blank sheet its tabs. A sheet that holds something else is left alone and refused. */
function build(book, lists) {
  const names = MONTHS.concat(MONTHS.map(function (m) { return 'Income_' + m; }));
  const ours = names.concat('Dashboard', LISTS, HISTORY, TRASH, COLLECT, UPCOMING, STATEMENTS);
  const missing = names.filter(function (n) { return !book.getSheetByName(n); });
  const spare = book.getSheets().filter(function (s) { return ours.indexOf(s.getName()) < 0; });
  if (missing.length && spare.some(function (s) { return s.getLastRow() > 0; })) fail('bad_layout');
  const make = function (name, title, fill) {
    let sheet = book.getSheetByName(name);
    if (!sheet) sheet = book.insertSheet(name, name === 'Dashboard' ? 0 : book.getSheets().length);
    // Already in use, unless it is one of ours that was cut short: those have the title but not yet row 3.
    if (sheet.getLastRow() > 0 && (str(sheet.getRange(1, 1).getValue()) !== title || str(sheet.getRange(3, 1).getValue()))) return;
    sheet.getRange(1, 1).setValue(title).setFontWeight('bold').setFontSize(14);
    fill(sheet);
  };
  const head = function (sheet, row, cells, back) { heading(sheet.getRange(row, 1, 1, cells.length).setValues([cells]), back); };
  const label = function (range, back) { return border(range).setFontFamily('Calibri').setFontSize(11).setFontWeight('bold').setFontColor(BLUE).setBackground(back); };
  const sums = function (range, back) { return border(range).setFontFamily('Cambria').setFontSize(11).setFontWeight('bold').setBackground(back).setHorizontalAlignment('right').setNumberFormat(MONEY); };

  MONTHS.forEach(function (name) {
    make(name, name + ' — Expenses', function (s) {
      dress(s, 6, BLUE, [173, 75, 103, 145, 131, 117, 130, 145, 131]);
      s.getRange(3, 8).setValue('Summary');
      banner(s.getRange(3, 8, 1, 2), BLUE, 16);
      label(s.getRange(4, 8, 3, 1).setValues([['Monthly Income'], ['Total Spent'], ['Balance']]), '#dce6f1');
      sums(s.getRange(4, 9, 3, 1), '#dce6f1');
      s.getRange(4, 9).setBackground('#e8f5e9').setFontColor('#008000');
      s.getRange(8, 8).setValue("Income auto-pulls from 'Income_" + name + "'");
      s.getRange(8, 8, 1, 2).merge().setFontFamily('Cambria').setFontSize(9).setFontStyle('italic').setFontColor('#808080');
      head(s, 3, ['Name', 'Day', 'Amount', 'Which Card?', 'Type of Emotion', 'Tag', 'Payment type'], BLUE);
      s.getRange(3, 6, 1, 2).setBackground('#6a1b9a');
    });
  });
  if (!missing.length) return;

  make('Dashboard', 'Annual Budget & Emotion Dashboard', function (s) {
    const cards = lists ? lists.cards.map(function (c) { return c.name; }) : [];
    const tags = lists ? lists.tags : [];
    const labels = function (list) { return list.filter(function (n) { return key(n) !== 'other'; }).concat('Other').map(function (n) { return [plain(n)]; }); };
    banner(s.getRange(1, 1, 1, 8), BLUE, 18).setFontFamily('Cambria');
    s.setRowHeight(1, 42);
    head(s, 4, ['Month', 'Income', 'Spent', 'Balance'], BLUE);
    border(s.getRange(5, 1, 12, 4)).setFontFamily('Cambria').setFontSize(11);
    s.getRange(5, 1, 12, 1).setFontWeight('bold');
    s.getRange(5, 2, 12, 3).setFontColor('#008000');
    s.getRange(5, 1, 12, 1).setValues(MONTHS.map(function (m) { return [m]; }));
    MONTHS.forEach(function (m, i) { ['I4', 'I5', 'I6'].forEach(function (c, j) { s.getRange(5 + i, 2 + j).setFormula('=' + m + '!' + c); }); });
    heading(s.getRange(17, 1, 1, 4), BLUE).setFontFamily('Cambria').setFontSize(11);
    s.getRange(17, 1).setValue('TOTAL');
    ['B', 'C', 'D'].forEach(function (c, j) { s.getRange(17, 2 + j).setFormula('=SUM(' + c + '5:' + c + '16)'); });
    s.getRange(5, 2, 13, 3).setNumberFormat(MONEY);
    let row = 19;
    // fixDashboard fills in the totals beside these labels.
    const section = function (title, heads, rows, moneyCol) {
      s.getRange(row, 1).setValue(title).setFontFamily('Calibri').setFontWeight('bold').setFontColor(BLUE);
      head(s, row + 1, heads, BLUE);
      border(s.getRange(row + 2, 1, rows.length, heads.length)).setFontFamily('Calibri').setFontSize(11);
      s.getRange(row + 2, 1, rows.length, 1).setValues(rows);
      if (moneyCol) s.getRange(row + 2, moneyCol, rows.length, 1).setNumberFormat(MONEY);
      row += rows.length + 3;
    };
    if (s.getMaxRows() < cards.length + 2 * tags.length + 60) s.insertRowsAfter(s.getMaxRows(), cards.length + 2 * tags.length + 60);
    section('Total Spend by Card (All Months)', ['Card', 'Total'], labels(cards), 2);
    section('Total Income by Source (All Months)', ['Source', 'Total'], labels(tags), 2);
    section('Spend by Tag / Person (All Months)', ['Tag', 'Count', 'Total Amount'], labels(tags), 3);
    section('Total Emotion Breakdown (All Months)', ['Emotion', 'Count'], EMOTIONS.map(function (e) { return [e]; }));
    s.setColumnWidth(1, 240);
    [2, 3, 4].forEach(function (c) { s.setColumnWidth(c, 140); });
    s.getRange(3, 1).setValue('Monthly Summary').setFontFamily('Calibri').setFontWeight('bold').setFontColor(BLUE);
  });
  MONTHS.forEach(function (name) {
    make('Income_' + name, name + ' — Income', function (s) {
      dress(s, 5, GREEN, [159, 75, 103, 131, 215, 66, 131, 117]);
      s.getRange(3, 7).setValue('Income Summary');
      banner(s.getRange(3, 7, 1, 2), GREEN, 16);
      label(s.getRange(4, 7).setValue('Total Income'), '#e8f5e9');
      sums(s.getRange(4, 8), '#e8f5e9');
      s.getRange(6, 7).setFontFamily('Calibri').setFontWeight('bold').setFontColor(BLUE);
      border(s.getRange(7, 7, SOURCES.length, 2)).setFontSize(11);
      s.getRange(7, 7, SOURCES.length, 1).setFontFamily('Cambria').setFontWeight('bold');
      s.getRange(7, 8, SOURCES.length, 1).setFontFamily('Calibri').setNumberFormat(MONEY);
      head(s, 3, ['Source', 'Day', 'Amount', 'From Whom', 'Notes'], GREEN);
    });
  });
  // The empty tab a new Google Sheet comes with.
  spare.forEach(function (s) { book.deleteSheet(s); });
}

function tab(book, kind, month) {
  const name = (kind === 'inc' ? 'Income_' : '') + MONTHS[month - 1];
  const sheet = book.getSheetByName(name);
  if (!sheet) throw new Error('Missing tab: ' + name);
  return sheet;
}

/** All entry rows as a grid from column A to Z. */
function grid(sheet) {
  const rows = sheet.getLastRow() - FIRST + 1;
  return rows > 0 ? sheet.getRange(FIRST, 1, rows, ID_COL).getValues() : [];
}

function isEntry(row) {
  return str(row[0]) !== '' || typeof row[2] === 'number';
}

/** Reads a month tab. Rows typed straight into the sheet get an ID and a payment type here. */
function readTab(sheet, kind, lists) {
  const values = grid(sheet);
  const seen = {};
  const out = [];
  let idsChanged = false;
  let typesChanged = false;
  values.forEach(function (row) {
    const id = str(row[ID_COL - 1]);
    if (!isEntry(row)) {
      if (id) { row[ID_COL - 1] = ''; idsChanged = true; }
      return;
    }
    if (!id || seen[id]) { row[ID_COL - 1] = Utilities.getUuid(); idsChanged = true; }
    seen[row[ID_COL - 1]] = true;
    const entry = { id: row[ID_COL - 1], k: kind, n: str(row[0]), d: Number(row[1]) || 0, a: typeof row[2] === 'number' ? row[2] : 0 };
    if (kind === 'ex') {
      entry.card = canonical(str(row[3]), lists, 'cards');
      entry.emo = EMOTIONS.find(function (x) { return key(x) === key(row[4]); }) || 'Neutral';
      entry.tag = canonical(str(row[5]), lists, 'tags');
      entry.type = str(row[TYPE_COL - 1]);
      if (!entry.type) {
        const card = lists.cards.find(function (c) { return key(c.name) === key(entry.card); });
        if (card && card.type) { entry.type = row[TYPE_COL - 1] = card.type; typesChanged = true; }
      }
    } else {
      entry.tag = canonical(str(row[3]), lists, 'tags');
      entry.note = str(row[4]);
    }
    out.push(entry);
  });
  if (idsChanged) sheet.getRange(FIRST, ID_COL, values.length, 1).setValues(values.map(function (r) { return [plain(r[ID_COL - 1])]; }));
  if (typesChanged) sheet.getRange(FIRST, TYPE_COL, values.length, 1).setValues(values.map(function (r) { return [r[TYPE_COL - 1]]; }));
  return out;
}

function find(book, kind, id) {
  if (!id) return null;
  for (let m = 1; m <= 12; m++) {
    const sheet = tab(book, kind, m);
    const rows = sheet.getLastRow() - FIRST + 1;
    if (rows < 1) continue;
    const ids = sheet.getRange(FIRST, ID_COL, rows, 1).getValues();
    for (let i = 0; i < rows; i++) if (String(ids[i][0]) === id) return { sheet: sheet, kind: kind, m: m, row: FIRST + i };
  }
  return null;
}

/** Stops an edit or delete when the row is no longer the one the website showed. */
function same(at, was) {
  if (!at || !was) fail('changed');
  const row = at.sheet.getRange(at.row, 1, 1, 3).getValues()[0];
  const amount = typeof row[2] === 'number' ? row[2] : 0;
  if (at.m !== was.m || str(row[0]) !== was.n || (Number(row[1]) || 0) !== was.d || Math.abs(amount - was.a) > 0.001) fail('changed');
  return at;
}

function append(sheet, entry, lists) {
  appendMany(sheet, [entry], lists);
}

/** All of one kind, for the same month. */
function appendMany(sheet, entries, lists) {
  const kind = entries[0].k;
  const values = grid(sheet);
  let last = values.length;
  while (last > 0 && values[last - 1].slice(0, 6 - (kind === 'inc' ? 1 : 0)).every(function (c) { return str(c) === ''; })) last--;
  const row = FIRST + last;
  const over = row + entries.length - 1 - sheet.getMaxRows();
  if (over > 0) sheet.insertRowsAfter(sheet.getMaxRows(), over + 49);
  if (row > FIRST) {
    const width = kind === 'ex' ? TYPE_COL : 5;
    sheet.getRange(row - 1, 1, 1, width).copyTo(sheet.getRange(row, 1, entries.length, width), { formatOnly: true });
  }
  write(sheet, row, entries, lists);
  if (over > 0 && kind === 'ex') colour(sheet, lists);
}

function write(sheet, row, entries, lists) {
  const kind = entries[0].k;
  const cells = entries.map(function (e) {
    return kind === 'ex'
      ? [plain(e.n), e.d, e.a, plain(e.card), e.emo, plain(e.tag), e.type]
      : [plain(e.n), e.d, e.a, plain(e.tag), plain(e.note)];
  });
  // Plain values only. A dropdown left in the row could refuse a card or tag it does not list.
  sheet.getRange(row, 1, cells.length, cells[0].length).clearDataValidations().setValues(cells);
  sheet.getRange(row, ID_COL, cells.length, 1).setValues(entries.map(function (e) { return [plain(e.id)]; }));
  // A tag that has no line in the summary yet gets one.
  if (entries.some(function (e) { return !listed(sheet, kind, lists, e.tag); })) summarize(sheet, kind, lists);
}

/** Closes the gap in the entry columns only, so the summary beside them stays put. */
function removeRow(at) {
  at.sheet.getRange(at.row, 1, 1, at.kind === 'ex' ? TYPE_COL : 5).deleteCells(SpreadsheetApp.Dimension.ROWS);
  at.sheet.getRange(at.row, ID_COL, 1, 1).deleteCells(SpreadsheetApp.Dimension.ROWS);
}

/* ---------- values ---------- */

function str(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function key(v) {
  return str(v).toLowerCase();
}

/** The leading apostrophe makes Sheets keep text as text, never as a formula, number or date. */
function plain(v) {
  return v === '' ? '' : "'" + v;
}

function text(v, max) {
  const s = str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ');
  if (!s || s.length > max) fail('bad_text');
  return s;
}

/** keep: the card and tag the entry already has, allowed even if removed from the lists. */
function clean(e, year, lists, keep) {
  keep = keep || {};
  if (!e || (e.k !== 'ex' && e.k !== 'inc')) fail('bad_request');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(e.id)) fail('bad_request');
  if (!Number.isInteger(e.m) || e.m < 1 || e.m > 12) fail('bad_date');
  if (!Number.isInteger(e.d) || e.d < 1 || e.d > new Date(Number(year), e.m, 0).getDate()) fail('bad_date');
  if (typeof e.a !== 'number' || !isFinite(e.a) || e.a < 0 || e.a > 1e10) fail('bad_amount');
  const out = { k: e.k, id: e.id, m: e.m, d: e.d, a: Math.round(e.a * 100) / 100, n: text(e.n, 200) };
  out.tag = lists.tags.concat(keep.tag || []).find(function (t) { return key(t) === key(e.tag); }) || fail('bad_tag');
  if (e.k === 'inc') {
    out.note = str(e.note) ? text(e.note, 500) : '';
    return out;
  }
  out.card = lists.cards.map(function (c) { return c.name; }).concat(keep.card || []).find(function (c) { return key(c) === key(e.card); }) || fail('bad_card');
  if (TYPES.indexOf(e.type) < 0) fail('bad_type');
  if (EMOTIONS.indexOf(e.emo) < 0) fail('bad_emotion');
  out.type = e.type;
  out.emo = e.emo;
  return out;
}

/* ---------- Lists tab: A card, B payment type, D tag, F also written as, G means, I month, J budget ---------- */

function column(sheet, col) {
  const rows = sheet.getLastRow() - 1;
  if (rows < 1) return [];
  const out = sheet.getRange(2, col, rows, 1).getValues().map(function (r) { return str(r[0]); });
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

function readLists(book) {
  const sheet = book.getSheetByName(LISTS);
  if (!sheet) throw new Error('Run setup first: the Lists tab is missing');
  const types = column(sheet, 2);
  const means = column(sheet, 7);
  const lists = {
    cards: column(sheet, 1).map(function (n, i) { return { name: n, type: types[i] || '' }; }).filter(function (c) { return c.name; }),
    tags: column(sheet, 4).filter(Boolean),
    aliases: column(sheet, 6).map(function (n, i) { return [n, means[i] || '']; }).filter(function (a) { return a[0] && a[1]; }),
  };
  return lists;
}

/** The name the website shows for a card or tag, whatever spelling the sheet has. */
function canonical(name, lists, kind) {
  const names = { cards: lists.cards.map(function (c) { return c.name; }), tags: lists.tags };
  const among = function (list, n) { return list.find(function (x) { return key(x) === key(n); }); };
  const own = among(names[kind], name);
  if (own) return own;
  const alias = lists.aliases.find(function (a) {
    return key(a[0]) === key(name) && (among(names[kind], a[1]) || !among(names[kind === 'cards' ? 'tags' : 'cards'], a[1]));
  });
  if (alias) return alias[1];
  return kind === 'tags' ? name.charAt(0).toUpperCase() + name.slice(1) : name; // "bike" and "Bike" stay one tag
}

function cleanLists(d) {
  const unique = function (list) {
    const seen = {};
    list.forEach(function (n) { if (seen[key(n)]) fail('duplicate'); seen[key(n)] = true; });
    return list;
  };
  if (!Array.isArray(d.cards) || !Array.isArray(d.tags) || !Array.isArray(d.aliases)) fail('bad_request');
  if ((!d.cards.length && !d.tags.length) || d.cards.length > 300 || d.tags.length > 300 || d.aliases.length > 1000) fail('bad_request');
  const cards = d.cards.map(function (c) {
    if (c.type !== '' && TYPES.indexOf(c.type) < 0) fail('bad_type');
    return { name: text(c.name, 60), type: c.type };
  });
  unique(cards.map(function (c) { return c.name; }));
  return {
    cards: cards,
    tags: unique(d.tags.map(function (t) { return text(t, 60); })),
    aliases: d.aliases.map(function (a) { return [text(a[0], 60), text(a[1], 60)]; }),
  };
}

function writeLists(sheet, lists) {
  const put = function (col, rows) {
    const old = sheet.getLastRow() - 1;
    if (rows.length + 1 > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length);
    if (old > 0) sheet.getRange(2, col, old, rows[0] ? rows[0].length : 2).clearContent();
    if (rows.length) sheet.getRange(2, col, rows.length, rows[0].length).setValues(rows.map(function (r) { return r.map(plain); }));
  };
  put(1, lists.cards.map(function (c) { return [c.name, c.type]; }));
  put(4, lists.tags.map(function (t) { return [t]; }));
  put(6, lists.aliases);
}

/* ---------- run once from the editor ---------- */

/**
 * Run this once: it makes the API_SECRET, asks Google for permission and turns on the hourly check.
 * The script itself is linked on the website, under Settings > Years. Safe to run again.
 */
function setup() {
  const props = PropertiesService.getScriptProperties();
  const all = years();
  if (!SpreadsheetApp.getActiveSpreadsheet()) throw new Error('This script is not inside a Google Sheet. Open your sheet, choose Extensions > Apps Script, and paste the code there.');
  if (!props.getProperty('API_SECRET')) {
    props.setProperty('API_SECRET', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  }
  all.forEach(function (year) { prepare(open(year)); });
  let running = false;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'nightly') ScriptApp.deleteTrigger(t); // from an earlier version
    if (t.getHandlerFunction() === 'hourly') running = true;
  });
  if (!running) ScriptApp.newTrigger('hourly').timeBased().everyHours(1).create();
  console.log('Ready. ' + (all.length ? 'Year: ' + all[0] : 'Publish the script, then link it on the website') + '. The API_SECRET is in Project Settings > Script properties.');
}

/** Adds the Lists tab, the Payment type column and hidden IDs, colours every row, and corrects the totals so no row or label is left out. */
function prepare(book, given) {
  // Check everything before changing anything.
  MONTHS.forEach(function (name, i) {
    if (key(tab(book, 'ex', i + 1).getRange(3, 1).getValue()) !== 'name') fail('bad_layout');
    if (key(tab(book, 'inc', i + 1).getRange(3, 1).getValue()) !== 'source') fail('bad_layout');
  });

  let sheet = book.getSheetByName(LISTS);
  if (!sheet) {
    sheet = book.insertSheet(LISTS);
    sheet.getRange(1, 1, 1, 7).setValues([['Card', 'Payment type', '', 'Tag', '', 'Also written as', 'Means']]).setFontWeight('bold');
  }
  sheet.getRange(1, 9, 1, 2).setValues([['Month', 'Budget']]).setFontWeight('bold');
  sheet.getRange(2, 9, 12, 1).setValues(MONTHS.map(function (m) { return [plain(m)]; }));
  if (given) writeLists(sheet, given);
  const lists = readLists(book);

  MONTHS.forEach(function (name, i) {
    const ex = tab(book, 'ex', i + 1);
    const inc = tab(book, 'inc', i + 1);
    [ex, inc].forEach(function (s) {
      if (s.getMaxColumns() < ID_COL) s.insertColumnsAfter(s.getMaxColumns(), ID_COL - s.getMaxColumns());
      s.getRange(3, ID_COL).setValue('ID');
      s.hideColumns(ID_COL);
    });
    ex.getRange(3, 6).copyTo(ex.getRange(3, TYPE_COL), { formatOnly: true });
    ex.getRange(3, TYPE_COL).setValue('Payment type');
    ex.setColumnWidth(TYPE_COL, 130);

    ex.getRange(4, 9).setFormula('=SUM(Income_' + name + '!C4:C)');
    ex.getRange(5, 9).setFormula('=SUM(C4:C)');
    ex.getRange(6, 9).setFormula('=I4-I5');
    colour(ex, lists);
    summarize(ex, 'ex', lists);
    summarize(inc, 'inc', lists);

    readTab(ex, 'ex', lists);
    readTab(inc, 'inc', lists);
  });
  fixDashboard(book.getSheetByName('Dashboard'), lists);
  extra(book, HISTORY);
  extra(book, TRASH);
}

/** Rebuilds the breakdowns. "Other" now also holds every label that has no line of its own. */
function fixDashboard(sheet, lists) {
  if (!sheet) return;
  const labels = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues().map(function (r) { return str(r[0]); });
  const each = function (prefix, make) { return MONTHS.map(function (m) { return make(prefix + m + '!'); }).join('+'); };
  const names = function (label, kind) {
    return '{' + spellings(label, canonical(label, lists, kind), lists).map(quoted).join(',') + '}';
  };
  const match = function (t, col, label, kind) { return 'ISNUMBER(MATCH(LOWER(TRIM(' + t + col + '4:' + col + ')),' + names(label, kind) + ',0))'; };

  const section = function (header, kind, prefix, col, amountCol, countCol) {
    const start = labels.indexOf(header);
    if (start < 0) return;
    let end = start + 1;
    while (end < labels.length && labels[end]) end++;
    for (let i = start + 1; i < end; i++) {
      const row = i + 1;
      const other = key(labels[i]) === 'other';
      const rest = function (c) {
        const letter = String.fromCharCode(64 + c);
        return '-SUM(' + letter + (start + 2) + ':' + letter + (row - 1) + (row < end ? ',' + letter + (row + 1) + ':' + letter + end : '') + ')';
      };
      sheet.getRange(row, amountCol).setFormula('=' + (other
        ? each(prefix, function (t) { return 'SUM(' + t + 'C4:C)'; }) + rest(amountCol)
        : each(prefix, function (t) { return 'SUMPRODUCT(--' + match(t, col, labels[i], kind) + ',' + t + 'C4:C)'; })));
      if (countCol) {
        sheet.getRange(row, countCol).setFormula('=' + (other
          ? each(prefix, function (t) { return 'COUNTA(' + t + 'A4:A)'; }) + rest(countCol)
          : each(prefix, function (t) { return 'SUMPRODUCT(--' + match(t, col, labels[i], kind) + ')'; })));
      }
    }
  };
  section('Card', 'cards', '', 'D', 2);
  section('Source', 'tags', 'Income_', 'D', 2);
  section('Tag', 'tags', '', 'F', 3, 2);

  const emotions = labels.indexOf('Emotion');
  if (emotions >= 0) {
    for (let i = emotions + 1; i < labels.length && labels[i]; i++) {
      sheet.getRange(i + 1, 2).setFormula('=' + each('', function (t) { return 'COUNTIF(' + t + 'E4:E,A' + (i + 1) + ')'; }));
    }
  }
}
