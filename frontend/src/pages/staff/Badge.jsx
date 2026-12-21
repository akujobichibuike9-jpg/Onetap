// Staff ID card, design C "Split": black over white, cut along the bolt's angle, department-colour seam.
// Real CR80 size (54 x 85.6 mm). Prints either as card-printer pages or side by side on A4 with cut marks.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { TOP, BOT } from '../../components/ui';

export const DEPT_COLOURS = {
  Executive: '#FF5A36', Engineering: '#2F6BFF', Marketing: '#FF4FA3', Operations: '#14B87A', Finance: '#F5B400',
  'Human Resources': '#8B5CF6', 'Customer Support': '#00A9C7', Sales: '#FF8A00', Design: '#9BD412',
};
const deptColour = (d) => DEPT_COLOURS[d] || '#FF5A36';
const LIGHT = new Set(['#F5B400', '#9BD412']);
const since = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '');
const initials = (n) => (n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
export const verifyUrl = (id) => `${window.location.origin}/staff-verify?id=${encodeURIComponent(id)}`;

function useQr(id) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(verifyUrl(id), { type: 'svg', margin: 0, color: { dark: '#111111', light: '#0000' } })
      .then((s) => setSvg(s.replace('<svg', '<svg width="100%" height="100%" role="img" aria-label="QR code to verify this staff member"'))).catch(() => setSvg(''));
  }, [id]);
  return svg;
}

const Bolt = ({ size, a, b }) => <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" style={{ display: 'block' }}><path d={TOP} fill={a} /><path d={BOT} fill={b} /></svg>;
const slot = (c) => <div style={{ position: 'absolute', left: '50%', top: '3.2mm', transform: 'translateX(-50%)', width: '11mm', height: '2.6mm', borderRadius: '1.3mm', border: `.25mm solid ${c}` }} />;
const card = { position: 'relative', width: '54mm', height: '85.6mm', borderRadius: '3.2mm', overflow: 'hidden', fontFamily: "'Bricolage Grotesque Variable', sans-serif", WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact', boxSizing: 'border-box' };

export function CardFront({ m }) {
  const c = deptColour(m.department);
  const parts = (m.full_name || '').trim().split(/\s+/);
  const lines = parts.length > 1 ? [parts[0], parts.slice(1).join(' ')] : [m.full_name || ''];
  const longest = Math.max(...lines.map((l) => l.length));
  const nameSize = longest <= 10 ? '5.6mm' : longest <= 13 ? '4.8mm' : longest <= 17 ? '4.1mm' : '3.5mm';
  return (
    <div style={{ ...card, background: '#fff', color: '#111' }}>
      <div style={{ position: 'absolute', inset: 0, background: '#111', clipPath: 'polygon(0 0,100% 0,100% 30%,0 52%)' }} />
      <div style={{ position: 'absolute', inset: 0, background: c, clipPath: 'polygon(0 52%,100% 30%,100% 33%,0 55%)' }} />
      {slot('rgba(255,255,255,.35)')}
      <div style={{ position: 'absolute', left: '5mm', top: '8mm', display: 'flex', alignItems: 'center', gap: '1.4mm', color: '#fff' }}>
        <Bolt size="5mm" a="#fff" b="#fff" />
        <div style={{ fontSize: '3.4mm', fontWeight: 800, letterSpacing: '-.04em', lineHeight: 0.9 }}>onetap<div style={{ fontSize: '1.6mm', fontWeight: 700, letterSpacing: 0, opacity: 0.7 }}>by Chivera</div></div>
      </div>
      <div style={{ position: 'absolute', right: '5mm', top: '24mm', width: '27mm', height: '27mm', borderRadius: '50%', overflow: 'hidden', border: '.9mm solid #fff', background: '#E8E4DC', boxSizing: 'border-box' }}>
        {m.photo_url
          ? <img src={m.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: c, color: LIGHT.has(c) ? '#111' : '#fff', fontSize: '9mm', fontWeight: 800, letterSpacing: '-.04em' }}>{initials(m.full_name)}</div>}
      </div>
      <div style={{ position: 'absolute', left: '5mm', right: '5mm', bottom: '6mm' }}>
        {m.department && <div style={{ fontSize: '1.8mm', fontWeight: 800, color: LIGHT.has(c) ? '#111' : c, letterSpacing: '.06em' }}>{m.department.toUpperCase()}</div>}
        <div style={{ fontSize: nameSize, fontWeight: 800, letterSpacing: '-.04em', lineHeight: 1, marginTop: '1mm' }}>{lines.map((l, i) => <div key={i}>{l}</div>)}</div>
        <div style={{ fontSize: '2.3mm', fontWeight: 600, opacity: 0.75, marginTop: '1.2mm' }}>{m.role}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '3mm', paddingTop: '2mm', borderTop: '.25mm solid rgba(17,17,17,.15)' }}>
          <div><div style={{ fontSize: '1.5mm', fontWeight: 700, opacity: 0.55 }}>STAFF ID</div><div style={{ fontSize: '2.6mm', fontWeight: 800, letterSpacing: '.06em', fontVariantNumeric: 'tabular-nums' }}>{m.staff_id}</div></div>
          {m.date_employed && <div style={{ textAlign: 'right' }}><div style={{ fontSize: '1.5mm', fontWeight: 700, opacity: 0.55 }}>SINCE</div><div style={{ fontSize: '2.3mm', fontWeight: 800 }}>{since(m.date_employed)}</div></div>}
        </div>
      </div>
    </div>
  );
}

export function CardBack({ m }) {
  const c = deptColour(m.department);
  const qr = useQr(m.staff_id);
  return (
    <div style={{ ...card, background: '#111', color: '#fff' }}>
      {slot('rgba(255,255,255,.35)')}
      <div style={{ position: 'absolute', left: '7mm', right: '7mm', top: '12mm', background: '#fff', borderRadius: '4mm', padding: '3.5mm' }}>
        <div style={{ width: '33mm', height: '33mm' }} dangerouslySetInnerHTML={{ __html: qr }} />
      </div>
      <div style={{ position: 'absolute', left: '7mm', right: '7mm', top: '57mm' }}>
        <div style={{ fontSize: '2.6mm', fontWeight: 800, letterSpacing: '-.02em' }}>Scan to verify</div>
        <div style={{ fontSize: '1.9mm', fontWeight: 600, lineHeight: 1.35, color: 'rgba(255,255,255,.7)', marginTop: '.8mm' }}>Confirms this person works at OneTap. Staff will never ask for your PIN, password or codes.</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '2.2mm', background: c }} />
      <div style={{ position: 'absolute', left: '7mm', right: '7mm', bottom: '6mm', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div style={{ fontSize: '1.7mm', fontWeight: 600, lineHeight: 1.4, color: 'rgba(255,255,255,.65)' }}>If found, please return to<br /><b style={{ color: '#fff', fontWeight: 800 }}>Chivera Technologies Ltd</b><br />{window.location.host}/staff-verify</div>
        <Bolt size="7mm" a="#fff" b={c} />
      </div>
    </div>
  );
}

// Crop marks around a card for cutting it out of A4.
function Marks() {
  const L = { position: 'absolute', background: '#111' };
  const h = (top, side) => ({ ...L, top, [side]: '-6mm', width: '4mm', height: '.2mm' });
  const v = (left, side) => ({ ...L, left, [side]: '-6mm', width: '.2mm', height: '4mm' });
  return (
    <>
      <i style={h(0, 'left')} /><i style={h(0, 'right')} /><i style={h('85.6mm', 'left')} /><i style={h('85.6mm', 'right')} />
      <i style={v(0, 'top')} /><i style={v('54mm', 'top')} /><i style={v(0, 'bottom')} /><i style={v('54mm', 'bottom')} />
    </>
  );
}

// Off-screen print layout, rendered into <body> only while printing.
export function printBadge(setJob, m, mode) {
  setJob({ m, mode });
  // Remove the print layout only after printing finishes (on phones the dialog doesn't block).
  const done = () => { window.removeEventListener('afterprint', done); setJob(null); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 400); // let the QR code render first
}

export function PrintArea({ job }) {
  if (!job) return null;
  const { m, mode } = job;
  const page = mode === 'card' ? '@page { size: 54mm 85.6mm; margin: 0; }' : '@page { size: A4; margin: 14mm; }';
  return createPortal(
    <div className="badge-print">
      <style>{`${page}
        .badge-print { display: none; }
        @media print {
          body > *:not(.badge-print) { display: none !important; }
          html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
          .badge-print { display: block !important; }
          .badge-print .pg { break-after: page; page-break-after: always; }
          .badge-print .pg:last-child { break-after: auto; page-break-after: auto; }
        }`}</style>
      {mode === 'card' ? (
        <>
          <div className="pg"><CardFront m={m} /></div>
          <div className="pg"><CardBack m={m} /></div>
        </>
      ) : (
        <div style={{ fontFamily: "'Bricolage Grotesque Variable', sans-serif", color: '#111' }}>
          <div style={{ fontSize: '4mm', fontWeight: 800 }}>{m.full_name} · {m.staff_id}</div>
          <div style={{ fontSize: '3mm', fontWeight: 600, opacity: 0.7, marginTop: '1mm' }}>Cut along the marks, fold or stick back to back, then laminate. Print at 100% (actual size), not “fit to page”.</div>
          <div style={{ display: 'flex', gap: '16mm', marginTop: '14mm', paddingLeft: '8mm' }}>
            <div style={{ position: 'relative' }}><Marks /><CardFront m={m} /><div style={{ fontSize: '2.6mm', fontWeight: 700, textAlign: 'center', marginTop: '8mm', opacity: 0.6 }}>Front</div></div>
            <div style={{ position: 'relative' }}><Marks /><CardBack m={m} /><div style={{ fontSize: '2.6mm', fontWeight: 700, textAlign: 'center', marginTop: '8mm', opacity: 0.6 }}>Back</div></div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

// On-screen preview with a front/back switch.
export function BadgePreview({ m }) {
  const [side, setSide] = useState('front');
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <div style={{ zoom: 1.32, borderRadius: '3.2mm', boxShadow: '0 3mm 9mm rgba(17,17,17,.18)' }}>
          {side === 'front' ? <CardFront m={m} /> : <CardBack m={m} />}
        </div>
      </div>
      <div role="tablist" aria-label="Card side" style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 14 }}>
        {[['front', 'Front'], ['back', 'Back']].map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={side === v} className={`chip g tap ${side === v ? 'on' : ''}`} onClick={() => setSide(v)}>{l}</button>)}
      </div>
    </div>
  );
}
