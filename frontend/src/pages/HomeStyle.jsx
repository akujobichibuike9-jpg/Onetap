import { useNavigate } from 'react-router-dom';
import { Screen, TopBar, Icon } from '../components/ui';
import { useLook, rollLook } from '../lib/look';
import { usePref } from '../lib/data';

const OPTS = [['hello', 'Hello', 'Greeting, your people, hide balance'], ['play', 'Playground', 'Your services are the shapes'], ['daily', 'Daily', 'Catch the ball, keep your streak'], ['surprise', 'Surprise me', 'A different one each login']];

function Preview({ id, c }) {
  const s = (x) => ({ position: 'absolute', display: 'block', ...x });
  if (id === 'hello') return (<>
    <span style={s({ left: 12, top: 14, width: 74, height: 9, borderRadius: 5, background: '#111' })} /><span style={s({ left: 12, top: 28, width: 50, height: 9, borderRadius: 5, background: '#111' })} />
    <span style={s({ left: 12, top: 46, right: 12, height: 28, borderRadius: 10, background: '#fff' })} />
    {[0, 1, 2, 3].map((i) => <span key={i} style={s({ left: 12 + i * 28, top: 84, width: 22, height: 22, borderRadius: 11, background: c[i] })} />)}
  </>);
  if (id === 'play') return (<>
    <span style={s({ left: 12, top: 10, width: 54, height: 54, borderRadius: '50%', background: c[0] })} /><span style={s({ left: 76, top: 16, width: 50, height: 50, borderRadius: 14, background: c[1], transform: 'rotate(8deg)' })} />
    <span style={s({ left: 14, top: 64, width: 54, height: 50, background: c[2], clipPath: 'polygon(50% 0,100% 100%,0 100%)' })} /><span style={s({ left: 76, top: 70, width: 52, height: 40, borderRadius: '52px 52px 10px 10px', background: c[3] })} />
  </>);
  if (id === 'daily') return (<>
    <span style={s({ left: 12, top: 12, right: 12, height: 66, borderRadius: 14, background: '#fff' })} /><span style={s({ left: 'calc(50% - 22px)', top: 22, width: 44, height: 44, borderRadius: '50%', background: c[0] })} />
    {[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} style={s({ left: 14 + i * 17, top: 90, width: 13, height: 13, borderRadius: i % 2 ? 4 : '50%', background: i < 5 ? c[i % 4] : 'rgba(17,17,17,.12)' })} />)}
  </>);
  return (<>
    <span style={s({ left: 22, top: 24, width: 50, height: 66, borderRadius: 10, background: c[1], transform: 'rotate(-12deg)' })} /><span style={s({ right: 22, top: 24, width: 50, height: 66, borderRadius: 10, background: c[2], transform: 'rotate(12deg)' })} />
    <span style={s({ left: 'calc(50% - 28px)', top: 30, width: 56, height: 56, borderRadius: 14, background: '#111', transform: 'rotate(-6deg)' })} />
    {[[40, -12], [54, 0], [68, 12]].map(([t, x], i) => <span key={i} style={s({ left: `calc(50% - 4px + ${x}px)`, top: t, width: 8, height: 8, borderRadius: '50%', background: '#fff' })} />)}
  </>);
}

export default function HomeStyle() {
  const look = useLook();
  const nav = useNavigate();
  const [style, setStyle] = usePref('home_style', 'hello');
  return (
    <Screen salt={91}>
      <TopBar />
      <h1 className="h1" style={{ marginTop: 16 }}>Home style</h1>
      <p className="sub" style={{ marginTop: 6 }}>Pick how your home looks. Change it anytime.</p>
      <div role="radiogroup" aria-label="Home style" style={{ marginTop: 20, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
        {OPTS.map(([id, name, desc]) => {
          const on = style === id;
          return (
            <button key={id} type="button" role="radio" aria-checked={on} className="g tap" onClick={() => { setStyle(id); rollLook(); }}
              style={{ position: 'relative', borderRadius: 24, padding: '8px 8px 12px', textAlign: 'left', border: on ? '2px solid #111' : '2px solid rgba(255,255,255,.7)' }}>
              <span aria-hidden="true" style={{ position: 'relative', display: 'block', height: 118, borderRadius: 18, background: 'rgba(255,255,255,.55)', overflow: 'hidden' }}><Preview id={id} c={look.c} /></span>
              <span style={{ display: 'block', margin: '10px 6px 0', fontSize: 16, fontWeight: 800 }}>{name}</span>
              <span style={{ display: 'block', margin: '2px 6px 0', fontSize: 12, fontWeight: 600, lineHeight: 1.3 }}>{desc}</span>
              {on && <span style={{ position: 'absolute', top: 14, right: 14, width: 26, height: 26, borderRadius: 13, background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={14} stroke={3.2} /></span>}
            </button>
          );
        })}
      </div>
      <button type="button" className="btn block" style={{ marginTop: 22 }} onClick={() => nav('/home')}>{style === 'surprise' ? 'Done · surprise me' : `Use ${OPTS.find((o) => o[0] === style)[1]}`}</button>
    </Screen>
  );
}
