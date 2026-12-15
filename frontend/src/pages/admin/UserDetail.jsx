import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLook, shapeStyle } from '../../lib/look';
import { Btn, TopBar } from '../../components/ui';
import { useAdmin, naira, nshort, num, fullName, ago, stamp, isSale, isDeposit, catName, dayKey } from './data';
import { Spark } from './charts';
import { Card, Chips, Avatar, Sheet, Confirm, Seg, Empty } from './kit';
import { TxRow, TxSheet } from './tx';

export default function UserDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const look = useLook();
  const { call, txs, say, refresh, patch, users } = useAdmin();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [cat, setCat] = useState('all');
  const [open, setOpen] = useState(null);
  const [money, setMoney] = useState(null);
  const [block, setBlock] = useState(false);
  const [del, setDel] = useState(false);
  const [shown, setShown] = useState(40);

  const load = useCallback(() => call(`/users/${id}`).then(setD).catch((e) => setErr(e.message)), [call, id]);
  useEffect(() => { setD(null); load(); }, [load]);

  // Everything we have for this user: their latest 20 from the user endpoint plus any in the site-wide list.
  const all = useMemo(() => {
    const m = new Map();
    for (const t of d?.transactions || []) m.set(t.id, t);
    for (const t of txs) if (String(t.user_id) === String(id)) m.set(t.id, { ...m.get(t.id), ...t });
    return [...m.values()].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [d, txs, id]);

  const S = useMemo(() => {
    const sales = all.filter(isSale); const deps = all.filter(isDeposit);
    const byCat = {}; for (const t of sales) byCat[t.category] = (byCat[t.category] || 0) + 1;
    const fav = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const idx = {}; const days = Array.from({ length: 30 }, (_, k) => { const x = new Date(today); x.setDate(x.getDate() - 29 + k); idx[dayKey(x)] = k; return 0; });
    for (const t of sales) { const k = idx[dayKey(t.created_at)]; if (k !== undefined) days[k] += num(t.amount); }
    const spent = sales.reduce((a, t) => a + num(t.amount), 0);
    return {
      spent, orders: sales.length, profit: sales.reduce((a, t) => a + num(t.profit), 0), deposited: deps.reduce((a, t) => a + num(t.amount), 0),
      failed: all.filter((t) => t.status === 'failed').length, avg: sales.length ? spent / sales.length : 0, fav: fav ? catName(fav[0]) : '—', days,
      cats: ['all', ...new Set(all.map((t) => t.category).filter(Boolean))],
    };
  }, [all]);

  if (err) return (<><TopBar title="User" onBack={() => nav('/admin/users')} /><p className="msg err" style={{ marginTop: 20 }}>{err}</p></>);
  if (!d) return (<><TopBar title="User" onBack={() => nav('/admin/users')} /><div className="g" style={{ marginTop: 18, height: 260, borderRadius: 32, opacity: 0.6 }} aria-busy="true" /></>);

  const u = d.user; const blocked = u.status === 'blocked';
  const c = look.c[(Number(u.id) || 0) % 4];
  const list = all.filter((t) => cat === 'all' || t.category === cat);
  const listRow = users.find((x) => String(x.id) === String(id));

  return (
    <>
      <TopBar title="User" onBack={() => (window.history.length > 1 ? nav(-1) : nav('/admin/users'))} />
      <div className="rise" style={{ position: 'relative', marginTop: 16 }}>
        <span aria-hidden="true" style={{ ...shapeStyle('blob', 150, c), position: 'absolute', right: -16, top: -22 }} />
        <span aria-hidden="true" style={{ ...shapeStyle('square', 80, look.c[((Number(u.id) || 0) + 2) % 4]), position: 'absolute', left: -12, bottom: -16, transform: 'rotate(-10deg)' }} />
      <section className="g g-strong" style={{ position: 'relative', borderRadius: 32, padding: 22 }}>
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ background: '#fff', borderRadius: '50%', padding: 3 }}><Avatar user={u} id={`${u.id}x`} size={52} /></span>
            <div style={{ minWidth: 0 }}>
              <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.1 }}>{u.name || fullName(u)}</h1>
              <div style={{ marginTop: 4 }}><span style={{ display: 'inline-flex', height: 24, alignItems: 'center', padding: '0 10px', borderRadius: 12, fontSize: 12, fontWeight: 800, background: blocked ? '#B3261E' : 'rgba(18,117,63,.12)', color: blocked ? '#fff' : '#12753F', textTransform: 'capitalize' }}>{u.status || 'active'}</span></div>
            </div>
          </div>
          <p style={{ marginTop: 16, fontSize: 13, fontWeight: 700, opacity: 0.7 }}>Wallet</p>
          <p className="num" style={{ fontSize: 42, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1.05 }}>{naira(u.balance)}</p>
          <div style={{ marginTop: 12, fontSize: 14, fontWeight: 600, lineHeight: 1.6 }}>
            {u.email && <div>{u.email}</div>}
            {u.phone && <div>{u.phone}</div>}
            <div style={{ opacity: 0.85 }}>Joined {stamp(u.createdAt)} · last seen {ago(u.lastActivity) || 'never'}</div>
            <div style={{ opacity: 0.85 }}>{u.lastDevice} · IP {u.lastIp}</div>
          </div>
        </div>
      </section>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0,1fr))', gap: 8, marginTop: 12 }}>
        {[['Credit', () => setMoney('credit')], ['Debit', () => setMoney('debit')], [blocked ? 'Unblock' : 'Block', () => setBlock(true)], ['Message', () => nav(`/admin/inbox/${u.id}`)], ['Delete', () => setDel(true)]].map(([l, fn]) => (
          <button key={l} type="button" className="g tap" onClick={fn} style={{ height: 52, borderRadius: 18, border: 0, font: 'inherit', fontSize: 13, fontWeight: 800, color: l === 'Delete' ? '#B3261E' : '#111', cursor: 'pointer' }}>{l}</button>
        ))}
      </div>

      <div className="agrid" style={{ marginTop: 14 }}>
        <Card title="Spending, last 30 days">
          <Spark values={S.days} color={look.c[1]} height={60} />
          <div className="kpis" style={{ marginTop: 14, gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
            {[['Spent', nshort(S.spent)], ['Orders', S.orders], ['Profit made', nshort(S.profit)], ['Deposited', nshort(S.deposited)], ['Avg order', nshort(S.avg)], ['Favourite', S.fav]].map(([l, v]) => (
              <div key={l} style={{ borderRadius: 16, padding: '8px 10px', background: 'rgba(255,255,255,.5)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.75 }}>{l}</div>
                <div className="num" style={{ fontSize: 17, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v}</div>
              </div>
            ))}
          </div>
          {S.failed > 0 && <p style={{ marginTop: 10, fontSize: 13, fontWeight: 700, color: '#B3261E' }}>{S.failed} failed transaction{S.failed > 1 ? 's' : ''}</p>}
          <p style={{ marginTop: 10, fontSize: 12, fontWeight: 600, opacity: 0.65 }}>All-time on the server: {d.stats?.transactionCount ?? '—'} transactions, {naira(d.stats?.totalVolume)}.</p>
        </Card>

        <Card title={`Transactions (${all.length})`}>
          <Chips value={cat} onChange={(v) => { setCat(v); setShown(40); }} options={S.cats.map((x) => [x, x === 'all' ? 'All' : catName(x)])} />
          <div style={{ marginTop: 6 }}>
            {!list.length && <Empty>No transactions here.</Empty>}
            {list.slice(0, shown).map((t, k) => <TxRow key={t.id} t={t} onOpen={setOpen} last={k === Math.min(shown, list.length) - 1} />)}
          </div>
          {list.length > shown && <button type="button" className="btn ghost g block small" style={{ marginTop: 10 }} onClick={() => setShown(shown + 60)}>Show more</button>}
          {d.stats?.transactionCount > all.length && <p style={{ marginTop: 10, fontSize: 12, fontWeight: 600, opacity: 0.65 }}>Showing {all.length} of {d.stats.transactionCount}. Their full history plugs in with the new backend.</p>}
        </Card>

        <Card title="Activity">
          {!(d.activityLogs || []).length && <Empty>No activity logged.</Empty>}
          {(d.activityLogs || []).map((l, k) => (
            <div key={l.id || k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 0', borderBottom: k < d.activityLogs.length - 1 ? '1px solid var(--line)' : 0, fontSize: 14 }}>
              <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontWeight: 800 }}>{l.action}</span><span style={{ fontSize: 12, fontWeight: 600, opacity: 0.7 }}>{l.device_type} · {l.ip_address}</span></span>
              <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, opacity: 0.7 }}>{ago(l.created_at)}</span>
            </div>
          ))}
        </Card>
      </div>

      <TxSheet t={open} onClose={() => setOpen(null)} />
      <MoneySheet type={money} user={u} onClose={() => setMoney(null)} onDone={() => { load(); refresh(); }} />
      <Confirm open={block} onClose={() => setBlock(false)} danger={!blocked} title={blocked ? `Unblock ${u.firstName || 'this user'}?` : `Block ${u.firstName || 'this user'}?`}
        body={blocked ? 'They can sign in and buy again.' : 'They won’t be able to sign in or buy anything until you unblock them.'} action={blocked ? 'Unblock' : 'Block'}
        onConfirm={async () => { const status = blocked ? 'active' : 'blocked'; await call(`/users/${u.id}/status`, { method: 'PATCH', body: { status } }); say(blocked ? 'Unblocked.' : 'Blocked.'); load(); if (listRow) patch({ users: users.map((x) => (x.id === listRow.id ? { ...x, status } : x)) }); }} />
      <DeleteSheet open={del} user={u} onClose={() => setDel(false)} onDone={() => { patch({ users: users.filter((x) => String(x.id) !== String(u.id)) }); say('Account deleted.'); nav('/admin/users'); }} />
    </>
  );
}

function MoneySheet({ type, user, onClose, onDone }) {
  const { call, say } = useAdmin();
  const [kind, setKind] = useState(type);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (type) { setKind(type); setAmount(''); setReason(''); setErr(''); } }, [type]);
  const go = async () => {
    const a = num(amount);
    if (a <= 0) return setErr('Enter an amount.');
    if (!reason.trim()) return setErr('Add a reason. It shows in the logs.');
    if (kind === 'debit' && a > num(user.balance)) return setErr(`They only have ${naira(user.balance)}.`);
    setBusy(true); setErr('');
    try { await call(`/users/${user.id}/balance`, { method: 'POST', body: { type: kind, amount: a, reason: reason.trim() } }); say(`${kind === 'credit' ? 'Credited' : 'Debited'} ${naira(a)}.`); onDone(); onClose(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Sheet open={!!type} onClose={onClose} title={`${kind === 'credit' ? 'Credit' : 'Debit'} ${user.firstName || 'wallet'}`}>
      <Seg value={kind} onChange={setKind} options={[['credit', 'Add money'], ['debit', 'Take money']]} />
      <label style={{ display: 'block', marginTop: 14 }}><span className="lbl">Amount</span><span className="fld g"><span style={{ fontWeight: 800 }}>₦</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} /></span></label>
      <label style={{ display: 'block', marginTop: 12 }}><span className="lbl">Reason</span><span className="fld g"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Refund for failed MTN data" /></span></label>
      <p style={{ marginTop: 10, fontSize: 13, fontWeight: 600, opacity: 0.75 }}>Wallet now {naira(user.balance)}{num(amount) > 0 ? ` → ${naira(num(user.balance) + (kind === 'credit' ? 1 : -1) * num(amount))}` : ''}</p>
      <p role="alert" className="msg err" style={{ marginTop: 6 }}>{err}</p>
      <Btn className="block" loading={busy} onClick={go} style={{ marginTop: 6 }}>{kind === 'credit' ? 'Add' : 'Take'} {num(amount) > 0 ? naira(amount) : 'money'}</Btn>
    </Sheet>
  );
}

function DeleteSheet({ open, user, onClose, onDone }) {
  const { call } = useAdmin();
  const [pw, setPw] = useState(''); const [em, setEm] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { if (open) { setPw(''); setEm(''); setErr(''); } }, [open]);
  const go = async () => {
    setBusy(true); setErr('');
    try { await call(`/users/${user.id}`, { method: 'DELETE', body: { password: pw, confirmEmail: em } }); onClose(); onDone(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Delete this account?">
      <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>This deletes {user.name || 'the account'} for good{num(user.balance) > 0 ? `, including the ${naira(user.balance)} in their wallet` : ''}. It can’t be undone.</p>
      <label style={{ display: 'block', marginTop: 14 }}><span className="lbl">Type their email: {user.email}</span><span className="fld g"><input value={em} onChange={(e) => setEm(e.target.value)} autoComplete="off" /></span></label>
      <label style={{ display: 'block', marginTop: 12 }}><span className="lbl">Admin password</span><span className="fld g"><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></span></label>
      <p role="alert" className="msg err" style={{ marginTop: 6 }}>{err}</p>
      <Btn className="block" loading={busy} disabled={!pw || em.trim().toLowerCase() !== String(user.email).toLowerCase()} onClick={go} style={{ marginTop: 6, background: '#C62828' }}>Delete account</Btn>
    </Sheet>
  );
}


