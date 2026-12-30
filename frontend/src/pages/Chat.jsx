// PAY ENGINE: chat to buy. Any purchase is shown as a card you confirm first.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon, Btn, naira } from '../components/ui';
import { useUser } from '../lib/user';
import { useLook, ink } from '../lib/look';
import api, { errMsg } from '../lib/api';

const QUICK = ['What’s my balance?', 'Buy 1GB MTN for me', '₦500 airtime to 0806 412 9461', 'Show my last purchase'];

function parse(reply) {
  const m = reply.match(/###ACTION###(.+?)###/s);
  if (!m) return { text: reply, action: null };
  let action = null; try { action = JSON.parse(m[1]); } catch { /* ignore */ }
  return { text: reply.replace(/###ACTION###.+?###/gs, '').trim(), action };
}
const describe = (a) => {
  const amt = a.amount ? ` · ${naira(a.amount)}` : '';
  const who = a.phone ? ` to ${a.phone}` : '';
  const what = { airtime: 'Airtime', data: `Data${a.size ? ` ${a.size}` : ''}` }[a.type] || String(a.type || 'Payment').replace(/_/g, ' ');
  return `${a.network ? `${String(a.network).toUpperCase()} ` : ''}${what}${who}${amt}`;
};

export default function Chat() {
  const nav = useNavigate();
  const look = useLook();
  const { user, refreshUser } = useUser();
  const [msgs, setMsgs] = useState([{ role: 'ai', text: `Hi ${(user?.name || '').split(' ')[0] || 'there'}, I’m PAY ENGINE. Tell me what to buy and I’ll line it up for you to confirm.` }]);
  const [inp, setInp] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  const send = async (text) => {
    const m = (text ?? inp).trim();
    if (!m || busy) return;
    setInp('');
    const history = msgs.slice(-10).map((x) => ({ role: x.role === 'ai' ? 'assistant' : 'user', text: x.text }));
    setMsgs((p) => [...p, { role: 'user', text: m }]);
    setBusy(true);
    try {
      const r = await api.post('/ai/chat', { message: m, history });
      const parsed = r.data.action ? { text: r.data.reply || '', action: r.data.action } : parse(r.data.reply || 'I’m not sure how to help with that.');
      if (parsed.action?.type === 'navigate') { setMsgs((p) => [...p, { role: 'ai', text: parsed.text || 'Taking you there.' }]); setTimeout(() => nav(`/${parsed.action.to}`), 700); }
      else setMsgs((p) => [...p, { role: 'ai', text: parsed.text, action: parsed.action, state: parsed.action ? 'pending' : undefined }]);
    } catch (e) { setMsgs((p) => [...p, { role: 'ai', text: errMsg(e, 'Something went wrong. Try again?'), bad: true }]); }
    setBusy(false);
  };

  const decide = async (i, ok) => {
    const a = msgs[i].action;
    setMsgs((p) => p.map((x, j) => (j === i ? { ...x, state: ok ? 'running' : 'cancelled' } : x)));
    if (!ok) return;
    try {
      const r = await api.post('/ai/execute', { action: a });
      setMsgs((p) => p.map((x, j) => (j === i ? { ...x, state: r.data.success ? 'done' : 'failed' } : x)).concat({ role: 'ai', text: r.data.message || (r.data.success ? 'Done.' : 'That didn’t go through.'), bad: !r.data.success }));
      refreshUser();
    } catch (e) {
      setMsgs((p) => p.map((x, j) => (j === i ? { ...x, state: 'failed' } : x)).concat({ role: 'ai', text: errMsg(e, 'That didn’t go through. Nothing was charged.'), bad: true }));
    }
  };

  return (
    <Screen className="chat-col" salt={181} shapes={3}>
      <TopBar title="PAY ENGINE" right={<span className="chip g num" style={{ height: 36 }}>{naira(user?.balance)}</span>} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18, paddingBottom: 90 }}>
        {msgs.map((m, i) => (
          <div key={i} className="rise bubble" style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '86%' }}>
            <div className={m.role === 'user' ? '' : 'g'} style={{ padding: '12px 16px', borderRadius: m.role === 'user' ? '22px 22px 6px 22px' : '22px 22px 22px 6px', background: m.role === 'user' ? '#111' : undefined, color: m.role === 'user' ? '#fff' : m.bad ? 'var(--bad)' : '#111', fontSize: 15, fontWeight: 600, lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>{m.text}</div>
            {m.action && (
              <div style={{ marginTop: 8, borderRadius: 22, padding: 14, background: look.c[0], color: ink(look.c[0]) }}>
                <p style={{ fontSize: 12, fontWeight: 700 }}>Confirm purchase</p>
                <p style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>{describe(m.action)}</p>
                {m.state === 'pending' ? (
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <button type="button" className="btn small" onClick={() => decide(i, true)} style={ink(look.c[0]) === '#FFFFFF' ? { background: '#fff', color: '#111' } : undefined}>Confirm</button>
                    <button type="button" className="btn small ghost" style={{ background: 'rgba(255,255,255,.6)' }} onClick={() => decide(i, false)}>Cancel</button>
                  </div>
                ) : <p style={{ marginTop: 8, fontSize: 13, fontWeight: 700 }}>{{ running: 'Working on it…', done: 'Done ✓', failed: 'Didn’t go through', cancelled: 'Cancelled' }[m.state]}</p>}
              </div>
            )}
          </div>
        ))}
        {busy && <div className="g" style={{ alignSelf: 'flex-start', padding: '14px 18px', borderRadius: 22, display: 'flex', gap: 6 }} aria-label="PAY ENGINE is typing">{[0, 1, 2].map((k) => <span key={k} style={{ width: 9, height: 9, borderRadius: '50%', background: look.c[k], animation: `bob .5s ease-in-out ${k * 0.12}s infinite alternate` }} />)}</div>}
        {msgs.length === 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            {QUICK.map((q) => <button key={q} type="button" className="chip g tap" onClick={() => send(q)}>{q}</button>)}
          </div>
        )}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="dock" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(20px + env(safe-area-inset-bottom))', zIndex: 10 }}>
        <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 16px' }}>
          <span className="fld g" style={{ borderRadius: 30, height: 60 }}>
            <input placeholder="Buy 2GB MTN for Mum…" value={inp} onChange={(e) => setInp(e.target.value)} aria-label="Message PAY ENGINE" />
            <Btn type="submit" className="small" loading={busy} disabled={!inp.trim()} aria-label="Send" style={{ width: 44, padding: 0 }}><Icon name="send" size={18} stroke={2.4} /></Btn>
          </span>
        </div>
      </form>
    </Screen>
  );
}
