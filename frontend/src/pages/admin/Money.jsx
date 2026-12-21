import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAdmin, nshort, num, catName, isSale, fullName } from './data';
import { Head, Search, Chips, Confirm, Empty } from './kit';
import { TxRow, TxSheet } from './tx';

export default function Money() {
  const { txs, call, patch, say, isAdmin } = useAdmin();
  const [params, setParams] = useSearchParams();
  const cat = params.get('cat') || 'all';
  const setCat = (v) => { const p = new URLSearchParams(params); if (v === 'all') p.delete('cat'); else p.set('cat', v); setParams(p, { replace: true }); };
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [open, setOpen] = useState(null);
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState([]);
  const [ask, setAsk] = useState(null);
  const [shown, setShown] = useState(80);

  const cats = useMemo(() => ['all', ...new Set(txs.map((t) => t.category).filter(Boolean))], [txs]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return txs.filter((t) => (cat === 'all' || t.category === cat) && (status === 'all' || t.status === status)
      && (!s || [t.reference, t.email, t.description, t.category, fullName(t)].some((v) => v?.toLowerCase().includes(s))));
  }, [txs, q, cat, status]);
  const sum = useMemo(() => ({ n: list.length, sales: list.filter(isSale).reduce((a, t) => a + num(t.amount), 0), profit: list.reduce((a, t) => a + num(t.profit), 0), failed: list.filter((t) => t.status === 'failed').length }), [list]);
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <>
      <Head title="Money" sub="Every transaction, newest first"
        right={isAdmin && <button type="button" className={`chip g tap ${picking ? 'on' : ''}`} onClick={() => { setPicking(!picking); setSel([]); }}>{picking ? 'Done' : 'Select'}</button>} />
      <div className="kpis" style={{ marginTop: 14, gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
        {[['Count', sum.n.toLocaleString()], ['Sales', nshort(sum.sales)], ['Profit', nshort(sum.profit)], ['Failed', sum.failed]].map(([l, v]) => (
          <div key={l} className="g" style={{ borderRadius: 18, padding: '10px 10px' }}><div style={{ fontSize: 11, fontWeight: 700, opacity: 0.75 }}>{l}</div><div className="num" style={{ fontSize: 18, fontWeight: 800 }}>{v}</div></div>
        ))}
      </div>
      <div style={{ marginTop: 12 }}><Search value={q} onChange={setQ} placeholder="Search reference, email, name" /></div>
      <div style={{ marginTop: 10 }}><Chips value={cat} onChange={setCat} options={cats.map((c) => [c, c === 'all' ? 'All services' : catName(c)])} /></div>
      <div style={{ marginTop: 8 }}><Chips value={status} onChange={setStatus} options={[['all', 'Any status'], ['success', 'Success'], ['failed', 'Failed'], ['pending', 'Pending']]} /></div>

      {picking && (
        <div className="g" style={{ position: 'sticky', top: 10, zIndex: 5, marginTop: 12, borderRadius: 22, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 800, fontSize: 14 }}>{sel.length} selected</span>
          <button type="button" className="chip g" onClick={() => setSel(sel.length === list.length ? [] : list.map((t) => t.id))}>{sel.length === list.length ? 'None' : 'All shown'}</button>
          <button type="button" className="chip" disabled={!sel.length} onClick={() => setAsk('some')} style={{ background: '#C62828', color: '#fff', opacity: sel.length ? 1 : 0.5 }}>Delete</button>
          <button type="button" className="chip g" onClick={() => setAsk('all')} style={{ marginLeft: 'auto', color: '#B3261E' }}>Clear all records</button>
        </div>
      )}

      <section className="g" style={{ marginTop: 12, borderRadius: 26, padding: '0 14px' }}>
        {!list.length && <Empty>No transactions match.</Empty>}
        {list.slice(0, shown).map((t, k) => <TxRow key={t.id} t={t} showUser onOpen={setOpen} selected={sel.includes(t.id)} onSelect={picking ? toggle : null} last={k === Math.min(shown, list.length) - 1} />)}
      </section>
      {list.length > shown && <button type="button" className="btn ghost g block" style={{ marginTop: 12 }} onClick={() => setShown(shown + 120)}>Show more ({(list.length - shown).toLocaleString()} left)</button>}

      <TxSheet t={open} onClose={() => setOpen(null)} />
      <Confirm open={ask === 'some'} onClose={() => setAsk(null)} danger word="DELETE" title={`Delete ${sel.length} records?`} action={`Delete ${sel.length}`}
        body="Records only: no one is refunded or charged. This can’t be undone."
        onConfirm={async () => { await call('/transactions/delete-bulk', { method: 'POST', body: { ids: sel } }); patch({ txs: txs.filter((t) => !sel.includes(t.id)) }); say(`Deleted ${sel.length} records.`); setSel([]); }} />
      <Confirm open={ask === 'all'} onClose={() => setAsk(null)} danger word="DELETE ALL" title="Clear every transaction record?" action="Clear all records"
        body="This wipes the whole transaction history for every user. Balances don’t change, but you lose the records for disputes and accounting. It can’t be undone."
        onConfirm={async () => { await call('/transactions', { method: 'DELETE' }); patch({ txs: [] }); say('All records cleared.'); setPicking(false); }} />
    </>
  );
}
