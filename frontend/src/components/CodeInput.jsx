// 6-digit code entry: each digit pops into a coloured shape.
import { useRef } from 'react';
import { useLook, shapeStyle } from '../lib/look';

const KINDS = ['circle', 'square', 'blob', 'circle', 'square', 'blob'];

export default function CodeInput({ value, onChange, length = 6, error, autoFocus = true, onComplete }) {
  const look = useLook();
  const ref = useRef(null);
  const set = (v) => {
    const d = v.replace(/\D/g, '').slice(0, length);
    onChange(d);
    if (d.length === length && onComplete) onComplete(d);
  };
  return (
    <div style={{ position: 'relative' }} onClick={() => ref.current?.focus()}>
      <input
        ref={ref} value={value} onChange={(e) => set(e.target.value)} inputMode="numeric" autoComplete="one-time-code"
        autoFocus={autoFocus} aria-label={`${length}-digit code`} maxLength={length}
        style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', fontSize: 16 }}
      />
      <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))`, gap: 8 }}>
        {Array.from({ length }, (_, i) => {
          const ch = value[i];
          const col = look.c[i % 4];
          const active = i === value.length;
          return (
            <div key={i} style={{ aspectRatio: '1 / 1.15', borderRadius: 16, border: `2px ${ch ? 'solid' : 'dashed'} ${error ? 'var(--bad)' : active ? '#111' : 'rgba(17,17,17,.22)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,.5)' }}>
              {ch && (
                <span className="pop" style={{ ...shapeStyle(KINDS[i], 38, col), display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#111', fontSize: 20, fontWeight: 800 }}>
                  <span style={{ background: 'rgba(255,255,255,.85)', borderRadius: 8, padding: '0 5px' }}>{ch}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
