/**
 * UTCI lead log: Apps Script back end.
 * Paste this into the lead Sheet: Extensions > Apps Script. Then follow README.md.
 *
 * Needs two tabs in the Sheet:
 *   Leads  columns A-O: Date | Brand | Source | Promo | Name | Phone | Type | Product | Qty | Salesperson | Status | Next step | Order value | Contacted date | Notes
 *   Lists  row 1 header, then A = salesperson, B = their email, C = promo codes
 *
 * Script properties (Project settings > Script properties):
 *   TEAM_CODE            required, the code people type once on their phone
 *   DISCORD_WEBHOOK_URL  optional
 *   MANAGER_EMAIL        optional, copied on every lead and used if a salesperson has no email
 *   SHEET_ID             optional, only if the script is NOT opened from inside the Sheet
 */
var LEADS_TAB = 'Leads', LISTS_TAB = 'Lists';
var SOURCES = ['Facebook', 'Instagram', 'TikTok', 'Viber or Messenger', 'Agent', 'Walk-in', 'Phone call', 'Poster QR', 'E-commerce', 'Event'];
var BRANDS = ['UTCI', 'DELI', 'INDESTRO', 'John-Benzen'];
var TYPES = ['Dealer', 'Contractor', 'Retail', 'Other'];

function doGet() { return out({ ok: true, message: 'UTCI lead log is running. Use the form.' }); }

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, code: 400, error: 'Bad request.' }); }
  var props = PropertiesService.getScriptProperties();
  var team = props.getProperty('TEAM_CODE');
  if (!team || String(body.pin || '') !== team) {
    Utilities.sleep(1000); // slows down guessing
    return out({ ok: false, code: 401, error: 'Wrong team code' });
  }
  try {
    if (body.action === 'config') return out(config_());
    if (body.action === 'lead') return out(lead_(body, props));
    return out({ ok: false, code: 400, error: 'Unknown action.' });
  } catch (err) {
    console.error(err && err.message);
    return out({ ok: false, code: 500, error: 'Could not reach the sheet. Nothing was logged. Try again, or tell Marketing.' });
  }
}

function out(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
function digits_(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
function clip_(s, n) { return String(s == null ? '' : s).trim().slice(0, n); }

function readLists_() {
  var sh = ss_().getSheetByName(LISTS_TAB);
  if (!sh) throw new Error('No tab named ' + LISTS_TAB);
  var n = sh.getLastRow() - 1, people = [], promos = [];
  if (n < 1) return { people: people, promos: promos };
  sh.getRange(2, 1, n, 3).getValues().forEach(function (r) {
    var name = String(r[0]).trim(), email = String(r[1]).trim(), promo = String(r[2]).trim();
    if (name) people.push({ name: name, email: email });
    if (promo && promos.indexOf(promo) < 0) promos.push(promo);
  });
  return { people: people, promos: promos };
}

function config_() {
  var l = readLists_();
  return { ok: true, code: 200, salespeople: l.people.map(function (p) { return p.name; }), promos: l.promos, sheetUrl: ss_().getUrl() };
}

function lead_(b, props) {
  var d = {
    source: clip_(b.source, 40), brand: clip_(b.brand, 40), type: clip_(b.type, 40), name: clip_(b.name, 120),
    phone: clip_(b.phone, 40), product: clip_(b.product, 200), promo: clip_(b.promo, 80),
    salesperson: clip_(b.salesperson, 80), notes: clip_(b.notes, 1000),
    qty: digits_(b.qty) ? Math.min(parseInt(digits_(b.qty), 10), 1000000) : ''
  };
  if (b.website) return { ok: true, code: 200 }; // honeypot: only bots fill this
  var miss = [];
  if (SOURCES.indexOf(d.source) < 0) miss.push('source');
  if (BRANDS.indexOf(d.brand) < 0) miss.push('brand');
  if (TYPES.indexOf(d.type) < 0) miss.push('customer type');
  if (!d.name) miss.push('name');
  if (digits_(d.phone).length < 7) miss.push('mobile number');
  if (!d.salesperson) miss.push('salesperson');
  if (miss.length) return { ok: false, code: 400, error: 'Still needed: ' + miss.join(', ') + '.' };

  var lists = readLists_(), person = null;
  lists.people.forEach(function (p) { if (p.name === d.salesperson) person = p; });
  if (!person) return { ok: false, code: 400, error: 'That salesperson is not on the Lists tab.' };
  if (d.promo && lists.promos.indexOf(d.promo) < 0) return { ok: false, code: 400, error: 'That promo code is not on the Lists tab.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(15000); // two people saving at once will not overwrite each other
  var stamp = Utilities.formatDate(new Date(), 'Asia/Manila', 'yyyy-MM-dd HH:mm');
  try {
    var sh = ss_().getSheetByName(LEADS_TAB);
    if (!sh) throw new Error('No tab named ' + LEADS_TAB);
    if (!b.force) {
      var last = sh.getLastRow();
      if (last > 1) {
        var key = digits_(d.phone).slice(-10), rows = sh.getRange(2, 1, last - 1, 11).getDisplayValues();
        for (var i = 0; i < rows.length; i++) {
          if (digits_(rows[i][5]).slice(-10) === key) return { ok: false, code: 409, duplicate: { name: rows[i][4], date: rows[i][0], status: rows[i][10] } };
        }
      }
    }
    var row = sh.getLastRow() + 1, range = sh.getRange(row, 1, 1, 15);
    range.setNumberFormat('@'); // plain text: keeps 09xx numbers intact and stops "=..." being run as a formula
    sh.getRange(row, 9).setNumberFormat('0');
    range.setValues([[stamp, d.brand, d.source, d.promo, d.name, d.phone, d.type, d.product, d.qty, d.salesperson, 'New', '', '', '', d.notes]]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }

  var discord = notifyDiscord_(d, stamp, props), email = notifyEmail_(d, stamp, person, props);
  return { ok: true, code: 200, salesperson: d.salesperson, discord: discord, email: email };
}

function lines_(d, stamp) {
  return [['Customer', d.name + ' (' + d.type + ')'], ['Mobile', d.phone], ['Brand', d.brand], ['Source', d.source], ['Promo', d.promo || 'None'],
    ['Product', d.product ? d.product + (d.qty ? ' x ' + d.qty : '') : '-'], ['Assigned to', d.salesperson], ['Logged', stamp], ['Notes', d.notes || '-']];
}

function notifyDiscord_(d, stamp, props) {
  var url = props.getProperty('DISCORD_WEBHOOK_URL');
  if (!url) return 'skipped';
  try {
    var res = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({
        username: 'UTCI Leads', allowed_mentions: { parse: [] }, // customer text can never ping anyone
        embeds: [{ title: ('New lead: ' + d.name).slice(0, 250), color: 0xF7C61A,
          fields: lines_(d, stamp).map(function (l) { return { name: l[0], value: String(l[1]).slice(0, 1000) || '-', inline: l[0] !== 'Notes' }; }) }]
      })
    });
    return res.getResponseCode() < 300 ? 'sent' : 'failed';
  } catch (err) { console.error(err && err.message); return 'failed'; }
}

function notifyEmail_(d, stamp, person, props) {
  var manager = props.getProperty('MANAGER_EMAIL') || '';
  var to = person.email || manager;
  if (!to) return 'skipped';
  try {
    var opts = {
      to: to, subject: 'New lead: ' + d.name + ' (' + d.brand + (d.promo ? ', ' + d.promo : '') + ')',
      body: ['New lead assigned to ' + d.salesperson + '. Contact within 48 hours.', ''].concat(
        lines_(d, stamp).map(function (l) { return l[0] + ': ' + l[1]; }), ['', 'Update the status in the lead sheet: ' + ss_().getUrl()]).join('\n')
    };
    if (person.email && manager && manager !== person.email) opts.cc = manager;
    MailApp.sendEmail(opts);
    return 'sent';
  } catch (err) { console.error(err && err.message); return 'failed'; }
}
