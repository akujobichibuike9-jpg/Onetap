// Where users are, roughly: each user's latest IP → city (ipwho.is), cached on this device.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLook } from '../../lib/look';
import { useAdmin, short } from './data';
import { VIEWS } from './mapShapes';
import { Card, Seg } from './kit';
import { HBars } from './charts';

const CACHE = 'ot_geo';
const CAP = 400;
const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE)) || {}; } catch { return {}; } };
const writeCache = (c) => { try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch { /* full or blocked */ } };

const cleanIp = (raw) => {
  if (!raw) return null;
  let ip = String(raw).split(',')[0].trim().replace(/^::ffff:/, '');
  if (!ip || ip === 'unknown' || ip === '::1') return null;
  if (/^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) || /^f[cd]/i.test(ip)) return null;
  return ip;
};

async function lookup(ip) {
  const r = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,latitude,longitude,city,region,country,country_code`);
  if (r.status === 429) { const e = new Error('limit'); e.limit = true; throw e; }
  const d = await r.json();
  return d.success ? { lat: d.latitude, lon: d.longitude, city: d.city || d.region || d.country, region: d.region, country: d.country, cc: d.country_code } : null;
}

// One IP per user: their latest from the activity logs, else the IP they signed up from.
function useUserIps() {
  const { logs, users } = useAdmin();
  return useMemo(() => {
    const m = new Map();
    for (const l of logs) { const ip = cleanIp(l.ip_address); if (l.user_id && ip && !m.has(l.user_id)) m.set(l.user_id, ip); }
    for (const u of users) { if (m.size >= CAP) break; const ip = cleanIp(u.registration_ip); if (ip && !m.has(u.id)) m.set(u.id, ip); }
    return [...m.entries()].slice(0, CAP);
  }, [logs, users]);
}

// Looks up each IP once (shared across renders), three at a time; backs off for 10 minutes if the free limit is hit.
const inflight = new Set();
let pausedUntil = 0;
function useGeo(pairs) {
  const [cache, setCache] = useState(readCache);
  const [state, setState] = useState('idle');
  useEffect(() => { const on = () => setCache(readCache()); window.addEventListener('ot-geo', on); return () => window.removeEventListener('ot-geo', on); }, []);
  useEffect(() => {
    let alive = true;
    const c = readCache();
    const todo = [...new Set(pairs.map(([, ip]) => ip))].filter((ip) => !(ip in c) && !inflight.has(ip));
    if (!todo.length) { setState(inflight.size ? 'loading' : 'done'); return undefined; }
    if (Date.now() < pausedUntil) { setState('limited'); return undefined; }
    todo.forEach((ip) => inflight.add(ip));
    setState('loading');
    let n = 0;
    const flush = () => { const all = { ...readCache(), ...c }; writeCache(all); window.dispatchEvent(new Event('ot-geo')); };
    const worker = async () => {
      while (todo.length && Date.now() >= pausedUntil) {
        const ip = todo.shift();
        try { c[ip] = await lookup(ip); } catch (e) { if (e.limit) pausedUntil = Date.now() + 600000; }
        inflight.delete(ip);
        if (++n % 8 === 0) flush();
      }
    };
    Promise.all([worker(), worker(), worker()]).then(() => { todo.forEach((ip) => inflight.delete(ip)); flush(); if (alive) setState(Date.now() < pausedUntil ? 'limited' : 'done'); });
    return () => { alive = false; };
  }, [pairs]);
  return { cache, state };
}

const project = (v, lat, lon) => {
  const λ = (lon * Math.PI) / 180; const φ = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [v.tx + v.k * λ, v.ty - v.k * Math.log(Math.tan(Math.PI / 4 + φ / 2))];
};

export default function UserMap() {
  const look = useLook();
  const nav = useNavigate();
  const pairs = useUserIps();
  const { cache, state } = useGeo(pairs);
  const [view, setView] = useState('ng');
  const [sel, setSel] = useState(null);
  const V = VIEWS[view];

  const placed = useMemo(() => pairs.map(([id, ip]) => ({ id, g: cache[ip] })).filter((p) => p.g && Number.isFinite(p.g.lat)), [pairs, cache]);
  const spots = useMemo(() => {
    const m = new Map();
    for (const { id, g } of placed) {
      if (view === 'ng' && g.cc !== 'NG') continue;
      const name = view === 'ng' ? (g.city || g.region || 'Nigeria') : (g.country || g.cc);
      const key = view === 'ng' ? `${name}|${g.region || ''}` : g.cc || name;
      const s = m.get(key) || { key, lat: 0, lon: 0, n: 0, name, ids: [] };
      s.lat += g.lat; s.lon += g.lon; s.n += 1; s.ids.push(id);
      m.set(key, s);
    }
    return [...m.values()].map((s) => {
      const [x, y] = project(V, s.lat / s.n, s.lon / s.n);
      return { ...s, x, y };
    }).filter((s) => s.x >= 0 && s.x <= V.W && s.y >= 0 && s.y <= V.H).sort((a, b) => b.n - a.n);
  }, [placed, view, V]);

  const max = spots[0]?.n || 1;
  const inNg = placed.filter((p) => p.g.cc === 'NG').length;
  const abroad = placed.length - inNg;
  const countries = new Set(placed.filter((p) => p.g.cc !== 'NG').map((p) => p.g.cc)).size;
  const cur = spots.find((s) => s.key === sel) || null;
  const rank = new Map(spots.map((s, i) => [s.key, i]));

  return (
    <Card title="Where users are" right={<span style={{ fontSize: 13, fontWeight: 700, opacity: 0.7 }}>{short(placed.length)} placed</span>}>
      <Seg value={view} onChange={(v) => { setView(v); setSel(null); }} options={[['ng', 'Nigeria'], ['world', 'World']]} />
      <div style={{ position: 'relative', marginTop: 12 }}>
        <svg viewBox={`0 0 ${V.W} ${V.H}`} width="100%" role="img" aria-label={`Map of users: ${spots.slice(0, 5).map((s) => `${s.name} ${s.n}`).join(', ')}`} style={{ display: 'block', borderRadius: 18, background: 'rgba(255,255,255,.35)' }}>
          {V.shapes.map((s) => {
            const home = s.id === '566';
            return <path key={s.id} d={s.d} fill={home ? 'rgba(17,17,17,.13)' : 'rgba(17,17,17,.05)'} stroke="#fff" strokeWidth={view === 'ng' ? 1.4 : 0.5} strokeLinejoin="round" />;
          })}
          {view === 'ng' && <text x={V.W - 12} y={V.H - 12} textAnchor="end" fontSize="11" fontWeight="800" fill="rgba(17,17,17,.35)">NIGERIA</text>}
          {[...spots].reverse().map((s) => {
            const r = (view === 'ng' ? 5 : 3.5) + Math.sqrt(s.n / max) * (view === 'ng' ? 20 : 13);
            const c = look.c[rank.get(s.key) % 4]; const on = s.key === sel;
            return (
              <g key={s.key} onClick={() => setSel(on ? null : s.key)} style={{ cursor: 'pointer' }}>
                {rank.get(s.key) === 0 && <circle cx={s.x} cy={s.y} r={r} fill={c} opacity=".35" style={{ transformOrigin: `${s.x}px ${s.y}px`, animation: 'mapPulse 2.4s ease-out infinite' }} />}
                <circle cx={s.x} cy={s.y} r={r} fill={c} stroke={on ? '#111' : '#fff'} strokeWidth={on ? 3 : 2} opacity=".92" />
                {r > 12 && <text x={s.x} y={s.y + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill="#111" style={{ pointerEvents: 'none' }}>{short(s.n)}</text>}
              </g>
            );
          })}
        </svg>
        {cur && (
          <div className="g g-strong" style={{ position: 'absolute', left: 10, right: 10, bottom: 10, borderRadius: 18, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>{cur.name}</span><span style={{ fontSize: 13, fontWeight: 600, opacity: 0.75 }}>{cur.n} user{cur.n > 1 ? 's' : ''}</span></span>
            {cur.n === 1 && <button type="button" className="chip g" onClick={() => nav(`/admin/users/${cur.ids[0]}`)}>Open user</button>}
          </div>
        )}
      </div>
      {state === 'loading' && <p role="status" style={{ marginTop: 10, fontSize: 13, fontWeight: 700 }}>Placing users… {placed.length} of {pairs.length}</p>}
      {state === 'limited' && <p role="status" style={{ marginTop: 10, fontSize: 13, fontWeight: 700 }}>The free location service hit its limit. {placed.length} of {pairs.length} placed; the rest fill in later.</p>}
      {spots.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <HBars rows={spots.slice(0, 5).map((s) => ({ key: s.key, label: s.name, value: s.n, sub: `${Math.round((s.n / Math.max(1, view === 'ng' ? inNg : placed.length)) * 100)}%` }))} fmt={(v) => `${short(v)}`} onPick={(r) => setSel(r.key)} />
        </div>
      )}
      {view === 'ng' && abroad > 0 && <button type="button" className="chip g tap" style={{ marginTop: 12 }} onClick={() => setView('world')}>{abroad} outside Nigeria, in {countries} {countries === 1 ? 'country' : 'countries'}</button>}
      <p style={{ marginTop: 12, fontSize: 12, fontWeight: 600, opacity: 0.65 }}>Approximate, from each user’s latest IP. Mobile networks often show up as Lagos or Abuja.</p>
    </Card>
  );
}
