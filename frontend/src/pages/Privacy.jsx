import { Screen, TopBar } from '../components/ui';
import { useLook } from '../lib/look';
import { SECTIONS } from './privacyText';

export default function Privacy() {
  const look = useLook();
  return (
    <Screen salt={211} shapes={3}>
      <TopBar title="Privacy & terms" />
      <h1 className="h1" style={{ marginTop: 16 }}>Privacy policy</h1>
      <p className="sub" style={{ marginTop: 6 }}>Last updated January 2026</p>
      <p style={{ marginTop: 14, fontSize: 15, fontWeight: 500, lineHeight: 1.55 }}>OneTap (“we”, “our”, or “us”) is committed to protecting your privacy. This policy explains how we collect, use, disclose and safeguard your information when you use our app and services.</p>
      {SECTIONS.map((s, i) => (
        <section key={s.title} className="g" style={{ marginTop: 14, borderRadius: 24, padding: '18px 18px' }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 10 }}><span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: i % 2 ? 3 : '50%', background: look.c[i % 4], flex: 'none' }} />{s.title.charAt(0) + s.title.slice(1).toLowerCase()}</h2>
          <p style={{ marginTop: 8, fontSize: 14, fontWeight: 500, lineHeight: 1.6, whiteSpace: 'pre-line' }}>{s.content}</p>
        </section>
      ))}
      <p style={{ marginTop: 20, fontSize: 13, fontWeight: 600, textAlign: 'center' }}>OneTap by Chivera · © {new Date().getFullYear()} Chivera Technologies Ltd</p>
    </Screen>
  );
}
