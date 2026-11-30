'use strict';
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('zlib');
const imp = require('../engine/importer');
const companies = require('../engine/companies');

// A tiny .xlsx writer for tests: a zip with a workbook, shared strings and one sheet.
function makeXlsx(rows) {
  const strings = [], idx = s => { let i = strings.indexOf(s); if (i < 0) { i = strings.length; strings.push(s); } return i; };
  const col = n => String.fromCharCode(65 + n);
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const sheet = '<?xml version="1.0"?><worksheet><sheetData>' + rows.map((r, y) => `<row r="${y + 1}">` + r.map((v, x) => v === '' ? '' :
    typeof v === 'number' ? `<c r="${col(x)}${y + 1}"><v>${v.toExponential()}</v></c>` : `<c r="${col(x)}${y + 1}" t="s"><v>${idx(v)}</v></c>`).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const files = {
    'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Leads" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst>' + strings.map(s => `<si><t>${esc(s)}</t></si>`).join('') + '</sst>',
    'xl/worksheets/sheet1.xml': sheet
  };
  // sharedStrings must be built after the sheet (idx fills strings), so rebuild it now
  files['xl/sharedStrings.xml'] = '<sst>' + strings.map(s => `<si><t>${esc(s)}</t></si>`).join('') + '</sst>';
  const locals = [], centrals = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = zlib.deflateRawSync(Buffer.from(text)), nb = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(text.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(text.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, data); centrals.push(ch, nb); off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('phones: every common Pakistani writing, landlines told apart, junk dropped', () => {
  const one = s => imp.normalizePhone(s)[0];
  for (const s of ['0300-1234567', '03001234567', '+92 300 1234567', '0092 300 1234567', '923001234567', '300 1234567', '(0300) 123 4567'])
    assert.strictEqual(one(s).e164, '+923001234567', s);
  assert.strictEqual(one('0300-1234567').mobile, true);
  assert.strictEqual(one('051-2345678').mobile, false, 'Islamabad landline');
  assert.strictEqual(one('051-2345678').e164, '+92512345678');
  assert.strictEqual(imp.normalizePhone('0300 1234567 / 0321-7654321').length, 2, 'two numbers in one cell');
  assert.strictEqual(imp.normalizePhone('N/A').length, 0);
  assert.strictEqual(imp.normalizePhone('0000000000').length, 0);
  assert.strictEqual(imp.normalizePhone('+1 (415) 555-0134')[0].e164, '+14155550134');
  assert.strictEqual(imp.normalizePhone('+1 (415) 555-0134')[0].mobile, null, 'other countries: unknown, not guessed');
});

test('emails: typos fixed, junk and throwaway addresses caught', () => {
  const e = s => imp.normalizeEmails(s);
  assert.strictEqual(e('Ali@GMIAL.com')[0].email, 'ali@gmail.com');
  assert.strictEqual(e('info@alnoor.pk.')[0].email, 'info@alnoor.pk');
  assert.strictEqual(e('shop@site.con')[0].email, 'shop@site.com');
  assert.strictEqual(e('x@mailinator.com')[0].status, 'disposable');
  assert.strictEqual(e('noreply@shop.com')[0].status, 'invalid');
  assert.strictEqual(e('logo@2x.png')[0].status, 'invalid', 'image file names are not emails');
  assert.strictEqual(e('a@x.com; b@y.com').length, 2);
  assert.ok(e('info@clinic.pk')[0].role);
});

test('messy CSV: separators, missing names, duplicates, Urdu headers, emails in the wrong column', () => {
  const csv = [
    'Shop;Mobile No;E-mail;Web;شہر;Type;Rating;Reviews',
    'Al Noor Dental Clinic;0300-1234567;info@alnoordental.pk;;Kotli;Dentist;4.6;120',
    ';0321 7654321;contact@greenbites.pk;www.greenbites.pk;Lahore;Restaurant;;',
    'Al Noor Dental Clinic;+92 300 1234567;;;Kotli;Dentist;;',
    'Star Motors;051-2345678;;;Islamabad;Car workshop;;',
    'Rose Salon;N/A;rose.salon@gmial.com;;;Beauty salon;;',
    'Nobody Ltd;;;;;;;',
    '"Smith, Jones & Co";0333 1112223;"call us: sales@sj.co";;Karachi;Accountant;;'
  ].join('\r\n');
  const { headers, rows } = imp.readTable(Buffer.from(csv), 'leads.csv');
  assert.deepStrictEqual(headers.slice(0, 3), ['Shop', 'Mobile No', 'E-mail']);
  const { mapping } = imp.detectColumns(headers, rows);
  assert.strictEqual(mapping.name, 0);
  assert.deepStrictEqual(mapping.phone, [1]);
  assert.deepStrictEqual(mapping.email, [2]);
  assert.strictEqual(mapping.website, 3);
  assert.strictEqual(mapping.city, 4);
  assert.strictEqual(mapping.category, 5);
  const r = imp.importRows(headers, rows, mapping, {});
  assert.strictEqual(r.stats.noContact, 1, 'a row with no phone or email is skipped');
  assert.strictEqual(r.stats.mergedInFile, 1, 'the clinic listed twice is one contact');
  const by = n => r.added.find(c => c.name === n);
  assert.strictEqual(by('Al Noor Dental Clinic').whatsapp, '+923001234567');
  assert.match(by('Al Noor Dental Clinic').why.join(), /120 reviews/);
  assert.ok(by('Greenbites'), 'missing name filled from the website');
  assert.strictEqual(by('Star Motors').whatsapp, '', 'a landline is not a WhatsApp number');
  assert.strictEqual(by('Star Motors').phone, '+92512345678');
  assert.strictEqual(by('Rose Salon').email, 'rose.salon@gmail.com');
  assert.strictEqual(by('Rose Salon').group, 'care');
  assert.strictEqual(by('Smith, Jones & Co').email, 'sales@sj.co', 'quoted comma and email inside text');
  assert.ok(by('Al Noor Dental Clinic').score > by('Star Motors').score, 'WhatsApp and email score higher than a landline');
});

test('file without headers is still understood from the values', () => {
  const csv = 'Pak Bakers,03451112223,pakbakers@gmail.com,Rawalpindi\nCity Pharmacy,0312-4445556,,Kotli\n';
  const { headers, rows } = imp.readTable(Buffer.from(csv), 'x.csv');
  assert.strictEqual(headers[0], 'Column 1');
  assert.strictEqual(rows.length, 2, 'first row is data, not a header');
  const { mapping } = imp.detectColumns(headers, rows);
  assert.deepStrictEqual(mapping.phone, [1]);
  assert.deepStrictEqual(mapping.email, [2]);
  assert.strictEqual(mapping.name, 0);
  const r = imp.importRows(headers, rows, mapping);
  assert.strictEqual(r.added.length, 2);
  assert.strictEqual(r.added[1].whatsapp, '+923124445556');
});

test('Excel .xlsx with phones stored as long numbers', () => {
  const buf = makeXlsx([['Business Name', 'WhatsApp', 'Email', 'City'], ['Kotli Marble House', 923009998887, 'kmh@gmail.com', 'Kotli'], ['Mirpur Sweets', 923451230000, '', 'Mirpur']]);
  const { headers, rows } = imp.readTable(buf, 'scrape.xlsx');
  assert.deepStrictEqual(headers, ['Business Name', 'WhatsApp', 'Email', 'City']);
  assert.strictEqual(rows[0][1], '923009998887', 'scientific notation written out in full');
  const { mapping } = imp.detectColumns(headers, rows);
  assert.deepStrictEqual(mapping.whatsapp, [1]);
  const r = imp.importRows(headers, rows, mapping);
  assert.strictEqual(r.added[0].whatsapp, '+923009998887');
  assert.strictEqual(r.added[0].whatsappSure, true);
  assert.strictEqual(r.added[1].group, 'food');
});

test('JSON from a scraper', () => {
  const j = JSON.stringify({ results: [{ title: 'Hill View Hotel', phone: '0300 5556667', site: 'hillview.pk', category: 'Hotel' }, { title: 'Hill View Hotel', phone: '03005556667' }] });
  const { headers, rows } = imp.readTable(Buffer.from(j), 'out.json');
  const { mapping } = imp.detectColumns(headers, rows);
  const r = imp.importRows(headers, rows, mapping);
  assert.strictEqual(r.added.length, 1);
  assert.strictEqual(r.added[0].group, 'stay');
  assert.strictEqual(r.added[0].website, 'https://hillview.pk');
});

test('re-import updates, and the other company keeps its contacts (lead split)', () => {
  const csv = 'Name,Phone,Email\nA Clinic,03001234567,\nB Shop,03111111111,b@shop.pk\nC Cafe,03222222222,';
  const { headers, rows } = imp.readTable(Buffer.from(csv), 'a.csv');
  const { mapping } = imp.detectColumns(headers, rows);
  const first = imp.importRows(headers, rows.slice(0, 1), mapping);
  const others = new Set(['p+923222222222']);
  const second = imp.importRows(headers, rows, mapping, { existing: first.added, othersKeys: others });
  assert.strictEqual(second.stats.added, 1, 'only B Shop is new');
  assert.strictEqual(second.stats.updated, 1, 'A Clinic already exists');
  assert.strictEqual(second.stats.otherCompany, 1, 'C Cafe belongs to the other company and is left out');
});

test('messages: honest, signed, with opt-out, and a WhatsApp link only for mobiles', () => {
  const c = imp.buildContact(['Dr. Ahmed Khan', 'Al Noor Clinic', '0300-1234567', 'Kotli', 'Dentist', '4.7', '35'], { person: 0, name: 1, phone: [2], city: 3, category: 4, rating: 5, reviews: 6 });
  Object.assign(c, imp.score(c));
  const m = imp.message(c, companies.datix, 'whatsapp').body;
  assert.match(m, /^Assalam o Alaikum Ahmed!/);
  assert.match(m, /Al Noor Clinic in Kotli/);
  assert.match(m, /4\.7 star rating from 35 reviews/);
  assert.match(m, /appointment booking/);
  assert.match(m, /Datix AI \(datixai\.com\)/);
  assert.match(m, /reply "no"/);
  assert.ok(!new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']').test(m), 'no long dashes');
  assert.match(imp.waLink(c, companies.datix), /^https:\/\/wa\.me\/923001234567\?text=/);
  const e = imp.message(c, companies.xactgen, 'email');
  assert.match(e.body, /XactGen AI/);
  assert.match(e.body, /reply "stop"/);
  assert.match(e.body, /\+92 304 9111104/, 'signed with the XactGen WhatsApp');
  const land = imp.buildContact(['Star Motors', '051-2345678'], { name: 0, phone: [1] });
  assert.strictEqual(imp.waLink(land, companies.datix), '');
  assert.strictEqual(imp.firstName('Engr. M. Bilal'), '', 'initials are not used as a name');
});

test('thousands of rows import quickly with no model calls', () => {
  const lines = ['Business,Phone,Email,City'];
  for (let i = 0; i < 5000; i++) lines.push(`Shop ${i},0300${String(1000000 + i)},shop${i}@mail${i % 50}.pk,Kotli`);
  const t0 = Date.now();
  const { headers, rows } = imp.readTable(Buffer.from(lines.join('\n')), 'big.csv');
  const { mapping } = imp.detectColumns(headers, rows);
  const r = imp.importRows(headers, rows, mapping);
  assert.strictEqual(r.added.length, 5000);
  assert.ok(Date.now() - t0 < 5000, 'under 5 seconds, took ' + (Date.now() - t0) + ' ms');
});

test('job titles are never used as a first name, and the pitch reads naturally', () => {
  for (const t of ['Principal', 'Manager', 'Owner', 'Admin', 'N/A']) assert.strictEqual(imp.firstName(t), '', t);
  assert.strictEqual(imp.firstName('Sana Bibi'), 'Sana');
  const c = imp.buildContact(['Al Noor Dental Clinic', '0300-1234567', 'Kotli', 'Dentist'], { name: 0, phone: [1], city: 2, category: 3 });
  assert.match(imp.message(c, companies.xactgen, 'whatsapp').body, /We can build Al Noor Dental Clinic a website with online appointment booking/);
});
