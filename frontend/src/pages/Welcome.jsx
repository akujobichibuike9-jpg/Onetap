// First open of the installed app: three steps, the shapes rearrange each time.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLook } from '../lib/look';
import { Logo } from '../components/ui';

const LAYOUTS = [
  [[8, 9, 52, 52, '50%', 0], [49, 20, 44, 44, '36px', 12], [10, 33, 38, 31, '999px 999px 0 0', 0], [64, 7, 23, 23, '50%', 0]],
  [[15, 12, 28, 28, '50%', 0], [51, 12, 28, 28, '50%', 0], [15, 27, 28, 28, '50%', 0], [51, 27, 28, 28, '30px', 18]],
  [[-15, 6, 77, 77, '50%', 0], [46, 23, 56, 31, '60px', -10], [64, 10, 21, 21, '20px', 30], [10, 34, 23, 23, '50%', 0]]
];
const COPY = [
  ['Airtime, data, bills. One tap.', 'Top up any network, pay for light and TV, and get it done in seconds.'],
  ['Travel light.', 'Travel eSIMs, a dollar card for the internet, and money to anyone in Africa.'],
  ['A new look every login.', 'Your home changes colour each time you come back. Pick a style or let us surprise you.']
];

const css = `
.wl{position:relative;min-height:100dvh;overflow:hidden}
.wl-art{position:absolute;left:50%;top:0;width:min(100vw,var(--col));height:min(56dvh,520px);transform:translateX(-50%)}
.wl-s{position:absolute;transition:left .8s cubic-bezier(.5,0,.2,1),top .8s cubic-bezier(.5,0,.2,1),width .8s cubic-bezier(.5,0,.2,1),height .8s cubic-bezier(.5,0,.2,1),border-radius .8s ease,transform .8s cubic-bezier(.5,0,.2,1)}
@keyframes wl-bob{0%{translate:0 0}100%{translate:0 -10px}}
.wl-card{position:absolute;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));max-width:calc(var(--col) - 24px);margin:0 auto;border-radius:36px;padding:28px 24px 24px;min-height:340px;display:flex;flex-direction:column}
`;

export default function Welcome() {
  const look = useLook();
  const [step, setStep] = useState(0);
  const last = step === 2;
  return (
    <div className="wl">
      <style>{css}</style>
      <div className="wl-art" aria-hidden="true">
        {LAYOUTS[step].map((p, i) => (
          <div key={i} className="wl-s" style={{ left: `${p[0]}%`, top: `${p[1] * 1.1}vh`, width: `min(${p[2]}vw, ${p[2] * 4.8}px)`, height: `min(${p[3]}vw, ${p[3] * 4.8}px)`, borderRadius: p[4], transform: `rotate(${p[5]}deg)`, background: look.c[i], animation: `wl-bob 3s ease-in-out -${i * 0.8}s infinite alternate` }} />
        ))}
      </div>
      <header style={{ position: 'relative', maxWidth: 'var(--col)', margin: '0 auto', padding: '20px 20px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: 64 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 24, fontWeight: 800, letterSpacing: '-0.04em' }}><Logo size={32} />onetap</span>
        {!last && <button type="button" className="chip g tap" onClick={() => setStep(2)}>Skip</button>}
      </header>
      <section className="wl-card g g-strong">
        <div style={{ display: 'flex', gap: 6 }} aria-label={`Step ${step + 1} of 3`}>
          {[0, 1, 2].map((i) => <span key={i} style={{ height: 8, borderRadius: 4, width: i === step ? 26 : 8, background: i === step ? '#111' : 'rgba(17,17,17,.2)', transition: 'width .3s' }} />)}
        </div>
        <h1 aria-live="polite" style={{ marginTop: 18, fontSize: 40, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1 }}>{COPY[step][0]}</h1>
        <p className="sub" style={{ marginTop: 12, fontSize: 16 }}>{COPY[step][1]}</p>
        <div style={{ flex: 1, minHeight: 20 }} />
        {last ? (
          <div style={{ display: 'grid', gap: 10 }}>
            <Link to="/signup" className="btn block tap">Create account</Link>
            <Link to="/login" style={{ height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700 }}>I already have an account</Link>
          </div>
        ) : (
          <button type="button" className="btn block" onClick={() => setStep(step + 1)}>Next</button>
        )}
      </section>
    </div>
  );
}
