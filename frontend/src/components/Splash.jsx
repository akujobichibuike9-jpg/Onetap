// Splash: the two halves of the bolt slam together and throw sparks.
import { useEffect, useMemo, useState } from 'react';
import { TOP, BOT } from './ui';

const css = `
.sp-root{position:fixed;inset:0;z-index:100;background:#111;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;transition:opacity .35s ease}
.sp-mark{position:relative;width:200px;height:200px}
.sp-half{position:absolute;inset:0;transition:transform .43s cubic-bezier(.6,0,1,.7)}
@keyframes sp-jolt{0%{transform:scale(1)}25%{transform:scale(1.09) rotate(-2deg)}55%{transform:scale(.97) rotate(1deg)}100%{transform:scale(1)}}
.sp-jolt{animation:sp-jolt .35s ease-out}
@keyframes sp-spark{0%{opacity:1;transform:translateX(4px) scaleX(1)}70%{opacity:1}100%{opacity:0;transform:translateX(var(--d)) scaleX(.15)}}
@keyframes sp-ember{0%{opacity:1;transform:translate(0,0)}100%{opacity:0;transform:translate(var(--x),var(--y))}}
@keyframes sp-flash{0%{opacity:.95;transform:scale(.2)}100%{opacity:0;transform:scale(3.2)}}
.sp-word{font-size:42px;font-weight:800;letter-spacing:-.05em;margin-top:26px;transition:opacity .45s ease,transform .55s cubic-bezier(.3,1.3,.5,1)}
.sp-by{font-size:15px;font-weight:700;margin-top:4px;transition:opacity .45s ease .12s,transform .55s cubic-bezier(.3,1.3,.5,1) .12s}
`;

export default function Splash({ done }) {
  const [p, setP] = useState(0);
  const sparks = useMemo(() => Array.from({ length: 22 }, () => ({ a: Math.random() * 360, len: 10 + Math.random() * 22, d: 50 + Math.random() * 110, t: .35 + Math.random() * .35, w: Math.random() > .6 ? 3 : 2 })), []);
  const embers = useMemo(() => Array.from({ length: 14 }, () => { const a = Math.random() * Math.PI * 2, r = 40 + Math.random() * 120; return { x: Math.cos(a) * r, y: Math.sin(a) * r + 40 + Math.random() * 60, t: .6 + Math.random() * .5 }; }), []);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setP(3); return undefined; }
    const ts = [setTimeout(() => setP(1), 80), setTimeout(() => setP(2), 510), setTimeout(() => setP(3), 900)];
    return () => ts.forEach(clearTimeout);
  }, []);

  const away = p === 0;
  return (
    <div className="sp-root" role="img" aria-label="OneTap by Chivera is loading" style={{ opacity: done ? 0 : 1, pointerEvents: done ? 'none' : 'auto' }}>
      <style>{css}</style>
      <div className={`sp-mark ${p === 2 ? 'sp-jolt' : ''}`}>
        <div className="sp-half" style={{ transform: away ? 'translate(-170px,-260px) rotate(-28deg)' : 'none', transition: away ? 'none' : undefined }}>
          <svg viewBox="0 0 100 100" width="200" height="200"><path d={TOP} fill="#fff" /></svg>
        </div>
        <div className="sp-half" style={{ transform: away ? 'translate(170px,260px) rotate(28deg)' : 'none', transition: away ? 'none' : undefined }}>
          <svg viewBox="0 0 100 100" width="200" height="200"><path d={BOT} fill="#fff" /></svg>
        </div>
        {p >= 2 && (
          <div aria-hidden="true" style={{ position: 'absolute', left: 100, top: 100 }}>
            <span style={{ position: 'absolute', left: -22, top: -22, width: 44, height: 44, borderRadius: '50%', background: '#fff', animation: 'sp-flash .38s ease-out forwards' }} />
            {sparks.map((k, i) => (
              <div key={i} style={{ position: 'absolute', transform: `rotate(${k.a}deg)` }}>
                <div style={{ '--d': `${k.d}px`, width: k.len, height: k.w, marginTop: -k.w / 2, borderRadius: 2, background: '#fff', transformOrigin: '0 50%', animation: `sp-spark ${k.t}s cubic-bezier(.1,.8,.3,1) forwards` }} />
              </div>
            ))}
            {embers.map((e, i) => (
              <span key={`e${i}`} style={{ '--x': `${e.x}px`, '--y': `${e.y}px`, position: 'absolute', left: -2, top: -2, width: 4, height: 4, borderRadius: '50%', background: '#fff', animation: `sp-ember ${e.t}s cubic-bezier(.2,.7,.4,1) forwards` }} />
            ))}
          </div>
        )}
      </div>
      <div className="sp-word" style={{ opacity: p >= 3 ? 1 : 0, transform: `translateY(${p >= 3 ? 0 : 14}px)` }}>onetap</div>
      <div className="sp-by" style={{ opacity: p >= 3 ? .75 : 0, transform: `translateY(${p >= 3 ? 0 : 10}px)` }}>by Chivera</div>
    </div>
  );
}
