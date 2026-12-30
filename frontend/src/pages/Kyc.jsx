// Identity check: verify or find a NIN or BVN (by number, phone, or name and birthday), with the holder's permission.
import { useEffect, useState } from 'react';
import api, { errMsg } from '../lib/api';
import { useUser } from '../lib/user';
import { useLook, shapeStyle } from '../lib/look';
import { Screen, TopBar, Btn, naira } from '../components/ui';

const FALLBACK = { nin: 200, 'nin-phone': 250, 'nin-demography': 300, bvn: 150, 'bvn-phone': 200 };
const HOW = { number: 'By number', phone: 'By phone', demo: 'By name & birthday' };
const NUMBER = {
  NIN: { long: 'National Identity Number', hint: 'The 11-digit number on the NIN slip or card' },
  BVN: { long: 'Bank Verification Number', hint: 'The 11-digit number from their bank (dial *565*0#)' },
};
const idFor = (type, how) => (how === 'number' ? type.toLowerCase() : how === 'phone' ? `${type.toLowerCase()}-phone` : 'nin-demography');
// ---- Reading the provider's reply: the identity record can be nested in data/result/array, any depth ----
const LABELS = {
  firstname: 'First name', middlename: 'Middle name', surname: 'Surname', lastname: 'Last name', first_name: 'First name', middle_name: 'Middle name', last_name: 'Last name',
  telephoneno: 'Phone', phone: 'Phone', mobile: 'Phone', phonenumber: 'Phone', phonenumber1: 'Phone', phonenumber2: 'Phone 2',
  gender: 'Gender', birthdate: 'Date of birth', dob: 'Date of birth', dateofbirth: 'Date of birth',
  residence_state: 'State', residence_lga: 'LGA', residence_address: 'Address', residence_addressline1: 'Address', residence_town: 'Town',
  birthstate: 'State of origin', birthlga: 'LGA of origin', birthcountry: 'Country', state_of_origin: 'State of origin', state_of_residence: 'State of residence',
  nin: 'NIN', bvn: 'BVN', email: 'Email', nationality: 'Nationality', maritalstatus: 'Marital status', marital_status: 'Marital status',
  profession: 'Profession', trackingid: 'Tracking ID', tracking_id: 'Tracking ID', religion: 'Religion',
  nameoncard: 'Name on card', levelofaccount: 'Account level', lgaoforigin: 'LGA of origin', lgaofresidence: 'LGA of residence',
  stateoforigin: 'State of origin', stateofresidence: 'State of residence', registrationdate: 'Registration date', enrollmentbank: 'Enrollment bank', enrollmentbranch: 'Enrollment branch',
};
const SKIP = new Set(['photo', 'image', 'signature', 'picture', 'base64image', 'data', 'firstname', 'middlename', 'surname', 'lastname', 'first_name', 'last_name', 'middle_name',
  'nameoncard', 'reportid', 'status', 'centralid', 'userid', 'vnin', 'message', 'reference', 'success', 'code', 'statuscode', 'nok_address1', 'nok_address2', 'nok_firstname',
  'nok_middlename', 'nok_surname', 'nok_state', 'nok_postalcode', 'nok_town', 'nok_lga', 'pfirstname', 'psurname', 'pmiddlename', 'self_origin_state', 'self_origin_place',
  'self_origin_lga', 'ospokenlang', 'spoken_language', 'nspokenlang', 'heigth', 'height', 'educationallevel', 'employmentstatus', 'residencestatus', 'title', 'watchlisted']);
const ORDER = ['nin', 'bvn', 'trackingid', 'tracking_id', 'phonenumber1', 'telephoneno', 'phone', 'mobile', 'phonenumber', 'phonenumber2', 'email', 'gender', 'dateofbirth', 'birthdate', 'dob',
  'nationality', 'stateoforigin', 'state_of_origin', 'birthstate', 'lgaoforigin', 'birthlga', 'stateofresidence', 'state_of_residence', 'residence_state', 'lgaofresidence', 'residence_lga',
  'residence_town', 'residence_address', 'residence_addressline1', 'maritalstatus', 'religion', 'profession', 'levelofaccount', 'enrollmentbank', 'enrollmentbranch', 'registrationdate'];
const KNOWN = new Set([...Object.keys(LABELS), 'photo', 'image', 'picture']);
const parse = (v) => { if (typeof v === 'string') { try { return JSON.parse(v); } catch { return v; } } return v; };

// Pick the object (anywhere in the reply) that holds the most identity fields.
function findRecord(root) {
  let best = null; let bestScore = 0;
  const walk = (x, depth) => {
    x = parse(x);
    if (!x || typeof x !== 'object' || depth > 5) return;
    if (Array.isArray(x)) { x.forEach((y) => walk(y, depth + 1)); return; }
    const score = Object.keys(x).filter((k) => KNOWN.has(k.toLowerCase())).length;
    if (score > bestScore) { best = x; bestScore = score; }
    Object.values(x).forEach((v) => walk(v, depth + 1));
  };
  walk(root, 0);
  return best;
}
const pickKey = (o, names) => { const k = Object.keys(o || {}).find((x) => names.includes(x.toLowerCase())); return k ? o[k] : ''; };
const label = (k) => LABELS[k.toLowerCase()] || k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const fmt = (k, v) => {
  const lk = k.toLowerCase(); const s = String(v);
  if ((lk.includes('phone') || lk === 'telephoneno' || lk === 'mobile') && s.startsWith('234')) return `0${s.slice(3)}`;
  if (lk === 'gender' && /^[mf]$/i.test(s)) return /^m$/i.test(s) ? 'Male' : 'Female';
  if (lk === 'birthcountry' && s === 'NGA') return 'Nigeria';
  return s;
};
function readResult(raw) {
  const rec = findRecord(raw) || {};
  const first = pickKey(rec, ['firstname', 'first_name']); const middle = pickKey(rec, ['middlename', 'middle_name']); const last = pickKey(rec, ['surname', 'lastname', 'last_name']);
  const name = pickKey(rec, ['nameoncard']) || [first, middle, last].filter(Boolean).join(' ');
  const photo = String(pickKey(rec, ['photo', 'image', 'picture', 'base64image']) || '');
  const rows = Object.entries(rec)
    .filter(([k, v]) => !SKIP.has(k.toLowerCase()) && v !== null && v !== undefined && typeof v !== 'object' && String(v).trim() !== '' && String(v).length < 200)
    .sort((a, b) => { const x = ORDER.indexOf(a[0].toLowerCase()); const y = ORDER.indexOf(b[0].toLowerCase()); return (x < 0 ? 999 : x) - (y < 0 ? 999 : y); })
    .map(([k, v]) => [label(k), fmt(k, v)]);
  return { name: String(name).toUpperCase(), photo: photo.length > 50 ? (photo.startsWith('data:') ? photo : `data:image/jpeg;base64,${photo}`) : null, rows, id: pickKey(rec, ['nin', 'bvn']) };
}

export default function Kyc() {
  const look = useLook();
  const { user, refreshUser } = useUser();
  const [prices, setPrices] = useState({});
  const [type, setType] = useState('NIN');
  const [how, setHow] = useState('number');
  const [num, setNum] = useState('');
  const [phone, setPhone] = useState('');
  const [demo, setDemo] = useState({ firstname: '', lastname: '', gender: '', dob: '' });
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState(null);
  const [past, setPast] = useState([]);
  const loadPast = () => api.get('/kyc/history').then((r) => setPast(r.data.checks || [])).catch(() => setPast([]));
  useEffect(() => { loadPast(); }, []);
  const reopen = (c) => {
    const [t, h] = c.service_type === 'nin-demography' ? ['NIN', 'demo'] : [c.service_type.startsWith('bvn') ? 'BVN' : 'NIN', c.service_type.endsWith('-phone') ? 'phone' : 'number'];
    setType(t); setHow(h); setNum(''); setErr('');
    setRes({ data: c.result_data, reference: c.reference, amountCharged: Number(c.amount), at: c.created_at });
    window.scrollTo(0, 0);
  };

  useEffect(() => { api.get('/kyc/services').then((r) => setPrices(Object.fromEntries((r.data.services || []).map((s) => [s.id, s.price])))).catch(() => {}); }, []);
  const cost = (id) => prices[id] ?? FALLBACK[id];
  const kind = idFor(type, how);
  const price = cost(kind);
  const hows = type === 'NIN' ? ['number', 'phone', 'demo'] : ['number', 'phone'];

  const check = () => {
    if (how === 'number') return /^\d{11}$/.test(num) ? '' : `${type} is 11 digits.`;
    if (how === 'phone') return /^0[789][01]\d{8}$/.test(phone) ? '' : 'Enter an 11-digit phone number, like 08031234567.';
    if (!demo.firstname.trim() || !demo.lastname.trim()) return 'Enter their first name and surname.';
    if (!demo.gender) return 'Choose their gender.';
    if (!demo.dob) return 'Enter their date of birth.';
    return '';
  };
  const bad = check();
  const reset = () => { setRes(null); setNum(''); setOk(false); };

  const go = async (e) => {
    e.preventDefault();
    if (bad) return setErr(bad);
    if (!ok) return setErr('Tick the box to confirm you have their permission.');
    if (Number(user?.balance || 0) < price) return setErr(`You need ${naira(price)}. Add money first.`);
    setBusy(true); setErr('');
    const body = how === 'number' ? { [type.toLowerCase()]: num } : how === 'phone' ? { phone } : demo;
    try {
      const r = await api.post(`/kyc/verify/${kind}`, body);
      if (r.data.success && r.data.data) { setRes(r.data); refreshUser?.(); loadPast(); } else setErr(r.data.error || 'No match found.');
    } catch (x) { setErr(errMsg(x, 'No match found. You weren’t charged.')); }
    setBusy(false);
  };

  if (res) {
    const { name: found, photo: src, rows, id } = readResult(res.data);
    const name = found;
    return (
      <Screen salt={261} shapes={3}>
        <style>{'@media print { .no-print { display: none !important; } body { background: #fff !important; } .print-card { box-shadow: none !important; backdrop-filter: none !important; background: #fff !important; } }'}</style>
        <div className="no-print"><TopBar title="Result" onBack={reset} /></div>
        <section className="g print-card rise" style={{ marginTop: 18, borderRadius: 30, padding: 22 }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            {src ? <img src={src} alt={`Photo of ${name || 'the holder'}`} style={{ width: 92, height: 112, objectFit: 'cover', borderRadius: 18, flex: 'none' }} />
              : <span aria-hidden="true" style={{ ...shapeStyle('blob', 92, look.c[0]), flex: 'none' }} />}
            <div style={{ minWidth: 0 }}>
              <span style={{ display: 'inline-flex', height: 26, alignItems: 'center', padding: '0 10px', borderRadius: 13, fontSize: 12, fontWeight: 800, background: 'rgba(18,117,63,.12)', color: '#12753F' }}>{type} {how === 'number' ? 'verified' : 'found'}</span>
              <h1 style={{ marginTop: 8, fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.1 }}>{name || id || num}</h1>
            </div>
          </div>
          <div style={{ marginTop: 16 }}>
            {rows.map(([k, v], i) => (
              <div key={`${k}${i}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '11px 0', borderBottom: '1px solid var(--line)', fontSize: 15 }}>
                <span style={{ fontWeight: 600, opacity: 0.7 }}>{k}</span><span style={{ fontWeight: 800, textAlign: 'right', wordBreak: 'break-word' }}>{v}</span>
              </div>
            ))}
            {!rows.length && (
              <div>
                <p style={{ fontSize: 14, fontWeight: 700 }}>The provider sent the details in a format we don’t recognise yet. Here’s everything it returned:</p>
                <pre style={{ marginTop: 8, padding: 12, borderRadius: 14, background: 'rgba(17,17,17,.05)', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{JSON.stringify(parse(res.data), (k, v) => (typeof v === 'string' && v.length > 200 ? `${v.slice(0, 40)}… (${v.length} chars)` : v), 2)}</pre>
              </div>
            )}
          </div>
          <p style={{ marginTop: 14, fontSize: 12, fontWeight: 600, opacity: 0.65 }}>Ref {res.reference} · {naira(res.amountCharged)} · {new Date(res.at || Date.now()).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</p>
        </section>
        <div className="no-print" style={{ display: 'flex', gap: 10, marginTop: 14 }}>
          <button type="button" className="btn" style={{ flex: 1 }} onClick={() => window.print()}>Print or PDF</button>
          <button type="button" className="btn ghost g" style={{ flex: 1 }} onClick={reset}>New check</button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen task salt={261} shapes={4}>
      <TopBar title="ID check" />
      <div className="kyc-grid">
      <div className="kyc-main">
      <h1 className="h1" style={{ marginTop: 16 }}>Verify an ID</h1>
      <p className="sub" style={{ marginTop: 6 }}>Verify or find a NIN or BVN, with the holder’s permission.</p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 18 }}>
        {['NIN', 'BVN'].map((t, i) => {
          const on = t === type;
          const from = Math.min(...Object.keys(FALLBACK).filter((id) => id.startsWith(t.toLowerCase())).map(cost));
          return (
            <button key={t} type="button" aria-pressed={on} onClick={() => { setType(t); if (t === 'BVN' && how === 'demo') setHow('number'); setErr(''); }} className={on ? 'tap' : 'g tap'}
              style={{ position: 'relative', overflow: 'hidden', height: 96, borderRadius: 26, border: 0, padding: 16, textAlign: 'left', font: 'inherit', cursor: 'pointer', background: on ? '#111' : undefined, color: on ? '#fff' : '#111', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <span aria-hidden="true" style={{ ...shapeStyle(i ? 'square' : 'circle', 54, look.c[i]), position: 'absolute', right: -12, top: -12 }} />
              <span style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em' }}>{t}</span>
              <span style={{ fontSize: 13, fontWeight: 700, opacity: 0.85 }}>from {naira(from)}</span>
            </button>
          );
        })}
      </div>

      <div className="scrollx" role="group" aria-label="How to look it up" style={{ marginTop: 14 }}>
        {hows.map((h) => <button key={h} type="button" className={`chip g tap ${how === h ? 'on' : ''}`} aria-pressed={how === h} onClick={() => { setHow(h); setErr(''); }}>{HOW[h]} · {naira(cost(idFor(type, h)))}</button>)}
      </div>

      <form onSubmit={go} style={{ marginTop: 16 }} noValidate>
        {how === 'number' && (
          <label style={{ display: 'block' }}>
            <span className="lbl">{NUMBER[type].long}</span>
            <span className={`fld g ${err && bad ? 'err' : ''}`}><input inputMode="numeric" autoComplete="off" maxLength={11} value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, '').slice(0, 11))} aria-describedby="kyc-hint" placeholder="11 digits" /></span>
            <span id="kyc-hint" style={{ display: 'block', marginTop: 6, fontSize: 13, fontWeight: 600, opacity: 0.7 }}>{NUMBER[type].hint}</span>
          </label>
        )}
        {how === 'phone' && (
          <label style={{ display: 'block' }}>
            <span className="lbl">Phone number linked to the {type}</span>
            <span className={`fld g ${err && bad ? 'err' : ''}`}><input inputMode="tel" autoComplete="tel" maxLength={11} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').replace(/^234/, '0').slice(0, 11))} placeholder="08031234567" /></span>
          </label>
        )}
        {how === 'demo' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 10 }}>
              <label style={{ display: 'block' }}><span className="lbl">First name</span><span className="fld g"><input autoComplete="off" value={demo.firstname} onChange={(e) => setDemo({ ...demo, firstname: e.target.value })} /></span></label>
              <label style={{ display: 'block' }}><span className="lbl">Surname</span><span className="fld g"><input autoComplete="off" value={demo.lastname} onChange={(e) => setDemo({ ...demo, lastname: e.target.value })} /></span></label>
            </div>
            <div style={{ marginTop: 12 }}>
              <span className="lbl">Gender</span>
              <div style={{ display: 'flex', gap: 8 }}>{[['male', 'Male'], ['female', 'Female']].map(([v, l]) => <button key={v} type="button" className={`chip g tap ${demo.gender === v ? 'on' : ''}`} aria-pressed={demo.gender === v} onClick={() => setDemo({ ...demo, gender: v })}>{l}</button>)}</div>
            </div>
            <label style={{ display: 'block', marginTop: 12 }}><span className="lbl">Date of birth</span><span className="fld g"><input type="date" value={demo.dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDemo({ ...demo, dob: e.target.value })} /></span></label>
          </>
        )}

        <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginTop: 16, fontSize: 14, fontWeight: 600, lineHeight: 1.4, cursor: 'pointer' }}>
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ width: 22, height: 22, marginTop: 1, flex: 'none', accentColor: '#111' }} />
          <span>This is my own {type}, or I have the holder’s permission to look it up.</span>
        </label>
        <p role="alert" className="msg err" style={{ marginTop: 10 }}>{err}</p>
        <Btn type="submit" className="block" loading={busy} style={{ marginTop: 8 }}>{how === 'number' ? 'Verify' : 'Find'} for {naira(price)}</Btn>
        <p style={{ marginTop: 10, fontSize: 12, fontWeight: 600, opacity: 0.65, textAlign: 'center' }}>You’re only charged if a match is found.</p>
      </form>

      </div>
      <div className="kyc-side">
      {past.length > 0 && (
        <section className="g" style={{ marginTop: 22, borderRadius: 26, padding: '16px 16px 6px' }}>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Past checks</h2>
          <p style={{ fontSize: 13, fontWeight: 600, opacity: 0.7, marginTop: 2 }}>Open any result again for free.</p>
          <div style={{ marginTop: 8 }}>
            {past.map((c, i) => {
              const { name } = readResult(c.result_data);
              const what = { nin: 'NIN', bvn: 'BVN', 'nin-phone': 'NIN by phone', 'bvn-phone': 'BVN by phone', 'nin-demography': 'NIN by name' }[c.service_type] || c.service_type;
              return (
                <button key={c.id} type="button" className="row tap" onClick={() => reopen(c)} style={{ width: '100%', border: 0, borderTop: i ? '1px solid var(--line)' : 0, background: 'none', textAlign: 'left', gap: 12, padding: '12px 0' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name || c.lookup_input}</span>
                    <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.7 }}>{what} · {new Date(c.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  </span>
                  <span className="num" style={{ fontSize: 14, fontWeight: 800 }}>{naira(c.amount)}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      </div>
      </div>
    </Screen>
  );
}
