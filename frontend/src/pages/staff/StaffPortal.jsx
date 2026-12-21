// Staff portal: manage OneTap staff and print ID badges that anyone can verify by QR.
import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import AuthShell from '../../components/AuthShell';
import { Shapes, Logo, Btn, Icon, TOP, BOT } from '../../components/ui';
import { useLook, shapeStyle, rollLook } from '../../lib/look';
import { Sheet, Confirm, Pill, Chips, Search, Card, Head, Empty, Avatar } from '../admin/kit';

const BASE = import.meta.env.VITE_API_URL || '/api';
const KEY = 'ot_staff';
const ROLES = ['Founder', 'Chief Executive Officer', 'Chief Technology Officer', 'Chief Operating Officer', 'Chief Financial Officer', 'Marketing Manager', 'Operations Manager', 'Software Engineer', 'Product Manager', 'Support Officer', 'Finance Officer', 'HR Manager', 'Sales Executive', 'Content Creator', 'Graphic Designer', 'Intern'];
const DEPTS = ['Executive', 'Engineering', 'Marketing', 'Operations', 'Finance', 'Human Resources', 'Customer Support', 'Sales', 'Design'];
const EMPTY = { full_name: '', role: '', email: '', phone: '', department: '', photo_url: '', date_employed: new Date().toISOString().slice(0, 10) };

async function req(pw, path = '', { method = 'GET', body } = {}) {
  const r = await fetch(`${BASE}/staff-portal/staff${path}`, { method, headers: { 'x-staff-portal-password': pw, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let d = {}; try { d = await r.json(); } catch { /* empty */ }
  if (!r.ok) { const e = new Error(d.error || `That didn’t work (${r.status}).`); e.status = r.status; throw e; }
  return d;
}
const verifyUrl = (id) => `${window.location.origin}/staff-verify?id=${encodeURIComponent(id)}`;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// Shrink a chosen photo to a 320px square JPEG so it fits in the staff record.
function toSquare(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height); const c = document.createElement('canvas'); c.width = 320; c.height = 320;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 320, 320);
      URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = reject; img.src = URL.createObjectURL(file);
  });
}

export default function StaffPortal() {
  const [pw, setPw] = useState(() => { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } });
  const [staff, setStaff] = useState(null);
  const signOut = () => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } setPw(''); setStaff(null); };
  useEffect(() => { if (pw) req(pw).then((d) => setStaff(d.staff || [])).catch((e) => { if (e.status === 401) signOut(); else setStaff([]); }); }, [pw]);
  if (!pw) return <SignIn onIn={(p, list) => { try { sessionStorage.setItem(KEY, p); } catch { /* ignore */ } setStaff(list); setPw(p); rollLook(); }} />;
  return <Portal pw={pw} staff={staff} setStaff={setStaff} signOut={signOut} />;
}

function SignIn({ onIn }) {
  const [v, setV] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault(); if (!v) return setErr('Enter the staff portal password.');
    setBusy(true); setErr('');
    try { const d = await req(v); onIn(v, d.staff || []); } catch (x) { setErr(x.status === 401 ? 'That password isn’t right.' : 'Can’t reach the server. Try again.'); }
    setBusy(false);
  };
  return (
    <AuthShell salt={401}>
      <h1 className="h1">Staff portal</h1>
      <p className="sub" style={{ marginTop: 6 }}>Manage the team and their ID badges.</p>
      <form onSubmit={go} style={{ marginTop: 20 }}>
        <label style={{ display: 'block' }}><span className="lbl">Portal password</span><span className={`fld g ${err ? 'err' : ''}`}><input type="password" value={v} onChange={(e) => setV(e.target.value)} autoFocus autoComplete="current-password" aria-invalid={!!err} /></span></label>
        <p role="alert" className="msg err" style={{ marginTop: 8 }}>{err}</p>
        <Btn type="submit" className="block" loading={busy} style={{ marginTop: 8 }}>Sign in</Btn>
      </form>
    </AuthShell>
  );
}

function Portal({ pw, staff, setStaff, signOut }) {
  const look = useLook();
  const [q, setQ] = useState('');
  const [f, setF] = useState('all');
  const [edit, setEdit] = useState(null);
  const [open, setOpen] = useState(null);
  const [ask, setAsk] = useState(null);
  const [toast, setToast] = useState('');
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t); }, [toast]);
  const reload = () => req(pw).then((d) => setStaff(d.staff || [])).catch(() => {});

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (staff || []).filter((m) => (f === 'all' || m.status === f) && (!s || [m.full_name, m.staff_id, m.role, m.department].some((x) => x?.toLowerCase().includes(s))));
  }, [staff, q, f]);
  const count = (st) => (staff || []).filter((m) => m.status === st).length;
  const cur = open && (staff || []).find((m) => m.id === open);

  return (
    <div className="screen">
      <Shapes count={4} salt={411} />
      <main className="col wide" style={{ paddingBottom: 60 }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 22, fontWeight: 800, letterSpacing: '-0.04em' }}>
            <Logo size={30} />onetap<span style={{ height: 24, padding: '0 9px', borderRadius: 12, background: '#111', color: '#fff', fontSize: 12, fontWeight: 800, display: 'inline-flex', alignItems: 'center', letterSpacing: 0 }}>staff</span>
          </span>
          <button type="button" className="chip g tap" onClick={signOut}>Sign out</button>
        </header>
        <Head title="Team" sub={`${(staff || []).length} people`} right={<button type="button" className="btn small" onClick={() => setEdit({ ...EMPTY })}><Icon name="plus" size={16} stroke={2.4} />Add</button>} />
        <div className="kpis" style={{ marginTop: 14, gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
          {[['Everyone', (staff || []).length], ['Active', count('active')], ['Suspended', count('suspended')], ['Left', count('fired')]].map(([l, v]) => (
            <div key={l} className="g" style={{ borderRadius: 20, padding: '10px 12px', position: 'relative', overflow: 'hidden' }}>
              <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.75 }}>{l}</div><div className="num" style={{ fontSize: 22, fontWeight: 800 }}>{v}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 14 }}><Search value={q} onChange={setQ} placeholder="Search name, ID, role" /></div>
        <div style={{ marginTop: 10 }}><Chips value={f} onChange={setF} options={[['all', 'Everyone'], ['active', 'Active'], ['suspended', 'Suspended'], ['fired', 'Left']]} /></div>
        <div className="agrid" style={{ marginTop: 14 }}>
          {staff === null && <Card><Empty>Loading…</Empty></Card>}
          {staff && !list.length && <Card><Empty>{staff.length ? 'No one matches.' : 'No staff yet. Add the first one.'}</Empty></Card>}
          {list.map((m) => (
            <button key={m.id} type="button" className="g tap" onClick={() => setOpen(m.id)} style={{ display: 'flex', alignItems: 'center', gap: 14, borderRadius: 26, padding: 16, border: 0, textAlign: 'left', font: 'inherit', color: '#111', cursor: 'pointer', opacity: m.status === 'fired' ? 0.6 : 1 }}>
              <Face m={m} size={56} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.full_name}</span>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 600, opacity: 0.75, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.role}{m.department ? ` · ${m.department}` : ''}</span>
                <span className="num" style={{ display: 'block', fontSize: 12, fontWeight: 800, marginTop: 2 }}>{m.staff_id}</span>
              </span>
              <Pill status={m.status === 'fired' ? 'failed' : m.status === 'suspended' ? 'pending' : 'active'}>{m.status === 'fired' ? 'Left' : m.status}</Pill>
            </button>
          ))}
        </div>
      </main>

      {cur && (
        <Sheet open onClose={() => setOpen(null)} title={cur.full_name}>
          <Badge m={cur} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8, marginTop: 14 }}>
            <button type="button" className="btn small" onClick={() => window.print()}>Print badge</button>
            <button type="button" className="btn small ghost g" onClick={() => { setEdit({ ...EMPTY, ...cur, photo_url: cur.photo_url || '', date_employed: cur.date_employed?.slice(0, 10) || '' }); setOpen(null); }}>Edit</button>
            {cur.status !== 'active' && <button type="button" className="btn small ghost g" onClick={() => setAsk({ m: cur, to: 'active' })}>Reactivate</button>}
            {cur.status === 'active' && <button type="button" className="btn small ghost g" onClick={() => setAsk({ m: cur, to: 'suspended' })}>Suspend</button>}
            {cur.status !== 'fired' && <button type="button" className="btn small ghost g" style={{ color: '#B3261E' }} onClick={() => setAsk({ m: cur, to: 'fired' })}>Mark as left</button>}
            <button type="button" className="btn small ghost g" style={{ color: '#B3261E' }} onClick={() => setAsk({ m: cur, to: 'delete' })}>Delete</button>
          </div>
          <div style={{ marginTop: 12, fontSize: 14, fontWeight: 600, lineHeight: 1.7 }}>
            {cur.email && <div>{cur.email}</div>}{cur.phone && <div>{cur.phone}</div>}
            {cur.date_employed && <div style={{ opacity: 0.75 }}>Employed {fmtDate(cur.date_employed)}</div>}
          </div>
        </Sheet>
      )}

      <EditSheet value={edit} onClose={() => setEdit(null)} onSave={async (form) => {
        if (form.id) { await req(pw, `/${form.id}`, { method: 'PUT', body: form }); setToast('Saved.'); }
        else { const d = await req(pw, '', { method: 'POST', body: form }); setToast(`Added. Staff ID ${d.staff?.staff_id || ''}`); }
        reload();
      }} />

      <Confirm open={!!ask} onClose={() => setAsk(null)} danger={ask?.to === 'fired' || ask?.to === 'delete'}
        title={ask ? { active: `Reactivate ${ask.m.full_name}?`, suspended: `Suspend ${ask.m.full_name}?`, fired: `Mark ${ask.m.full_name} as left?`, delete: `Delete ${ask.m.full_name}?` }[ask.to] : ''}
        body={ask ? { active: 'Their badge verifies again.', suspended: 'Scanning their badge will say they’re suspended.', fired: 'Scanning their badge will say they no longer work at OneTap.', delete: 'Removes them completely. Their badge will show “not found”. This can’t be undone.' }[ask.to] : ''}
        action={ask ? { active: 'Reactivate', suspended: 'Suspend', fired: 'Mark as left', delete: 'Delete' }[ask.to] : ''}
        word={ask?.to === 'delete' ? 'DELETE' : undefined}
        onConfirm={async () => {
          if (ask.to === 'delete') await req(pw, `/${ask.m.id}`, { method: 'DELETE' });
          else await req(pw, `/${ask.m.id}/status`, { method: 'PATCH', body: { status: ask.to } });
          setOpen(null); setToast('Done.'); reload();
        }} />

      {toast && <div style={{ position: 'fixed', top: 14, left: 16, right: 16, zIndex: 60, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}><div role="status" className="rise" style={{ padding: '12px 18px', borderRadius: 22, background: '#111', color: '#fff', fontSize: 14, fontWeight: 800 }}>{toast}</div></div>}
    </div>
  );
}

function Face({ m, size }) {
  if (m.photo_url) return <img src={m.photo_url} alt="" style={{ width: size, height: size, borderRadius: size * 0.32, objectFit: 'cover', flex: 'none' }} />;
  return <Avatar user={{ first_name: m.full_name }} id={m.staff_id} size={size} />;
}

// The printable ID badge. Print hides everything else on the page.
export function Badge({ m }) {
  const look = useLook();
  const [qr, setQr] = useState('');
  useEffect(() => { QRCode.toDataURL(verifyUrl(m.staff_id), { margin: 1, width: 240, color: { dark: '#111111', light: '#FFFFFF' } }).then(setQr).catch(() => setQr('')); }, [m.staff_id]);
  return (
    <>
      <style>{'@media print { body * { visibility: hidden !important; } .id-badge, .id-badge * { visibility: visible !important; } .id-badge { position: fixed !important; left: 50% !important; top: 20mm !important; transform: translateX(-50%) !important; box-shadow: none !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }'}</style>
      <div className="id-badge" style={{ position: 'relative', overflow: 'hidden', width: '100%', maxWidth: 320, margin: '0 auto', borderRadius: 28, background: '#fff', boxShadow: '0 14px 40px rgba(17,17,17,.14)', color: '#111' }}>
        <div style={{ position: 'relative', height: 110, background: '#111', overflow: 'hidden' }}>
          <span aria-hidden="true" style={{ ...shapeStyle('circle', 120, look.c[0]), position: 'absolute', right: -30, top: -40 }} />
          <span aria-hidden="true" style={{ ...shapeStyle('tri', 60, look.c[2]), position: 'absolute', left: 120, bottom: -14, transform: 'rotate(15deg)' }} />
          <div style={{ position: 'absolute', left: 18, top: 16, display: 'flex', alignItems: 'center', gap: 8, color: '#fff' }}>
            <svg viewBox="0 0 100 100" width="26" height="26" aria-hidden="true"><path d={`${TOP} ${BOT}`} fill="#fff" /></svg>
            <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.04em' }}>onetap<span style={{ display: 'block', fontSize: 10, fontWeight: 700, letterSpacing: 0, opacity: 0.8, marginTop: -2 }}>by Chivera</span></span>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: -46, position: 'relative' }}>
          <span style={{ background: '#fff', borderRadius: 30, padding: 5 }}><Face m={m} size={92} /></span>
        </div>
        <div style={{ textAlign: 'center', padding: '10px 18px 0' }}>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.15 }}>{m.full_name}</div>
          <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>{m.role}</div>
          {m.department && <div style={{ fontSize: 13, fontWeight: 600, opacity: 0.7 }}>{m.department}</div>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '16px 18px 18px', padding: 12, borderRadius: 20, background: '#F3F2EE' }}>
          {qr ? <img src={qr} alt={`QR code to verify ${m.staff_id}`} width="84" height="84" style={{ borderRadius: 10, flex: 'none' }} /> : <span style={{ width: 84, height: 84 }} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.65 }}>Staff ID</div>
            <div className="num" style={{ fontSize: 19, fontWeight: 800, letterSpacing: '0.02em' }}>{m.staff_id}</div>
            <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.65, marginTop: 4 }}>Scan to verify</div>
          </div>
        </div>
      </div>
    </>
  );
}

function EditSheet({ value, onClose, onSave }) {
  const [f, setF] = useState(value || EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const file = useRef(null);
  useEffect(() => { if (value) { setF(value); setErr(''); } }, [value]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pick = async (e) => { const x = e.target.files?.[0]; if (!x) return; try { setF({ ...f, photo_url: await toSquare(x) }); } catch { setErr('Couldn’t read that photo.'); } e.target.value = ''; };
  const go = async () => {
    if (!f.full_name.trim() || !f.role) return setErr('Name and role are required.');
    setBusy(true); setErr('');
    try { await onSave({ full_name: f.full_name.trim(), role: f.role, email: f.email, phone: f.phone, department: f.department, photo_url: f.photo_url || null, date_employed: f.date_employed || null, id: f.id }); onClose(); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const sel = { width: '100%', height: 56, borderRadius: 20, padding: '0 16px', border: 0, font: 'inherit', fontSize: 16, fontWeight: 600, color: '#111' };
  return (
    <Sheet open={!!value} onClose={onClose} title={f.id ? 'Edit staff' : 'Add staff'}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Face m={{ ...f, full_name: f.full_name || '?', staff_id: f.staff_id || 'new' }} size={72} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="chip g tap" onClick={() => file.current?.click()}>{f.photo_url ? 'Change photo' : 'Add photo'}</button>
          {f.photo_url && <button type="button" className="chip g tap" onClick={() => setF({ ...f, photo_url: '' })}>Remove</button>}
          <input ref={file} type="file" accept="image/*" onChange={pick} hidden />
        </div>
      </div>
      <label style={{ display: 'block', marginTop: 14 }}><span className="lbl">Full name</span><span className="fld g"><input value={f.full_name} onChange={set('full_name')} /></span></label>
      <label style={{ display: 'block', marginTop: 12 }}><span className="lbl">Role</span><select className="g" value={f.role} onChange={set('role')} style={sel}><option value="">Choose a role</option>{[...new Set([...(f.role && !ROLES.includes(f.role) ? [f.role] : []), ...ROLES])].map((r) => <option key={r}>{r}</option>)}</select></label>
      <label style={{ display: 'block', marginTop: 12 }}><span className="lbl">Department</span><select className="g" value={f.department || ''} onChange={set('department')} style={sel}><option value="">None</option>{DEPTS.map((r) => <option key={r}>{r}</option>)}</select></label>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 10, marginTop: 12 }}>
        <label style={{ display: 'block' }}><span className="lbl">Email</span><span className="fld g"><input type="email" value={f.email || ''} onChange={set('email')} /></span></label>
        <label style={{ display: 'block' }}><span className="lbl">Phone</span><span className="fld g"><input inputMode="tel" value={f.phone || ''} onChange={set('phone')} /></span></label>
      </div>
      <label style={{ display: 'block', marginTop: 12 }}><span className="lbl">Date employed</span><span className="fld g"><input type="date" value={f.date_employed || ''} onChange={set('date_employed')} /></span></label>
      <p role="alert" className="msg err" style={{ marginTop: 8 }}>{err}</p>
      <Btn className="block" loading={busy} onClick={go} style={{ marginTop: 6 }}>{f.id ? 'Save' : 'Add to team'}</Btn>
    </Sheet>
  );
}
