import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useLook, ink } from '../lib/look';
import { Screen, TopBar, Icon, Btn } from '../components/ui';
import { when } from '../lib/data';

// Talk to a human. Messages: { id, sender: 'user' | 'admin', message, created_at }
export default function Support() {
  const look = useLook();
  const nav = useNavigate();
  const [msgs, setMsgs] = useState(null);
  const [inp, setInp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef(null);

  const load = async () => {
    try { const r = await api.get('/support/messages'); setMsgs(r.data.messages || []); } catch { setMsgs((m) => m || []); }
  };
  useEffect(() => {
    load();
    api.put('/support/read').catch(() => {});
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  const send = async () => {
    const text = inp.trim();
    if (!text || busy) return;
    setInp(''); setErr(''); setBusy(true);
    setMsgs((m) => [...(m || []), { id: `tmp${Date.now()}`, sender: 'user', message: text, created_at: new Date().toISOString() }]);
    try { await api.post('/support/send', { message: text }); } catch { setErr('That didn’t send. Check your connection and try again.'); setInp(text); }
    setBusy(false);
  };

  const c = look.c[1];
  return (
    <Screen className="chat-col" salt={241} shapes={3}>
      <TopBar title="Support" />
      <div style={{ marginTop: 18, borderRadius: 26, padding: '18px 18px', background: c, color: ink(c) }}>
        <div style={{ fontSize: 20, fontWeight: 800 }}>Talk to a person</div>
        <p style={{ marginTop: 6, fontSize: 14, fontWeight: 600, opacity: 0.85 }}>Our team usually replies within a few hours. For a failed payment, add the reference from your receipt.</p>
        <button type="button" className="btn small" onClick={() => nav('/history')} style={{ marginTop: 12, background: ink(c), color: c }}>Find a reference</button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18, paddingBottom: 110 }} aria-live="polite">
        {msgs === null && <p className="sub">Loading your messages…</p>}
        {msgs?.length === 0 && <p className="sub" style={{ textAlign: 'center', marginTop: 20 }}>No messages yet. Say hi and tell us what happened.</p>}
        {msgs?.map((m) => {
          const me = m.sender === 'user';
          return (
            <div key={m.id} className="bubble" style={{ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
              {!me && <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 4, marginLeft: 6 }}>OneTap support</div>}
              <div className={me ? '' : 'g'} style={{ padding: '12px 16px', borderRadius: me ? '22px 22px 6px 22px' : '22px 22px 22px 6px', background: me ? '#111' : undefined, color: me ? '#fff' : '#111', fontSize: 15, fontWeight: 600, lineHeight: 1.4, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.message}</div>
              <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.6, marginTop: 4, textAlign: me ? 'right' : 'left', padding: '0 6px' }}>{when(m.created_at)}</div>
            </div>
          );
        })}
        {err && <p className="msg err" role="alert">{err}</p>}
        <div ref={end} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="dock" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(20px + env(safe-area-inset-bottom))', zIndex: 10 }}>
        <div style={{ maxWidth: 'var(--col)', margin: '0 auto', padding: '0 16px' }}>
          <span className="fld g" style={{ borderRadius: 30, height: 60 }}>
            <input placeholder="Type your message" value={inp} onChange={(e) => setInp(e.target.value)} aria-label="Message support" maxLength={1000} />
            <Btn type="submit" className="small" loading={busy} disabled={!inp.trim()} aria-label="Send" style={{ width: 44, padding: 0 }}><Icon name="send" size={18} stroke={2.4} /></Btn>
          </span>
        </div>
      </form>
    </Screen>
  );
}
