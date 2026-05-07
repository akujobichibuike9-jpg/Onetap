import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader, Search, CheckCircle, XCircle, AlertTriangle, HelpCircle } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || '';

export default function StaffVerify() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [staffId, setStaffId] = useState(searchParams.get('id') || '');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  // Auto-verify if ID is in URL (from QR scan)
  useEffect(() => {
    const idFromUrl = searchParams.get('id');
    if (idFromUrl) verifyStaff(idFromUrl);
  }, [searchParams]);

  const verifyStaff = async (id) => {
    if (!id?.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/staff-verify/${id.trim().toUpperCase()}`);
      const data = await res.json();
      setResult(data);
    } catch (e) {
      setResult({ success: false, error: 'Connection failed. Please try again.' });
    }
    setLoading(false);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    verifyStaff(staffId);
  };

  const resetSearch = () => {
    setResult(null);
    setStaffId('');
  };

  const s = {
    page: { minHeight: '100vh', background: '#0A0A0F', color: '#fff', display: 'flex', flexDirection: 'column' },
    header: { padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 14 },
    backBtn: { width: 40, height: 40, borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
    center: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 },
    card: { width: '100%', maxWidth: 420, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 20, overflow: 'hidden' },
    input: { width: '100%', padding: 16, borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: 18, outline: 'none', boxSizing: 'border-box', textAlign: 'center', fontFamily: 'monospace', letterSpacing: 2, textTransform: 'uppercase' },
    btn: { width: '100%', padding: 16, borderRadius: 12, border: 'none', fontSize: 15, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 },
    btnPrimary: { background: 'linear-gradient(135deg, #8B5CF6, #6366F1)', color: '#fff' },
    btnGhost: { background: 'rgba(255,255,255,0.08)', color: '#fff' },
    row: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' },
    footer: { padding: '16px 20px', borderTop: '1px solid rgba(255,255,255,0.06)', textAlign: 'center' },
    spinner: { animation: 'spin 1s linear infinite' },
  };

  return (
    <div style={s.page}>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      {/* Header */}
      <div style={s.header}>
        <button style={s.backBtn} onClick={() => navigate('/')}><ArrowLeft size={20} /></button>
        <div>
          <h1 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Staff Verification</h1>
          <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', margin: 0 }}>OneTap By Chivera</p>
        </div>
      </div>

      {/* Main */}
      <div style={s.center}>
        <div style={s.card}>

          {/* SEARCH - shown when no result */}
          {!result && !loading && (
            <div style={{ padding: 32 }}>
              <div style={{ textAlign: 'center', marginBottom: 24 }}>
                <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'rgba(139,92,246,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                  <Search size={32} style={{ color: '#8B5CF6' }} />
                </div>
                <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>Verify Staff Identity</h2>
                <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>Enter the staff ID from their badge or scan the QR code</p>
              </div>

              <form onSubmit={handleSearch}>
                <input type="text" value={staffId} onChange={e => setStaffId(e.target.value.toUpperCase())} placeholder="OT-XXXX-XXXX" maxLength={12} style={s.input} />
                <button type="submit" disabled={!staffId.trim()} style={{ ...s.btn, ...s.btnPrimary, marginTop: 14, opacity: staffId.trim() ? 1 : 0.5 }}>Verify Staff</button>
              </form>

              <p style={{ textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: 11, marginTop: 20 }}>
                Staff ID format: OT-XXXX-XXXX<br />Found on employee badges and ID cards
              </p>
            </div>
          )}

          {/* LOADING */}
          {loading && (
            <div style={{ padding: 60, textAlign: 'center' }}>
              <Loader size={32} style={s.spinner} />
              <p style={{ color: 'rgba(255,255,255,0.5)', marginTop: 12 }}>Verifying...</p>
            </div>
          )}

          {/* RESULT: VERIFIED */}
          {result?.verified && (
            <>
              <div style={{ background: '#10B981', padding: 24, textAlign: 'center' }}>
                <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' }}>
                  <CheckCircle size={32} />
                </div>
                <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 4px' }}>Verified Employee</h2>
                <p style={{ opacity: 0.85, fontSize: 13, margin: 0 }}>This person works at OneTap</p>
              </div>
              <div style={{ padding: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
                  {result.staff.photo_url ? (
                    <img src={result.staff.photo_url} alt="" style={{ width: 64, height: 64, borderRadius: 14, objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: 64, height: 64, borderRadius: 14, background: 'rgba(139,92,246,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, color: '#8B5CF6' }}>
                      {result.staff.full_name.charAt(0)}
                    </div>
                  )}
                  <div>
                    <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{result.staff.full_name}</h3>
                    <p style={{ color: '#8B5CF6', fontWeight: 600, fontSize: 14, margin: '2px 0 0' }}>{result.staff.role}</p>
                  </div>
                </div>

                <div style={s.row}><span style={{ color: 'rgba(255,255,255,0.5)' }}>Staff ID</span><span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{result.staff.staff_id}</span></div>
                {result.staff.department && <div style={s.row}><span style={{ color: 'rgba(255,255,255,0.5)' }}>Department</span><span>{result.staff.department}</span></div>}
                <div style={s.row}><span style={{ color: 'rgba(255,255,255,0.5)' }}>Status</span><span style={{ color: '#10B981', fontWeight: 600 }}>● Active</span></div>
                <div style={{ ...s.row, borderBottom: 'none' }}><span style={{ color: 'rgba(255,255,255,0.5)' }}>Member Since</span><span>{new Date(result.staff.date_employed).toLocaleDateString('en-NG', { year: 'numeric', month: 'long' })}</span></div>

                <button onClick={resetSearch} style={{ ...s.btn, ...s.btnGhost, marginTop: 20 }}>Verify Another</button>
              </div>
            </>
          )}

          {/* RESULT: FIRED / SUSPENDED */}
          {result && result.verified === false && result.status && (
            <>
              <div style={{ background: result.status === 'fired' ? '#EF4444' : '#F59E0B', padding: 24, textAlign: 'center' }}>
                <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' }}>
                  {result.status === 'fired' ? <XCircle size={32} /> : <AlertTriangle size={32} />}
                </div>
                <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>
                  {result.status === 'fired' ? 'Not an Active Employee' : 'Account Suspended'}
                </h2>
              </div>
              <div style={{ padding: 24, textAlign: 'center' }}>
                <p style={{ color: 'rgba(255,255,255,0.7)', marginBottom: 20, fontSize: 14 }}>{result.message}</p>
                <div style={{ background: 'rgba(255,255,255,0.05)', borderRadius: 12, padding: 16, marginBottom: 20 }}>
                  <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, margin: 0 }}>
                    {result.status === 'fired' ? 'If you believe this is an error, please contact OneTap directly.' : "This employee's access has been temporarily suspended."}
                  </p>
                </div>
                <button onClick={resetSearch} style={{ ...s.btn, ...s.btnGhost }}>Verify Another</button>
              </div>
            </>
          )}

          {/* RESULT: NOT FOUND */}
          {result && !result.success && !result.status && (
            <>
              <div style={{ background: 'rgba(255,255,255,0.08)', padding: 24, textAlign: 'center' }}>
                <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' }}>
                  <HelpCircle size={32} />
                </div>
                <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Staff ID Not Found</h2>
              </div>
              <div style={{ padding: 24, textAlign: 'center' }}>
                <p style={{ color: 'rgba(255,255,255,0.6)', marginBottom: 16 }}>We couldn't find anyone with this staff ID.</p>
                <div style={{ background: 'rgba(255,255,255,0.05)', borderRadius: 12, padding: 16, marginBottom: 20 }}>
                  <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, margin: 0 }}>
                    Please double-check the ID and try again.<br />IDs are in format: <span style={{ fontFamily: 'monospace', color: '#fff' }}>OT-XXXX-XXXX</span>
                  </p>
                </div>
                <button onClick={resetSearch} style={{ ...s.btn, ...s.btnPrimary }}>Try Again</button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Footer */}
      <div style={s.footer}>
        <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 11, margin: 0 }}>© {new Date().getFullYear()} OneTap By Chivera (Chiverax Technologies) • Staff verification system</p>
      </div>
    </div>
  );
}
