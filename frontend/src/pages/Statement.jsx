// Statement of account: pick a period, preview the real A4 document, then print or save it as PDF.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Screen, TopBar, Btn, Logo, naira } from '../components/ui';
import Stamp from '../components/Stamp';
import api, { errMsg } from '../lib/api';

const lagos = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(d);
const daysAgo = (n) => lagos(new Date(Date.now() - n * 86400000));
const PERIODS = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 1 year'], ['custom', 'Custom']];
const fmtDay = (s) => new Date(`${s}T12:00:00+01:00`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
const fmtAt = (d) => new Date(d).toLocaleString('en-NG', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Lagos' });
const amt = (n) => (n == null ? '' : Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const verifyUrl = (code) => `${window.location.origin}/statement-verify?code=${encodeURIComponent(code)}`;

export default function Statement() {
  const [period, setPeriod] = useState('30');
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(lagos(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [st, setSt] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [saving, setSaving] = useState('');

  const download = async (format) => {
    setSaving(format); setError('');
    try {
      const r = await api.get(`/v2/statement/${st.code}/file`, { params: { format }, responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url; a.download = `OneTap statement ${st.from} to ${st.to}.${format}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      let msg = 'Couldn’t download. Try again.';
      try { msg = JSON.parse(await e.response.data.text()).error || msg; } catch { /* keep default */ }
      setError(msg);
    }
    setSaving('');
  };

  const range = useMemo(() => (period === 'custom' ? { from, to } : { from: daysAgo(Number(period)), to: lagos(new Date()) }), [period, from, to]);

  const make = async () => {
    setBusy(true); setError(''); setSt(null);
    try { const r = await api.get('/v2/statement', { params: range }); setSt(r.data); }
    catch (e) { setError(errMsg(e, 'Couldn’t make your statement. Try again.')); }
    setBusy(false);
  };

  const print = () => {
    setPrinting(true);
    const done = () => { window.removeEventListener('afterprint', done); setPrinting(false); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 350); // let the QR code render first
  };

  return (
    <Screen task salt={77}>
      <TopBar title="Statement" />
      <div className="st-wrap">
      <div className="st-left">
      <h1 className="h1" style={{ marginTop: 10 }}>Statement of account</h1>
      <p className="sub" style={{ marginTop: 6 }}>Every payment in and out of your OneTap wallet, stamped and ready to print or save as PDF.</p>

      <div role="radiogroup" aria-label="Period" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
        {PERIODS.map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={period === v} className={`chip${period === v ? ' on' : ''}`} onClick={() => { setPeriod(v); setSt(null); }}>{label}</button>
        ))}
      </div>
      {period === 'custom' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
          <label><span className="lbl">From</span><span className="fld g"><input type="date" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setSt(null); }} /></span></label>
          <label><span className="lbl">To</span><span className="fld g"><input type="date" value={to} min={from} max={lagos(new Date())} onChange={(e) => { setTo(e.target.value); setSt(null); }} /></span></label>
        </div>
      )}
      <p style={{ marginTop: 12, fontSize: 14, fontWeight: 600 }}>{fmtDay(range.from)} – {fmtDay(range.to)}</p>
      {error && <p className="msg err" role="alert" style={{ marginTop: 10 }}>{error}</p>}
      {!st && <Btn className="block" loading={busy} onClick={make} style={{ marginTop: 14 }}>Make statement</Btn>}

      {st && (
        <section className="rise" style={{ marginTop: 18 }}>
          <div className="g g-strong" style={{ borderRadius: 28, padding: 18 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              {[['Opening balance', st.opening], ['Closing balance', st.closing], ['Money in', st.moneyIn], ['Money out', st.moneyOut]].map(([k, v]) => (
                <div key={k}><span className="lbl" style={{ margin: 0 }}>{k}</span><span className="num" style={{ display: 'block', fontSize: 22, fontWeight: 800, letterSpacing: '-0.03em' }}>{naira(v, 2)}</span></div>
              ))}
            </div>
            <p style={{ marginTop: 12, fontSize: 13, fontWeight: 600 }}>{st.count} transaction{st.count === 1 ? '' : 's'} · Statement {st.code}</p>
          </div>

          <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Btn className="block" loading={saving === 'pdf'} onClick={() => download('pdf')}>Download PDF</Btn>
              <Btn className="block" loading={saving === 'docx'} onClick={() => download('docx')}>Download Word</Btn>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button type="button" className="btn ghost g block" onClick={print}>Print</button>
              <button type="button" className="btn ghost g block" onClick={() => setSt(null)}>Change period</button>
            </div>
          </div>
          <p style={{ marginTop: 10, fontSize: 13, fontWeight: 600, lineHeight: 1.45 }}>Anyone you send it to can check it’s genuine by scanning its QR code.</p>
        </section>
      )}
      </div>
      <div className="st-right">
        {st ? (
          <><p className="lbl" style={{ marginTop: 18 }}>Preview</p><Preview><StatementDoc st={st} /></Preview></>
        ) : (
          <div className="st-empty g" aria-hidden="true">
            <div style={{ width: '58%', height: 14, borderRadius: 7, background: 'rgba(17,17,17,.14)' }} />
            <div style={{ width: '36%', height: 10, borderRadius: 5, background: 'rgba(17,17,17,.1)', marginTop: 10 }} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 26 }}>{[0, 1, 2, 3].map((i) => <div key={i} style={{ height: 46, borderRadius: 10, background: i === 3 ? 'rgba(17,17,17,.75)' : 'rgba(17,17,17,.08)' }} />)}</div>
            {Array.from({ length: 9 }, (_, i) => <div key={i} style={{ height: 12, borderRadius: 6, marginTop: 14, background: 'rgba(17,17,17,.07)', width: `${92 - (i % 3) * 12}%` }} />)}
            <p style={{ marginTop: 28, fontSize: 15, fontWeight: 700, textAlign: 'center', color: 'var(--ink)' }}>Your statement preview appears here.</p>
          </div>
        )}
      </div>
      </div>

      {printing && st && createPortal(
        <div className="st-print">
          <style>{`
            .st-print { display: none; }
            @page { size: A4; margin: 12mm 12mm 16mm; @bottom-center { content: "Page " counter(page) " of " counter(pages); font: 600 8pt 'Bricolage Grotesque Variable', sans-serif; color: #666; } }
            @media print {
              body > *:not(.st-print) { display: none !important; }
              html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
              .st-print { display: block !important; }
            }`}</style>
          <StatementDoc st={st} print />
        </div>,
        document.body,
      )}
    </Screen>
  );
}

// Shows the A4 document at the width of the phone screen.
function Preview({ children }) {
  const box = useRef(null);
  const inner = useRef(null);
  const [scale, setScale] = useState(0.4);
  const [h, setH] = useState(400);
  useLayoutEffect(() => {
    const fit = () => { if (!box.current || !inner.current) return; const s = box.current.clientWidth / 794; setScale(s); setH(inner.current.scrollHeight * s); };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(box.current); ro.observe(inner.current);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} style={{ position: 'relative', height: h, maxHeight: 'max(480px, calc(100dvh - 140px))', overflow: 'auto', borderRadius: 18, boxShadow: '0 1px 0 rgba(17,17,17,.06), 0 12px 32px rgba(17,17,17,.12)', background: '#fff' }}>
      <div ref={inner} style={{ width: 794, transform: `scale(${scale})`, transformOrigin: 'top left', padding: '40px 44px' }}>{children}</div>
    </div>
  );
}

const C = { ink: '#111', soft: '#5b5b5b', line: '#e4e4e4', band: '#f6f6f4' };

function StatementDoc({ st, print = false }) {
  const [qr, setQr] = useState('');
  useEffect(() => { QRCode.toString(verifyUrl(st.code), { type: 'svg', margin: 0, color: { dark: '#111111', light: '#0000' } }).then(setQr).catch(() => {}); }, [st.code]);
  const h = st.holder || {};
  const issued = fmtAt(st.issuedAt);
  const u = (mm, px) => (print ? `${mm}mm` : `${px}px`); // print in mm, preview in px at A4 width

  return (
    <article style={{ fontFamily: "'Bricolage Grotesque Variable', system-ui, sans-serif", color: C.ink, fontSize: u(2.9, 11), lineHeight: 1.35 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: u(8, 30), paddingBottom: u(5, 18), borderBottom: `${u(0.6, 2)} solid ${C.ink}` }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: u(2.4, 9), fontSize: u(7.5, 28), fontWeight: 800, letterSpacing: '-0.04em' }}><Logo size={print ? 34 : 38} />onetap</div>
          <div style={{ marginTop: u(1.6, 6), fontSize: u(2.6, 10), fontWeight: 600, color: C.soft }}>by Chivera Technologies Ltd · RC 9306790 · onetapng.com</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: u(6, 22), fontWeight: 800, letterSpacing: '-0.035em' }}>Statement of account</div>
          <div style={{ marginTop: u(1.4, 5), fontWeight: 600, color: C.soft }}>No. <b style={{ color: C.ink, letterSpacing: '0.04em' }}>{st.code}</b></div>
          <div style={{ fontWeight: 600, color: C.soft }}>Issued {issued}</div>
        </div>
      </header>

      <section style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr', gap: `${u(3.5, 12)} ${u(6, 22)}`, padding: `${u(5, 18)} 0` }}>
        {[['Account holder', h.name], ['Wallet ID', h.walletId], ['Account number', h.accountNumber || '—'], ['Email', h.email], ['Phone', h.phone || '—'], ['Period', `${fmtDay(st.from)} – ${fmtDay(st.to)}`]].map(([k, v]) => (
          <div key={k} style={{ minWidth: 0 }}>
            <div style={{ fontSize: u(2.3, 9), fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: C.soft }}>{k}</div>
            <div style={{ marginTop: u(0.8, 3), fontSize: u(3.3, 12.5), fontWeight: 700, overflowWrap: 'anywhere' }}>{v}</div>
          </div>
        ))}
      </section>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', border: `${u(0.3, 1)} solid ${C.ink}`, borderRadius: u(2.5, 10), overflow: 'hidden' }}>
        {[['Opening balance', st.opening], ['Money in', st.moneyIn], ['Money out', st.moneyOut], ['Closing balance', st.closing]].map(([k, v], i) => (
          <div key={k} style={{ padding: `${u(3, 11)} ${u(3.5, 13)}`, borderLeft: i ? `${u(0.3, 1)} solid ${C.ink}` : 0, background: i === 3 ? C.ink : '#fff', color: i === 3 ? '#fff' : C.ink }}>
            <div style={{ fontSize: u(2.3, 9), fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.75 }}>{k}</div>
            <div style={{ marginTop: u(1, 4), fontSize: u(4.6, 17), fontWeight: 800, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>₦{amt(v)}</div>
          </div>
        ))}
      </section>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: u(5, 18), fontVariantNumeric: 'tabular-nums' }}>
        <thead style={{ display: 'table-header-group' }}>
          <tr>
            {['Date', 'Description', 'Reference', 'Money in', 'Money out', 'Balance'].map((t, i) => (
              <th key={t} style={{ textAlign: i > 2 ? 'right' : 'left', padding: `${u(1.8, 7)} ${u(1.6, 6)}`, fontSize: u(2.3, 9), fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', borderBottom: `${u(0.4, 1.5)} solid ${C.ink}` }}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {st.lines.length === 0 && (
            <tr><td colSpan={6} style={{ padding: `${u(6, 22)} ${u(1.6, 6)}`, textAlign: 'center', fontWeight: 600, color: C.soft }}>No transactions in this period.</td></tr>
          )}
          {st.lines.map((l, i) => (
            <tr key={`${l.reference}-${i}`} style={{ background: i % 2 ? C.band : '#fff', breakInside: 'avoid' }}>
              <td style={{ padding: `${u(1.6, 6)} ${u(1.6, 6)}`, whiteSpace: 'nowrap', fontWeight: 600 }}>{fmtAt(l.at)}</td>
              <td style={{ padding: `${u(1.6, 6)} ${u(1.6, 6)}`, fontWeight: 700 }}>
                {l.description}
                {l.status === 'pending' && <span style={{ fontWeight: 600, color: C.soft }}> · processing</span>}
                {l.status === 'reversed' && <span style={{ fontWeight: 600, color: C.soft }}> · reversed</span>}
              </td>
              <td style={{ padding: `${u(1.6, 6)} ${u(1.6, 6)}`, fontSize: u(2.4, 9), fontWeight: 600, color: C.soft, wordBreak: 'break-all' }}>{l.reference}</td>
              <td style={{ padding: `${u(1.6, 6)} ${u(1.6, 6)}`, textAlign: 'right', fontWeight: 700 }}>{amt(l.in)}</td>
              <td style={{ padding: `${u(1.6, 6)} ${u(1.6, 6)}`, textAlign: 'right', fontWeight: 700 }}>{amt(l.out)}</td>
              <td style={{ padding: `${u(1.6, 6)} ${u(1.6, 6)}`, textAlign: 'right', fontWeight: 800 }}>{amt(l.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <footer style={{ display: 'flex', alignItems: 'center', gap: u(6, 22), marginTop: u(8, 28), paddingTop: u(5, 18), borderTop: `${u(0.3, 1)} solid ${C.line}`, breakInside: 'avoid' }}>
        <Stamp size={print ? 118 : 128} date={issued.split(',')[0]} />
        <div style={{ flex: 1, minWidth: 0, fontSize: u(2.6, 10), fontWeight: 600, color: C.soft, lineHeight: 1.5 }}>
          <div style={{ fontSize: u(3.2, 12), fontWeight: 800, color: C.ink }}>Computer-generated statement. Valid without a signature.</div>
          <div style={{ marginTop: u(1.2, 4) }}>Scan the code or visit {window.location.host}/statement-verify and enter <b style={{ color: C.ink }}>{st.code}</b> to confirm this statement is genuine.</div>
          <div style={{ marginTop: u(1.2, 4) }}>OneTap is a wallet and bill-payment service run by Chivera Technologies Ltd (RC 9306790). It is not a bank. This statement shows your OneTap wallet only. Amounts are in Nigerian naira; times are Lagos time.</div>
        </div>
        <div aria-label="Verification QR code" style={{ width: u(24, 92), height: u(24, 92), flex: 'none' }} dangerouslySetInnerHTML={{ __html: qr.replace('<svg', '<svg width="100%" height="100%"') }} />
      </footer>
    </article>
  );
}
