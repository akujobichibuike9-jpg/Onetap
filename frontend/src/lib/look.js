// The "new look every login" system: a palette + shape set, rolled once per login.
import { useEffect, useMemo, useState } from 'react';

export const SETS = [
  { bg: '#ECE9E2', c: ['#FF5A2D', '#2747FF', '#C9F25B', '#FFD23F'] },
  { bg: '#F2EEE4', c: ['#FF8FB1', '#00A86B', '#FFD23F', '#1B1B3A'] },
  { bg: '#ECEAF3', c: ['#7B61FF', '#FF7A00', '#00C2D1', '#FFD23F'] },
  { bg: '#F3EFE7', c: ['#E63946', '#F4A261', '#2A9D8F', '#264653'] },
  { bg: '#E9EEE8', c: ['#FF4F9A', '#1F6FFF', '#B8F04A', '#FF9F1C'] }
];

const KEY = 'ot_look';
const listeners = new Set();
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v.c) return v; } catch { /* storage blocked */ }
  return null;
}

export function rollLook() {
  const s = SETS[Math.floor(Math.random() * SETS.length)];
  const look = { bg: s.bg, c: shuffle(s.c), seed: Math.floor(Math.random() * 1e9) };
  try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* ignore */ }
  listeners.forEach((fn) => fn(look));
  return look;
}

export function getLook() {
  return read() || rollLook();
}

/** Current look; re-renders when a new look is rolled (e.g. on login). */
export function useLook() {
  const [look, setLook] = useState(getLook);
  useEffect(() => {
    listeners.add(setLook);
    return () => listeners.delete(setLook);
  }, []);
  useEffect(() => { document.body.style.background = look.bg; }, [look.bg]);
  return look;
}

/** Black or white, whichever reads better on a colour. */
export function ink(hex) {
  const v = [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255)
    .map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  const L = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#111111' : '#FFFFFF';
}

export function shapeStyle(kind, size, color) {
  const h = kind === 'half' ? size / 2 : kind === 'pill' ? size * 0.46 : size;
  const r = kind === 'circle' ? '50%' : kind === 'pill' ? `${h / 2}px` : kind === 'half' ? `${size}px ${size}px 0 0`
    : kind === 'square' ? `${Math.round(size * 0.22)}px` : kind === 'blob' ? '58% 42% 55% 45% / 46% 56% 44% 54%' : '0';
  return {
    width: size, height: Math.round(h), background: color, borderRadius: r,
    clipPath: kind === 'tri' ? 'polygon(50% 0, 100% 100%, 0 100%)' : undefined
  };
}

function rng(seed) {
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** A drifting shape layout for one screen. `salt` gives each page its own arrangement. */
export function useShapes(look, count = 5, salt = 0, height = 900) {
  return useMemo(() => {
    const r = rng(look.seed + salt * 7919);
    const kinds = ['circle', 'square', 'pill', 'tri', 'half'];
    return Array.from({ length: count }, (_, i) => {
      const size = Math.round(120 + r() * 150);
      return {
        kind: kinds[Math.floor(r() * kinds.length)], size, color: look.c[i % 4],
        left: `${Math.round(r() * 100 - 20)}%`, top: Math.round(-40 + (i / count) * height + r() * 60),
        rot: Math.round(r() * 60 - 30), path: 1 + Math.floor(r() * 4),
        dur: (16 + r() * 10).toFixed(1), delay: (r() * 16).toFixed(1)
      };
    });
  }, [look.seed, look.c, count, salt, height]);
}
