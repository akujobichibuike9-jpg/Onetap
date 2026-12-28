import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Btn, Icon, TopBar } from '../../components/ui';
import { useAdmin, naira, ago, fullName, stamp } from './data';
import { Head, Seg, Chips, Avatar, Pill, Confirm, Card, Empty } from './kit';
import { MyRequests } from './SupportUser';

export default function Inbox() {
  const [params, setParams] = useSearchParams();
  const view = params.get('v') || 'support';
  const { counts, isAdmin } = useAdmin();
  return (
    <>
      <Head title="Inbox" />
      <div style={{ marginTop: 14 }}>
        <Seg value={view} onChange={(v) => setParams({ v }, { replace: true })} options={[['support', `Support${counts.unread ? ` · ${counts.unread}` : ''}`], isAdmin ? ['approvals', `Approvals${counts.pending ? ` · ${counts.pending}` : ''}`] : ['approvals', 'My requests']]} />
      </div>
      {view === 'support' ? <Conversations /> : isAdmin ? <Approvals /> : <MyRequests />}
    </>
  );
}

function Conversations() {
  const nav = useNavigate();
  const { call, root } = useAdmin();
  const [list, setList] = useState(null);
  useEffect(() => {
    const load = () => call('/support/conversations').then((r) => setList(r.conversations || [])).catch(() => setList((l) => l || []));
    load(); const t = setInterval(load, 15000); return () => clearInterval(t);
  }, [call]);
  return (
    <section className="g" style={{ marginTop: 14, borderRadius: 26, padding: '0 14px' }}>
      {list === null && <Empty>Loading chats…</Empty>}
      {list?.length === 0 && <Empty>No support chats yet.</Empty>}
      {list?.map((c, k) => (
        <button key={c.user_id} type="button" className="row tap" onClick={() => nav(`${root}/inbox/${c.user_id}`)} style={{ width: '100%', gap: 12, border: 0, borderBottom: k < list.length - 1 ? '1px solid var(--line)' : 0, background: 'none', textAlign: 'left' }}>
          <Avatar user={c} id={c.user_id} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span style={{ fontSize: 15, fontWeight: 800 }}>{fullName(c)}</span><span style={{ fontSize: 12, fontWeight: 700, opacity: 0.7 }}>{ago(c.last_message_time)}</span></span>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
              <span style={{ fontSize: 13, fontWeight: c.unread_count ? 800 : 600, opacity: c.unread_count ? 1 : 0.7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.last_message}</span>
              {c.unread_count > 0 && <span style={{ flex: 'none', minWidth: 22, height: 22, borderRadius: 11, background: '#E5243B', color: '#fff', fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 6px' }}>{c.unread_count}</span>}
            </span>
          </span>
        </button>
      ))}
    </section>
  );
}

const VERB = { credit: 'Credit', debit: 'Debit', delete: 'Delete account of', suspend: 'Block', unsuspend: 'Unblock', activate: 'Unblock' };
function Approvals() {
  const nav = useNavigate();
  const { call, say, loadCounts, refresh } = useAdmin();
  const [filter, setFilter] = useState('pending');
  const [list, setList] = useState(null);
  const [ask, setAsk] = useState(null);
  const load = useCallback(() => call(`/action-requests?status=${filter}`).then((r) => setList(r.requests || [])).catch(() => setList([])), [call, filter]);
  useEffect(() => { setList(null); load(); }, [load]);
  return (
    <>
      <div style={{ marginTop: 12 }}><Chips value={filter} onChange={setFilter} options={[['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['all', 'All']]} /></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
        {list === null && <Empty>Loading…</Empty>}
        {list?.length === 0 && <Card><Empty>{filter === 'pending' ? 'Nothing waiting for you.' : 'Nothing here.'}</Empty></Card>}
        {list?.map((r) => (
          <Card key={r.id}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em' }}>{VERB[r.action_type] || r.action_type} {r.user_name}{r.amount ? ` · ${naira(r.amount)}` : ''}</div>
                <div style={{ fontSize: 13, fontWeight: 600, opacity: 0.75, marginTop: 2 }}>{r.user_email} · wallet {naira(r.user_balance)}</div>
              </div>
              <Pill status={r.status} />
            </div>
            {r.reason && <p style={{ marginTop: 10, padding: '10px 12px', borderRadius: 14, background: 'rgba(255,255,255,.55)', fontSize: 14, fontWeight: 600 }}>“{r.reason}”</p>}
            <p style={{ marginTop: 8, fontSize: 12, fontWeight: 700, opacity: 0.65 }}>{r.requested_by_name || r.requested_by ? `From ${r.requested_by_name || r.requested_by} · ` : ''}{stamp(r.created_at)}{r.reviewed_at ? ` · reviewed ${ago(r.reviewed_at)}` : ''}</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              {r.status === 'pending' && <button type="button" className="btn small" onClick={() => setAsk({ r, ok: true })}>Approve</button>}
              {r.status === 'pending' && <button type="button" className="btn small ghost g" onClick={() => setAsk({ r, ok: false })}>Reject</button>}
              {r.target_user_id && <button type="button" className="btn small ghost g" onClick={() => nav(`/admin/users/${r.target_user_id}`)}>Open user</button>}
            </div>
          </Card>
        ))}
      </div>
      <Confirm open={!!ask} onClose={() => setAsk(null)} danger={ask?.ok && ['debit', 'delete'].includes(ask?.r.action_type)}
        title={ask?.ok ? 'Approve and run it now?' : 'Reject this request?'}
        body={ask ? `${VERB[ask.r.action_type] || ask.r.action_type} ${ask.r.user_name}${ask.r.amount ? ` · ${naira(ask.r.amount)}` : ''}.${ask.ok ? ' This happens immediately.' : ''}` : ''}
        action={ask?.ok ? 'Approve' : 'Reject'}
        onConfirm={async () => { await call(`/action-requests/${ask.r.id}/${ask.ok ? 'approve' : 'reject'}`, { method: 'POST', idemKey: `req-${ask.r.id}-${ask.ok ? 'approve' : 'reject'}` }); say(ask.ok ? 'Approved and done.' : 'Rejected.'); load(); loadCounts(); if (ask.ok) refresh(); }} />
    </>
  );
}

export function Conversation() {
  const { userId } = useParams();
  const nav = useNavigate();
  const { call, loadCounts, say, users, root, isAdmin } = useAdmin();
  const [msgs, setMsgs] = useState(null);
  const [who, setWho] = useState(null);
  const [inp, setInp] = useState('');
  const [busy, setBusy] = useState(false);
  const [clear, setClear] = useState(false);
  const end = useRef(null);
  const load = useCallback(() => call(`/support/messages/${userId}`).then((r) => { setMsgs(r.messages || []); setWho(r.user || null); loadCounts(); }).catch(() => setMsgs((m) => m || [])), [call, userId, loadCounts]);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs?.length]);
  const u = who || users.find((x) => String(x.id) === String(userId)) || {};
  const send = async () => {
    const text = inp.trim(); if (!text) return;
    setBusy(true);
    try { const r = await call('/support/send', { method: 'POST', body: { userId: Number(userId) || userId, message: text } }); setMsgs((m) => [...(m || []), r.message || { id: Date.now(), sender: 'admin', message: text, created_at: new Date().toISOString() }]); setInp(''); }
    catch (e) { say(e.message, true); }
    setBusy(false);
  };
  return (
    <>
      <TopBar title={fullName(u)} onBack={() => nav(`${root}/inbox`)} right={isAdmin && <button type="button" className="g icon-btn tap" aria-label="Clear chat" onClick={() => setClear(true)}><Icon name="trash" size={18} /></button>} />
      <button type="button" className="g tap" onClick={() => nav(`${root}/users/${userId}`)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', marginTop: 14, borderRadius: 22, padding: '10px 14px', border: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
        <Avatar user={u} id={userId} size={40} />
        <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>{fullName(u)}</span><span style={{ fontSize: 13, fontWeight: 600, opacity: 0.7 }}>{u.email}{u.phone ? ` · ${u.phone}` : ''}</span></span>
        <span style={{ fontSize: 13, fontWeight: 800 }}>Profile</span>
      </button>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16, paddingBottom: 110 }} aria-live="polite">
        {msgs === null && <Empty>Loading…</Empty>}
        {msgs?.length === 0 && <Empty>No messages yet. Say hello.</Empty>}
        {msgs?.map((m) => {
          const me = m.sender === 'admin';
          return (
            <div key={m.id} style={{ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
              <div className={me ? '' : 'g'} style={{ padding: '12px 16px', borderRadius: me ? '22px 22px 6px 22px' : '22px 22px 22px 6px', background: me ? '#111' : undefined, color: me ? '#fff' : '#111', fontSize: 15, fontWeight: 600, lineHeight: 1.4, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.message}</div>
              <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.6, marginTop: 4, textAlign: me ? 'right' : 'left', padding: '0 6px' }}>{stamp(m.created_at)}</div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(20px + env(safe-area-inset-bottom))', zIndex: 25 }}>
        <div style={{ maxWidth: 720, margin: '0 auto', padding: '0 16px' }}>
          <span className="fld g g-strong" style={{ borderRadius: 30, height: 60 }}>
            <input placeholder="Reply as OneTap support" value={inp} onChange={(e) => setInp(e.target.value)} aria-label="Reply" />
            <Btn type="submit" className="small" loading={busy} disabled={!inp.trim()} aria-label="Send" style={{ width: 44, padding: 0 }}><Icon name="send" size={18} stroke={2.4} /></Btn>
          </span>
        </div>
      </form>
      <Confirm open={clear} onClose={() => setClear(false)} danger title="Clear this chat?" body="Deletes every message with this user. It can’t be undone." action="Clear chat"
        onConfirm={async () => { await call(`/support/conversation/${userId}`, { method: 'DELETE' }); setMsgs([]); say('Chat cleared.'); }} />
    </>
  );
}
