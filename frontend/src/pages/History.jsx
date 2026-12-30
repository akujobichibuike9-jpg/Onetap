import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Screen, naira } from '../components/ui';
import { useLook, shapeStyle } from '../lib/look';
import { useTransactions, txTitle } from '../lib/data';

const FILTERS = [['all', 'All'], ['in', 'Money in'], ['out', 'Payments'], ['airtime', 'Airtime'], ['data', 'Data'], ['bills', 'Bills']];
const KINDS = ['circle', 'square', 'tri', 'half'];
const isBill = (t) => /electric|power|cable|tv|dstv|gotv|startimes/i.test(`${t.category} ${t.description}`);

function dayLabel(d) {
  const t = new Date(d), now = new Date(), y = new Date(); y.setDate(now.getDate() - 1);
  if (t.toDateString() === now.toDateString()) return 'Today';
  if (t.toDateString() === y.toDateString()) return 'Yesterday';
  return t.toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short' });
}

export default function History() {
  const look = useLook();
  const { txs, error, reload } = useTransactions();
  const [f, setF] = useState('all');
  const month = new Date().getMonth();
  const stats = useMemo(() => {
    const m = (txs || []).filter((t) => new Date(t.created_at).getMonth() === month);
    const inn = m.filter((t) => t.type === 'credit').reduce((a, t) => a + Number(t.amount), 0);
    const out = m.filter((t) => t.type !== 'credit' && t.status !== 'failed').reduce((a, t) => a + Number(t.amount), 0);
    return { inn, out };
  }, [txs, month]);
  const list = (txs || []).filter((t) => f === 'all' || (f === 'in' ? t.type === 'credit' : f === 'out' ? t.type !== 'credit' : f === 'bills' ? isBill(t) : (t.category || '').toLowerCase().includes(f)));
  const groups = list.reduce((a, t) => { const k = dayLabel(t.created_at); (a[k] = a[k] || []).push(t); return a; }, {});

  return (
    <Screen nav hub salt={71}>
      <div className="hist">
      <div className="hist-side">
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44 }}>
        <h1 className="h1" style={{ fontSize: 28 }}>History</h1>
        <Link to="/statement" className="btn small ghost g" style={{ textDecoration: 'none' }}>Statement</Link>
      </header>
      <section className="g" style={{ marginTop: 16, borderRadius: 26, padding: '16px 18px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div><p style={{ fontSize: 13, fontWeight: 600 }}>In · {new Date().toLocaleString('en', { month: 'long' })}</p><p className="num" style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', marginTop: 4 }}>{naira(stats.inn)}</p></div>
        <div><p style={{ fontSize: 13, fontWeight: 600 }}>Out · {new Date().toLocaleString('en', { month: 'long' })}</p><p className="num" style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', marginTop: 4 }}>{naira(stats.out)}</p></div>
      </section>
      <nav aria-label="Filter" className="hist-filters" style={{ display: 'flex', gap: 8, marginTop: 14, overflowX: 'auto', marginRight: -20, paddingBottom: 2 }}>
        {FILTERS.map(([k, l]) => <button key={k} type="button" className={`chip g tap ${f === k ? 'on' : ''}`} aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}
      </nav>
      </div>
      <div className="hist-list">
      {!txs && <div className="g" style={{ marginTop: 14, height: 300, borderRadius: 24, opacity: .7 }} aria-busy="true" />}
      {txs && error && <section className="g" style={{ marginTop: 14, borderRadius: 24, padding: 18 }}><p style={{ fontWeight: 700 }}>Couldn’t load your history.</p><button type="button" className="btn small" style={{ marginTop: 12 }} onClick={reload}>Try again</button></section>}
      {txs && !error && !list.length && (
        <div style={{ marginTop: 40, textAlign: 'center' }}>
          <div aria-hidden="true" style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>{KINDS.slice(0, 3).map((k, i) => <span key={k} style={shapeStyle(k, 44, look.c[i])} />)}</div>
          <p style={{ marginTop: 16, fontSize: 18, fontWeight: 800 }}>Nothing here yet.</p>
          <p className="sub" style={{ marginTop: 4 }}>Your top-ups and payments will show up here.</p>
        </div>
      )}
      {Object.entries(groups).map(([day, items]) => (
        <section key={day}>
          <h2 style={{ fontSize: 13, fontWeight: 700, margin: '18px 0 8px' }}>{day}</h2>
          <div className="g" style={{ borderRadius: 24, padding: '0 16px' }}>
            {items.map((t, i) => {
              const failed = t.status === 'failed';
              return (
                <Link key={t.id || t.reference} to={`/receipt/${t.reference || t.id}`} className="row" style={{ minHeight: 62 }}>
                  <span aria-hidden="true" style={{ ...shapeStyle(KINDS[i % 4], 38, t.type === 'credit' ? '#111' : look.c[i % 4]), height: KINDS[i % 4] === 'half' ? 22 : 38, flex: 'none' }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{txTitle(t)}</span>
                    <span style={{ display: 'block', fontSize: 12, fontWeight: 600, marginTop: 2, color: failed ? 'var(--bad)' : undefined }}>{failed ? 'Failed · refunded' : t.status === 'pending' ? 'Processing…' : new Date(t.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: false })}</span>
                  </span>
                  <span className="num" style={{ fontSize: 15, fontWeight: 800, whiteSpace: 'nowrap', flex: 'none', color: t.type === 'credit' ? 'var(--ok)' : undefined, textDecoration: failed ? 'line-through' : undefined }}>{t.type === 'credit' ? '+' : '−'}{naira(t.amount)}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      </div>
      </div>
    </Screen>
  );
}
