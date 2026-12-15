// Layout for sign-in screens: shapes up top, a big glass sheet at the bottom.
import { Link } from 'react-router-dom';
import { Shapes, Logo } from './ui';

const css = `
.au{position:relative;min-height:100dvh;display:flex;flex-direction:column}
.au-top{position:relative;max-width:var(--col);width:100%;margin:0 auto;padding:20px 20px 0;height:64px;display:flex;align-items:center;justify-content:space-between}
.au-sheet{position:relative;margin-top:auto;width:100%;max-width:var(--col);margin-left:auto;margin-right:auto;padding:12px}
.au-card{border-radius:36px;padding:30px 24px 24px}
@media (min-width:700px){.au-sheet{margin-top:auto;margin-bottom:auto;padding:24px}}
`;

export default function AuthShell({ children, right, salt = 1 }) {
  return (
    <div className="au">
      <style>{css}</style>
      <Shapes count={5} salt={salt} />
      <div className="au-top">
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 24, fontWeight: 800, letterSpacing: '-0.04em' }}><Logo size={32} />onetap</Link>
        {right}
      </div>
      <div className="au-sheet">
        <section className="au-card g g-strong rise">{children}</section>
      </div>
    </div>
  );
}
