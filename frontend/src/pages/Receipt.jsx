import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Screen, TopBar, Icon, naira } from '../components/ui';
import { useLook, ink } from '../lib/look';
import { useTransactions, txTitle } from '../lib/data';

export default function Receipt() {
  const { ref } = useParams();
  const nav = useNavigate();
  const look = useLook();
  const { txs } = useTransactions();
  const [copied, setCopied] = useState(false);
  const t = useMemo(() => (txs || []).find((x) => String(x.reference) === ref || String(x.id) === ref), [txs, ref]);
  const ok = !t || t.status === 'success' || t.status === 'successful' || t.status === 'completed';
  const date = t ? new Date(t.created_at).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const rows = t ? [['Type', t.type === 'credit' ? 'Money in' : 'Payment'], ['Date', date], ['Status', t.status || '—'], ['Reference', t.reference || t.id]] : [];

  const share = async () => {
    const text = `OneTap receipt\n${txTitle(t)}\n${naira(t.amount)} · ${t.status}\n${date}\nRef: ${t.reference || t.id}`;
    try { if (navigator.share) await navigator.share({ title: 'OneTap receipt', text }); else { await navigator.clipboard.writeText(text); setCopied(true); } } catch { /* cancelled */ }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(String(t.reference || t.id)); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* ignore */ } };

  return (
    <Screen salt={41}>
      <TopBar title="Receipt" />
      {!txs && <div className="g" style={{ marginTop: 18, height: 460, borderRadius: 30, opacity: .7 }} aria-busy="true" />}
      {txs && !t && <p className="sub" style={{ marginTop: 30 }}>We couldn’t find that transaction. It may still be processing.</p>}
      {t && (
        <>
          <section className="g rise" style={{ marginTop: 18, borderRadius: 30 }}>
            <div style={{ padding: '26px 22px 18px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
              <span aria-hidden="true" style={{ width: 68, height: 68, borderRadius: '58% 42% 55% 45% / 46% 56% 44% 54%', background: ok ? look.c[2] : '#111', color: ok ? ink(look.c[2]) : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name={ok ? 'check' : 'plus'} size={30} stroke={3} /></span>
              <p className="num" style={{ marginTop: 14, fontSize: 52, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1 }}>{t.type === 'credit' ? '+' : ''}{naira(t.amount)}</p>
              <p style={{ marginTop: 8, fontSize: 16, fontWeight: 700 }}>{txTitle(t)}</p>
              <p style={{ marginTop: 10, fontSize: 13, fontWeight: 700, padding: '5px 12px', borderRadius: 14, background: ok ? '#111' : t.status === 'pending' ? 'rgba(17,17,17,.45)' : 'var(--bad)', color: '#fff', textTransform: 'capitalize' }}>{ok ? 'Successful' : t.status === 'pending' ? 'Processing' : t.status}</p>
            </div>
            <div aria-hidden="true" style={{ position: 'relative', height: 22 }}>
              <span style={{ position: 'absolute', left: -12, top: 0, width: 22, height: 22, borderRadius: 11, background: look.bg }} />
              <span style={{ position: 'absolute', right: -12, top: 0, width: 22, height: 22, borderRadius: 11, background: look.bg }} />
              <span style={{ position: 'absolute', left: 20, right: 20, top: 10, borderTop: '2px dashed rgba(17,17,17,.22)' }} />
            </div>
            <div style={{ padding: '6px 22px 14px' }}>
              {rows.map(([k, v]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 42, fontSize: 14, gap: 12 }}>
                  <span style={{ fontWeight: 600 }}>{k}</span>
                  <span style={{ fontWeight: 700, textAlign: 'right', textTransform: k === 'Status' ? 'capitalize' : undefined, display: 'flex', alignItems: 'center', gap: 4 }}>{v}{k === 'Reference' && <button type="button" aria-label="Copy reference" onClick={copy} style={{ border: 0, background: 'none', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: -6 }}><Icon name="copy" size={17} /></button>}</span>
                </div>
              ))}
            </div>
          </section>
          <p role="status" style={{ marginTop: 10, height: 18, textAlign: 'center', fontSize: 13, fontWeight: 700 }}>{copied ? 'Copied' : ''}</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button type="button" className="btn" style={{ flex: 1 }} onClick={share}>Share receipt</button>
            <button type="button" className="btn ghost g" style={{ flex: 1 }} onClick={() => nav('/buy')}>Buy again</button>
          </div>
          <a href={`mailto:support@onetapng.com?subject=Problem with ${t.reference || t.id}`} style={{ display: 'block', textAlign: 'center', marginTop: 14, fontSize: 14, fontWeight: 700 }}>Something wrong? Report it</a>
        </>
      )}
    </Screen>
  );
}
