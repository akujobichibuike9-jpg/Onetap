// Hand-drawn SVG charts in the OneTap look. Tap a day to read it (no hover needed on phones).
import { useMemo, useState } from 'react';
import { useLook, ink } from '../../lib/look';
import { short } from './data';

const W = 340;

// Bars for one series, a line for another (each on its own scale), one group per day.
export function TrendChart({ days, bar, line, barColor, lineColor = '#111', fmtBar = short, fmtLine = short, barLabel, lineLabel, height = 170 }) {
  const [sel, setSel] = useState(null);
  const H = height; const top = 8; const bottom = 22; const ch = H - top - bottom;
  const n = days.length || 1;
  const maxB = Math.max(1, ...days.map((d) => d[bar] || 0));
  const maxL = Math.max(1, ...days.map((d) => d[line] || 0));
  const step = W / n; const bw = Math.max(2, Math.min(26, step * 0.62));
  const i = sel ?? n - 1; const cur = days[i] || {};
  const pts = days.map((d, k) => [k * step + step / 2, top + ch - ((d[line] || 0) / maxL) * ch]);
  const path = pts.map((p, k) => `${k ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const ticks = n > 1 ? [0, Math.floor((n - 1) / 2), n - 1] : [0];
  return (
    <div>
      <div style={{ display: 'flex', gap: 18, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <Legend color={barColor} label={barLabel} value={fmtBar(cur[bar] || 0)} />
        {line && <Legend color={lineColor} label={lineLabel} value={fmtLine(cur[line] || 0)} line />}
        <span style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 700, opacity: 0.7 }}>{cur.label}{sel === null ? ' · today' : ''}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${barLabel} by day`} style={{ marginTop: 10, overflow: 'visible' }}>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={top + ch * f} y2={top + ch * f} stroke="rgba(17,17,17,.08)" strokeDasharray="3 5" />)}
        {days.map((d, k) => {
          const h = Math.max(d[bar] ? 3 : 0, ((d[bar] || 0) / maxB) * ch);
          return (
            <g key={k} onClick={() => setSel(k === sel ? null : k)} style={{ cursor: 'pointer' }}>
              <rect x={k * step} y={top} width={step} height={ch} fill="transparent" />
              <rect x={k * step + (step - bw) / 2} y={top + ch - h} width={bw} height={h} rx={Math.min(8, bw / 2)} fill={k === i ? '#111' : barColor} style={{ transformOrigin: `0 ${top + ch}px`, transformBox: 'view-box', animation: `growY .6s cubic-bezier(.2,.9,.2,1) ${Math.min(k * 18, 400)}ms both` }} />
            </g>
          );
        })}
        {line && <path d={path} fill="none" stroke={lineColor} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" style={{ pointerEvents: 'none' }} />}
        {line && pts[i] && <circle cx={pts[i][0]} cy={pts[i][1]} r="5" fill="#fff" stroke={lineColor} strokeWidth="2.5" style={{ pointerEvents: 'none' }} />}
        {ticks.map((k) => <text key={k} x={k * step + step / 2} y={H - 4} textAnchor={k === 0 ? 'start' : k === n - 1 ? 'end' : 'middle'} fontSize="11" fontWeight="700" fill="rgba(17,17,17,.6)">{days[k]?.label}</text>)}
      </svg>
      <div className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        <table><tbody>{days.map((d) => <tr key={d.label}><td>{d.label}</td><td>{fmtBar(d[bar] || 0)}</td>{line && <td>{fmtLine(d[line] || 0)}</td>}</tr>)}</tbody></table>
      </div>
    </div>
  );
}

function Legend({ color, label, value, line }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, opacity: 0.75 }}>
        <span aria-hidden="true" style={line ? { width: 14, height: 3, borderRadius: 2, background: color } : { width: 10, height: 10, borderRadius: 3, background: color }} />{label}
      </div>
      <div className="num" style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.1 }}>{value}</div>
    </div>
  );
}

// Horizontal bars, biggest first. rows: [{ key, label, value, sub }]
export function HBars({ rows, fmt = short, onPick }) {
  const look = useLook();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {rows.map((r, k) => {
        const c = look.c[k % 4];
        const pct = Math.max(4, (r.value / max) * 100);
        const inside = pct > 45;
        const Tag = onPick ? 'button' : 'div';
        return (
          <Tag key={r.key || r.label} type={onPick ? 'button' : undefined} onClick={onPick ? () => onPick(r) : undefined} style={{ display: 'block', width: '100%', padding: 0, border: 0, background: 'none', textAlign: 'left', cursor: onPick ? 'pointer' : 'default', font: 'inherit', color: 'inherit' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700, marginBottom: 4 }}><span>{r.label}</span><span style={{ opacity: 0.7 }}>{r.sub}</span></div>
            <div style={{ position: 'relative', height: 30, borderRadius: 10, background: 'rgba(17,17,17,.06)' }}>
              <div style={{ width: `${pct}%`, height: '100%', borderRadius: 10, background: c, transformOrigin: 'left', animation: `growX .7s cubic-bezier(.2,.9,.2,1) ${k * 60}ms both`, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '0 10px', boxSizing: 'border-box' }}>
                {inside && <span className="num" style={{ fontSize: 13, fontWeight: 800, color: ink(c) }}>{fmt(r.value)}</span>}
              </div>
              {!inside && <span className="num" style={{ position: 'absolute', left: `calc(${pct}% + 8px)`, top: 0, lineHeight: '30px', fontSize: 13, fontWeight: 800 }}>{fmt(r.value)}</span>}
            </div>
          </Tag>
        );
      })}
    </div>
  );
}

// Donut. parts: [{ label, value, color }]
export function Ring({ parts, size = 150, stroke = 22, center, sub }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  let off = 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(17,17,17,.07)" strokeWidth={stroke} />
          {parts.map((p) => {
            const len = (p.value / total) * c; const el = (
              <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke} strokeDasharray={`${Math.max(0, len - (parts.length > 1 && len > 4 ? 3 : 0))} ${c}`} strokeDashoffset={-off} strokeLinecap="butt" style={{ transition: 'stroke-dasharray .6s' }} />
            ); off += len; return el;
          })}
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <span className="num" style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.04em' }}>{center}</span>
          {sub && <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.7 }}>{sub}</span>}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 120 }}>
        {parts.map((p) => (
          <div key={p.label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 700 }}>
            <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 4, background: p.color }} />{p.label}<span className="num" style={{ marginLeft: 'auto', paddingLeft: 10 }}>{p.value.toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Tiny bar strip for a single series.
export function Spark({ values, color, height = 44 }) {
  const max = Math.max(1, ...values); const n = values.length || 1; const step = W / n; const bw = Math.max(2, step * 0.6);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} width="100%" aria-hidden="true">
      {values.map((v, k) => { const h = Math.max(v ? 3 : 1.5, (v / max) * height); return <rect key={k} x={k * step + (step - bw) / 2} y={height - h} width={bw} height={h} rx={bw / 2 > 4 ? 4 : bw / 2} fill={v ? color : 'rgba(17,17,17,.12)'} />; })}
    </svg>
  );
}

// Percent change badge: ▲ 12% vs the period before.
export function Delta({ now, before, on }) {
  const pct = useMemo(() => (before > 0 ? Math.round(((now - before) / before) * 100) : now > 0 ? 100 : 0), [now, before]);
  const up = pct >= 0;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 26, padding: '0 10px', borderRadius: 13, fontSize: 13, fontWeight: 800, background: on ? 'rgba(255,255,255,.25)' : up ? 'rgba(18,117,63,.12)' : 'rgba(179,38,30,.12)', color: on || (up ? '#12753F' : '#B3261E') }}>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" style={{ transform: up ? 'none' : 'rotate(180deg)' }}><path d="M5 1 9.5 8.5h-9z" fill="currentColor" /></svg>
      {Math.abs(pct)}%<span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>{up ? ' up' : ' down'}</span>
    </span>
  );
}
