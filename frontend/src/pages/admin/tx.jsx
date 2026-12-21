// Transaction row + detail sheet, shared by Money and the user page.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLook, ink, shapeStyle } from '../../lib/look';
import { useAdmin, naira, num, catName, fullName, stamp, ago } from './data';
import { Sheet, Confirm, Pill } from './kit';

const CATS = ['airtime', 'data', 'electricity', 'cable', 'betting', 'education', 'giftcard', 'international', 'sms', 'sms-pro', 'funding', 'transfer', 'admin', 'kyc'];
const KINDS = ['circle', 'square', 'tri', 'blob'];

export function CatMark({ cat, size = 40 }) {
  const look = useLook();
  const i = Math.max(0, CATS.indexOf(cat));
  const c = look.c[i % 4];
  return (
    <span aria-hidden="true" style={{ position: 'relative', flex: 'none', width: size, height: size, borderRadius: size * 0.3, background: 'rgba(255,255,255,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span style={{ ...shapeStyle(KINDS[i % 4], size * 0.5, c) }} />
      <span style={{ position: 'absolute', fontSize: size * 0.26, fontWeight: 800, color: KINDS[i % 4] === 'tri' ? '#111' : ink(c), top: KINDS[i % 4] === 'tri' ? size * 0.44 : undefined }}>{catName(cat)[0]}</span>
    </span>
  );
}

export function TxRow({ t, showUser, onOpen, selected, onSelect, last }) {
  const credit = t.type === 'credit';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, borderBottom: last ? 0 : '1px solid var(--line)' }}>
      {onSelect && <input type="checkbox" checked={selected} onChange={() => onSelect(t.id)} aria-label={`Select ${t.reference}`} style={{ width: 20, height: 20, accentColor: '#111' }} />}
      <button type="button" className="row tap" onClick={() => onOpen(t)} style={{ flex: 1, minWidth: 0, gap: 12, border: 0, background: 'none', textAlign: 'left', padding: '12px 0' }}>
        <CatMark cat={t.category} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.description || catName(t.category)}</span>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 600, opacity: 0.7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{showUser ? `${fullName(t)} · ` : `${catName(t.category)} · `}{ago(t.created_at)}</span>
        </span>
        <span style={{ textAlign: 'right', flex: 'none' }}>
          <span className="num" style={{ display: 'block', fontSize: 15, fontWeight: 800, color: credit ? '#12753F' : '#111' }}>{credit ? '+' : '−'}{naira(t.amount)}</span>
          {t.status !== 'success' ? <Pill status={t.status} /> : num(t.profit) > 0 && <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.7 }}>+{naira(t.profit)} profit</span>}
        </span>
      </button>
    </div>
  );
}

function Line({ k, v, copy }) {
  const [done, setDone] = useState(false);
  if (v === undefined || v === null || v === '') return null;
  return (
    <div style={{ display: 'flex', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line)', fontSize: 14 }}>
      <span style={{ width: 110, flex: 'none', fontWeight: 600, opacity: 0.7 }}>{k}</span>
      <span style={{ flex: 1, minWidth: 0, fontWeight: 700, wordBreak: 'break-word' }}>{v}</span>
      {copy && <button type="button" className="chip g" style={{ height: 28, padding: '0 10px', fontSize: 12 }} onClick={async () => { try { await navigator.clipboard.writeText(String(v)); setDone(true); } catch { /* ignore */ } }}>{done ? 'Copied' : 'Copy'}</button>}
    </div>
  );
}

export function TxSheet({ t, onClose, onDeleted }) {
  const nav = useNavigate();
  const { call, say, txs, patch, root, isAdmin } = useAdmin();
  const [del, setDel] = useState(false);
  if (!t) return null;
  let meta = t.metadata;
  if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { /* keep string */ } }
  const hasMeta = meta && (typeof meta === 'string' ? meta.length > 2 : Object.keys(meta).length > 0);
  return (
    <>
      <Sheet open={!!t && !del} onClose={onClose} title={t.description || catName(t.category)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="num" style={{ fontSize: 40, fontWeight: 800, letterSpacing: '-0.05em', color: t.type === 'credit' ? '#12753F' : '#111' }}>{t.type === 'credit' ? '+' : '−'}{naira(t.amount)}</span>
          <Pill status={t.status} />
        </div>
        <div style={{ marginTop: 8 }}>
          <Line k="Service" v={catName(t.category)} />
          <Line k="Reference" v={t.reference} copy />
          <Line k="When" v={stamp(t.created_at)} />
          <Line k="Profit" v={num(t.profit) ? naira(t.profit) : null} />
          <Line k="Balance before" v={t.balance_before != null ? naira(t.balance_before) : null} />
          <Line k="Balance after" v={t.balance_after != null ? naira(t.balance_after) : null} />
          <Line k="User" v={t.email || (t.first_name ? fullName(t) : null)} />
        </div>
        {hasMeta && (
          <details style={{ marginTop: 12 }}>
            <summary style={{ fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>Provider details</summary>
            <pre style={{ marginTop: 8, padding: 12, borderRadius: 16, background: 'rgba(17,17,17,.05)', fontSize: 12, overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{typeof meta === 'string' ? meta : JSON.stringify(meta, null, 2)}</pre>
          </details>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          {t.user_id && <button type="button" className="btn small" onClick={() => { onClose(); nav(`${root}/users/${t.user_id}`); }}>Open user</button>}
          {isAdmin && <button type="button" className="btn small ghost g" onClick={() => setDel(true)} style={{ color: '#B3261E' }}>Delete record</button>}
        </div>
      </Sheet>
      <Confirm open={del} onClose={() => setDel(false)} danger title="Delete this transaction record?" word="DELETE"
        body="This removes the record only. It doesn’t refund or charge anyone, and it can’t be undone."
        action="Delete record"
        onConfirm={async () => { await call(`/transactions/${t.id}`, { method: 'DELETE' }); patch({ txs: txs.filter((x) => x.id !== t.id) }); say('Record deleted.'); onDeleted?.(t.id); onClose(); }} />
    </>
  );
}
