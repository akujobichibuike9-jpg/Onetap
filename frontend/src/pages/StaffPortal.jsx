import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Search, Edit3, Trash2, UserX, UserCheck, X, ChevronDown } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || '';

// Custom dark-themed dropdown (replaces native <select>)
function Dropdown({ value, onChange, options, placeholder }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} style={{ position: 'relative', marginTop: 6 }}>
      <div
        onClick={() => setOpen(!open)}
        style={{ width: '100%', padding: 12, borderRadius: 10, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: value ? '#fff' : 'rgba(255,255,255,0.35)', fontSize: 14, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxSizing: 'border-box' }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value || placeholder}</span>
        <ChevronDown size={16} style={{ color: 'rgba(255,255,255,0.4)', flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </div>
      {open && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4, background: '#1E1E36', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, maxHeight: 220, overflowY: 'auto', zIndex: 50, boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}>
          {placeholder && (
            <div onClick={() => { onChange(''); setOpen(false); }} style={{ padding: '10px 14px', color: 'rgba(255,255,255,0.35)', fontSize: 13, cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.06)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >{placeholder}</div>
          )}
          {options.map(opt => (
            <div key={opt} onClick={() => { onChange(opt); setOpen(false); }}
              style={{ padding: '10px 14px', color: opt === value ? '#8B5CF6' : '#fff', fontSize: 13, cursor: 'pointer', fontWeight: opt === value ? 600 : 400, background: opt === value ? 'rgba(139,92,246,0.1)' : 'transparent' }}
              onMouseEnter={e => { if (opt !== value) e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
              onMouseLeave={e => { if (opt !== value) e.currentTarget.style.background = opt === value ? 'rgba(139,92,246,0.1)' : 'transparent'; }}
            >{opt}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function StaffPortal() {
  const navigate = useNavigate();
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [portalPassword, setPortalPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [staff, setStaff] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState(null);

  const [form, setForm] = useState({ full_name: '', role: '', email: '', phone: '', department: '', photo_url: '', date_employed: new Date().toISOString().split('T')[0] });

  const roles = ['Founder', 'Chief Executive Officer', 'Chief Technology Officer', 'Chief Operating Officer', 'Chief Financial Officer', 'Marketing Manager', 'Operations Manager', 'Software Engineer', 'Product Manager', 'Support Officer', 'Finance Officer', 'HR Manager', 'Sales Executive', 'Content Creator', 'Graphic Designer', 'Intern'];
  const departments = ['Executive', 'Engineering', 'Marketing', 'Operations', 'Finance', 'Human Resources', 'Customer Support', 'Sales', 'Design'];

  const avatarColors = ['#8B5CF6', '#06B6D4', '#EC4899', '#F59E0B', '#10B981', '#3B82F6', '#EF4444', '#6366F1'];
  const getAvatarColor = (name) => avatarColors[(name || 'A').charCodeAt(0) % avatarColors.length];
  const getInitials = (name) => (name || '?').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

  const login = async () => {
    if (!password) { setLoginErr('Enter password'); return; }
    setLoading(true); setLoginErr('');
    try {
      const r = await fetch(`${API}/api/staff-portal/staff`, { headers: { 'x-staff-portal-password': password } });
      if (r.ok) { const data = await r.json(); setPortalPassword(password); setAuthenticated(true); setStaff(data.staff || []); }
      else setLoginErr('Invalid password');
    } catch (e) { setLoginErr('Connection failed'); }
    setLoading(false);
  };

  const fetchStaff = async () => {
    try { const r = await fetch(`${API}/api/staff-portal/staff`, { headers: { 'x-staff-portal-password': portalPassword } }); if (r.ok) { const d = await r.json(); setStaff(d.staff || []); } } catch (e) {}
  };

  const handleAddStaff = async () => {
    if (!form.full_name || !form.role) { alert('Name and role are required'); return; }
    setLoading(true);
    try {
      const r = await fetch(`${API}/api/staff-portal/staff`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-staff-portal-password': portalPassword }, body: JSON.stringify(form) });
      const d = await r.json();
      if (r.ok) { alert(`Staff added! ID: ${d.staff.staff_id}`); setShowAddModal(false); resetForm(); fetchStaff(); }
      else alert(d.error || 'Failed');
    } catch (e) { alert('Failed to add staff'); }
    setLoading(false);
  };

  const handleUpdateStaff = async () => {
    if (!form.full_name || !form.role) { alert('Name and role are required'); return; }
    setLoading(true);
    try {
      const r = await fetch(`${API}/api/staff-portal/staff/${selectedStaff.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'x-staff-portal-password': portalPassword }, body: JSON.stringify(form) });
      if (r.ok) { alert('Updated!'); setShowEditModal(false); setSelectedStaff(null); fetchStaff(); }
      else { const d = await r.json(); alert(d.error || 'Failed'); }
    } catch (e) { alert('Failed'); }
    setLoading(false);
  };

  const handleStatusChange = async (s, newStatus) => {
    if (!confirm(newStatus === 'fired' ? `Fire ${s.full_name}? Their badge will stop verifying.` : `Reactivate ${s.full_name}?`)) return;
    try { const r = await fetch(`${API}/api/staff-portal/staff/${s.id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-staff-portal-password': portalPassword }, body: JSON.stringify({ status: newStatus }) }); if (r.ok) fetchStaff(); else alert('Failed'); } catch (e) { alert('Failed'); }
  };

  const handleDelete = async (s) => {
    if (!confirm(`Permanently delete ${s.full_name}? This cannot be undone.`)) return;
    try { const r = await fetch(`${API}/api/staff-portal/staff/${s.id}`, { method: 'DELETE', headers: { 'x-staff-portal-password': portalPassword } }); if (r.ok) fetchStaff(); else alert('Failed'); } catch (e) { alert('Failed'); }
  };

  const openEdit = (m) => { setSelectedStaff(m); setForm({ full_name: m.full_name, role: m.role, email: m.email || '', phone: m.phone || '', department: m.department || '', photo_url: '', date_employed: m.date_employed?.split('T')[0] || '' }); setShowEditModal(true); };
  const resetForm = () => setForm({ full_name: '', role: '', email: '', phone: '', department: '', photo_url: '', date_employed: new Date().toISOString().split('T')[0] });
  const getQRUrl = (sid) => `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(`${window.location.origin}/staff-verify?id=${sid}`)}`;
  const filteredStaff = staff.filter(x => x.full_name.toLowerCase().includes(searchTerm.toLowerCase()) || x.staff_id.toLowerCase().includes(searchTerm.toLowerCase()) || x.role.toLowerCase().includes(searchTerm.toLowerCase()));

  const S = {
    page: { minHeight: '100vh', background: '#0A0A0F', color: '#fff', paddingBottom: 40 },
    header: { padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16, borderBottom: '1px solid rgba(255,255,255,0.06)', position: 'sticky', top: 0, background: '#0A0A0F', zIndex: 10 },
    backBtn: { width: 40, height: 40, borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
    content: { padding: 20, maxWidth: 900, margin: '0 auto' },
    searchWrap: { position: 'relative', marginBottom: 20 },
    searchInput: { width: '100%', padding: '14px 14px 14px 44px', borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: 15, outline: 'none', boxSizing: 'border-box' },
    searchIcon: { position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.3)' },
    card: { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16, padding: 20, marginBottom: 12 },
    btn: { padding: '10px 16px', borderRadius: 10, border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 },
    stat: { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 16, textAlign: 'center' },
    modal: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 },
    modalBox: { background: '#141425', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 20, width: '100%', maxWidth: 480, maxHeight: '90vh', overflow: 'auto', padding: 24 },
    input: { width: '100%', padding: 12, borderRadius: 10, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: 14, outline: 'none', boxSizing: 'border-box', marginTop: 6 },
    label: { display: 'block', color: 'rgba(255,255,255,0.5)', fontSize: 12, marginTop: 16 },
    badge: (status) => ({ display: 'inline-block', padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: status === 'active' ? 'rgba(16,185,129,0.15)' : status === 'suspended' ? 'rgba(245,158,11,0.15)' : 'rgba(239,68,68,0.15)', color: status === 'active' ? '#10B981' : status === 'suspended' ? '#F59E0B' : '#EF4444' }),
  };

  // ── LOGIN ──
  if (!authenticated) return (
    <div style={{ minHeight: '100vh', background: '#0A0A0F', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ width: '100%', maxWidth: 380, ...S.card, borderRadius: 20, padding: 32 }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div style={{ width: 60, height: 60, borderRadius: 16, background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', fontSize: 24 }}>👥</div>
          <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Staff Portal</h1>
          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14 }}>OneTap By Chivera</p>
        </div>
        {loginErr && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 10, padding: 12, marginBottom: 16, color: '#ef4444', fontSize: 14, textAlign: 'center' }}>{loginErr}</div>}
        <input type="password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && login()} placeholder="Portal password" autoFocus style={{ ...S.input, marginBottom: 16, padding: 14, fontSize: 16, textAlign: 'center' }} />
        <button onClick={login} disabled={loading} style={{ width: '100%', padding: 14, borderRadius: 12, background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', border: 'none', color: '#fff', fontSize: 16, fontWeight: 600, cursor: loading ? 'wait' : 'pointer', opacity: loading ? 0.7 : 1 }}>{loading ? 'Checking...' : 'Enter Portal'}</button>
        <button onClick={() => navigate('/dashboard')} style={{ width: '100%', marginTop: 12, padding: 12, background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: 14 }}>← Back to Dashboard</button>
      </div>
    </div>
  );

  // ── FORM MODAL ──
  const renderForm = (isEdit) => (
    <div style={S.modal} onClick={() => isEdit ? setShowEditModal(false) : setShowAddModal(false)}>
      <div style={S.modalBox} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{isEdit ? 'Edit Staff' : 'Add New Staff'}</h2>
          <button onClick={() => isEdit ? setShowEditModal(false) : setShowAddModal(false)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 8, padding: 8, color: '#fff', cursor: 'pointer' }}><X size={16} /></button>
        </div>
        {isEdit && selectedStaff && <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12, marginTop: -8, marginBottom: 8 }}>ID: {selectedStaff.staff_id}</p>}
        <label style={S.label}>Full Name *</label>
        <input type="text" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} placeholder="John Doe" style={S.input} />
        <label style={S.label}>Role *</label>
        <Dropdown value={form.role} onChange={v => setForm({ ...form, role: v })} options={roles} placeholder="Select role..." />
        <label style={S.label}>Department</label>
        <Dropdown value={form.department} onChange={v => setForm({ ...form, department: v })} options={departments} placeholder="Select department..." />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div><label style={S.label}>Email</label><input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="name@email.com" style={S.input} /></div>
          <div><label style={S.label}>Phone</label><input type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="080XXXXXXXX" style={S.input} /></div>
        </div>
        <label style={S.label}>Date Employed</label>
        <input type="date" value={form.date_employed} onChange={e => setForm({ ...form, date_employed: e.target.value })} style={S.input} />
        <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
          <button onClick={() => isEdit ? setShowEditModal(false) : setShowAddModal(false)} style={{ ...S.btn, background: 'rgba(255,255,255,0.08)', color: '#fff', flex: 1, justifyContent: 'center', padding: 14 }}>Cancel</button>
          <button onClick={isEdit ? handleUpdateStaff : handleAddStaff} disabled={loading} style={{ ...S.btn, background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', color: '#fff', flex: 1, justifyContent: 'center', padding: 14, opacity: loading ? 0.7 : 1 }}>{loading ? 'Saving...' : isEdit ? 'Save Changes' : 'Add Staff'}</button>
        </div>
      </div>
    </div>
  );

  return (
    <div style={S.page}>
      <div style={S.header}>
        <button style={S.backBtn} onClick={() => navigate('/dashboard')}><ArrowLeft size={20} /></button>
        <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>👥 Staff Portal</h1>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 10 }}>
          <button onClick={() => { resetForm(); setShowAddModal(true); }} style={{ ...S.btn, background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', color: '#fff' }}><Plus size={16} /> Add Staff</button>
          <button onClick={() => { setAuthenticated(false); setPortalPassword(''); }} style={{ ...S.btn, background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>Logout</button>
        </div>
      </div>
      <div style={S.content}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
          <div style={S.stat}><p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, margin: '0 0 4px' }}>Total</p><p style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>{staff.length}</p></div>
          <div style={S.stat}><p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, margin: '0 0 4px' }}>Active</p><p style={{ fontSize: 24, fontWeight: 700, color: '#10B981', margin: 0 }}>{staff.filter(x => x.status === 'active').length}</p></div>
          <div style={S.stat}><p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, margin: '0 0 4px' }}>Suspended</p><p style={{ fontSize: 24, fontWeight: 700, color: '#F59E0B', margin: 0 }}>{staff.filter(x => x.status === 'suspended').length}</p></div>
          <div style={S.stat}><p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, margin: '0 0 4px' }}>Fired</p><p style={{ fontSize: 24, fontWeight: 700, color: '#EF4444', margin: 0 }}>{staff.filter(x => x.status === 'fired').length}</p></div>
        </div>
        <div style={S.searchWrap}><Search size={18} style={S.searchIcon} /><input type="text" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Search by name, ID, or role..." style={S.searchInput} /></div>
        {filteredStaff.length === 0 ? (
          <div style={{ ...S.card, textAlign: 'center', padding: 60, color: 'rgba(255,255,255,0.4)' }}>{staff.length === 0 ? 'No staff yet. Click "+ Add Staff" to begin.' : 'No results found.'}</div>
        ) : filteredStaff.map(m => {
          const c = getAvatarColor(m.full_name);
          return (
            <div key={m.id} style={{ ...S.card, opacity: m.status === 'fired' ? 0.5 : 1, display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div style={{ width: 56, height: 56, borderRadius: 14, background: `${c}25`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700, color: c, flexShrink: 0 }}>{getInitials(m.full_name)}</div>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{m.full_name}</h3>
                  <span style={S.badge(m.status)}>{m.status.toUpperCase()}</span>
                </div>
                <p style={{ color: '#8B5CF6', fontWeight: 600, fontSize: 14, margin: '2px 0' }}>{m.role}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 6, fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
                  <span style={{ fontFamily: 'monospace', background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: 6 }}>{m.staff_id}</span>
                  {m.department && <span>📁 {m.department}</span>}
                  {m.email && <span>✉️ {m.email}</span>}
                  {m.phone && <span>📱 {m.phone}</span>}
                </div>
                <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', marginTop: 6 }}>Employed: {new Date(m.date_employed).toLocaleDateString()}</p>
              </div>
              <div style={{ flexShrink: 0, textAlign: 'center' }}>
                <img src={getQRUrl(m.staff_id)} alt="QR" style={{ width: 80, height: 80, borderRadius: 8, background: '#fff', padding: 4 }} />
                <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginTop: 4 }}>Scan to verify</p>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                <button onClick={() => openEdit(m)} style={{ ...S.btn, background: 'rgba(59,130,246,0.15)', color: '#3B82F6', fontSize: 12 }}><Edit3 size={14} /> Edit</button>
                {m.status === 'active' ? (
                  <button onClick={() => handleStatusChange(m, 'fired')} style={{ ...S.btn, background: 'rgba(239,68,68,0.15)', color: '#EF4444', fontSize: 12 }}><UserX size={14} /> Fire</button>
                ) : (
                  <button onClick={() => handleStatusChange(m, 'active')} style={{ ...S.btn, background: 'rgba(16,185,129,0.15)', color: '#10B981', fontSize: 12 }}><UserCheck size={14} /> Activate</button>
                )}
                <button onClick={() => handleDelete(m)} style={{ ...S.btn, background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 12 }}><Trash2 size={14} /></button>
              </div>
            </div>
          );
        })}
      </div>
      {showAddModal && renderForm(false)}
      {showEditModal && selectedStaff && renderForm(true)}
    </div>
  );
}
