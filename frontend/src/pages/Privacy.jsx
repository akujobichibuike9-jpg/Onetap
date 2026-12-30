// Terms of service and privacy policy. Phone: jump-to chips above the sections.
// Tablet: wider reading column. Desktop: contents list on the left, reading column on the right.
import { useEffect, useState } from 'react';
import { Screen, TopBar } from '../components/ui';
import { useLook, shapeStyle } from '../lib/look';
import { SECTIONS, INTRO, UPDATED } from './privacyText';

const KINDS = ['circle', 'square', 'tri', 'half'];
const GROUPS = [...new Set(SECTIONS.map((s) => s.group))];

function Body({ body }) {
  return body.map((b, i) => {
    if (typeof b === 'string') return <p key={i} className="pv-p">{b}</p>;
    if (b.list) return <ul key={i} className="pv-ul">{b.list.map((x) => <li key={x}>{x}</li>)}</ul>;
    return <p key={i} className="pv-p"><strong style={{ fontWeight: 800 }}>{b.label}. </strong>{b.text}</p>;
  });
}

export default function Privacy() {
  const look = useLook();
  const [active, setActive] = useState(SECTIONS[0].id);
  // Highlight the section being read.
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(`pv-${s.id}`)).filter(Boolean);
    const io = new IntersectionObserver((es) => {
      const seen = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (seen) setActive(seen.target.id.slice(3));
    }, { rootMargin: '-20% 0px -65% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  const jump = (id) => (e) => { e.preventDefault(); document.getElementById(`pv-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setActive(id); };

  return (
    <Screen hub salt={211} shapes={3}>
      <style>{css}</style>
      <TopBar title="Privacy & terms" />
      <div className="pv">
        <aside className="pv-toc" aria-label="On this page">
          <p className="pv-toc-h">On this page</p>
          {GROUPS.map((g) => (
            <div key={g} className="pv-toc-g">
              <p className="pv-toc-gh">{g}</p>
              {SECTIONS.filter((s) => s.group === g).map((s) => (
                <a key={s.id} href={`#pv-${s.id}`} onClick={jump(s.id)} className={`pv-toc-a tap${active === s.id ? ' on' : ''}`} aria-current={active === s.id ? 'location' : undefined}>{s.title}</a>
              ))}
            </div>
          ))}
        </aside>

        <article className="pv-main">
          <h1 className="h1" style={{ marginTop: 16 }}>Privacy &amp; terms</h1>
          <p className="sub" style={{ marginTop: 6 }}>Last updated {UPDATED}</p>
          <p className="pv-intro">{INTRO}</p>

          <nav className="pv-chips" aria-label="Jump to">
            {SECTIONS.map((s) => <a key={s.id} href={`#pv-${s.id}`} onClick={jump(s.id)} className={`chip g tap${active === s.id ? ' on' : ''}`}>{s.title}</a>)}
          </nav>

          {GROUPS.map((g, gi) => (
            <section key={g} aria-labelledby={`pvg-${gi}`}>
              <h2 id={`pvg-${gi}`} className="pv-gh">{g}</h2>
              {SECTIONS.filter((s) => s.group === g).map((s) => {
                const i = SECTIONS.indexOf(s);
                return (
                  <section key={s.id} id={`pv-${s.id}`} className="g pv-card">
                    <h3 className="pv-h3"><span aria-hidden="true" style={{ ...shapeStyle(KINDS[i % 4], 14, look.c[i % 4]), height: KINDS[i % 4] === 'half' ? 8 : 14, flex: 'none' }} />{s.title}</h3>
                    <Body body={s.body} />
                  </section>
                );
              })}
            </section>
          ))}
          <p style={{ marginTop: 28, fontSize: 13, fontWeight: 600, textAlign: 'center' }}>OneTap by Chivera · © {new Date().getFullYear()} Chivera Technologies Ltd</p>
        </article>
      </div>
    </Screen>
  );
}

const css = `
.pv { display: block; }
.pv-toc { display: none; }
.pv-main { max-width: 760px; }
.pv-intro { margin-top: 14px; font-size: 16px; font-weight: 500; line-height: 1.6; }
.pv-chips { display: flex; gap: 8px; overflow-x: auto; margin: 16px -20px 0 0; padding-bottom: 4px; scrollbar-width: none; }
.pv-chips::-webkit-scrollbar { display: none; }
.pv-chips .chip { white-space: nowrap; flex: none; }
.pv-gh { margin: 26px 0 0; font-size: 13px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; }
.pv-card { margin-top: 12px; border-radius: 24px; padding: 20px; scroll-margin-top: 24px; }
.pv-h3 { font-size: 18px; font-weight: 800; letter-spacing: -.01em; display: flex; align-items: center; gap: 10px; }
.pv-p { margin-top: 10px; font-size: 15px; font-weight: 500; line-height: 1.65; }
.pv-ul { margin: 8px 0 0 20px; font-size: 15px; font-weight: 500; line-height: 1.65; }
.pv-ul li { padding-left: 2px; }
.pv-ul li::marker { font-weight: 800; }
@media (min-width: 600px) {
  .pv-chips { flex-wrap: wrap; overflow: visible; margin-right: 0; }
  .pv-card { padding: 24px 28px; }
  .pv-p, .pv-ul { font-size: 16px; }
}
@media (min-width: 1024px) {
  .pv { display: grid; grid-template-columns: 260px minmax(0, 760px); gap: 40px; align-items: start; }
  .pv-toc { display: block; position: sticky; top: 36px; margin-top: 24px; }
  .pv-chips { display: none; }
  .pv-toc-h { font-size: 13px; font-weight: 800; margin-bottom: 6px; }
  .pv-toc-g { margin-top: 14px; }
  .pv-toc-gh { font-size: 12px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; opacity: .7; margin: 0 0 4px 12px; }
  .pv-toc-a { display: block; padding: 9px 12px; border-radius: 14px; font-size: 15px; font-weight: 700; line-height: 1.3; }
  .pv-toc-a:hover { background: rgba(17,17,17,.06); }
  .pv-toc-a.on { background: #111; color: #fff; }
  .pv-card { scroll-margin-top: 36px; }
}
`;
