// Public landing page (onetapng.com). New palette on every visit.
import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { rollLook, useLook, shapeStyle } from '../lib/look';
import { Logo, Icon } from '../components/ui';

const css = `
.ld{position:relative;overflow:hidden;min-height:100dvh}
.ld-wrap{max-width:1280px;margin:0 auto;padding:0 20px}
.ld-nav{height:72px;display:flex;align-items:center;justify-content:space-between}
.ld-links{display:none;gap:32px;font-size:16px;font-weight:700}
.ld-hero{display:grid;gap:28px;padding-top:12px}
.ld-h1{font-size:clamp(52px,9vw,100px);font-weight:800;letter-spacing:-.06em;line-height:.93}
.ld-p{font-size:clamp(17px,1.6vw,21px);font-weight:600;line-height:1.45;max-width:540px;margin-top:18px}
.ld-cta{display:flex;flex-direction:column;gap:10px;margin-top:26px}
.ld-art{position:relative;height:340px}
.ld-sec{padding-top:64px}
.ld-h2{font-size:clamp(34px,4.4vw,56px);font-weight:800;letter-spacing:-.05em;line-height:1.02}
.ld-svc{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:22px}
.ld-sv{height:104px;border-radius:24px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;font-size:13px;font-weight:700;text-align:center}
.ld-steps{display:grid;gap:12px;margin-top:22px}
.ld-step{border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:6px}
.ld-step b{font-size:56px;font-weight:800;letter-spacing:-.05em;line-height:.9}
.ld-band{position:relative;overflow:hidden;margin-top:72px;border-radius:36px;background:#111;color:#fff;padding:32px 24px}
.ld-phones{display:flex;gap:12px;justify-content:center;margin-top:28px}
.ld-foot{display:flex;flex-direction:column;gap:10px;padding:32px 0 40px;font-size:13px;font-weight:600}
@media (min-width:900px){
 .ld-wrap{padding:0 64px}
 .ld-links{display:flex;align-items:center}
 .ld-nav{height:96px}
 .ld-hero{grid-template-columns:1.1fr 1fr;align-items:center;min-height:640px}
 .ld-cta{flex-direction:row}
 .ld-art{height:600px}
 .ld-svgrid{display:grid;grid-template-columns:400px 1fr;gap:60px}
 .ld-svc{margin-top:0}
 .ld-sv{flex-direction:row;justify-content:flex-start;padding:0 24px;font-size:18px;height:112px}
 .ld-steps{grid-template-columns:repeat(3,1fr)}
 .ld-step{height:230px}
 .ld-step p:first-of-type{margin-top:auto}
 .ld-band{display:grid;grid-template-columns:1fr auto;align-items:center;padding:64px 60px}
 .ld-phones{margin-top:0}
 .ld-foot{flex-direction:row;justify-content:space-between}
}
@keyframes ld-fl{0%{translate:0 0}100%{translate:0 -12px}}
`;

const SERVICES = ['Airtime', 'Data', 'Electricity', 'Cable TV', 'Travel eSIMs', 'Dollar card', 'Send abroad', 'Exam PINs', 'Betting'];
const KINDS = ['circle', 'square', 'tri', 'half'];

export default function Landing() {
  useState(() => rollLook());
  const look = useLook();
  const c = look.c;
  const wide = typeof window !== 'undefined' && window.innerWidth >= 900;
  const k = wide ? 1 : 0.68;
  const loggedIn = !!localStorage.getItem('token');
  // Opened as an installed app: skip the marketing page.
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone);
  if (standalone) return <Navigate to={loggedIn ? '/home' : '/welcome'} replace />;
  const others = [1, 2, 3].map((k) => [['#ECEAF3', '#7B61FF', '#FF7A00'], ['#F2EEE4', '#FF8FB1', '#00A86B'], ['#E9EEE8', '#FF4F9A', '#1F6FFF']][(k + look.seed) % 3]);

  return (
    <div className="ld">
      <style>{css}</style>
      <div role="status" style={{ background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '10px 18px', fontSize: 14, fontWeight: 600, lineHeight: 1.35, textAlign: 'center' }}>
        <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: '#FFB020', flex: 'none' }} />
        <span>We’re still under construction. Some services aren’t ready yet.</span>
      </div>
      <div className="ld-wrap">
        <nav className="ld-nav" aria-label="Site">
          <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 28, fontWeight: 800, letterSpacing: '-0.04em' }}><Logo size={38} />onetap</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
            <div className="ld-links"><a href="#services">Services</a><a href="#how">How it works</a><a href="mailto:support@onetapng.com">Support</a></div>
            <Link to={loggedIn ? '/home' : '/login'} className="g tap" style={{ height: 46, padding: '0 20px', borderRadius: 23, display: 'flex', alignItems: 'center', fontWeight: 700 }}>{loggedIn ? 'Open app' : 'Log in'}</Link>
          </div>
        </nav>

        <header className="ld-hero">
          <div className="rise">
            <h1 className="ld-h1">Airtime, data, bills. One tap.</h1>
            <p className="ld-p">Top up any network, pay for light and TV, get a travel eSIM or a dollar card, and send money across Africa. Done in seconds, from one wallet.</p>
            <div className="ld-cta">
              <Link to={loggedIn ? '/home' : '/signup'} className="btn tap" style={{ height: 62, borderRadius: 31 }}>{loggedIn ? 'Open OneTap' : 'Create free account'}</Link>
              {!loggedIn && <Link to="/login" className="btn ghost g tap" style={{ height: 62, borderRadius: 31 }}>I have an account</Link>}
            </div>
          </div>
          <div className="ld-art" aria-hidden="true">
            <div style={{ position: 'absolute', left: '4%', top: '6%', animation: 'd1 20s ease-in-out -4s infinite alternate' }}><div style={shapeStyle('circle', 320 * k, c[0])} /></div>
            <div style={{ position: 'absolute', right: '2%', top: 0, animation: 'd2 23s ease-in-out -9s infinite alternate' }}><div style={{ ...shapeStyle('square', 240 * k, c[1]), transform: 'rotate(12deg)' }} /></div>
            <div style={{ position: 'absolute', left: '8%', bottom: '4%', animation: 'd2 21s ease-in-out -3s infinite alternate' }}><div style={shapeStyle('half', 260 * k, c[2])} /></div>
            <div style={{ position: 'absolute', right: '10%', bottom: '8%', animation: 'd1 18s ease-in-out -7s infinite alternate' }}><div style={shapeStyle('tri', 160 * k, c[3])} /></div>
            <div className="g" style={{ position: 'absolute', left: '50%', top: '50%', width: 'min(360px, 76%)', transform: 'translate(-50%,-50%)', borderRadius: 30, padding: '24px 26px', animation: 'ld-fl 3.5s ease-in-out infinite alternate' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span style={{ fontSize: 14, fontWeight: 700 }}>MTN data · 2GB</span><span style={{ height: 28, padding: '0 12px', borderRadius: 14, background: '#111', color: '#fff', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center' }}>Done</span></div>
              <div className="num" style={{ fontSize: 'clamp(44px, 6vw, 64px)', fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1, marginTop: 8 }}>₦750</div>
              <div style={{ fontSize: 14, fontWeight: 600, marginTop: 8 }}>Sent to Mum in 4 seconds</div>
            </div>
          </div>
        </header>

        <section id="services" className="ld-sec ld-svgrid">
          <div><h2 className="ld-h2">Everything you pay for, in one place.</h2><p className="ld-p">Bills at home, data abroad, dollars for the internet.</p></div>
          <div className="ld-svc">
            {SERVICES.map((n, i) => (
              <div key={n} className="ld-sv g"><span aria-hidden="true" style={{ ...shapeStyle(KINDS[i % 4], 32, c[i % 4]), height: KINDS[i % 4] === 'half' ? 16 : 32, flex: 'none' }} />{n}</div>
            ))}
          </div>
        </section>

        <section id="how" className="ld-sec">
          <h2 className="ld-h2">Three taps. That’s it.</h2>
          <div className="ld-steps">
            {[['Add money', 'Transfer to your own account number. It lands in your wallet instantly.'], ['Pick what you need', 'Airtime, data, light, TV, eSIMs and more, for you or anyone you save.'], ['Tap. Done.', 'If anything fails, your money comes straight back. Automatically.']].map(([t, d], i) => (
              <div key={t} className="ld-step g"><b style={{ color: c[i] }}>{i + 1}</b><p style={{ fontSize: 20, fontWeight: 800 }}>{t}</p><p style={{ fontSize: 16, fontWeight: 500, lineHeight: 1.45 }}>{d}</p></div>
            ))}
          </div>
        </section>

        <section className="ld-band">
          <span aria-hidden="true" style={{ position: 'absolute', right: -60, top: -60, ...shapeStyle('circle', 200, c[0]) }} />
          <div style={{ position: 'relative', maxWidth: 560 }}>
            <h2 className="ld-h2" style={{ color: '#fff' }}>A new look every time you log in.</h2>
            <p className="ld-p">Your home changes colour and shape each visit. Pick a style you love, or let us surprise you.</p>
            <Link to={loggedIn ? '/home' : '/signup'} className="btn tap" style={{ marginTop: 28, background: '#fff', color: '#111', height: 62, borderRadius: 31 }}>{loggedIn ? 'Open OneTap' : 'Create free account'}</Link>
          </div>
          <div className="ld-phones" aria-hidden="true">
            {others.map(([bg, a, b], i) => (
              <div key={i} style={{ position: 'relative', width: 120, height: 240, borderRadius: 26, overflow: 'hidden', background: bg, border: '4px solid #fff', transform: `rotate(${[-6, 0, 6][i]}deg) translateY(${[12, 0, 12][i]}px)` }}>
                <span style={{ position: 'absolute', left: -24, top: 70, width: 104, height: 104, borderRadius: '50%', background: a }} />
                <span style={{ position: 'absolute', right: -20, top: 130, width: 80, height: 80, borderRadius: 20, background: b, transform: 'rotate(14deg)' }} />
                <span style={{ position: 'absolute', left: 10, right: 10, top: 36, height: 52, borderRadius: 14, background: 'rgba(255,255,255,.6)' }} />
              </div>
            ))}
          </div>
        </section>

        <footer className="ld-foot">
          <p>OneTap by Chivera · © {new Date().getFullYear()} Chivera Technologies Ltd</p>
          <div style={{ display: 'flex', gap: 22, fontWeight: 700 }}><Link to="/privacy">Privacy</Link><a href="mailto:support@onetapng.com">Support</a><Link to="/login" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>Log in <Icon name="chev" size={14} /></Link></div>
        </footer>
      </div>
    </div>
  );
}
