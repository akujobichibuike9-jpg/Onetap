// Runs a purchase with a fun wait, then celebrates (or explains) the result.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, Navigate } from 'react-router-dom';
import { Shapes, Icon, naira } from '../components/ui';
import { useLook, ink } from '../lib/look';
import { useUser } from '../lib/user';
import api, { errMsg } from '../lib/api';

const css = `
.py{position:fixed;inset:0;display:flex;flex-direction:column}
.py-glass{position:absolute;inset:0;background:rgba(255,255,255,.55);-webkit-backdrop-filter:blur(30px) saturate(170%);backdrop-filter:blur(30px) saturate(170%)}
.py-in{position:relative;flex:1;width:100%;max-width:var(--col);margin:0 auto;padding:28px 24px calc(24px + env(safe-area-inset-bottom));display:flex;flex-direction:column}
@keyframes py-fill{0%{width:6%}100%{width:92%}}
@keyframes py-c{0%{transform:translate(0,0) rotate(0) scale(0)}12%{transform:translate(calc(var(--dx)*.25),calc(var(--up)*-1)) rotate(calc(var(--sp)*.3)) scale(1)}100%{transform:translate(var(--dx),var(--fall)) rotate(var(--sp)) scale(1);opacity:0}}
`;

export default function Paying() {
  const { state } = useLocation();
  const nav = useNavigate();
  const look = useLook();
  const { refreshUser } = useUser();
  const [phase, setPhase] = useState('sending');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const started = useRef(false);
  // One key per payment: the same payment opened twice within 15s (a double tap) reuses the key, so the server runs it once.
  const key = useMemo(() => {
    const fp = JSON.stringify([state?.req?.url, state?.req?.body]);
    let keys = {}; try { keys = JSON.parse(sessionStorage.getItem('ot_pay_keys') || '{}'); } catch { /* fresh */ }
    const now = Date.now();
    for (const k of Object.keys(keys)) if (now - keys[k].at > 15000) delete keys[k];
    const k = keys[fp]?.key || `${now}-${Math.random().toString(36).slice(2, 10)}`;
    keys[fp] = { key: k, at: keys[fp]?.at || now };
    try { sessionStorage.setItem('ot_pay_keys', JSON.stringify(keys)); } catch { /* ignore */ }
    return k;
  }, [state]);
  const confetti = useMemo(() => Array.from({ length: 48 }, (_, i) => ({ c: look.c[i % 4], w: 7 + Math.random() * 9, round: Math.random() > .5, dx: (Math.random() - .5) * 460, up: 120 + Math.random() * 260, fall: 300 + Math.random() * 400, sp: Math.random() * 900 - 450, t: 1.3 + Math.random() * .6 })), [look.c]);

  useEffect(() => {
    if (!state?.req || started.current) return; // guard against running a payment twice
    started.current = true;
    const t0 = Date.now();
    const t1 = setTimeout(() => setPhase('confirming'), 900);
    const body = { ...state.req.body, idempotencyKey: key };
    // New endpoints can name an old one to use if the server hasn't got the new route yet (a plain 404, no error code).
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const post = async (url, tries = 0) => {
      try { return await api.post(url, body, { headers: { 'Idempotency-Key': key } }); }
      catch (e) {
        // The same payment is already running (a double tap): wait for its answer instead of running it again.
        if (e?.response?.status === 409 && e.response.data?.code === 'in_progress' && tries < 45) { await wait(2000); return post(url, tries + 1); }
        throw e;
      }
    };
    const send = () => post(state.req.url).catch((e) => {
      if (state.req.fallbackUrl && e?.response?.status === 404 && !e.response.data?.code) return post(state.req.fallbackUrl);
      throw e;
    });
    send()
      .then(async (r) => { await new Promise((res) => setTimeout(res, Math.max(0, 2200 - (Date.now() - t0)))); setResult(r.data); setPhase(r.data?.pending ? 'pending' : 'done'); refreshUser(); })
      .catch(async (e) => { await new Promise((res) => setTimeout(res, Math.max(0, 1400 - (Date.now() - t0)))); setError(errMsg(e, 'The purchase didn’t go through.')); setPhase('failed'); refreshUser(); })
      .finally(() => clearTimeout(t1));
  }, [state, key, refreshUser]);

  if (!state?.req) return <Navigate to="/home" replace />;
  const ref = result?.reference;

  return (
    <div className="py" style={{ background: look.bg }}>
      <style>{css}</style>
      <Shapes count={7} salt={31} />
      <div className="py-glass" />
      <div className="py-in">
        {(phase === 'sending' || phase === 'confirming') && (
          <section role="status" aria-live="polite" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28 }}>
            <div>
              <p style={{ fontSize: 15, fontWeight: 700 }}>{state.title}</p>
              <p className="num" style={{ fontSize: 64, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1, marginTop: 6 }}>{naira(state.amount)}</p>
              <p style={{ fontSize: 16, fontWeight: 600, marginTop: 8 }}>to {state.to}</p>
            </div>
            <div style={{ height: 10, borderRadius: 5, background: 'rgba(17,17,17,.1)', overflow: 'hidden' }}><div style={{ height: '100%', borderRadius: 5, background: '#111', animation: 'py-fill 4s cubic-bezier(.3,.6,.4,1) forwards' }} /></div>
            <ol style={{ listStyle: 'none', display: 'grid', gap: 12 }}>
              {[['Sent', true], ['Confirming with the network', phase === 'confirming'], ['Done', false]].map(([t, on], i) => (
                <li key={t} style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 16, fontWeight: 700, opacity: on || i === 0 ? 1 : .45 }}>
                  <span style={{ width: 26, height: 26, borderRadius: '50%', background: on ? look.c[i] : 'rgba(17,17,17,.12)', color: on ? ink(look.c[i]) : '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{on ? <Icon name="check" size={15} stroke={3} /> : null}</span>{t}
                </li>
              ))}
            </ol>
          </section>
        )}

        {phase === 'done' && (
          <section role="status" aria-live="polite" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
              <div className="pop" style={{ width: 96, height: 96, borderRadius: '50%', background: look.c[1], color: ink(look.c[1]), display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={46} stroke={3} /></div>
              <h1 style={{ marginTop: 24, fontSize: 64, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1 }}>Done!</h1>
              <p style={{ marginTop: 12, fontSize: 18, fontWeight: 600 }}><span className="num">{naira(state.amount)}</span> · {state.title} sent to {state.to}</p>
              {result?.newBalance != null && <p className="num" style={{ marginTop: 6, fontSize: 14, fontWeight: 600 }}>Wallet now {naira(result.newBalance)}</p>}
              {result?.pin && result.pin !== 'Check SMS for PIN' && (
                <button type="button" className="g" onClick={() => navigator.clipboard?.writeText(String(result.pin))} aria-label="Copy PIN" style={{ marginTop: 18, borderRadius: 20, padding: '14px 18px', border: 0, textAlign: 'center' }}>
                  <span style={{ display: 'block', fontSize: 12, fontWeight: 700 }}>Your PIN · tap to copy</span>
                  <span className="num" style={{ display: 'block', marginTop: 4, fontSize: 22, fontWeight: 800, letterSpacing: '0.06em', wordBreak: 'break-all' }}>{String(result.pin)}</span>
                  {result.serial && <span className="num" style={{ display: 'block', marginTop: 4, fontSize: 13, fontWeight: 700 }}>Serial {result.serial}</span>}
                </button>
              )}
              {result?.token && (
                <button type="button" className="g" onClick={() => navigator.clipboard?.writeText(String(result.token))} aria-label="Copy token" style={{ marginTop: 18, borderRadius: 20, padding: '14px 18px', border: 0, textAlign: 'center' }}>
                  <span style={{ display: 'block', fontSize: 12, fontWeight: 700 }}>Your token · tap to copy</span>
                  <span className="num" style={{ display: 'block', marginTop: 4, fontSize: 24, fontWeight: 800, letterSpacing: '0.06em' }}>{String(result.token).replace(/(\d{4})(?=\d)/g, '$1 ')}</span>
                </button>
              )}
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn" style={{ flex: 1 }} onClick={() => nav(state.again?.path || '/buy', { replace: true, state: { phone: state.again?.phone } })}>Pay again</button>
                <button type="button" className="btn ghost g" style={{ flex: 1 }} onClick={() => nav('/home', { replace: true })}>Back home</button>
              </div>
              {ref && <button type="button" onClick={() => nav(`/receipt/${ref}`, { replace: true })} style={{ height: 40, border: 0, background: 'none', fontSize: 15, fontWeight: 700 }}>View receipt</button>}
            </div>
            <div aria-hidden="true" style={{ position: 'fixed', left: '50%', top: '42%', pointerEvents: 'none' }}>
              {confetti.map((p, i) => <span key={i} style={{ '--dx': `${p.dx}px`, '--up': `${p.up}px`, '--fall': `${p.fall}px`, '--sp': `${p.sp}deg`, position: 'absolute', width: p.w, height: p.round ? p.w : p.w * 1.6, borderRadius: p.round ? '50%' : 2, background: p.c, animation: `py-c ${p.t}s cubic-bezier(.2,.7,.4,1) forwards` }} />)}
            </div>
          </section>
        )}

        {phase === 'pending' && (
          <section role="status" aria-live="polite" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div className="pop" style={{ width: 84, height: 84, borderRadius: '50%', background: look.c[2], color: ink(look.c[2]), display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="refresh" size={38} stroke={2.6} /></div>
              <h1 style={{ marginTop: 24, fontSize: 48, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1 }}>On its way.</h1>
              <p style={{ marginTop: 12, fontSize: 17, fontWeight: 600, lineHeight: 1.4 }}><span className="num">{naira(state.amount)}</span> · {state.title} to {state.to}. The network is taking a little longer than usual.</p>
              <p style={{ marginTop: 10, fontSize: 14, fontWeight: 600, lineHeight: 1.4 }}>We’re checking it for you. If it doesn’t arrive, the money comes straight back to your wallet. You’ll see it in History.</p>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn" style={{ flex: 1 }} onClick={() => nav('/history', { replace: true })}>See History</button>
                <button type="button" className="btn ghost g" style={{ flex: 1 }} onClick={() => nav('/home', { replace: true })}>Back home</button>
              </div>
              {ref && <button type="button" onClick={() => nav(`/receipt/${ref}`, { replace: true })} style={{ height: 40, border: 0, background: 'none', fontSize: 15, fontWeight: 700 }}>View receipt</button>}
            </div>
          </section>
        )}

        {phase === 'failed' && (
          <section role="alert" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div className="pop" style={{ width: 84, height: 84, background: '#111', clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' }} />
              <h1 style={{ marginTop: 24, fontSize: 48, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1 }}>That didn’t go through.</h1>
              <p style={{ marginTop: 12, fontSize: 17, fontWeight: 600, lineHeight: 1.4 }}>{error}</p>
              <p style={{ marginTop: 10, fontSize: 14, fontWeight: 600 }}>If any money left your wallet, it comes straight back.</p>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn" style={{ flex: 1 }} onClick={() => nav(-1)}>Try again</button>
              <button type="button" className="btn ghost g" style={{ flex: 1 }} onClick={() => nav('/home', { replace: true })}>Back home</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
