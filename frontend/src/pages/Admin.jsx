import { useState, useEffect } from 'react';
import { C, formatNaira } from '../App';

export default function Admin() {
  // Auth state
  const [loggedIn, setLoggedIn] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [pwdInput, setPwdInput] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  
  // Data state
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [txs, setTxs] = useState([]);
  const [logs, setLogs] = useState([]);
  const [anns, setAnns] = useState([]);
  const [pricing, setPricing] = useState({ 
    airtime_markup: 2, 
    data_markup: 2, 
    electricity_markup: 0,
    cable_markup: 0,
    education_markup: 0,
    giftcard_markup: 5,
    international_markup: 3,
    betting_markup: 0,
    usd_to_ngn_rate: 1550,
    kyc_profit: 50 
  });
  const [systemStatus, setSystemStatus] = useState({
    maintenance_mode: false,
    payment_enabled: true,
    airtime_enabled: true,
    data_enabled: true,
    electricity_enabled: true,
    cable_enabled: true,
    kyc_enabled: true,
    education_enabled: true,
    giftcards_enabled: true,
    international_enabled: true,
    betting_enabled: true,
    welcome_bonus_enabled: false,
    welcome_bonus_amount: 0,
    funding_bonus_enabled: false,
    funding_bonus_percent: 0
  });
  const [search, setSearch] = useState('');
  const [selUser, setSelUser] = useState(null);
  const [showAnnForm, setShowAnnForm] = useState(false);
  const [newAnn, setNewAnn] = useState({ title: '', message: '', type: 'info' });
  
  // Credit/Debit modal
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [creditAction, setCreditAction] = useState('credit');
  const [creditAmount, setCreditAmount] = useState('');
  const [creditReason, setCreditReason] = useState('');

  // Shutdown modal
  const [showShutdownModal, setShowShutdownModal] = useState(false);
  const [shutdownPassword, setShutdownPassword] = useState('');
  const [shutdownAction, setShutdownAction] = useState('');

  // Transaction selection for bulk delete
  const [selectedTxs, setSelectedTxs] = useState([]);

  // Delete account modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Transaction category filter
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Exchange rate state
  const [exchangeRates, setExchangeRates] = useState({
    mode: 'auto',
    rates: { USD: 1, NGN: 1600 },
    source: 'loading',
    lastUpdate: null
  });
  const [manualRate, setManualRate] = useState('');
  const [refreshingRates, setRefreshingRates] = useState(false);
  const [welcomeBonusInput, setWelcomeBonusInput] = useState('');
  const [fundingBonusInput, setFundingBonusInput] = useState('');

  // Get category icon
  const getCategoryIcon = (category) => {
    const icons = {
      airtime: '📱',
      data: '📶',
      electricity: '⚡',
      cable: '📺',
      kyc: '🪪',
      education: '🎓',
      giftcard: '🎁',
      international: '🌍',
      betting: '⚽',
      funding: '💰',
      admin: '👤',
      transfer: '💸',
      bonus: '🎉'
    };
    return icons[category] || '💳';
  };

  // Get category color
  const getCategoryColor = (category) => {
    const colors = {
      airtime: '#8B5CF6',
      data: '#06B6D4',
      electricity: '#F59E0B',
      cable: '#EC4899',
      kyc: '#10B981',
      education: '#3B82F6',
      giftcard: '#EC4899',
      international: '#06B6D4',
      betting: '#22C55E',
      funding: '#10B981',
      admin: '#6B7280',
      transfer: '#F59E0B',
      bonus: '#8B5CF6'
    };
    return colors[category] || C.primary;
  };

  // Get unique categories from transactions
  const categories = ['all', ...new Set(txs.map(t => t.category).filter(Boolean))];

  // SEARCH FILTER LOGIC with category filter
  const filteredTxs = txs.filter(t => {
    const matchesSearch = 
      t.reference?.toLowerCase().includes(search.toLowerCase()) ||
      t.email?.toLowerCase().includes(search.toLowerCase()) ||
      t.description?.toLowerCase().includes(search.toLowerCase()) ||
      t.category?.toLowerCase().includes(search.toLowerCase());
    
    const matchesCategory = categoryFilter === 'all' || t.category === categoryFilter;
    
    return matchesSearch && matchesCategory;
  });

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    alert('Copied: ' + text);
  };

  // LOGIN
  const login = async () => {
    if (!pwdInput) { setLoginErr('Enter password'); return; }
    setLoginLoading(true);
    setLoginErr('');
    try {
      const r = await fetch('/api/admin/stats', { headers: { 'x-admin-key': pwdInput } });
      if (r.ok) {
        const data = await r.json();
        setAdminKey(pwdInput);
        setStats(data);
        setLoggedIn(true);
      } else {
        setLoginErr('Invalid password');
      }
    } catch (e) {
      setLoginErr('Connection failed');
    }
    setLoginLoading(false);
  };

  // LOGOUT
  const logout = () => {
    setLoggedIn(false);
    setAdminKey('');
    setPwdInput('');
    setStats(null);
    setUsers([]);
    setTxs([]);
    setLogs([]);
    setSelUser(null);
  };

  // FETCH DATA
  const fetchData = async () => {
    if (!adminKey) return;
    setLoading(true);
    const h = { 'x-admin-key': adminKey };
    try {
      const [s, u, t, l, a, p, sys] = await Promise.all([
        fetch('/api/admin/stats', { headers: h }).then(r => r.json()),
        fetch(`/api/admin/users${search ? `?search=${search}` : ''}`, { headers: h }).then(r => r.json()),
        fetch('/api/admin/transactions', { headers: h }).then(r => r.json()),
        fetch('/api/admin/logs', { headers: h }).then(r => r.json()),
        fetch('/api/admin/announcements', { headers: h }).then(r => r.json()),
        fetch('/api/admin/settings/pricing', { headers: h }).then(r => r.json()),
        fetch('/api/admin/settings/system', { headers: h }).then(r => r.json()).catch(() => ({ settings: systemStatus }))
      ]);
      if (s) setStats(s);
      if (u?.users) setUsers(u.users);
      if (t?.transactions) setTxs(t.transactions);
      if (l?.logs) setLogs(l.logs);
      if (a?.announcements) setAnns(a.announcements);
      if (p?.pricing) setPricing({ ...pricing, ...p.pricing });
      
      if (sys?.settings) {
        setSystemStatus({ ...systemStatus, ...sys.settings });
        if (sys.settings.welcome_bonus_amount) setWelcomeBonusInput(sys.settings.welcome_bonus_amount.toString());
        if (sys.settings.funding_bonus_percent !== undefined) setFundingBonusInput(sys.settings.funding_bonus_percent.toString());
      }
      else if (sys?.status) {
        setSystemStatus({ ...systemStatus, ...sys.status });
        if (sys.status.welcome_bonus_amount) setWelcomeBonusInput(sys.status.welcome_bonus_amount.toString());
        if (sys.status.funding_bonus_percent !== undefined) setFundingBonusInput(sys.status.funding_bonus_percent.toString());
      }

    } catch (e) { console.error(e); }
    setLoading(false);
  };

  // GET USER DETAILS
  const getUser = async (id) => {
    try {
      const r = await fetch(`/api/admin/users/${id}`, { headers: { 'x-admin-key': adminKey } });
      if (r.ok) setSelUser(await r.json());
    } catch (e) {}
  };

  // TOGGLE USER STATUS
  const toggleStatus = async (id, status) => {
    if (!confirm(`${status === 'blocked' ? 'Block' : 'Unblock'} this user?`)) return;
    try {
      const r = await fetch(`/api/admin/users/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ status })
      });
      if (r.ok) { alert('Done!'); fetchData(); if (selUser) getUser(id); }
    } catch (e) { alert('Failed'); }
  };

  // DELETE USER ACCOUNT
  const handleDeleteUser = async () => {
    if (!deletePassword) { alert('Enter admin password'); return; }
    if (deleteConfirmEmail !== selUser.user.email) { alert('Email does not match'); return; }
    setDeleting(true);
    try {
      const r = await fetch(`/api/admin/users/${selUser.user.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ password: deletePassword, confirmEmail: deleteConfirmEmail })
      });
      if (r.ok) {
        alert('User deleted!');
        setShowDeleteModal(false);
        setDeletePassword('');
        setDeleteConfirmEmail('');
        setSelUser(null);
        fetchData();
      } else {
        const data = await r.json();
        alert(data.error || 'Failed');
      }
    } catch (e) { alert('Failed'); }
    setDeleting(false);
  };

  // CREDIT/DEBIT USER
  const handleCreditDebit = async () => {
    if (!creditAmount || parseFloat(creditAmount) <= 0) { alert('Enter valid amount'); return; }
    if (!creditReason.trim()) { alert('Enter reason'); return; }
    try {
      const r = await fetch(`/api/admin/users/${selUser.user.id}/balance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ type: creditAction, amount: parseFloat(creditAmount), reason: creditReason })
      });
      if (r.ok) {
        alert(`${creditAction === 'credit' ? 'Credited' : 'Debited'} ₦${parseFloat(creditAmount).toLocaleString()}`);
        setShowCreditModal(false);
        setCreditAmount('');
        setCreditReason('');
        getUser(selUser.user.id);
        fetchData();
      } else {
        const data = await r.json();
        alert(data.error || 'Failed');
      }
    } catch (e) { alert('Failed'); }
  };

  // SAVE PRICING
  const savePricing = async () => {
    try {
      const r = await fetch('/api/admin/settings/pricing', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ pricing })
      });
      if (r.ok) alert('Pricing saved!');
      else alert('Failed to save');
    } catch (e) { alert('Failed'); }
  };

  // SYSTEM CONTROL
  const handleSystemToggle = async () => {
    if (!shutdownPassword) { alert('Enter admin password'); return; }
    const newStatus = shutdownAction === 'maintenance' 
      ? { ...systemStatus, maintenance_mode: !systemStatus.maintenance_mode }
      : { ...systemStatus, payment_enabled: !systemStatus.payment_enabled };
    try {
      const r = await fetch('/api/admin/settings/system', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ password: shutdownPassword, action: shutdownAction, status: newStatus })
      });
      if (r.ok) {
        const data = await r.json();
        setSystemStatus(data.status || data.settings || newStatus);
        setShowShutdownModal(false);
        setShutdownPassword('');
        alert('Updated!');
      } else {
        const data = await r.json();
        alert(data.error || 'Failed');
      }
    } catch (e) { alert('Failed'); }
  };

  // TOGGLE SERVICE
  const toggleService = async (serviceKey) => {
    const newStatus = { ...systemStatus, [serviceKey]: !systemStatus[serviceKey] };
    try {
      const r = await fetch('/api/admin/settings/system', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ settings: newStatus })
      });
      if (r.ok) {
        const data = await r.json();
        setSystemStatus(data.status || data.settings || newStatus);
      } else { alert('Failed to update'); }
    } catch (e) { alert('Failed'); }
  };

  // SAVE WELCOME BONUS SETTINGS
  const saveWelcomeBonus = async () => {
    const amount = parseFloat(welcomeBonusInput) || 0;
    if (amount < 0) { alert('Amount cannot be negative'); return; }
    const newStatus = { ...systemStatus, welcome_bonus_amount: amount };
    try {
      const r = await fetch('/api/admin/settings/system', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ settings: newStatus })
      });
      if (r.ok) {
        const data = await r.json();
        setSystemStatus(data.status || data.settings || newStatus);
        alert(`Welcome bonus set to ₦${amount.toLocaleString()}`);
      } else { alert('Failed to update'); }
    } catch (e) { alert('Failed'); }
  };

  // TOGGLE WELCOME BONUS
  const toggleWelcomeBonus = async () => {
    const newStatus = { ...systemStatus, welcome_bonus_enabled: !systemStatus.welcome_bonus_enabled };
    try {
      const r = await fetch('/api/admin/settings/system', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ settings: newStatus })
      });
      if (r.ok) {
        const data = await r.json();
        setSystemStatus(data.status || data.settings || newStatus);
      } else { alert('Failed to update'); }
    } catch (e) { alert('Failed'); }
  };

  // SAVE FUNDING BONUS PERCENT
  const saveFundingBonus = async () => {
    const percent = parseFloat(fundingBonusInput) || 0;
    if (percent < 0 || percent > 100) { alert('Percentage must be between 0 and 100'); return; }
    const newStatus = { ...systemStatus, funding_bonus_percent: percent };
    try {
      const r = await fetch('/api/admin/settings/system', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ settings: newStatus })
      });
      if (r.ok) {
        const data = await r.json();
        setSystemStatus(data.status || data.settings || newStatus);
        alert(`Funding bonus set to ${percent}%`);
      } else { alert('Failed to update'); }
    } catch (e) { alert('Failed'); }
  };

  // TOGGLE FUNDING BONUS
  const toggleFundingBonus = async () => {
    const newStatus = { ...systemStatus, funding_bonus_enabled: !systemStatus.funding_bonus_enabled };
    try {
      const r = await fetch('/api/admin/settings/system', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ settings: newStatus })
      });
      if (r.ok) {
        const data = await r.json();
        setSystemStatus(data.status || data.settings || newStatus);
      } else { alert('Failed to update'); }
    } catch (e) { alert('Failed'); }
  };

  // EXCHANGE RATE FUNCTIONS
  const fetchExchangeRates = async () => {
    try {
      const r = await fetch('/api/admin/exchange-rates', {
        headers: { 'x-admin-key': adminKey }
      });
      if (r.ok) {
        const data = await r.json();
        setExchangeRates({
          mode: data.mode || 'auto',
          rates: data.rates || { USD: 1, NGN: 1600 },
          source: data.source || 'api',
          lastUpdate: data.lastUpdate
        });
        if (data.manualRates?.NGN) {
          setManualRate(data.manualRates.NGN.toString());
        }
      }
    } catch (e) {
      console.error('Failed to fetch exchange rates:', e);
    }
  };

  const setExchangeRateMode = async (mode) => {
    try {
      const body = { mode };
      if (mode === 'manual' && manualRate) {
        body.rates = { NGN: parseFloat(manualRate) };
      }
      
      const r = await fetch('/api/admin/exchange-rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify(body)
      });
      
      if (r.ok) {
        const data = await r.json();
        fetchExchangeRates();
        alert(`Exchange rate mode set to ${mode}`);
      } else {
        alert('Failed to update mode');
      }
    } catch (e) {
      alert('Failed to update exchange rate mode');
    }
  };

  const saveManualRate = async () => {
    if (!manualRate || isNaN(parseFloat(manualRate))) {
      alert('Please enter a valid rate');
      return;
    }
    
    try {
      const r = await fetch('/api/admin/exchange-rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({
          mode: 'manual',
          rates: { NGN: parseFloat(manualRate) }
        })
      });
      
      if (r.ok) {
        fetchExchangeRates();
        alert('Manual rate saved!');
      } else {
        alert('Failed to save rate');
      }
    } catch (e) {
      alert('Failed to save manual rate');
    }
  };

  const refreshExchangeRates = async () => {
    setRefreshingRates(true);
    try {
      const r = await fetch('/api/admin/exchange-rates/refresh', {
        method: 'POST',
        headers: { 'x-admin-key': adminKey }
      });
      
      if (r.ok) {
        const data = await r.json();
        setExchangeRates(prev => ({
          ...prev,
          rates: data.rates || prev.rates,
          source: 'live',
          lastUpdate: data.lastUpdate || new Date().toISOString()
        }));
        alert('Exchange rates refreshed!');
      } else {
        alert('Failed to refresh rates');
      }
    } catch (e) {
      alert('Failed to refresh exchange rates');
    }
    setRefreshingRates(false);
  };

  // ANNOUNCEMENTS
  const createAnn = async () => {
    if (!newAnn.title || !newAnn.message) { alert('Fill all fields'); return; }
    try {
      const r = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify(newAnn)
      });
      if (r.ok) { setShowAnnForm(false); setNewAnn({ title: '', message: '', type: 'info' }); fetchData(); }
    } catch (e) { alert('Failed'); }
  };

  const delAnn = async (id) => {
    if (!confirm('Delete?')) return;
    try {
      await fetch(`/api/admin/announcements/${id}`, { method: 'DELETE', headers: { 'x-admin-key': adminKey } });
      fetchData();
    } catch (e) {}
  };

  // EFFECTS
  useEffect(() => { 
    if (loggedIn && adminKey) {
      fetchData();
      fetchExchangeRates();
    }
  }, [loggedIn, adminKey]);
  useEffect(() => { 
    if (loggedIn && adminKey && tab === 'users') { 
      const t = setTimeout(fetchData, 400); 
      return () => clearTimeout(t); 
    } 
  }, [search, tab]);

  // LOGIN SCREEN
  if (!loggedIn) {
    return (
      <div style={{ minHeight: '100vh', background: C.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ width: '100%', maxWidth: 380, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 20, padding: 32 }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ width: 60, height: 60, borderRadius: 16, background: C.grad1, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', fontSize: 24 }}>🔐</div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, marginBottom: 8 }}>Admin Panel</h1>
            <p style={{ color: C.textMuted, fontSize: 14 }}>Enter password</p>
          </div>
          {loginErr && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 10, padding: 12, marginBottom: 16, color: '#ef4444', fontSize: 14, textAlign: 'center' }}>{loginErr}</div>}
          <input type="password" value={pwdInput} onChange={e => setPwdInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && login()} placeholder="Admin Password" autoFocus style={{ width: '100%', padding: 14, borderRadius: 12, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 16, marginBottom: 16, boxSizing: 'border-box' }} />
          <button onClick={login} disabled={loginLoading} style={{ width: '100%', padding: 14, borderRadius: 12, background: C.grad1, border: 'none', color: '#fff', fontSize: 16, fontWeight: 600, cursor: loginLoading ? 'wait' : 'pointer', opacity: loginLoading ? 0.7 : 1 }}>{loginLoading ? 'Checking...' : 'Login'}</button>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: 'overview', name: '📊 Overview' },
    { id: 'users', name: '👥 Users' },
    { id: 'transactions', name: '💳 Transactions' },
    { id: 'logs', name: '📋 Logs' },
    { id: 'announcements', name: '📢 Announcements' },
    { id: 'settings', name: '⚙️ Settings' }
  ];

  return (
    <div style={{ minHeight: '100vh', background: C.bg }}>
      {/* HEADER */}
      <div style={{ background: C.bgCard, borderBottom: `1px solid ${C.border}`, padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 style={{ fontSize: 18, fontWeight: 700, color: C.text }}>OneTap Admin</h1>
          {systemStatus.maintenance_mode && <span style={{ padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: 'rgba(239,68,68,0.2)', color: '#ef4444' }}>🔴 MAINTENANCE</span>}
          {!systemStatus.payment_enabled && <span style={{ padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: 'rgba(245,158,11,0.2)', color: '#f59e0b' }}>💳 PAYMENTS OFF</span>}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={fetchData} disabled={loading} style={{ padding: '8px 16px', borderRadius: 8, background: C.bgGlass, border: `1px solid ${C.border}`, color: C.text, cursor: 'pointer', fontSize: 13 }}>{loading ? '...' : '🔄 Refresh'}</button>
          <button onClick={logout} style={{ padding: '8px 16px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 13 }}>🚪 Logout</button>
        </div>
      </div>

      <div style={{ display: 'flex' }}>
        {/* SIDEBAR */}
        <div style={{ width: 180, background: C.bgCard, borderRight: `1px solid ${C.border}`, minHeight: 'calc(100vh - 52px)', padding: 10 }}>
          {tabs.map(t => (
            <button key={t.id} onClick={() => { setTab(t.id); setSearch(''); setCategoryFilter('all'); }} style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: 'none', background: tab === t.id ? `${C.primary}20` : 'transparent', color: tab === t.id ? C.primary : C.textSec, cursor: 'pointer', marginBottom: 4, fontSize: 13, fontWeight: tab === t.id ? 600 : 400, textAlign: 'left' }}>{t.name}</button>
          ))}
        </div>

        {/* CONTENT */}
        <div style={{ flex: 1, padding: 20, overflowY: 'auto', maxHeight: 'calc(100vh - 52px)' }}>
          
          {/* OVERVIEW */}
          {tab === 'overview' && stats && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <div>
                  <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text }}>Dashboard</h2>
                  {stats.lastReset && <p style={{ color: C.textMuted, fontSize: 11, marginTop: 4 }}>Stats since: {new Date(stats.lastReset).toLocaleString()}</p>}
                </div>
                <button onClick={async () => { if (!confirm('Reset stats?')) return; await fetch('/api/admin/stats/reset', { method: 'POST', headers: { 'x-admin-key': adminKey } }); alert('Done!'); fetchData(); }} style={{ padding: '8px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>🔄 Reset Stats</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14 }}>
                {[
                  { l: 'Users', v: stats.totalUsers, c: C.primary },
                  { l: 'Balance', v: formatNaira(stats.totalBalance), c: C.success },
                  { l: 'Transactions', v: stats.totalTransactions, c: C.secondary },
                  { l: 'Volume', v: formatNaira(stats.totalVolume), c: '#f59e0b' },
                  { l: 'Profit', v: formatNaira(stats.totalProfit), c: C.success },
                  { l: 'KYC', v: stats.kycCount, c: C.accent },
                  { l: 'Today Txns', v: stats.todayTransactions, c: C.primary },
                  { l: 'Today Vol', v: formatNaira(stats.todayVolume), c: '#f59e0b' }
                ].map((s, i) => (
                  <div key={i} style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
                    <p style={{ color: C.textMuted, fontSize: 12, marginBottom: 6 }}>{s.l}</p>
                    <p style={{ color: s.c, fontSize: 20, fontWeight: 700 }}>{s.v}</p>
                  </div>
                ))}
              </div>

              {/* Category Breakdown */}
              <div style={{ marginTop: 24 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 14 }}>📊 Categories</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
                  {categories.filter(c => c !== 'all').map(cat => {
                    const count = txs.filter(t => t.category === cat).length;
                    const volume = txs.filter(t => t.category === cat).reduce((sum, t) => sum + parseFloat(t.amount || 0), 0);
                    const profit = txs.filter(t => t.category === cat).reduce((sum, t) => sum + parseFloat(t.profit || 0), 0);
                    return (
                      <div key={cat} onClick={() => { setTab('transactions'); setCategoryFilter(cat); }} style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, cursor: 'pointer' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                          <span style={{ fontSize: 18 }}>{getCategoryIcon(cat)}</span>
                          <span style={{ color: C.text, fontSize: 12, fontWeight: 600, textTransform: 'capitalize' }}>{cat}</span>
                        </div>
                        <p style={{ color: getCategoryColor(cat), fontSize: 16, fontWeight: 700 }}>{count}</p>
                        <p style={{ color: C.textMuted, fontSize: 10 }}>{formatNaira(volume)}</p>
                        {profit > 0 && <p style={{ color: C.success, fontSize: 10 }}>+{formatNaira(profit)}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* USERS */}
          {tab === 'users' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text }}>Users ({users.length})</h2>
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search..." style={{ padding: '10px 14px', borderRadius: 10, background: C.bgCard, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, width: 200 }} />
              </div>
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12 }}>
                {users.length > 0 ? users.map(u => (
                  <div key={u.id} style={{ padding: 14, borderBottom: `1px solid ${C.borderLight}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, fontSize: 14 }}>{u.first_name} {u.last_name}</p>
                      <p style={{ color: C.textMuted, fontSize: 12 }}>{u.email} • {u.phone}</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: C.success, fontWeight: 700 }}>{formatNaira(u.balance)}</span>
                      <span style={{ padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: u.status === 'active' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)', color: u.status === 'active' ? '#10b981' : '#ef4444' }}>{u.status}</span>
                      <button onClick={() => getUser(u.id)} style={{ padding: '6px 12px', borderRadius: 6, background: C.primary, border: 'none', color: '#fff', cursor: 'pointer', fontSize: 12 }}>View</button>
                    </div>
                  </div>
                )) : <p style={{ padding: 30, textAlign: 'center', color: C.textMuted }}>No users</p>}
              </div>
            </div>
          )}

          {/* TRANSACTIONS */}
          {tab === 'transactions' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text }}>Transactions ({filteredTxs.length})</h2>
                <div style={{ display: 'flex', gap: 10 }}>
                  {selectedTxs.length > 0 && <button onClick={async () => { if (!confirm(`Delete ${selectedTxs.length}?`)) return; await fetch('/api/admin/transactions/delete-bulk', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey }, body: JSON.stringify({ ids: selectedTxs }) }); setSelectedTxs([]); fetchData(); }} style={{ padding: '8px 14px', borderRadius: 8, background: '#ef4444', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 12 }}>🗑️ Delete ({selectedTxs.length})</button>}
                  {filteredTxs.length > 0 && <button onClick={async () => { if (!confirm('Delete ALL?')) return; await fetch('/api/admin/transactions', { method: 'DELETE', headers: { 'x-admin-key': adminKey } }); setSelectedTxs([]); fetchData(); }} style={{ padding: '8px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 12 }}>🗑️ Clear All</button>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
                <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} style={{ padding: '10px 14px', borderRadius: 10, background: C.bgCard, border: `1px solid ${C.border}`, color: C.text, fontSize: 13 }}>
                  {categories.map(cat => <option key={cat} value={cat}>{cat === 'all' ? '📋 All' : `${getCategoryIcon(cat)} ${cat}`}</option>)}
                </select>
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search..." style={{ padding: '10px 14px', borderRadius: 10, background: C.bgCard, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, flex: 1, minWidth: 200 }} />
              </div>
              {filteredTxs.length > 0 && (
                <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input type="checkbox" checked={selectedTxs.length === filteredTxs.slice(0, 100).length} onChange={(e) => setSelectedTxs(e.target.checked ? filteredTxs.slice(0, 100).map(t => t.id) : [])} style={{ width: 18, height: 18, cursor: 'pointer' }} />
                  <span style={{ color: C.textSec, fontSize: 13 }}>Select All</span>
                </div>
              )}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12 }}>
                {filteredTxs.length > 0 ? filteredTxs.slice(0, 100).map(t => (
                  <div key={t.id} style={{ padding: 12, borderBottom: `1px solid ${C.borderLight}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <input type="checkbox" checked={selectedTxs.includes(t.id)} onChange={(e) => setSelectedTxs(e.target.checked ? [...selectedTxs, t.id] : selectedTxs.filter(id => id !== t.id))} style={{ width: 16, height: 16, cursor: 'pointer' }} />
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: `${getCategoryColor(t.category)}20`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>{getCategoryIcon(t.category)}</div>
                      <div>
                        <p style={{ color: C.text, fontSize: 13, fontWeight: 600 }}>{t.description || t.category}</p>
                        <p style={{ color: C.textMuted, fontSize: 11 }}><span onClick={() => copyToClipboard(t.reference)} style={{ color: C.primary, cursor: 'pointer' }}>{t.reference} 📋</span> • {t.email || `User ${t.user_id}`}</p>
                        <span style={{ display: 'inline-block', padding: '2px 6px', borderRadius: 4, fontSize: 9, fontWeight: 600, background: `${getCategoryColor(t.category)}20`, color: getCategoryColor(t.category), marginTop: 4, textTransform: 'uppercase' }}>{t.category}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ textAlign: 'right' }}>
                        <p style={{ color: t.type === 'credit' ? '#10b981' : '#ef4444', fontWeight: 700 }}>{t.type === 'credit' ? '+' : '-'}{formatNaira(t.amount)}</p>
                        {t.profit > 0 && <p style={{ color: C.success, fontSize: 10 }}>+{formatNaira(t.profit)}</p>}
                        <p style={{ color: C.textMuted, fontSize: 10 }}>{new Date(t.created_at).toLocaleString()}</p>
                      </div>
                      <button onClick={async () => { if (!confirm('Delete?')) return; await fetch(`/api/admin/transactions/${t.id}`, { method: 'DELETE', headers: { 'x-admin-key': adminKey } }); setTxs(txs.filter(x => x.id !== t.id)); }} style={{ padding: '6px 10px', borderRadius: 6, background: 'rgba(239,68,68,0.1)', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 11 }}>🗑️</button>
                    </div>
                  </div>
                )) : <p style={{ padding: 30, textAlign: 'center', color: C.textMuted }}>No transactions</p>}
              </div>
            </div>
          )}

          {/* LOGS */}
          {tab === 'logs' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text }}>Activity Logs ({logs.length})</h2>
                {logs.length > 0 && <button onClick={async () => { if (!confirm('Delete ALL logs?')) return; await fetch('/api/admin/logs', { method: 'DELETE', headers: { 'x-admin-key': adminKey } }); fetchData(); }} style={{ padding: '8px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 12 }}>🗑️ Clear All</button>}
              </div>
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12 }}>
                {logs.length > 0 ? logs.slice(0, 50).map(l => (
                  <div key={l.id} style={{ padding: 12, borderBottom: `1px solid ${C.borderLight}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <p style={{ color: C.text, fontSize: 13 }}>{l.action}</p>
                      <p style={{ color: C.textMuted, fontSize: 11 }}>{l.email || `User ${l.user_id}`} • {l.device_type} • {l.ip_address}</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: C.textMuted, fontSize: 10 }}>{new Date(l.created_at).toLocaleString()}</span>
                      <button onClick={async () => { await fetch(`/api/admin/logs/${l.id}`, { method: 'DELETE', headers: { 'x-admin-key': adminKey } }); setLogs(logs.filter(x => x.id !== l.id)); }} style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(239,68,68,0.1)', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 11 }}>✕</button>
                    </div>
                  </div>
                )) : <p style={{ padding: 30, textAlign: 'center', color: C.textMuted }}>No logs</p>}
              </div>
            </div>
          )}

          {/* ANNOUNCEMENTS */}
          {tab === 'announcements' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text }}>Announcements</h2>
                <button onClick={() => setShowAnnForm(true)} style={{ padding: '10px 16px', borderRadius: 10, background: C.grad1, border: 'none', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>+ New</button>
              </div>
              {anns.map(a => (
                <div key={a.id} style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, marginBottom: 12, display: 'flex', justifyContent: 'space-between' }}>
                  <div>
                    <p style={{ color: C.text, fontWeight: 600 }}>{a.title}</p>
                    <p style={{ color: C.textSec, fontSize: 13 }}>{a.message}</p>
                  </div>
                  <button onClick={() => delAnn(a.id)} style={{ padding: 8, background: 'rgba(239,68,68,0.1)', border: 'none', color: '#ef4444', borderRadius: 8 }}>🗑️</button>
                </div>
              ))}
            </div>
          )}

          {/* SETTINGS */}
          {tab === 'settings' && (
            <div>
              <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text, marginBottom: 20 }}>Settings</h2>
              
              {/* SYSTEM CONTROLS */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>🔒 System Controls</h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div style={{ background: systemStatus.maintenance_mode ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)', border: `1px solid ${systemStatus.maintenance_mode ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)'}`, borderRadius: 12, padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <span style={{ color: C.text, fontWeight: 600 }}>🚧 Maintenance</span>
                      <span style={{ padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: systemStatus.maintenance_mode ? '#ef4444' : '#10b981', color: '#fff' }}>{systemStatus.maintenance_mode ? 'ON' : 'OFF'}</span>
                    </div>
                    <button onClick={() => { setShutdownAction('maintenance'); setShowShutdownModal(true); }} style={{ width: '100%', padding: 10, borderRadius: 8, border: 'none', background: systemStatus.maintenance_mode ? '#10b981' : '#ef4444', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>{systemStatus.maintenance_mode ? '✅ Turn OFF' : '🔴 Turn ON'}</button>
                  </div>
                  <div style={{ background: systemStatus.payment_enabled ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.1)', border: `1px solid ${systemStatus.payment_enabled ? 'rgba(16,185,129,0.3)' : 'rgba(245,158,11,0.3)'}`, borderRadius: 12, padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <span style={{ color: C.text, fontWeight: 600 }}>💳 Payments</span>
                      <span style={{ padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: systemStatus.payment_enabled ? '#10b981' : '#f59e0b', color: '#fff' }}>{systemStatus.payment_enabled ? 'ON' : 'OFF'}</span>
                    </div>
                    <button onClick={() => { setShutdownAction('payment'); setShowShutdownModal(true); }} style={{ width: '100%', padding: 10, borderRadius: 8, border: 'none', background: systemStatus.payment_enabled ? '#f59e0b' : '#10b981', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>{systemStatus.payment_enabled ? '⏸️ Disable' : '▶️ Enable'}</button>
                  </div>
                </div>
              </div>

              {/* SERVICE TOGGLES */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>🎛️ Service Toggles</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                  {[
                    { key: 'airtime_enabled', label: '📱 Airtime' },
                    { key: 'data_enabled', label: '📶 Data' },
                    { key: 'electricity_enabled', label: '⚡ Electricity' },
                    { key: 'cable_enabled', label: '📺 Cable TV' },
                    { key: 'kyc_enabled', label: '🪪 KYC' },
                    { key: 'education_enabled', label: '🎓 Education' },
                    { key: 'giftcards_enabled', label: '🎁 Gift Cards' },
                    { key: 'international_enabled', label: '🌍 Int\'l Topup' },
                    { key: 'betting_enabled', label: '⚽ Betting' },
                  ].map(service => (
                    <div key={service.key} onClick={() => toggleService(service.key)} style={{ background: systemStatus[service.key] !== false ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)', border: `1px solid ${systemStatus[service.key] !== false ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: 10, padding: 14, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: C.text, fontSize: 13, fontWeight: 500 }}>{service.label}</span>
                      <div style={{ width: 40, height: 22, borderRadius: 11, background: systemStatus[service.key] !== false ? '#10b981' : '#6b7280', padding: 2 }}>
                        <div style={{ width: 18, height: 18, borderRadius: 9, background: '#fff', transform: systemStatus[service.key] !== false ? 'translateX(18px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* WELCOME BONUS */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>🎁 Welcome Bonus (New Users)</h3>
                
                <div style={{ background: systemStatus.welcome_bonus_enabled ? 'rgba(16,185,129,0.1)' : 'rgba(107,114,128,0.1)', border: `1px solid ${systemStatus.welcome_bonus_enabled ? 'rgba(16,185,129,0.3)' : 'rgba(107,114,128,0.3)'}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>Auto-Credit New Accounts</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>New users will receive bonus on signup</p>
                    </div>
                    <div onClick={toggleWelcomeBonus} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.welcome_bonus_enabled ? '#10b981' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.welcome_bonus_enabled ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  
                  {systemStatus.welcome_bonus_enabled && (
                    <div style={{ background: C.bg, borderRadius: 10, padding: 12, marginTop: 12 }}>
                      <p style={{ color: '#10b981', fontSize: 13, fontWeight: 600, margin: '0 0 4px' }}>✅ Feature is ACTIVE</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: 0 }}>
                        Current bonus: <strong style={{ color: '#10b981' }}>₦{(systemStatus.welcome_bonus_amount || 0).toLocaleString()}</strong>
                      </p>
                    </div>
                  )}
                </div>
                
                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>Bonus Amount (₦)</label>
                    <input 
                      type="number" 
                      value={welcomeBonusInput} 
                      onChange={e => setWelcomeBonusInput(e.target.value)} 
                      placeholder={systemStatus.welcome_bonus_amount?.toString() || "0"}
                      style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box', fontSize: 16, fontWeight: 600 }} 
                    />
                  </div>
                  <button onClick={saveWelcomeBonus} style={{ alignSelf: 'flex-end', padding: '12px 24px', borderRadius: 10, background: C.grad1, color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer' }}>
                    💾 Save
                  </button>
                </div>
                
                <p style={{ color: C.textMuted, fontSize: 11, marginTop: 12, marginBottom: 0 }}>
                  💡 Set to 0 to disable bonus amount. Toggle above to enable/disable the feature entirely.
                </p>
              </div>

              {/* FUNDING BONUS */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>💰 Funding Bonus (Wallet Top-up)</h3>
                
                <div style={{ background: systemStatus.funding_bonus_enabled ? 'rgba(16,185,129,0.1)' : 'rgba(107,114,128,0.1)', border: `1px solid ${systemStatus.funding_bonus_enabled ? 'rgba(16,185,129,0.3)' : 'rgba(107,114,128,0.3)'}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>Bonus on Wallet Funding</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Users get extra % when they fund their wallet</p>
                    </div>
                    <div onClick={toggleFundingBonus} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.funding_bonus_enabled ? '#10b981' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.funding_bonus_enabled ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  
                  {systemStatus.funding_bonus_enabled && (
                    <div style={{ background: C.bg, borderRadius: 10, padding: 12, marginTop: 12 }}>
                      <p style={{ color: '#10b981', fontSize: 13, fontWeight: 600, margin: '0 0 4px' }}>✅ Feature is ACTIVE</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: 0 }}>
                        Current bonus: <strong style={{ color: '#10b981' }}>{systemStatus.funding_bonus_percent || 0}%</strong>
                      </p>
                      <p style={{ color: C.textMuted, fontSize: 11, margin: '8px 0 0' }}>
                        Example: Fund ₦1,000 → Get ₦{(1000 * (1 + (systemStatus.funding_bonus_percent || 0) / 100)).toLocaleString()}
                      </p>
                    </div>
                  )}
                </div>
                
                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>Bonus Percentage (%)</label>
                    <input 
                      type="number" 
                      value={fundingBonusInput} 
                      onChange={e => setFundingBonusInput(e.target.value)} 
                      placeholder={systemStatus.funding_bonus_percent?.toString() || "0"}
                      min="0"
                      max="100"
                      style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box', fontSize: 16, fontWeight: 600 }} 
                    />
                  </div>
                  <button onClick={saveFundingBonus} style={{ alignSelf: 'flex-end', padding: '12px 24px', borderRadius: 10, background: C.grad1, color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer' }}>
                    💾 Save
                  </button>
                </div>
                
                <p style={{ color: C.textMuted, fontSize: 11, marginTop: 12, marginBottom: 0 }}>
                  💡 Set to 0% for no bonus. Toggle above to enable/disable the feature entirely.
                </p>
              </div>

              {/* PRICING */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>💰 Pricing Configuration</h3>
                
                {/* LIVE EXCHANGE RATE */}
                <div style={{ background: 'rgba(6,182,212,0.1)', border: '1px solid rgba(6,182,212,0.3)', borderRadius: 12, padding: 16, marginBottom: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <p style={{ color: '#06B6D4', fontSize: 13, fontWeight: 600, margin: 0 }}>💱 Exchange Rate (USD → NGN)</p>
                    <span style={{ padding: '4px 10px', borderRadius: 20, fontSize: 10, fontWeight: 600, background: exchangeRates.mode === 'auto' ? '#10b981' : '#f59e0b', color: '#fff' }}>
                      {exchangeRates.mode === 'auto' ? '🔄 LIVE' : '✋ MANUAL'}
                    </span>
                  </div>
                  
                  {/* Current Rate Display */}
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16 }}>
                    <div style={{ flex: 1, background: C.bg, borderRadius: 10, padding: 16, textAlign: 'center' }}>
                      <p style={{ color: C.textMuted, fontSize: 10, marginBottom: 4 }}>Current Rate</p>
                      <p style={{ color: '#06B6D4', fontSize: 24, fontWeight: 700, margin: 0 }}>₦{(exchangeRates.rates?.NGN || 1600).toLocaleString()}</p>
                      <p style={{ color: C.textMuted, fontSize: 9, marginTop: 4 }}>= 1 USD</p>
                    </div>
                    <div style={{ textAlign: 'center', padding: '10px 16px', background: C.bg, borderRadius: 10 }}>
                      <p style={{ color: C.textMuted, fontSize: 10 }}>$10 card</p>
                      <p style={{ color: '#10b981', fontSize: 16, fontWeight: 700 }}>₦{((exchangeRates.rates?.NGN || 1600) * 10).toLocaleString()}</p>
                    </div>
                  </div>

                  {/* Mode Toggle */}
                  <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                    <button
                      onClick={() => setExchangeRateMode('auto')}
                      style={{
                        flex: 1, padding: 10, borderRadius: 8, border: 'none',
                        background: exchangeRates.mode === 'auto' ? '#10b981' : C.bgGlass,
                        color: exchangeRates.mode === 'auto' ? '#fff' : C.text,
                        fontWeight: 600, fontSize: 12, cursor: 'pointer'
                      }}
                    >
                      🔄 Auto (Live API)
                    </button>
                    <button
                      onClick={() => setExchangeRateMode('manual')}
                      style={{
                        flex: 1, padding: 10, borderRadius: 8, border: 'none',
                        background: exchangeRates.mode === 'manual' ? '#f59e0b' : C.bgGlass,
                        color: exchangeRates.mode === 'manual' ? '#fff' : C.text,
                        fontWeight: 600, fontSize: 12, cursor: 'pointer'
                      }}
                    >
                      ✋ Manual Override
                    </button>
                  </div>

                  {/* Manual Rate Input (only shown in manual mode) */}
                  {exchangeRates.mode === 'manual' && (
                    <div style={{ marginBottom: 12 }}>
                      <label style={{ display: 'block', color: C.textSec, fontSize: 11, marginBottom: 6 }}>Set Manual Rate: 1 USD = ₦</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="number"
                          value={manualRate}
                          onChange={e => setManualRate(e.target.value)}
                          placeholder="1600"
                          style={{ flex: 1, padding: 12, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 16, fontWeight: 600 }}
                        />
                        <button
                          onClick={saveManualRate}
                          style={{ padding: '12px 20px', borderRadius: 8, background: '#f59e0b', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer' }}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Refresh Button & Info */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <p style={{ color: C.textMuted, fontSize: 10, margin: 0 }}>
                        Source: {exchangeRates.source || 'API'} • Updated: {exchangeRates.lastUpdate ? new Date(exchangeRates.lastUpdate).toLocaleTimeString() : 'N/A'}
                      </p>
                    </div>
                    <button
                      onClick={refreshExchangeRates}
                      disabled={refreshingRates}
                      style={{ padding: '8px 16px', borderRadius: 8, background: C.bgGlass, border: 'none', color: '#06B6D4', fontWeight: 600, fontSize: 11, cursor: 'pointer' }}
                    >
                      {refreshingRates ? '⏳ Refreshing...' : '🔄 Refresh Now'}
                    </button>
                  </div>
                </div>

                {/* MARKUPS */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 20 }}>
                  <div>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>📱 Airtime (%)</label>
                    <input type="number" value={pricing.airtime_markup} onChange={e => setPricing({ ...pricing, airtime_markup: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>📶 Data (%)</label>
                    <input type="number" value={pricing.data_markup} onChange={e => setPricing({ ...pricing, data_markup: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>⚡ Electricity (%)</label>
                    <input type="number" value={pricing.electricity_markup} onChange={e => setPricing({ ...pricing, electricity_markup: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>📺 Cable (%)</label>
                    <input type="number" value={pricing.cable_markup} onChange={e => setPricing({ ...pricing, cable_markup: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>🎓 Education (%)</label>
                    <input type="number" value={pricing.education_markup || 0} onChange={e => setPricing({ ...pricing, education_markup: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>🎁 Gift Cards (%)</label>
                    <input type="number" value={pricing.giftcard_markup || 5} onChange={e => setPricing({ ...pricing, giftcard_markup: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>🌍 Int'l Topup (%)</label>
                    <input type="number" value={pricing.international_markup || 3} onChange={e => setPricing({ ...pricing, international_markup: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>⚽ Betting (%)</label>
                    <input type="number" value={pricing.betting_markup || 0} onChange={e => setPricing({ ...pricing, betting_markup: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: C.textSec, fontSize: 12, marginBottom: 6 }}>🪪 KYC Profit (₦)</label>
                    <input type="number" value={pricing.kyc_profit} onChange={e => setPricing({ ...pricing, kyc_profit: parseFloat(e.target.value) || 0 })} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
                  </div>
                </div>

                <button onClick={savePricing} style={{ width: '100%', padding: 14, borderRadius: 10, background: C.grad1, color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer' }}>💾 Save Pricing</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODALS */}
      {selUser && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <div style={{ background: C.bgCard, borderRadius: 20, width: '100%', maxWidth: 500, maxHeight: '90vh', overflow: 'auto' }}>
            <div style={{ padding: 20, borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ color: C.text, fontSize: 18, fontWeight: 700 }}>User Details</h2>
              <button onClick={() => setSelUser(null)} style={{ padding: 8, borderRadius: 8, background: C.bgGlass, border: 'none', color: C.text, cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ padding: 20 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20 }}>
                <div><p style={{ color: C.textMuted, fontSize: 11 }}>Name</p><p style={{ color: C.text, fontSize: 15, fontWeight: 600 }}>{selUser.user?.firstName || selUser.user?.first_name} {selUser.user?.lastName || selUser.user?.last_name}</p></div>
                <div><p style={{ color: C.textMuted, fontSize: 11 }}>Status</p><span style={{ padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600, background: selUser.user?.status === 'active' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)', color: selUser.user?.status === 'active' ? '#10b981' : '#ef4444' }}>{selUser.user?.status}</span></div>
                <div><p style={{ color: C.textMuted, fontSize: 11 }}>Email</p><p style={{ color: C.text, fontSize: 13 }}>{selUser.user?.email}</p></div>
                <div><p style={{ color: C.textMuted, fontSize: 11 }}>Phone</p><p style={{ color: C.text, fontSize: 13 }}>{selUser.user?.phone}</p></div>
                <div><p style={{ color: C.textMuted, fontSize: 11 }}>Balance</p><p style={{ color: C.success, fontSize: 18, fontWeight: 700 }}>{formatNaira(selUser.user?.balance)}</p></div>
                <div><p style={{ color: C.textMuted, fontSize: 11 }}>Joined</p><p style={{ color: C.text, fontSize: 13 }}>{selUser.user?.createdAt ? new Date(selUser.user.createdAt).toLocaleDateString() : 'N/A'}</p></div>
              </div>
              <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
                <button onClick={() => { setCreditAction('credit'); setShowCreditModal(true); }} style={{ flex: 1, padding: 12, borderRadius: 10, background: 'rgba(16,185,129,0.1)', color: '#10b981', border: 'none', fontWeight: 600, cursor: 'pointer' }}>💰 Credit</button>
                <button onClick={() => { setCreditAction('debit'); setShowCreditModal(true); }} style={{ flex: 1, padding: 12, borderRadius: 10, background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: 'none', fontWeight: 600, cursor: 'pointer' }}>💸 Debit</button>
              </div>
              <button onClick={() => toggleStatus(selUser.user.id, selUser.user.status === 'active' ? 'blocked' : 'active')} style={{ width: '100%', padding: 14, borderRadius: 12, border: 'none', background: selUser.user?.status === 'active' ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)', color: selUser.user?.status === 'active' ? '#ef4444' : '#10b981', fontWeight: 600, cursor: 'pointer', marginBottom: 12 }}>{selUser.user?.status === 'active' ? '🚫 Block' : '✅ Unblock'}</button>
              <button onClick={() => setShowDeleteModal(true)} style={{ width: '100%', padding: 14, borderRadius: 12, border: '2px solid #ef4444', background: 'transparent', color: '#ef4444', fontWeight: 600, cursor: 'pointer' }}>🗑️ Delete Account</button>
            </div>
          </div>
        </div>
      )}

      {showCreditModal && selUser && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1001, padding: 20 }}>
          <div style={{ background: C.bgCard, borderRadius: 20, width: '100%', maxWidth: 380, padding: 24 }}>
            <h2 style={{ color: C.text, fontSize: 18, fontWeight: 700, marginBottom: 20 }}>{creditAction === 'credit' ? '💰 Credit' : '💸 Debit'}</h2>
            <input type="number" value={creditAmount} onChange={e => setCreditAmount(e.target.value)} placeholder="Amount (₦)" style={{ width: '100%', padding: 14, borderRadius: 12, background: C.bg, border: `1px solid ${C.border}`, color: C.text, marginBottom: 12, boxSizing: 'border-box' }} />
            <input type="text" value={creditReason} onChange={e => setCreditReason(e.target.value)} placeholder="Reason" style={{ width: '100%', padding: 14, borderRadius: 12, background: C.bg, border: `1px solid ${C.border}`, color: C.text, marginBottom: 20, boxSizing: 'border-box' }} />
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setShowCreditModal(false)} style={{ flex: 1, padding: 12, background: C.bgGlass, color: C.text, border: 'none', borderRadius: 10, cursor: 'pointer' }}>Cancel</button>
              <button onClick={handleCreditDebit} style={{ flex: 1, padding: 12, background: C.grad1, color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer' }}>Confirm</button>
            </div>
          </div>
        </div>
      )}

      {showDeleteModal && selUser && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1002, padding: 20 }}>
          <div style={{ background: C.bgCard, borderRadius: 20, width: '100%', maxWidth: 420, padding: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <div style={{ width: 60, height: 60, borderRadius: 16, background: 'rgba(239,68,68,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', fontSize: 28 }}>⚠️</div>
              <h2 style={{ color: '#ef4444', fontSize: 18, fontWeight: 700 }}>Delete Account</h2>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', color: C.textSec, fontSize: 11, marginBottom: 6 }}>Type email: <strong>{selUser.user?.email}</strong></label>
              <input type="text" value={deleteConfirmEmail} onChange={e => setDeleteConfirmEmail(e.target.value)} placeholder="Email" style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', color: C.textSec, fontSize: 11, marginBottom: 6 }}>Admin Password</label>
              <input type="password" value={deletePassword} onChange={e => setDeletePassword(e.target.value)} placeholder="Password" style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, boxSizing: 'border-box' }} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => { setShowDeleteModal(false); setDeletePassword(''); setDeleteConfirmEmail(''); }} style={{ flex: 1, padding: 12, background: C.bgGlass, color: C.text, border: 'none', borderRadius: 10, cursor: 'pointer' }}>Cancel</button>
              <button onClick={handleDeleteUser} disabled={deleting || deleteConfirmEmail !== selUser.user?.email} style={{ flex: 1, padding: 12, background: deleteConfirmEmail === selUser.user?.email ? '#ef4444' : C.border, color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600, cursor: deleteConfirmEmail === selUser.user?.email ? 'pointer' : 'not-allowed' }}>{deleting ? '...' : '🗑️ Delete'}</button>
            </div>
          </div>
        </div>
      )}

      {showShutdownModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1001, padding: 20 }}>
          <div style={{ background: C.bgCard, borderRadius: 20, width: '100%', maxWidth: 400, padding: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <div style={{ width: 60, height: 60, borderRadius: 16, background: shutdownAction === 'maintenance' ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', fontSize: 28 }}>{shutdownAction === 'maintenance' ? '🚧' : '💳'}</div>
              <h2 style={{ color: C.text, fontSize: 18, fontWeight: 700 }}>{shutdownAction === 'maintenance' ? (systemStatus.maintenance_mode ? 'Disable Maintenance?' : 'Enable Maintenance?') : (systemStatus.payment_enabled ? 'Disable Payments?' : 'Enable Payments?')}</h2>
            </div>
            <input type="password" value={shutdownPassword} onChange={e => setShutdownPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSystemToggle()} placeholder="Admin Password" autoFocus style={{ width: '100%', padding: 14, borderRadius: 12, background: C.bg, border: `1px solid ${C.border}`, color: C.text, marginBottom: 20, boxSizing: 'border-box' }} />
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => { setShowShutdownModal(false); setShutdownPassword(''); }} style={{ flex: 1, padding: 12, background: C.bgGlass, color: C.text, border: 'none', borderRadius: 10, cursor: 'pointer' }}>Cancel</button>
              <button onClick={handleSystemToggle} style={{ flex: 1, padding: 12, background: shutdownAction === 'maintenance' ? (systemStatus.maintenance_mode ? '#10b981' : '#ef4444') : (systemStatus.payment_enabled ? '#f59e0b' : '#10b981'), color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer' }}>Confirm</button>
            </div>
          </div>
        </div>
      )}

      {showAnnForm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1001, padding: 20 }}>
          <div style={{ background: C.bgCard, borderRadius: 20, width: '100%', maxWidth: 400, padding: 24 }}>
            <h2 style={{ color: C.text, fontSize: 18, fontWeight: 700, marginBottom: 20 }}>New Announcement</h2>
            <input value={newAnn.title} onChange={e => setNewAnn({...newAnn, title: e.target.value})} placeholder="Title" style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, marginBottom: 12, boxSizing: 'border-box' }} />
            <textarea value={newAnn.message} onChange={e => setNewAnn({...newAnn, message: e.target.value})} placeholder="Message" style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, marginBottom: 12, minHeight: 100, boxSizing: 'border-box' }} />
            <select value={newAnn.type} onChange={e => setNewAnn({...newAnn, type: e.target.value})} style={{ width: '100%', padding: 12, borderRadius: 10, background: C.bg, border: `1px solid ${C.border}`, color: C.text, marginBottom: 20, boxSizing: 'border-box' }}>
              <option value="info">Info</option>
              <option value="success">Success</option>
              <option value="warning">Warning</option>
            </select>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setShowAnnForm(false)} style={{ flex: 1, padding: 12, background: C.bgGlass, color: C.text, border: 'none', borderRadius: 10, cursor: 'pointer' }}>Cancel</button>
              <button onClick={createAnn} style={{ flex: 1, padding: 12, background: C.grad1, color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer' }}>Post</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
