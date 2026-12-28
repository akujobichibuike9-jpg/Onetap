// Statement of account as real files: PDF (pdfkit) and Word (docx), with the OneTap seal and a verify QR code.
// Fonts are bundled (assets/fonts, SIL Open Font License) so ₦ and the brand type render the same everywhere.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import * as D from 'docx';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.join(HERE, '..', 'assets', 'fonts');
const F = { semi: path.join(FONT_DIR, 'BricolageGrotesque_600SemiBold.ttf'), bold: path.join(FONT_DIR, 'BricolageGrotesque_700Bold.ttf'), xbold: path.join(FONT_DIR, 'BricolageGrotesque_800ExtraBold.ttf') };
const BOLT = 'M64 8L24 56H52Z M48 44H76L36 92Z';
const INK = '#1F3A93';

const money = (n) => (n == null ? '' : Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const day = (s) => new Date(`${String(s).slice(0, 10)}T12:00:00+01:00`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
const at = (d) => new Date(d).toLocaleString('en-NG', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Lagos' });
const lineText = (l) => `${l.description}${l.status === 'pending' ? ' · processing' : l.status === 'reversed' ? ' · reversed' : ''}`;
export const verifyUrl = (code) => `${(process.env.PUBLIC_URL || 'https://onetapng.com').replace(/\/$/, '')}/statement-verify?code=${encodeURIComponent(code)}`;
const NOTE = 'OneTap is a wallet and bill-payment service run by Chivera Technologies Ltd (RC 9306790). It is not a bank. This statement shows your OneTap wallet only. Amounts are in Nigerian naira; times are Lagos time.';

// ---------- images: seal, logo tile, QR ----------
export function stampSvg(date) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
  <defs>
    <path id="t" d="M 34.75 130.43 A 72 72 0 1 1 165.25 130.43"/>
    <path id="b" d="M 44.8 146.3 A 72 72 0 0 0 155.2 146.3"/>
    <filter id="ink" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="7" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.7 1.12" result="speck"/>
      <feComposite in="SourceGraphic" in2="speck" operator="in"/>
    </filter>
  </defs>
  <g transform="rotate(-9 100 100)" fill="none" stroke="${INK}" filter="url(#ink)" opacity="0.95">
    <circle cx="100" cy="100" r="96" stroke-width="5"/><circle cx="100" cy="100" r="88" stroke-width="2"/><circle cx="100" cy="100" r="52" stroke-width="2"/>
    <g fill="${INK}" stroke="none" font-family="Bricolage Grotesque" font-weight="800">
      <text font-size="14" letter-spacing="1.5"><textPath href="#t" startOffset="50%" text-anchor="middle">CHIVERA TECHNOLOGIES LTD</textPath></text>
      <text font-size="12" letter-spacing="2" dominant-baseline="hanging"><textPath href="#b" startOffset="50%" text-anchor="middle">RC 9306790</textPath></text>
      <circle cx="39.3" cy="138.7" r="2.6"/><circle cx="160.7" cy="138.7" r="2.6"/>
      <path d="${BOLT}" transform="translate(79 56) scale(0.42)"/>
      <text x="100" y="117" font-size="13" letter-spacing="1.2" text-anchor="middle">ONETAP</text>
      <text x="100" y="130" font-size="7.5" letter-spacing="1.4" text-anchor="middle">STATEMENT</text>
      ${date ? `<text x="100" y="142" font-size="8" letter-spacing="0.6" text-anchor="middle" font-weight="700">${String(date).replace(/[<&>]/g, '')}</text>` : ''}
    </g>
  </g>
</svg>`;
}
const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><rect width="100" height="100" rx="28" fill="#111"/><path d="${BOLT}" fill="#fff" transform="translate(14 14) scale(0.72)"/></svg>`;

let Resvg = null;
function png(svg, width) {
  if (!Resvg) ({ Resvg } = require('@resvg/resvg-js'));
  const r = new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { fontFiles: [F.semi, F.bold, F.xbold], loadSystemFonts: false, defaultFontFamily: 'Bricolage Grotesque' }, background: 'rgba(0,0,0,0)' });
  return r.render().asPng();
}
async function images(st) {
  return {
    stamp: png(stampSvg(at(st.issuedAt).split(',')[0]), 600),
    logo: png(logoSvg, 200),
    qr: await QRCode.toBuffer(verifyUrl(st.code), { type: 'png', margin: 0, width: 400, color: { dark: '#111111', light: '#ffffff' } }),
  };
}

// ---------- PDF ----------
export async function statementPdf(st) {
  const img = await images(st);
  const doc = new PDFDocument({ size: 'A4', margins: { top: 36, bottom: 48, left: 36, right: 36 }, bufferPages: true, info: { Title: `OneTap statement ${st.code}`, Author: 'Chivera Technologies Ltd', Subject: 'Statement of account' } });
  doc.registerFont('semi', F.semi); doc.registerFont('bold', F.bold); doc.registerFont('xbold', F.xbold);
  const chunks = []; doc.on('data', (c) => chunks.push(c));
  const done = new Promise((r) => doc.on('end', r));
  const L = 36, W = doc.page.width - 72, R = L + W, ink = '#111111', soft = '#5b5b5b';
  const h = st.holder || {};

  // Header
  doc.image(img.logo, L, 36, { width: 26 });
  doc.font('xbold').fontSize(21).fillColor(ink).text('onetap', L + 33, 37, { lineBreak: false });
  doc.font('semi').fontSize(7.5).fillColor(soft).text('by Chivera Technologies Ltd · RC 9306790 · onetapng.com', L, 68);
  doc.font('xbold').fontSize(17).fillColor(ink).text('Statement of account', L, 36, { width: W, align: 'right' });
  const codeW = doc.font('bold').fontSize(8).widthOfString(st.code), noW = doc.font('semi').fontSize(8).widthOfString('No. ');
  doc.font('semi').fontSize(8).fillColor(soft).text('No. ', R - codeW - noW, 58, { lineBreak: false });
  doc.font('bold').fontSize(8).fillColor(ink).text(st.code, R - codeW, 58, { lineBreak: false });
  doc.font('semi').fillColor(soft).text(`Issued ${at(st.issuedAt)}`, L, 69, { width: W, align: 'right' });
  doc.moveTo(L, 86).lineTo(R, 86).lineWidth(1.6).strokeColor(ink).stroke();

  // Holder
  const cells = [['Account holder', h.name], ['Wallet ID', h.walletId], ['Account number', h.accountNumber || '—'], ['Email', h.email], ['Phone', h.phone || '—'], ['Period', `${day(st.from)} – ${day(st.to)}`]];
  const colX = [L, L + W * 0.40, L + W * 0.70];
  cells.forEach(([k, v], i) => {
    const x = colX[i % 3], y = 100 + Math.floor(i / 3) * 30, w = (i % 3 === 0 ? W * 0.38 : W * 0.29);
    doc.font('bold').fontSize(6.3).fillColor(soft).text(k.toUpperCase(), x, y, { width: w, characterSpacing: 0.8 });
    doc.font('bold').fontSize(9.5).fillColor(ink).text(String(v ?? ''), x, y + 9, { width: w, lineBreak: false, ellipsis: true });
  });

  // Summary boxes
  const sy = 166, sh = 42, bw = W / 4;
  [['Opening balance', st.opening], ['Money in', st.moneyIn], ['Money out', st.moneyOut], ['Closing balance', st.closing]].forEach(([k, v], i) => {
    const x = L + i * bw;
    if (i === 3) doc.save().roundedRect(x, sy, bw, sh, 0).fill(ink).restore();
    doc.font('bold').fontSize(6.3).fillColor(i === 3 ? '#ffffff' : soft).text(k.toUpperCase(), x + 10, sy + 9, { width: bw - 20, characterSpacing: 0.8 });
    doc.font('xbold').fontSize(13).fillColor(i === 3 ? '#ffffff' : ink).text(`₦${money(v)}`, x + 10, sy + 20, { width: bw - 20, lineBreak: false });
    if (i) doc.moveTo(x, sy).lineTo(x, sy + sh).lineWidth(0.8).strokeColor(ink).stroke();
  });
  doc.rect(L, sy, W, sh).lineWidth(0.8).strokeColor(ink).stroke();

  // Table
  const cols = [{ t: 'Date', w: 84 }, { t: 'Description', w: 180 }, { t: 'Reference', w: 82 }, { t: 'Money in', w: 58, r: true }, { t: 'Money out', w: 58, r: true }, { t: 'Balance', w: W - 84 - 180 - 82 - 58 - 58, r: true }];
  const xs = cols.reduce((a, c, i) => (a.push(i ? a[i - 1] + cols[i - 1].w : L), a), []);
  const bottom = doc.page.height - 48;
  let y = 222;
  const head = () => {
    cols.forEach((c, i) => doc.font('xbold').fontSize(6.3).fillColor(ink).text(c.t.toUpperCase(), xs[i] + 4, y + 4, { width: c.w - 8, align: c.r ? 'right' : 'left', characterSpacing: 0.8 }));
    y += 15; doc.moveTo(L, y).lineTo(R, y).lineWidth(1).strokeColor(ink).stroke(); y += 1;
  };
  head();
  if (!st.lines.length) { doc.font('semi').fontSize(9).fillColor(soft).text('No transactions in this period.', L, y + 14, { width: W, align: 'center' }); y += 40; }
  st.lines.forEach((l, i) => {
    doc.font('bold').fontSize(8);
    const rh = Math.max(doc.heightOfString(lineText(l), { width: cols[1].w - 8 }), doc.font('semi').fontSize(7).heightOfString(l.reference, { width: cols[2].w - 8 })) + 9;
    if (y + rh > bottom) { doc.addPage(); y = 36; head(); }
    if (i % 2) doc.save().rect(L, y, W, rh).fill('#f6f6f4').restore();
    const vals = [at(l.at), lineText(l), l.reference, money(l.in), money(l.out), money(l.balance)];
    vals.forEach((v, j) => {
      const f = j === 2 ? 'semi' : j === 5 || j === 1 ? 'bold' : 'semi';
      doc.font(f).fontSize(j === 2 ? 7 : 8).fillColor(j === 2 ? soft : ink).text(String(v ?? ''), xs[j] + 4, y + 4.5, { width: cols[j].w - 8, align: cols[j].r ? 'right' : 'left' });
    });
    y += rh;
  });

  // Footer block: seal, note, QR
  if (y + 120 > bottom) { doc.addPage(); y = 36; }
  y += 20;
  doc.moveTo(L, y).lineTo(R, y).lineWidth(0.5).strokeColor('#e4e4e4').stroke();
  y += 14;
  doc.image(img.stamp, L, y, { width: 92 });
  doc.image(img.qr, R - 70, y + 10, { width: 70 });
  const tx = L + 108, tw = W - 108 - 86;
  doc.font('xbold').fontSize(9.5).fillColor(ink).text('Computer-generated statement. Valid without a signature.', tx, y + 10, { width: tw });
  doc.font('semi').fontSize(7.5).fillColor(soft).text(`Scan the code or visit ${verifyUrl('').split('?')[0].replace(/^https?:\/\//, '')} and enter ${st.code} to confirm this statement is genuine.`, tx, doc.y + 4, { width: tw });
  doc.text(NOTE, tx, doc.y + 4, { width: tw });

  // Page numbers
  const range = doc.bufferedPageRange();
  for (let p = range.start; p < range.start + range.count; p++) {
    doc.switchToPage(p);
    doc.page.margins.bottom = 0; // writing in the bottom margin must not start a new page
    doc.font('semi').fontSize(7.5).fillColor('#777777').text(`${st.code} · Page ${p + 1} of ${range.count}`, L, doc.page.height - 30, { width: W, align: 'center', lineBreak: false });
  }
  doc.end();
  await done;
  return Buffer.concat(chunks);
}

// ---------- Word ----------
export async function statementDocx(st) {
  const img = await images(st);
  const h = st.holder || {};
  const font = 'Bricolage Grotesque';
  const T = (text, o = {}) => new D.TextRun({ text: String(text ?? ''), font, size: o.size ?? 18, bold: o.bold ?? false, color: o.color ?? '111111', characterSpacing: o.cs });
  const P = (runs, o = {}) => new D.Paragraph({ children: Array.isArray(runs) ? runs : [runs], alignment: o.align, spacing: { before: o.before ?? 0, after: o.after ?? 0 } });
  const none = { style: D.BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
  const W = 10466; // A4 width minus 0.6in margins, in twentieths of a point
  const cell = (children, o = {}) => new D.TableCell({ children: Array.isArray(children) ? children : [children], width: { size: o.w, type: D.WidthType.DXA }, shading: o.fill ? { type: D.ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined, verticalAlign: o.va || D.VerticalAlign.CENTER, margins: { top: o.pad ?? 60, bottom: o.pad ?? 60, left: 90, right: 90 }, borders: o.borders });

  const header = new D.Table({
    width: { size: W, type: D.WidthType.DXA }, borders: { ...noBorders, bottom: { style: D.BorderStyle.SINGLE, size: 16, color: '111111' } }, layout: D.TableLayoutType.FIXED,
    rows: [new D.TableRow({ children: [
      cell([P([new D.ImageRun({ type: 'png', data: img.logo, transformation: { width: 30, height: 30 } }), T('  onetap', { size: 40, bold: true })]), P(T('by Chivera Technologies Ltd · RC 9306790 · onetapng.com', { size: 14, color: '5B5B5B' }), { before: 60, after: 120 })], { w: W / 2 }),
      cell([P(T('Statement of account', { size: 34, bold: true }), { align: D.AlignmentType.RIGHT }), P([T('No. ', { size: 16, color: '5B5B5B' }), T(st.code, { size: 16, bold: true })], { align: D.AlignmentType.RIGHT, before: 40 }), P(T(`Issued ${at(st.issuedAt)}`, { size: 16, color: '5B5B5B' }), { align: D.AlignmentType.RIGHT, after: 120 })], { w: W / 2 }),
    ] })],
  });

  const label = (k) => P(T(k.toUpperCase(), { size: 12, bold: true, color: '5B5B5B', cs: 16 }));
  const value = (v) => P(T(v, { size: 19, bold: true }), { after: 120 });
  const hw = [W * 0.40, W * 0.30, W * 0.30];
  const holder = new D.Table({
    width: { size: W, type: D.WidthType.DXA }, borders: noBorders, layout: D.TableLayoutType.FIXED,
    rows: [[['Account holder', h.name], ['Wallet ID', h.walletId], ['Account number', h.accountNumber || '—']], [['Email', h.email], ['Phone', h.phone || '—'], ['Period', `${day(st.from)} – ${day(st.to)}`]]]
      .map((row) => new D.TableRow({ children: row.map(([k, v], i) => cell([label(k), value(v)], { w: hw[i], pad: 30 })) })),
  });

  const box = { style: D.BorderStyle.SINGLE, size: 6, color: '111111' };
  const summary = new D.Table({
    width: { size: W, type: D.WidthType.DXA }, layout: D.TableLayoutType.FIXED, borders: { top: box, bottom: box, left: box, right: box, insideVertical: box, insideHorizontal: none },
    rows: [new D.TableRow({ children: [['Opening balance', st.opening], ['Money in', st.moneyIn], ['Money out', st.moneyOut], ['Closing balance', st.closing]].map(([k, v], i) =>
      cell([P(T(k.toUpperCase(), { size: 12, bold: true, color: i === 3 ? 'FFFFFF' : '5B5B5B', cs: 16 })), P(T(`₦${money(v)}`, { size: 26, bold: true, color: i === 3 ? 'FFFFFF' : '111111' }), { before: 40 })], { w: W / 4, fill: i === 3 ? '111111' : undefined, pad: 120 })) })],
  });

  const cw = [1820, 3160, 1560, 1280, 1280, W - 1820 - 3160 - 1560 - 1280 - 1280];
  const right = [false, false, false, true, true, true];
  const thick = { style: D.BorderStyle.SINGLE, size: 10, color: '111111' };
  const headRow = new D.TableRow({ tableHeader: true, children: ['Date', 'Description', 'Reference', 'Money in', 'Money out', 'Balance'].map((t, i) =>
    cell(P(T(t.toUpperCase(), { size: 12, bold: true, cs: 16 }), { align: right[i] ? D.AlignmentType.RIGHT : D.AlignmentType.LEFT }), { w: cw[i], borders: { bottom: thick, top: none, left: none, right: none } })) });
  const rows = st.lines.length ? st.lines.map((l, n) => new D.TableRow({ cantSplit: true, children: [at(l.at), lineText(l), l.reference, money(l.in), money(l.out), money(l.balance)].map((v, i) =>
    cell(P(T(v, { size: i === 2 ? 13 : 15, bold: i === 1 || i === 5, color: i === 2 ? '5B5B5B' : '111111' }), { align: right[i] ? D.AlignmentType.RIGHT : D.AlignmentType.LEFT }), { w: cw[i], fill: n % 2 ? 'F6F6F4' : undefined, pad: 50 })) }))
    : [new D.TableRow({ children: [new D.TableCell({ columnSpan: 6, children: [P(T('No transactions in this period.', { color: '5B5B5B' }), { align: D.AlignmentType.CENTER, before: 200, after: 200 })] })] })];
  const table = new D.Table({ width: { size: W, type: D.WidthType.DXA }, layout: D.TableLayoutType.FIXED, borders: noBorders, rows: [headRow, ...rows] });

  const foot = new D.Table({
    width: { size: W, type: D.WidthType.DXA }, layout: D.TableLayoutType.FIXED, borders: { ...noBorders, top: { style: D.BorderStyle.SINGLE, size: 4, color: 'E4E4E4' } },
    rows: [new D.TableRow({ cantSplit: true, children: [
      cell(P(new D.ImageRun({ type: 'png', data: img.stamp, transformation: { width: 118, height: 118 } })), { w: 2100, pad: 160 }),
      cell([P(T('Computer-generated statement. Valid without a signature.', { size: 19, bold: true })), P(T(`Scan the code or visit ${verifyUrl('').split('?')[0].replace(/^https?:\/\//, '')} and enter ${st.code} to confirm this statement is genuine.`, { size: 15, color: '5B5B5B' }), { before: 80 }), P(T(NOTE, { size: 15, color: '5B5B5B' }), { before: 80 })], { w: W - 2100 - 1700, pad: 160 }),
      cell(P(new D.ImageRun({ type: 'png', data: img.qr, transformation: { width: 88, height: 88 } }), { align: D.AlignmentType.RIGHT }), { w: 1700, pad: 160 }),
    ] })],
  });

  const doc = new D.Document({
    creator: 'Chivera Technologies Ltd', title: `OneTap statement ${st.code}`, description: 'Statement of account',
    fonts: [{ name: font, data: fs.readFileSync(F.bold), characterSet: D.CharacterSet.ANSI }],
    styles: { default: { document: { run: { font, size: 18 } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 720, bottom: 900, left: 720, right: 720, footer: 400 } } },
      footers: { default: new D.Footer({ children: [P([T(`${st.code} · Page `, { size: 14, color: '777777' }), new D.TextRun({ children: [D.PageNumber.CURRENT], font, size: 14, color: '777777' }), T(' of ', { size: 14, color: '777777' }), new D.TextRun({ children: [D.PageNumber.TOTAL_PAGES], font, size: 14, color: '777777' })], { align: D.AlignmentType.CENTER })] }) },
      children: [header, P(T(''), { after: 160 }), holder, P(T(''), { after: 120 }), summary, P(T(''), { after: 200 }), table, P(T(''), { after: 300 }), foot],
    }],
  });
  return D.Packer.toBuffer(doc);
}
