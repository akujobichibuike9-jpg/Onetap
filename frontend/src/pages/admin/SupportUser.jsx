// Support staff view of a user: details, their transactions, and requests that go to the admin for approval.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLook, shapeStyle } from '../../lib/look';
import { Btn, TopBar } from '../../components/ui';
import { useAdmin, naira, num, fullName, ago, stamp, catName } from './data';
import { Card, Chips, Avatar, Pill, Sheet, Empty } from './kit';
import { TxRow, TxSheet } from './tx';

const ASK = { credit: 'Add money', debit: 'Take money', suspend: 'Block', activate: 'Unblock', delete: 'Delete account' };

export default function SupportUser() {
  const { id } = useParams();
  const nav = useNavigate();
  const look = useLook();
  const { users, txs } = useAdmin();
  const [cat, setCat] = useState('all');
  const [open, setOpen] = useState(null);
  const [ask, setAsk] = useState(null);
  const [shown, setShown] = useState(40);

  const u = users.find((x) => String(x.id) === String(id));
  const mine = useMemo(() => txs.filter((t) => String(t.user_id) === String(id)), [txs, id]);
  const who = u || (mine[0] ? { id, first_name: mine[0].first_name, last_name: mine[0].last_name, email: mine[0].email } : null);
  const cats = useMemo(() => ['all', ...new Set(mine.map((t) => t.category).filter(Boolean))], [mine]);
  const list = mine.filter((t) => cat === 'all' || t.category === cat);
  const blocked = u?.status === 'blocked';
  const c = look.c[(Number(id) || 0) % 4];

  if (!who) return (<><TopBar title="User" onBack={() => nav('/support/users')} /><Card style={{ marginTop: 18 }}><Empty>Search for this user on the Users tab first.</Empty></Card></>);

  return (
    <>
      <TopBar title="User" onBack={() => (window.history.length > 1 ? nav(-1) : nav('/support/users'))} />
      <div className="rise" style={{ position: 'relative', marginTop: 16 }}>
        <span aria-hidden="true" style={{ ...shapeStyle('blob', 140, c), position: 'absolute', right: -16, top: -22 }} />
        <section className="g g-strong" style={{ position: 'relative', borderRadius: 32, padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Avatar user={who} id={`${who.id}x`} size={52} />
            <div style={{ minWidth: 0 }}>
              <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.1 }}>{fullName(who)}</h1>
              <div style={{ marginTop: 4 }}><Pill status={u?.status || 'active'} /></div>
            </div>
          </div>
          <div style={{ marginTop: 14, fontSize: 14, fontWeight: 600, lineHeight: 1.6 }}>
            {who.email && <div>{who.email}</div>}
            {u?.phone && <div>{u.phone}</div>}
            {u?.created_at && <div style={{ opacity: 0.8 }}>Joined {stamp(u.created_at)}</div>}
          </div>
        </section>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8, marginTop: 12 }}>
        {[['Chat', () => nav(`/support/inbox/${id}`)], ['Add money', () => setAsk('credit')], ['Take money', () => setAsk('debit')], [blocked ? 'Unblock' : 'Block', () => setAsk(blocked ? 'activate' : 'suspend')], ['Delete', () => setAsk('delete')]].map(([l, fn]) => (
          <button key={l} type="button" className="g tap" onClick={fn} style={{ height: 50, borderRadius: 18, border: 0, font: 'inherit', fontSize: 13, fontWeight: 800, color: l === 'Delete' ? '#B3261E' : '#111', cursor: 'pointer' }}>{l}</button>
        ))}
      </div>
      <p style={{ marginTop: 8, fontSize: 12, fontWeight: 600, opacity: 0.7 }}>Money, block and delete are sent to the admin to approve.</p>

      <Card title={`Transactions (${mine.length})`} style={{ marginTop: 14 }}>
        <Chips value={cat} onChange={(v) => { setCat(v); setShown(40); }} options={cats.map((x) => [x, x === 'all' ? 'All' : catName(x)])} />
        <div style={{ marginTop: 6 }}>
          {!list.length && <Empty>No recent transactions.</Empty>}
          {list.slice(0, shown).map((t, k) => <TxRow key={t.id} t={t} onOpen={setOpen} last={k === Math.min(shown, list.length) - 1} />)}
        </div>
        {list.length > shown && <button type="button" className="btn ghost g block small" style={{ marginTop: 10 }} onClick={() => setShown(shown + 60)}>Show more</button>}
      </Card>

      <TxSheet t={open} onClose={() => setOpen(null)} />
      <RequestSheet type={ask} user={who} onClose={() => setAsk(null)} />
    </>
  );
}

function RequestSheet({ type, user, onClose }) {
  const { call, say } = useAdmin();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (type) { setAmount(''); setReason(''); setErr(''); } }, [type]);
  const money = type === 'credit' || type === 'debit';
  const go = async () => {
    if (money && num(amount) <= 0) return setErr('Enter an amount.');
    if (!reason.trim()) return setErr('Say why. The admin sees this.');
    setBusy(true); setErr('');
    try { await call('/request-action', { method: 'POST', body: { action_type: type, target_user_id: user.id, amount: money ? num(amount) : 0, reason: reason.trim() } }); say('Sent to the admin for approval.'); onClose(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Sheet open={!!type} onClose={onClose} title={`Request: ${ASK[type] || ''}`}>
      <p style={{ fontSize: 15, fontWeight: 600 }}>For {fullName(user)}. Nothing happens until the admin approves it.</p>
      {money && <label style={{ display: 'block', marginTop: 14 }}><span className="lbl">Amount</span><span className="fld g"><span style={{ fontWeight: 800 }}>₦</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} /></span></label>}
      <label style={{ display: 'block', marginTop: 12 }}><span className="lbl">Reason</span><span className="fld g"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={money ? 'e.g. Refund: MTN data failed, ref OT-700412' : 'e.g. Several accounts on one device'} /></span></label>
      <p role="alert" className="msg err" style={{ marginTop: 6 }}>{err}</p>
      <Btn className="block" loading={busy} onClick={go} style={{ marginTop: 6, background: type === 'delete' ? '#C62828' : undefined }}>Send request{money && num(amount) > 0 ? ` for ${naira(amount)}` : ''}</Btn>
    </Sheet>
  );
}

const VERB = { credit: 'Add', debit: 'Take', suspend: 'Block', activate: 'Unblock', unsuspend: 'Unblock', delete: 'Delete' };
export function MyRequests() {
  const nav = useNavigate();
  const { call } = useAdmin();
  const [list, setList] = useState(null);
  const load = useCallback(() => call('/my-requests').then((r) => setList(r.requests || [])).catch(() => setList([])), [call]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
      {list === null && <Empty>Loading…</Empty>}
      {list?.length === 0 && <Card><Empty>You haven’t sent any requests yet. Open a user to send one.</Empty></Card>}
      {list?.map((r) => (
        <Card key={r.id}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 800 }}>{VERB[r.action_type] || r.action_type}{['credit', 'debit'].includes(r.action_type) ? ` ${naira(r.amount)}` : ''} · {r.user_name}</div>
              <div style={{ fontSize: 13, fontWeight: 600, opacity: 0.75, marginTop: 2 }}>{r.user_email}</div>
            </div>
            <Pill status={r.status} />
          </div>
          {r.reason && <p style={{ marginTop: 10, padding: '10px 12px', borderRadius: 14, background: 'rgba(255,255,255,.55)', fontSize: 14, fontWeight: 600 }}>“{r.reason}”</p>}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.65 }}>Sent {ago(r.created_at)}{r.reviewed_at ? ` · reviewed ${ago(r.reviewed_at)}` : ''}</span>
            {r.target_user_id && <button type="button" className="chip g" onClick={() => nav(`/support/users/${r.target_user_id}`)}>Open user</button>}
          </div>
        </Card>
      ))}
    </div>
  );
}
