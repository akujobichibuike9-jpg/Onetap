import { useState, useEffect, useRef } from 'react';
import { C, formatNaira } from '../shared';
import { MessageCircle, Send, ArrowLeft, X, Loader, User, Trash2 } from 'lucide-react';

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
    funding_bonus_percent: 0,
    first_deposit_bonus_enabled: false,
    first_deposit_minimum: 300,
    first_deposit_bonus_amount: 100,
    ip_restriction_enabled: true,
    fingerprint_restriction_enabled: true,
    // Dollar Card Settings
    dollarcard_enabled: true,
    card_requires_kyc: true,
    card_funding_min: 500,
    card_funding_max: 500000,
    card_creation_fee: 0,
    card_funding_fee_percent: 0,
    // SMS Virtual Numbers Settings
    sms_enabled: true,
    sms_markup_percent: 30,
    // SMS Pro (5sim) Settings
    sms_pro_enabled: true,
    sms_pro_markup_percent: 40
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

  // User filtering
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [userSortBy, setUserSortBy] = useState('newest');

  // Log search
  const [logSearch, setLogSearch] = useState('');

  // Action requests (SubAdmin approvals)
  const [actionRequests, setActionRequests] = useState([]);
  const [actionRequestFilter, setActionRequestFilter] = useState('pending');
  const [pendingRequestCount, setPendingRequestCount] = useState(0);

  // Exchange rate state
  const [exchangeRates, setExchangeRates] = useState({
    mode: 'auto',
    rates: { USD: 1, NGN: 1600 },
    source: 'loading',
    lastUpdate: null
  });
  const [manualRate, setManualRate] = useState('');
  const [refreshingRates, setRefreshingRates] = useState(false);

  // Support messages state
  const [conversations, setConversations] = useState([]);
  const [selectedConvo, setSelectedConvo] = useState(null);
  const [convoMessages, setConvoMessages] = useState([]);
  const [convoUser, setConvoUser] = useState(null);
  const [replyInput, setReplyInput] = useState('');
  const [loadingConvos, setLoadingConvos] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [unreadSupportCount, setUnreadSupportCount] = useState(0);
  const messagesEndRef = useRef(null);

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
      'sms-pro': '⚡',
      funding: '💰',
      admin: '👤',
      transfer: '💸'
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
      'sms-pro': '#F59E0B',
      funding: '#10B981',
      admin: '#6B7280',
      transfer: '#F59E0B'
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

  // User filtering and sorting
  const filteredUsers = users
    .filter(u => {
      const matchesSearch = 
        u.email?.toLowerCase().includes(search.toLowerCase()) ||
        u.phone?.toLowerCase().includes(search.toLowerCase()) ||
        u.first_name?.toLowerCase().includes(search.toLowerCase()) ||
        u.last_name?.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = userStatusFilter === 'all' || u.status === userStatusFilter;
      return matchesSearch && matchesStatus;
    })
    .sort((a, b) => {
      switch (userSortBy) {
        case 'oldest': return new Date(a.created_at) - new Date(b.created_at);
        case 'balance_high': return parseFloat(b.balance || 0) - parseFloat(a.balance || 0);
        case 'balance_low': return parseFloat(a.balance || 0) - parseFloat(b.balance || 0);
        case 'name': return (a.first_name || '').localeCompare(b.first_name || '');
        default: return new Date(b.created_at) - new Date(a.created_at); // newest
      }
    });

  // Filter logs by search
  const filteredLogs = logs.filter(l => {
    if (!logSearch) return true;
    const searchLower = logSearch.toLowerCase();
    return (
      l.action?.toLowerCase().includes(searchLower) ||
      l.email?.toLowerCase().includes(searchLower) ||
      l.ip_address?.toLowerCase().includes(searchLower) ||
      l.device_type?.toLowerCase().includes(searchLower)
    );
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
      
      if (sys?.settings) setSystemStatus({ ...systemStatus, ...sys.settings });
      else if (sys?.status) setSystemStatus({ ...systemStatus, ...sys.status });

    } catch (e) { console.error(e); }
    setLoading(false);
  };

  // SUPPORT MESSAGES FUNCTIONS
  const loadConversations = async () => {
    setLoadingConvos(true);
    try {
      const r = await fetch('/api/admin/support/conversations', { headers: { 'x-admin-key': adminKey } });
      const data = await r.json();
      if (data.conversations) setConversations(data.conversations);
    } catch (e) { console.error('Load conversations error:', e); }
    setLoadingConvos(false);
  };

  const loadUnreadSupportCount = async () => {
    try {
      const r = await fetch('/api/admin/support/unread', { headers: { 'x-admin-key': adminKey } });
      const data = await r.json();
      if (data.count !== undefined) setUnreadSupportCount(data.count);
    } catch (e) { console.error('Load unread count error:', e); }
  };

  const openConversation = async (userId) => {
    setLoadingMessages(true);
    setSelectedConvo(userId);
    setConvoMessages([]);
    setConvoUser(null);
    try {
      const r = await fetch(`/api/admin/support/messages/${userId}`, { headers: { 'x-admin-key': adminKey } });
      const data = await r.json();
      setConvoMessages(data.messages || []);
      setConvoUser(data.user || null);
      // Refresh conversations to update unread counts
      loadConversations();
      loadUnreadSupportCount();
    } catch (e) { 
      console.error('Load messages error:', e);
      // If user doesn't have messages yet, try to get user info from users list
      const user = users.find(u => u.id === userId);
      if (user) {
        setConvoUser({
          id: user.id,
          first_name: user.first_name,
          last_name: user.last_name,
          email: user.email,
          phone: user.phone
        });
      }
    }
    setLoadingMessages(false);
  };

  const sendReply = async () => {
    if (!replyInput.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const r = await fetch('/api/admin/support/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ userId: selectedConvo, message: replyInput.trim() })
      });
      const data = await r.json();
      if (data.success) {
        setConvoMessages(prev => [...prev, data.message]);
        setReplyInput('');
        // Refresh conversations list to show new conversation if it's the first message
        loadConversations();
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
      }
    } catch (e) { console.error('Send reply error:', e); }
    setSendingReply(false);
  };

  const clearConversation = async () => {
    if (!selectedConvo) return;
    if (!confirm('Delete all messages in this conversation? This cannot be undone.')) return;
    try {
      const r = await fetch(`/api/admin/support/conversation/${selectedConvo}`, {
        method: 'DELETE',
        headers: { 'x-admin-key': adminKey }
      });
      const data = await r.json();
      if (data.success) {
        setConvoMessages([]);
        loadConversations();
      }
    } catch (e) { console.error('Clear conversation error:', e); }
  };

  const closeConversation = () => {
    setSelectedConvo(null);
    setConvoMessages([]);
    setConvoUser(null);
    setReplyInput('');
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

  // TOGGLE SERVICE (handles both boolean toggles and numeric values)
  const toggleService = async (serviceKey, value) => {
    // If value is provided, use it; otherwise toggle the boolean
    const newValue = value !== undefined ? value : !systemStatus[serviceKey];
    const newStatus = { ...systemStatus, [serviceKey]: newValue };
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

  // ACTION REQUESTS (SubAdmin Approvals)
  const fetchActionRequests = async () => {
    try {
      const r = await fetch(`/api/admin/action-requests?status=${actionRequestFilter}`, { headers: { 'x-admin-key': adminKey } });
      if (r.ok) {
        const data = await r.json();
        setActionRequests(data.requests || []);
        setPendingRequestCount(data.pending_count || 0);
      }
    } catch (e) { console.error('Fetch action requests error:', e); }
  };

  const approveRequest = async (id) => {
    if (!confirm('Approve this request? The action will be executed immediately.')) return;
    try {
      const r = await fetch(`/api/admin/action-requests/${id}/approve`, { method: 'POST', headers: { 'x-admin-key': adminKey } });
      if (r.ok) { alert('Approved & executed!'); fetchActionRequests(); fetchData(); }
      else { const d = await r.json(); alert(d.error || 'Failed'); }
    } catch (e) { alert('Failed'); }
  };

  const rejectRequest = async (id) => {
    if (!confirm('Reject this request?')) return;
    try {
      const r = await fetch(`/api/admin/action-requests/${id}/reject`, { method: 'POST', headers: { 'x-admin-key': adminKey } });
      if (r.ok) { alert('Rejected'); fetchActionRequests(); }
      else { const d = await r.json(); alert(d.error || 'Failed'); }
    } catch (e) { alert('Failed'); }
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

  // Load conversations when messages tab is selected
  useEffect(() => {
    if (loggedIn && adminKey && tab === 'messages') {
      loadConversations();
    }
  }, [tab, loggedIn, adminKey]);

  // Load unread count periodically
  useEffect(() => {
    if (loggedIn && adminKey) {
      loadUnreadSupportCount();
      const interval = setInterval(loadUnreadSupportCount, 30000); // Every 30 seconds
      return () => clearInterval(interval);
    }
  }, [loggedIn, adminKey]);

  // Load action requests when approvals tab selected
  useEffect(() => {
    if (loggedIn && adminKey && tab === 'approvals') fetchActionRequests();
  }, [tab, actionRequestFilter, loggedIn, adminKey]);

  // Load pending count on login and periodically
  useEffect(() => {
    if (loggedIn && adminKey) {
      fetchActionRequests();
      const interval = setInterval(() => {
        fetch(`/api/admin/action-requests?status=pending`, { headers: { 'x-admin-key': adminKey } })
          .then(r => r.json())
          .then(d => setPendingRequestCount(d.pending_count || 0))
          .catch(() => {});
      }, 30000);
      return () => clearInterval(interval);
    }
  }, [loggedIn, adminKey]);

  // Scroll to bottom of messages
  useEffect(() => {
    if (selectedConvo && convoMessages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [convoMessages]);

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
    { id: 'messages', name: `💬 Messages${unreadSupportCount > 0 ? ` (${unreadSupportCount})` : ''}` },
    { id: 'approvals', name: `✅ Approvals${pendingRequestCount > 0 ? ` (${pendingRequestCount})` : ''}` },
    { id: 'logs', name: '📋 Logs' },
    { id: 'marketing', name: '📧 Marketing' },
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
              {/* Header with stats */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text, margin: 0 }}>Users ({users.length})</h2>
                  <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>
                    {users.filter(u => u.status === 'active').length} active • {users.filter(u => u.status === 'blocked').length} blocked • Total: {formatNaira(users.reduce((sum, u) => sum + parseFloat(u.balance || 0), 0))}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <select 
                    value={userStatusFilter || 'all'} 
                    onChange={e => setUserStatusFilter(e.target.value)}
                    style={{ padding: '10px 14px', borderRadius: 10, background: C.bgCard, border: `1px solid ${C.border}`, color: C.text, fontSize: 13 }}
                  >
                    <option value="all">All Status</option>
                    <option value="active">✅ Active</option>
                    <option value="blocked">🚫 Blocked</option>
                  </select>
                  <select 
                    value={userSortBy || 'newest'} 
                    onChange={e => setUserSortBy(e.target.value)}
                    style={{ padding: '10px 14px', borderRadius: 10, background: C.bgCard, border: `1px solid ${C.border}`, color: C.text, fontSize: 13 }}
                  >
                    <option value="newest">🕐 Newest</option>
                    <option value="oldest">🕐 Oldest</option>
                    <option value="balance_high">💰 Highest Balance</option>
                    <option value="balance_low">💰 Lowest Balance</option>
                    <option value="name">🔤 Name A-Z</option>
                  </select>
                  <input 
                    value={search} 
                    onChange={e => setSearch(e.target.value)} 
                    placeholder="🔍 Search users..." 
                    style={{ padding: '10px 14px', borderRadius: 10, background: C.bgCard, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, width: 200 }} 
                  />
                </div>
              </div>

              {/* Users grid - show all */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
                {filteredUsers.length > 0 ? filteredUsers.map(u => (
                  <div key={u.id} style={{ 
                    background: C.bgCard, 
                    border: `1px solid ${u.status === 'blocked' ? 'rgba(239,68,68,0.3)' : C.border}`, 
                    borderRadius: 12, 
                    padding: 16,
                    transition: 'all 0.2s',
                    cursor: 'pointer'
                  }} onClick={() => getUser(u.id)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ 
                          width: 44, 
                          height: 44, 
                          borderRadius: 12, 
                          background: u.status === 'active' ? 'rgba(139,92,246,0.2)' : 'rgba(239,68,68,0.2)', 
                          display: 'flex', 
                          alignItems: 'center', 
                          justifyContent: 'center',
                          fontSize: 18,
                          fontWeight: 700,
                          color: u.status === 'active' ? C.primary : '#ef4444'
                        }}>
                          {u.first_name?.charAt(0)?.toUpperCase()}{u.last_name?.charAt(0)?.toUpperCase()}
                        </div>
                        <div>
                          <p style={{ color: C.text, fontWeight: 600, fontSize: 14, margin: 0 }}>{u.first_name} {u.last_name}</p>
                          <p style={{ color: C.textMuted, fontSize: 11, margin: '2px 0 0' }}>ID: #{u.id}</p>
                        </div>
                      </div>
                      <span style={{ 
                        padding: '4px 10px', 
                        borderRadius: 20, 
                        fontSize: 10, 
                        fontWeight: 600, 
                        background: u.status === 'active' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)', 
                        color: u.status === 'active' ? '#10b981' : '#ef4444' 
                      }}>
                        {u.status === 'active' ? '✓ Active' : '✕ Blocked'}
                      </span>
                    </div>
                    
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
                      <div style={{ background: C.bg, borderRadius: 8, padding: 10 }}>
                        <p style={{ color: C.textMuted, fontSize: 10, margin: '0 0 2px' }}>Balance</p>
                        <p style={{ color: parseFloat(u.balance) > 0 ? C.success : C.textMuted, fontSize: 15, fontWeight: 700, margin: 0 }}>{formatNaira(u.balance)}</p>
                      </div>
                      <div style={{ background: C.bg, borderRadius: 8, padding: 10 }}>
                        <p style={{ color: C.textMuted, fontSize: 10, margin: '0 0 2px' }}>Joined</p>
                        <p style={{ color: C.text, fontSize: 12, fontWeight: 500, margin: 0 }}>{u.created_at ? new Date(u.created_at).toLocaleDateString() : 'N/A'}</p>
                      </div>
                    </div>
                    
                    <div style={{ borderTop: `1px solid ${C.borderLight}`, paddingTop: 10 }}>
                      <p style={{ color: C.textMuted, fontSize: 11, margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>📧</span> {u.email}
                      </p>
                      <p style={{ color: C.textMuted, fontSize: 11, margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>📱</span> {u.phone}
                      </p>
                    </div>
                    
                    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                      <button 
                        onClick={async (e) => { e.stopPropagation(); await getUser(u.id); setCreditAction('credit'); setShowCreditModal(true); }} 
                        style={{ flex: 1, padding: '8px', borderRadius: 8, background: 'rgba(16,185,129,0.1)', border: 'none', color: '#10b981', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                      >
                        💰 Credit
                      </button>
                      <button 
                        onClick={(e) => { e.stopPropagation(); setTab('messages'); setTimeout(() => openConversation(u.id), 100); }} 
                        style={{ flex: 1, padding: '8px', borderRadius: 8, background: 'rgba(6,182,212,0.1)', border: 'none', color: '#06B6D4', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                      >
                        💬 Message
                      </button>
                      <button 
                        onClick={(e) => { e.stopPropagation(); toggleStatus(u.id, u.status === 'active' ? 'blocked' : 'active'); }} 
                        style={{ flex: 1, padding: '8px', borderRadius: 8, background: u.status === 'active' ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)', border: 'none', color: u.status === 'active' ? '#ef4444' : '#10b981', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                      >
                        {u.status === 'active' ? '🚫 Block' : '✅ Unblock'}
                      </button>
                      <button 
                        onClick={(e) => { e.stopPropagation(); getUser(u.id); }} 
                        style={{ flex: 1, padding: '8px', borderRadius: 8, background: C.primary, border: 'none', color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                      >
                        👁️ View
                      </button>
                    </div>
                  </div>
                )) : <p style={{ padding: 30, textAlign: 'center', color: C.textMuted, gridColumn: '1 / -1' }}>No users found</p>}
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
                  <input type="checkbox" checked={selectedTxs.length === filteredTxs.length && filteredTxs.length > 0} onChange={(e) => setSelectedTxs(e.target.checked ? filteredTxs.map(t => t.id) : [])} style={{ width: 18, height: 18, cursor: 'pointer' }} />
                  <span style={{ color: C.textSec, fontSize: 13 }}>Select All</span>
                </div>
              )}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12 }}>
                {filteredTxs.length > 0 ? filteredTxs.map(t => (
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

          {/* MESSAGES - WhatsApp Style */}
          {tab === 'messages' && (
            <div style={{ height: 'calc(100vh - 140px)', background: '#111B21', borderRadius: 12, overflow: 'hidden' }}>
              
              {!selectedConvo ? (
                /* Conversations List View */
                <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                  {/* Header */}
                  <div style={{ padding: '16px 20px', background: '#1F2C34', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ color: '#E9EDEF', fontSize: 20, fontWeight: 600, margin: 0 }}>Chats</h3>
                    {unreadSupportCount > 0 && (
                      <span style={{ background: '#00A884', color: '#fff', fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 12 }}>
                        {unreadSupportCount} new
                      </span>
                    )}
                  </div>
                  
                  {/* Conversation List */}
                  <div style={{ flex: 1, overflowY: 'auto' }}>
                    {loadingConvos ? (
                      <div style={{ padding: 60, textAlign: 'center', color: '#8696A0' }}>
                        <Loader size={24} style={{ animation: 'spin 1s linear infinite' }} />
                      </div>
                    ) : conversations.length === 0 ? (
                      <div style={{ padding: '80px 20px', textAlign: 'center' }}>
                        <MessageCircle size={48} style={{ opacity: 0.3, marginBottom: 16, color: '#8696A0' }} />
                        <p style={{ color: '#8696A0', fontSize: 15 }}>No messages yet</p>
                        <p style={{ color: '#667781', fontSize: 13, marginTop: 4 }}>Messages from users will appear here</p>
                      </div>
                    ) : (
                      conversations.map(convo => (
                        <div 
                          key={convo.user_id} 
                          onClick={() => openConversation(convo.user_id)}
                          style={{ 
                            padding: '12px 16px', 
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 14,
                            borderBottom: '1px solid #222D34',
                            transition: 'background 0.15s'
                          }}
                          onMouseOver={e => e.currentTarget.style.background = '#1F2C34'}
                          onMouseOut={e => e.currentTarget.style.background = 'transparent'}
                        >
                          {/* Avatar */}
                          <div style={{ 
                            width: 50, 
                            height: 50, 
                            borderRadius: '50%', 
                            background: '#00A884',
                            display: 'flex', 
                            alignItems: 'center', 
                            justifyContent: 'center',
                            color: '#fff',
                            fontSize: 18,
                            fontWeight: 500,
                            flexShrink: 0
                          }}>
                            {convo.first_name?.[0]}{convo.last_name?.[0]}
                          </div>
                          
                          {/* Content */}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                              <p style={{ color: '#E9EDEF', fontSize: 16, fontWeight: 400, margin: 0 }}>
                                {convo.first_name} {convo.last_name}
                              </p>
                              <span style={{ color: convo.unread_count > 0 ? '#00A884' : '#8696A0', fontSize: 12 }}>
                                {convo.last_message_time ? new Date(convo.last_message_time).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' }) : ''}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <p style={{ color: '#8696A0', fontSize: 14, margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '85%' }}>
                                {convo.last_message?.slice(0, 45)}{convo.last_message?.length > 45 ? '...' : ''}
                              </p>
                              {convo.unread_count > 0 && (
                                <span style={{ 
                                  minWidth: 20,
                                  height: 20,
                                  borderRadius: '50%', 
                                  background: '#00A884',
                                  color: '#111B21',
                                  fontSize: 11,
                                  fontWeight: 600,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  padding: '0 5px'
                                }}>
                                  {convo.unread_count}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                /* Chat View */
                <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: '#0B141A' }}>
                  {/* Chat Header */}
                  <div style={{ padding: '10px 16px', background: '#1F2C34', display: 'flex', alignItems: 'center', gap: 12 }}>
                    <button 
                      onClick={closeConversation}
                      style={{ background: 'none', border: 'none', color: '#8696A0', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center' }}
                    >
                      <ArrowLeft size={22} />
                    </button>
                    <div style={{ 
                      width: 40, 
                      height: 40, 
                      borderRadius: '50%', 
                      background: '#00A884',
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      color: '#fff',
                      fontSize: 14,
                      fontWeight: 500
                    }}>
                      {convoUser?.first_name?.[0]}{convoUser?.last_name?.[0]}
                    </div>
                    <div style={{ flex: 1 }}>
                      <p style={{ color: '#E9EDEF', fontSize: 16, fontWeight: 400, margin: 0 }}>
                        {convoUser?.first_name} {convoUser?.last_name}
                      </p>
                      <p style={{ color: '#8696A0', fontSize: 12, margin: 0 }}>{convoUser?.email}</p>
                    </div>
                    {convoMessages.length > 0 && (
                      <button
                        onClick={clearConversation}
                        style={{
                          padding: 8,
                          borderRadius: 8,
                          background: 'transparent',
                          border: 'none',
                          color: '#8696A0',
                          cursor: 'pointer'
                        }}
                      >
                        <Trash2 size={18} />
                      </button>
                    )}
                  </div>

                  {/* Messages Area - WhatsApp wallpaper style */}
                  <div style={{ 
                    flex: 1, 
                    overflowY: 'auto', 
                    padding: '16px 60px',
                    background: '#0B141A',
                    backgroundImage: 'url("data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'none\' fill-rule=\'evenodd\'%3E%3Cg fill=\'%23182229\' fill-opacity=\'0.4\'%3E%3Cpath d=\'M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")'
                  }}>
                    {loadingMessages ? (
                      <div style={{ textAlign: 'center', padding: 60, color: '#8696A0' }}>
                        <Loader size={24} style={{ animation: 'spin 1s linear infinite' }} />
                      </div>
                    ) : convoMessages.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: 60 }}>
                        <p style={{ color: '#8696A0', fontSize: 14, background: '#1F2C34', padding: '8px 16px', borderRadius: 8, display: 'inline-block' }}>
                          Send a message to start the conversation
                        </p>
                      </div>
                    ) : (
                      convoMessages.map((msg, i) => (
                        <div key={msg.id || i} style={{ display: 'flex', justifyContent: msg.sender === 'admin' ? 'flex-end' : 'flex-start', marginBottom: 4 }}>
                          <div style={{
                            maxWidth: '65%',
                            padding: '8px 12px',
                            borderRadius: msg.sender === 'admin' ? '8px 8px 0 8px' : '8px 8px 8px 0',
                            fontSize: 14,
                            lineHeight: 1.4,
                            background: msg.sender === 'admin' ? '#005C4B' : '#1F2C34',
                            color: '#E9EDEF',
                            position: 'relative'
                          }}>
                            <p style={{ margin: 0, paddingRight: 50 }}>{msg.message}</p>
                            <span style={{ 
                              position: 'absolute', 
                              right: 8, 
                              bottom: 6, 
                              fontSize: 11, 
                              color: '#8696A0' 
                            }}>
                              {new Date(msg.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Input Area */}
                  <div style={{ padding: '10px 16px', background: '#1F2C34', display: 'flex', gap: 10, alignItems: 'center' }}>
                    <input
                      value={replyInput}
                      onChange={e => setReplyInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendReply()}
                      placeholder="Type a message"
                      disabled={sendingReply}
                      style={{
                        flex: 1,
                        padding: '10px 16px',
                        borderRadius: 8,
                        background: '#2A3942',
                        border: 'none',
                        color: '#E9EDEF',
                        fontSize: 15,
                        outline: 'none'
                      }}
                    />
                    <button
                      onClick={sendReply}
                      disabled={!replyInput.trim() || sendingReply}
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: '50%',
                        background: replyInput.trim() && !sendingReply ? '#00A884' : '#2A3942',
                        border: 'none',
                        color: replyInput.trim() && !sendingReply ? '#fff' : '#8696A0',
                        cursor: replyInput.trim() && !sendingReply ? 'pointer' : 'not-allowed',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      {sendingReply ? <Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={18} />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* LOGS */}
          {tab === 'logs' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text, margin: 0 }}>Activity Logs ({filteredLogs.length})</h2>
                  <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Total: {logs.length} logs</p>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input 
                    value={logSearch} 
                    onChange={e => setLogSearch(e.target.value)} 
                    placeholder="🔍 Search logs..." 
                    style={{ padding: '10px 14px', borderRadius: 10, background: C.bgCard, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, width: 200 }} 
                  />
                  {logs.length > 0 && <button onClick={async () => { if (!confirm('Delete ALL logs?')) return; await fetch('/api/admin/logs', { method: 'DELETE', headers: { 'x-admin-key': adminKey } }); fetchData(); }} style={{ padding: '8px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 12 }}>🗑️ Clear All</button>}
                </div>
              </div>
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12 }}>
                {filteredLogs.length > 0 ? filteredLogs.map(l => (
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
                )) : <p style={{ padding: 30, textAlign: 'center', color: C.textMuted }}>{logSearch ? 'No logs match your search' : 'No logs'}</p>}
              </div>
            </div>
          )}

          {/* MARKETING */}
          {tab === 'marketing' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <div>
                  <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text }}>📧 Marketing & Outreach</h2>
                  <p style={{ color: C.textMuted, fontSize: 13, marginTop: 4 }}>Export all user contacts for promotional campaigns</p>
                </div>
              </div>

              {/* Stats */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 24 }}>
                <div style={{ background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.3)', borderRadius: 16, padding: 24, textAlign: 'center' }}>
                  <p style={{ color: '#8B5CF6', fontSize: 48, fontWeight: 700 }}>{users.length}</p>
                  <p style={{ color: C.textMuted, fontSize: 14 }}>Total Users</p>
                </div>
                <div style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 16, padding: 24, textAlign: 'center' }}>
                  <p style={{ color: '#22C55E', fontSize: 48, fontWeight: 700 }}>{users.filter(u => u.email).length}</p>
                  <p style={{ color: C.textMuted, fontSize: 14 }}>With Email</p>
                </div>
                <div style={{ background: 'rgba(6,182,212,0.1)', border: '1px solid rgba(6,182,212,0.3)', borderRadius: 16, padding: 24, textAlign: 'center' }}>
                  <p style={{ color: '#06B6D4', fontSize: 48, fontWeight: 700 }}>{users.filter(u => u.phone).length}</p>
                  <p style={{ color: C.textMuted, fontSize: 14 }}>With Phone</p>
                </div>
              </div>

              {/* Export Buttons */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 16, padding: 24, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 18, fontWeight: 600, marginBottom: 20 }}>📋 Export All Contacts</h3>
                
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  {/* Copy Emails */}
                  <button 
                    onClick={() => {
                      const emails = users.map(u => u.email).filter(Boolean).join('\n');
                      navigator.clipboard.writeText(emails);
                      alert(`✅ ${users.filter(u => u.email).length} emails copied to clipboard!`);
                    }}
                    style={{ 
                      padding: '20px 32px', 
                      borderRadius: 12, 
                      background: 'linear-gradient(135deg, #22C55E, #16A34A)', 
                      border: 'none', 
                      color: '#fff', 
                      cursor: 'pointer', 
                      fontSize: 18, 
                      fontWeight: 600,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8,
                      minWidth: 200
                    }}
                  >
                    <span style={{ fontSize: 32 }}>📧</span>
                    <span>Copy All Emails</span>
                    <span style={{ fontSize: 12, opacity: 0.8 }}>{users.filter(u => u.email).length} emails</span>
                  </button>

                  {/* Copy Phones */}
                  <button 
                    onClick={() => {
                      const phones = users.map(u => u.phone).filter(Boolean).join('\n');
                      navigator.clipboard.writeText(phones);
                      alert(`✅ ${users.filter(u => u.phone).length} phone numbers copied to clipboard!`);
                    }}
                    style={{ 
                      padding: '20px 32px', 
                      borderRadius: 12, 
                      background: 'linear-gradient(135deg, #06B6D4, #0891B2)', 
                      border: 'none', 
                      color: '#fff', 
                      cursor: 'pointer', 
                      fontSize: 18, 
                      fontWeight: 600,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8,
                      minWidth: 200
                    }}
                  >
                    <span style={{ fontSize: 32 }}>📱</span>
                    <span>Copy All Phones</span>
                    <span style={{ fontSize: 12, opacity: 0.8 }}>{users.filter(u => u.phone).length} numbers</span>
                  </button>

                  {/* Download CSV */}
                  <button 
                    onClick={() => {
                      const csv = [
                        'First Name,Last Name,Email,Phone,Balance,Joined',
                        ...users.map(u => 
                          `"${u.first_name || ''}","${u.last_name || ''}",${u.email || ''},${u.phone || ''},${u.balance || 0},${new Date(u.created_at).toLocaleDateString()}`
                        )
                      ].join('\n');
                      const blob = new Blob([csv], { type: 'text/csv' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `onetap-all-users-${new Date().toISOString().split('T')[0]}.csv`;
                      a.click();
                    }}
                    style={{ 
                      padding: '20px 32px', 
                      borderRadius: 12, 
                      background: 'linear-gradient(135deg, #8B5CF6, #A855F7)', 
                      border: 'none', 
                      color: '#fff', 
                      cursor: 'pointer', 
                      fontSize: 18, 
                      fontWeight: 600,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8,
                      minWidth: 200
                    }}
                  >
                    <span style={{ fontSize: 32 }}>📄</span>
                    <span>Download CSV</span>
                    <span style={{ fontSize: 12, opacity: 0.8 }}>Full contact list</span>
                  </button>
                </div>
              </div>

              {/* Preview Table */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>👥 All Users Preview (First 50)</h3>
                
                <div style={{ maxHeight: 400, overflowY: 'auto', border: `1px solid ${C.border}`, borderRadius: 8 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: C.bgGlass, position: 'sticky', top: 0 }}>
                        <th style={{ padding: 12, textAlign: 'left', color: C.textMuted, fontSize: 12, borderBottom: `1px solid ${C.border}` }}>Name</th>
                        <th style={{ padding: 12, textAlign: 'left', color: C.textMuted, fontSize: 12, borderBottom: `1px solid ${C.border}` }}>Email</th>
                        <th style={{ padding: 12, textAlign: 'left', color: C.textMuted, fontSize: 12, borderBottom: `1px solid ${C.border}` }}>Phone</th>
                        <th style={{ padding: 12, textAlign: 'right', color: C.textMuted, fontSize: 12, borderBottom: `1px solid ${C.border}` }}>Joined</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.slice(0, 50).map(u => (
                        <tr key={u.id} style={{ borderBottom: `1px solid ${C.borderLight}` }}>
                          <td style={{ padding: 12, color: C.text, fontSize: 13 }}>{u.first_name} {u.last_name}</td>
                          <td style={{ padding: 12, color: C.textMuted, fontSize: 12 }}>{u.email}</td>
                          <td style={{ padding: 12, color: C.textMuted, fontSize: 12 }}>{u.phone}</td>
                          <td style={{ padding: 12, color: C.textMuted, fontSize: 11, textAlign: 'right' }}>{new Date(u.created_at).toLocaleDateString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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

          {/* APPROVALS */}
          {tab === 'approvals' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <div>
                  <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text, margin: 0 }}>Support Staff Requests</h2>
                  <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Actions submitted by support staff that need your approval</p>
                </div>
                <button onClick={fetchActionRequests} style={{ padding: '8px 16px', borderRadius: 8, background: C.bgGlass, border: `1px solid ${C.border}`, color: C.text, cursor: 'pointer', fontSize: 13 }}>🔄 Refresh</button>
              </div>

              {/* Filter tabs */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
                {[
                  { value: 'pending', label: '⏳ Pending', color: '#F59E0B' },
                  { value: 'approved', label: '✅ Approved', color: '#10B981' },
                  { value: 'rejected', label: '❌ Rejected', color: '#EF4444' },
                  { value: 'all', label: '📋 All', color: C.primary },
                ].map(f => (
                  <button key={f.value} onClick={() => setActionRequestFilter(f.value)} style={{ padding: '10px 18px', borderRadius: 10, border: 'none', background: actionRequestFilter === f.value ? `${f.color}20` : C.bgGlass, color: actionRequestFilter === f.value ? f.color : C.textSec, cursor: 'pointer', fontSize: 13, fontWeight: actionRequestFilter === f.value ? 600 : 400 }}>
                    {f.label}
                    {f.value === 'pending' && pendingRequestCount > 0 && <span style={{ marginLeft: 6, background: f.color, color: '#fff', fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 10 }}>{pendingRequestCount}</span>}
                  </button>
                ))}
              </div>

              {/* Requests list */}
              {actionRequests.length === 0 ? (
                <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 60, textAlign: 'center', color: C.textMuted }}>
                  {actionRequestFilter === 'pending' ? 'No pending requests' : 'No requests found'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {actionRequests.map(req => (
                    <div key={req.id} style={{ background: C.bgCard, border: `1px solid ${req.status === 'pending' ? 'rgba(245,158,11,0.3)' : C.border}`, borderRadius: 14, padding: 20, position: 'relative' }}>
                      {/* Status badge */}
                      <div style={{ position: 'absolute', top: 16, right: 16 }}>
                        <span style={{ padding: '4px 12px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: req.status === 'pending' ? 'rgba(245,158,11,0.15)' : req.status === 'approved' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)', color: req.status === 'pending' ? '#F59E0B' : req.status === 'approved' ? '#10B981' : '#EF4444' }}>
                          {req.status === 'pending' ? '⏳ PENDING' : req.status === 'approved' ? '✅ APPROVED' : '❌ REJECTED'}
                        </span>
                      </div>

                      {/* Action type badge */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                        <div style={{ width: 44, height: 44, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, background: req.action_type === 'credit' ? 'rgba(16,185,129,0.15)' : req.action_type === 'debit' ? 'rgba(239,68,68,0.15)' : req.action_type === 'delete' ? 'rgba(239,68,68,0.15)' : req.action_type === 'suspend' ? 'rgba(245,158,11,0.15)' : 'rgba(16,185,129,0.15)' }}>
                          {req.action_type === 'credit' ? '💰' : req.action_type === 'debit' ? '💸' : req.action_type === 'delete' ? '🗑️' : req.action_type === 'suspend' ? '⏸️' : '▶️'}
                        </div>
                        <div>
                          <p style={{ color: C.text, fontSize: 16, fontWeight: 700, margin: 0, textTransform: 'uppercase' }}>{req.action_type}</p>
                          {(req.action_type === 'credit' || req.action_type === 'debit') && <p style={{ color: req.action_type === 'credit' ? '#10B981' : '#EF4444', fontSize: 18, fontWeight: 700, margin: '2px 0 0' }}>{formatNaira(req.amount)}</p>}
                        </div>
                      </div>

                      {/* Target user */}
                      <div style={{ background: C.bg, borderRadius: 10, padding: 12, marginBottom: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <p style={{ color: C.textMuted, fontSize: 11, margin: '0 0 2px' }}>Target User</p>
                            <p style={{ color: C.text, fontSize: 14, fontWeight: 600, margin: 0 }}>{req.user_name || `User #${req.target_user_id}`}</p>
                            <p style={{ color: C.textMuted, fontSize: 12, margin: '2px 0 0' }}>{req.user_email}</p>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <p style={{ color: C.textMuted, fontSize: 11, margin: '0 0 2px' }}>Current Balance</p>
                            <p style={{ color: C.success, fontSize: 14, fontWeight: 700, margin: 0 }}>{formatNaira(req.user_balance)}</p>
                            <p style={{ color: req.user_status === 'active' ? '#10B981' : '#EF4444', fontSize: 11, margin: '2px 0 0' }}>{req.user_status}</p>
                          </div>
                        </div>
                      </div>

                      {/* Reason */}
                      <div style={{ marginBottom: 14 }}>
                        <p style={{ color: C.textMuted, fontSize: 11, margin: '0 0 4px' }}>Reason</p>
                        <p style={{ color: C.text, fontSize: 14, margin: 0, background: C.bg, padding: 10, borderRadius: 8 }}>{req.reason}</p>
                      </div>

                      {/* Timestamp */}
                      <p style={{ color: C.textMuted, fontSize: 11, margin: '0 0 12px' }}>
                        Submitted: {new Date(req.created_at).toLocaleString()}
                        {req.reviewed_at && ` • Reviewed: ${new Date(req.reviewed_at).toLocaleString()}`}
                      </p>

                      {/* Action buttons (only for pending) */}
                      {req.status === 'pending' && (
                        <div style={{ display: 'flex', gap: 10 }}>
                          <button onClick={() => approveRequest(req.id)} style={{ flex: 1, padding: 12, borderRadius: 10, background: '#10B981', border: 'none', color: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: 14 }}>✅ Approve & Execute</button>
                          <button onClick={() => rejectRequest(req.id)} style={{ flex: 1, padding: 12, borderRadius: 10, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#EF4444', fontWeight: 600, cursor: 'pointer', fontSize: 14 }}>❌ Reject</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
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
                    { key: 'dollarcard_enabled', label: '💳 Dollar Card' },
                    { key: 'sms_enabled', label: '📱 Virtual Numbers' },
                    { key: 'sms_pro_enabled', label: '⚡ Numbers Pro' },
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

              {/* IP RESTRICTION / SECURITY */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>🛡️ Security Settings</h3>
                
                <div style={{ background: systemStatus.ip_restriction_enabled ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.1)', border: `1px solid ${systemStatus.ip_restriction_enabled ? 'rgba(16,185,129,0.3)' : 'rgba(245,158,11,0.3)'}`, borderRadius: 12, padding: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>🌐 IP Restriction</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>One account per IP address (prevents multi-account fraud)</p>
                    </div>
                    <div onClick={() => toggleService('ip_restriction_enabled')} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.ip_restriction_enabled ? '#10b981' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.ip_restriction_enabled ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  
                  {systemStatus.ip_restriction_enabled ? (
                    <div style={{ background: C.bg, borderRadius: 10, padding: 12, marginTop: 12 }}>
                      <p style={{ color: '#10b981', fontSize: 13, fontWeight: 600, margin: '0 0 4px' }}>✅ Protection ACTIVE</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: 0 }}>Users cannot create multiple accounts from same network</p>
                    </div>
                  ) : (
                    <div style={{ background: C.bg, borderRadius: 10, padding: 12, marginTop: 12 }}>
                      <p style={{ color: '#f59e0b', fontSize: 13, fontWeight: 600, margin: '0 0 4px' }}>⚠️ Protection DISABLED</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: 0 }}>Users can create unlimited accounts (for testing)</p>
                    </div>
                  )}
                </div>

                {/* Device Fingerprint Restriction */}
                <div style={{ background: systemStatus.fingerprint_restriction_enabled ? 'rgba(139,92,246,0.1)' : 'rgba(245,158,11,0.1)', border: `1px solid ${systemStatus.fingerprint_restriction_enabled ? 'rgba(139,92,246,0.3)' : 'rgba(245,158,11,0.3)'}`, borderRadius: 12, padding: 16, marginTop: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>📱 Device Fingerprint</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>One account per device (blocks VPN bypass)</p>
                    </div>
                    <div onClick={() => toggleService('fingerprint_restriction_enabled')} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.fingerprint_restriction_enabled ? '#8B5CF6' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.fingerprint_restriction_enabled ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  
                  {systemStatus.fingerprint_restriction_enabled ? (
                    <div style={{ background: C.bg, borderRadius: 10, padding: 12, marginTop: 12 }}>
                      <p style={{ color: '#8B5CF6', fontSize: 13, fontWeight: 600, margin: '0 0 4px' }}>✅ Fingerprint Check ACTIVE</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: 0 }}>Even with VPN, same device = blocked. Uses browser/screen/GPU fingerprint.</p>
                    </div>
                  ) : (
                    <div style={{ background: C.bg, borderRadius: 10, padding: 12, marginTop: 12 }}>
                      <p style={{ color: '#f59e0b', fontSize: 13, fontWeight: 600, margin: '0 0 4px' }}>⚠️ Fingerprint Check DISABLED</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: 0 }}>VPN users can bypass IP restriction</p>
                    </div>
                  )}
                </div>
                
                <p style={{ color: C.textMuted, fontSize: 11, marginTop: 12, marginBottom: 0 }}>
                  💡 IP + Fingerprint together = maximum protection. Fraudsters can't bypass with VPN alone.
                </p>
              </div>

              {/* DOLLAR CARD SETTINGS */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>💳 Dollar Card Settings</h3>
                
                {/* Master Toggle */}
                <div style={{ background: systemStatus.dollarcard_enabled ? 'rgba(6,182,212,0.1)' : 'rgba(239,68,68,0.1)', border: `1px solid ${systemStatus.dollarcard_enabled ? 'rgba(6,182,212,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>💳 Dollar Card Service</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Enable/disable dollar card creation and funding</p>
                    </div>
                    <div onClick={() => toggleService('dollarcard_enabled')} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.dollarcard_enabled ? '#06B6D4' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.dollarcard_enabled ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  {systemStatus.dollarcard_enabled ? (
                    <p style={{ color: '#06B6D4', fontSize: 12, fontWeight: 600, margin: 0 }}>✅ Dollar Cards ACTIVE - Users can create and fund cards</p>
                  ) : (
                    <p style={{ color: '#ef4444', fontSize: 12, fontWeight: 600, margin: 0 }}>❌ Dollar Cards DISABLED - Feature hidden from users</p>
                  )}
                </div>

                {/* KYC Requirement Toggle */}
                <div style={{ background: systemStatus.card_requires_kyc ? 'rgba(245,158,11,0.1)' : 'rgba(16,185,129,0.1)', border: `1px solid ${systemStatus.card_requires_kyc ? 'rgba(245,158,11,0.3)' : 'rgba(16,185,129,0.3)'}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>🪪 Require KYC</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Users must verify identity before getting a card</p>
                    </div>
                    <div onClick={() => toggleService('card_requires_kyc')} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.card_requires_kyc ? '#f59e0b' : '#10b981', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.card_requires_kyc ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  {systemStatus.card_requires_kyc ? (
                    <p style={{ color: '#f59e0b', fontSize: 12, fontWeight: 600, margin: 0 }}>🔒 KYC Required - Only verified users can create cards</p>
                  ) : (
                    <p style={{ color: '#10b981', fontSize: 12, fontWeight: 600, margin: 0 }}>🔓 KYC Optional - Any user can create a card (testing mode)</p>
                  )}
                </div>

                {/* Funding Limits */}
                <div style={{ background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.3)', borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <p style={{ color: '#8B5CF6', fontWeight: 600, margin: '0 0 12px' }}>💰 Funding Limits</p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', color: C.textMuted, fontSize: 11, marginBottom: 6 }}>Minimum (₦)</label>
                      <input 
                        type="number" 
                        value={systemStatus.card_funding_min || 500} 
                        onChange={e => setSystemStatus({ ...systemStatus, card_funding_min: parseInt(e.target.value) || 500 })}
                        onBlur={() => toggleService('card_funding_min', systemStatus.card_funding_min)}
                        style={{ width: '100%', padding: 12, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, fontWeight: 600, boxSizing: 'border-box' }} 
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', color: C.textMuted, fontSize: 11, marginBottom: 6 }}>Maximum (₦)</label>
                      <input 
                        type="number" 
                        value={systemStatus.card_funding_max || 500000} 
                        onChange={e => setSystemStatus({ ...systemStatus, card_funding_max: parseInt(e.target.value) || 500000 })}
                        onBlur={() => toggleService('card_funding_max', systemStatus.card_funding_max)}
                        style={{ width: '100%', padding: 12, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, fontWeight: 600, boxSizing: 'border-box' }} 
                      />
                    </div>
                  </div>
                  <p style={{ color: C.textMuted, fontSize: 11, marginTop: 10, marginBottom: 0 }}>
                    💡 Users can fund between ₦{(systemStatus.card_funding_min || 500).toLocaleString()} - ₦{(systemStatus.card_funding_max || 500000).toLocaleString()} per transaction
                  </p>
                </div>

                {/* Fees */}
                <div style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 12, padding: 16 }}>
                  <p style={{ color: '#22C55E', fontWeight: 600, margin: '0 0 12px' }}>💵 Card Fees</p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', color: C.textMuted, fontSize: 11, marginBottom: 6 }}>Creation Fee (₦)</label>
                      <input 
                        type="number" 
                        value={systemStatus.card_creation_fee || 0} 
                        onChange={e => setSystemStatus({ ...systemStatus, card_creation_fee: parseInt(e.target.value) || 0 })}
                        onBlur={() => toggleService('card_creation_fee', systemStatus.card_creation_fee)}
                        style={{ width: '100%', padding: 12, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, fontWeight: 600, boxSizing: 'border-box' }} 
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', color: C.textMuted, fontSize: 11, marginBottom: 6 }}>Funding Fee (%)</label>
                      <input 
                        type="number" 
                        step="0.1"
                        value={systemStatus.card_funding_fee_percent || 0} 
                        onChange={e => setSystemStatus({ ...systemStatus, card_funding_fee_percent: parseFloat(e.target.value) || 0 })}
                        onBlur={() => toggleService('card_funding_fee_percent', systemStatus.card_funding_fee_percent)}
                        style={{ width: '100%', padding: 12, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, fontWeight: 600, boxSizing: 'border-box' }} 
                      />
                    </div>
                  </div>
                  <p style={{ color: C.textMuted, fontSize: 11, marginTop: 10, marginBottom: 0 }}>
                    {systemStatus.card_creation_fee > 0 ? `💳 Card creation: ₦${systemStatus.card_creation_fee.toLocaleString()}` : '💳 Card creation: FREE'} • 
                    {systemStatus.card_funding_fee_percent > 0 ? ` 💰 Funding fee: ${systemStatus.card_funding_fee_percent}%` : ' 💰 Funding fee: FREE'}
                  </p>
                </div>
              </div>

              {/* SMS VIRTUAL NUMBERS SETTINGS */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>📱 Virtual Numbers (SMS)</h3>
                
                {/* Master Toggle */}
                <div style={{ background: systemStatus.sms_enabled ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)', border: `1px solid ${systemStatus.sms_enabled !== false ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>📱 Virtual Numbers Service</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Enable/disable SMS verification number purchases</p>
                    </div>
                    <div onClick={() => toggleService('sms_enabled')} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.sms_enabled !== false ? '#10b981' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.sms_enabled !== false ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  {systemStatus.sms_enabled !== false ? (
                    <p style={{ color: '#10b981', fontSize: 12, fontWeight: 600, margin: 0 }}>✅ Virtual Numbers ACTIVE - Users can purchase OTP numbers</p>
                  ) : (
                    <p style={{ color: '#ef4444', fontSize: 12, fontWeight: 600, margin: 0 }}>❌ Virtual Numbers DISABLED - Feature hidden from users</p>
                  )}
                </div>

                {/* Markup Percentage */}
                <div style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 12, padding: 16 }}>
                  <p style={{ color: '#F59E0B', fontWeight: 600, margin: '0 0 12px' }}>💰 Profit Markup</p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: 'block', color: C.textMuted, fontSize: 11, marginBottom: 6 }}>Markup Percentage (%)</label>
                      <input 
                        type="number" 
                        step="1"
                        value={systemStatus.sms_markup_percent || 30} 
                        onChange={e => setSystemStatus({ ...systemStatus, sms_markup_percent: parseInt(e.target.value) || 30 })}
                        onBlur={() => toggleService('sms_markup_percent', systemStatus.sms_markup_percent)}
                        style={{ width: '100%', padding: 12, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, fontWeight: 600, boxSizing: 'border-box' }} 
                      />
                    </div>
                  </div>
                  <p style={{ color: C.textMuted, fontSize: 11, marginTop: 10, marginBottom: 0 }}>
                    💡 Example: If SMSPool charges $1, you charge ${((1 * (1 + (systemStatus.sms_markup_percent || 30) / 100))).toFixed(2)} ({systemStatus.sms_markup_percent || 30}% profit)
                  </p>
                </div>
              </div>

              {/* SMS PRO (5sim) SETTINGS */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>⚡ Virtual Numbers Pro (5sim)</h3>
                
                {/* Master Toggle */}
                <div style={{ background: systemStatus.sms_pro_enabled !== false ? 'rgba(245,158,11,0.1)' : 'rgba(239,68,68,0.1)', border: `1px solid ${systemStatus.sms_pro_enabled !== false ? 'rgba(245,158,11,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>⚡ Numbers Pro Service</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Premium SMS verification via 5sim.net (~90%+ success rate)</p>
                    </div>
                    <div onClick={() => toggleService('sms_pro_enabled')} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.sms_pro_enabled !== false ? '#F59E0B' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.sms_pro_enabled !== false ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  {systemStatus.sms_pro_enabled !== false ? (
                    <p style={{ color: '#F59E0B', fontSize: 12, fontWeight: 600, margin: 0 }}>✅ Numbers Pro ACTIVE - Premium numbers available</p>
                  ) : (
                    <p style={{ color: '#ef4444', fontSize: 12, fontWeight: 600, margin: 0 }}>❌ Numbers Pro DISABLED - Feature hidden from users</p>
                  )}
                </div>

                {/* Pro Markup */}
                <div style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <p style={{ color: '#F59E0B', fontWeight: 600, margin: '0 0 12px' }}>💰 Pro Profit Markup</p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: 'block', color: C.textMuted, fontSize: 11, marginBottom: 6 }}>Markup Percentage (%)</label>
                      <input 
                        type="number" 
                        step="1"
                        value={systemStatus.sms_pro_markup_percent || 40} 
                        onChange={e => setSystemStatus({ ...systemStatus, sms_pro_markup_percent: parseInt(e.target.value) || 40 })}
                        onBlur={() => toggleService('sms_pro_markup_percent', systemStatus.sms_pro_markup_percent)}
                        style={{ width: '100%', padding: 12, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, fontWeight: 600, boxSizing: 'border-box' }} 
                      />
                    </div>
                  </div>
                  <p style={{ color: C.textMuted, fontSize: 11, marginTop: 10, marginBottom: 0 }}>
                    💡 Formula: 5sim USD price × (1 + {systemStatus.sms_pro_markup_percent || 40}%) × ₦{systemStatus.exchange_rate_ngn_usd || 1600}/USD. Example: $0.09 × 1.{systemStatus.sms_pro_markup_percent || 40} × ₦{systemStatus.exchange_rate_ngn_usd || 1600} = ₦{Math.ceil(0.09 * (1 + (systemStatus.sms_pro_markup_percent || 40) / 100) * (systemStatus.exchange_rate_ngn_usd || 1600))}
                  </p>
                </div>
              </div>

              {/* BONUS SETTINGS */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 20 }}>
                <h3 style={{ color: C.text, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>🎁 Bonus Settings</h3>
                
                {/* Welcome Bonus */}
                <div style={{ background: systemStatus.welcome_bonus_enabled ? 'rgba(16,185,129,0.1)' : 'rgba(107,114,128,0.1)', border: `1px solid ${systemStatus.welcome_bonus_enabled ? 'rgba(16,185,129,0.3)' : 'rgba(107,114,128,0.3)'}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>🎉 Welcome Bonus</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Give new users a bonus when they sign up</p>
                    </div>
                    <div onClick={() => toggleService('welcome_bonus_enabled')} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.welcome_bonus_enabled ? '#10b981' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.welcome_bonus_enabled ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  
                  {systemStatus.welcome_bonus_enabled && (
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <label style={{ color: C.textMuted, fontSize: 12 }}>Amount:</label>
                      <input 
                        type="number" 
                        value={systemStatus.welcome_bonus_amount || 0}
                        onChange={e => {
                          const newStatus = { ...systemStatus, welcome_bonus_amount: parseFloat(e.target.value) || 0 };
                          setSystemStatus(newStatus);
                        }}
                        placeholder="₦100"
                        style={{ flex: 1, padding: 10, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14 }}
                      />
                      <button 
                        onClick={async () => {
                          try {
                            const r = await fetch('/api/admin/settings/system', { 
                              method: 'PUT', 
                              headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey }, 
                              body: JSON.stringify({ settings: systemStatus }) 
                            });
                            if (r.ok) alert('✅ Welcome bonus saved!');
                            else alert('Failed to save');
                          } catch(e) { alert('Failed'); }
                        }}
                        style={{ padding: '10px 16px', borderRadius: 8, background: '#10b981', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Save
                      </button>
                    </div>
                  )}
                  
                  {systemStatus.welcome_bonus_enabled && systemStatus.welcome_bonus_amount > 0 && (
                    <p style={{ color: '#10b981', fontSize: 12, marginTop: 10, marginBottom: 0 }}>
                      ✅ New users will receive ₦{systemStatus.welcome_bonus_amount?.toLocaleString()} on signup
                    </p>
                  )}
                </div>

                {/* Funding Bonus */}
                <div style={{ background: systemStatus.funding_bonus_enabled ? 'rgba(139,92,246,0.1)' : 'rgba(107,114,128,0.1)', border: `1px solid ${systemStatus.funding_bonus_enabled ? 'rgba(139,92,246,0.3)' : 'rgba(107,114,128,0.3)'}`, borderRadius: 12, padding: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>💎 Funding Bonus</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Give users extra % when they fund their wallet</p>
                    </div>
                    <div onClick={() => toggleService('funding_bonus_enabled')} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.funding_bonus_enabled ? '#8B5CF6' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.funding_bonus_enabled ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  
                  {systemStatus.funding_bonus_enabled && (
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <label style={{ color: C.textMuted, fontSize: 12 }}>Percent:</label>
                      <input 
                        type="number" 
                        value={systemStatus.funding_bonus_percent || 0}
                        onChange={e => {
                          const newStatus = { ...systemStatus, funding_bonus_percent: parseFloat(e.target.value) || 0 };
                          setSystemStatus(newStatus);
                        }}
                        placeholder="5"
                        style={{ flex: 1, padding: 10, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14 }}
                      />
                      <span style={{ color: C.textMuted }}>%</span>
                      <button 
                        onClick={async () => {
                          try {
                            const r = await fetch('/api/admin/settings/system', { 
                              method: 'PUT', 
                              headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey }, 
                              body: JSON.stringify({ settings: systemStatus }) 
                            });
                            if (r.ok) alert('✅ Funding bonus saved!');
                            else alert('Failed to save');
                          } catch(e) { alert('Failed'); }
                        }}
                        style={{ padding: '10px 16px', borderRadius: 8, background: '#8B5CF6', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Save
                      </button>
                    </div>
                  )}
                  
                  {systemStatus.funding_bonus_enabled && systemStatus.funding_bonus_percent > 0 && (
                    <p style={{ color: '#8B5CF6', fontSize: 12, marginTop: 10, marginBottom: 0 }}>
                      ✅ Users get +{systemStatus.funding_bonus_percent}% extra (e.g., fund ₦10,000 → get ₦{(10000 * (1 + systemStatus.funding_bonus_percent/100)).toLocaleString()})
                    </p>
                  )}
                </div>

                {/* First Deposit Bonus - Anti-Fraud */}
                <div style={{ background: systemStatus.first_deposit_bonus_enabled ? 'rgba(34,197,94,0.1)' : 'rgba(107,114,128,0.1)', border: `1px solid ${systemStatus.first_deposit_bonus_enabled ? 'rgba(34,197,94,0.3)' : 'rgba(107,114,128,0.3)'}`, borderRadius: 12, padding: 16, marginTop: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <p style={{ color: C.text, fontWeight: 600, margin: 0 }}>🔐 First Deposit Bonus</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: '4px 0 0' }}>Bonus unlocks only after first deposit (anti-fraud)</p>
                    </div>
                    <div onClick={() => toggleService('first_deposit_bonus_enabled')} style={{ width: 50, height: 28, borderRadius: 14, background: systemStatus.first_deposit_bonus_enabled ? '#22C55E' : '#6b7280', padding: 3, cursor: 'pointer' }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', transform: systemStatus.first_deposit_bonus_enabled ? 'translateX(22px)' : 'translateX(0)', transition: 'all 0.2s' }} />
                    </div>
                  </div>
                  
                  {systemStatus.first_deposit_bonus_enabled && (
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: 120 }}>
                        <label style={{ color: C.textMuted, fontSize: 11 }}>Minimum Deposit:</label>
                        <input 
                          type="number" 
                          value={systemStatus.first_deposit_minimum || 300}
                          onChange={e => {
                            const newStatus = { ...systemStatus, first_deposit_minimum: parseFloat(e.target.value) || 0 };
                            setSystemStatus(newStatus);
                          }}
                          placeholder="₦300"
                          style={{ width: '100%', padding: 10, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, marginTop: 4 }}
                        />
                      </div>
                      <div style={{ flex: 1, minWidth: 120 }}>
                        <label style={{ color: C.textMuted, fontSize: 11 }}>Bonus Amount:</label>
                        <input 
                          type="number" 
                          value={systemStatus.first_deposit_bonus_amount || 100}
                          onChange={e => {
                            const newStatus = { ...systemStatus, first_deposit_bonus_amount: parseFloat(e.target.value) || 0 };
                            setSystemStatus(newStatus);
                          }}
                          placeholder="₦100"
                          style={{ width: '100%', padding: 10, borderRadius: 8, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, marginTop: 4 }}
                        />
                      </div>
                      <button 
                        onClick={async () => {
                          try {
                            const r = await fetch('/api/admin/settings/system', { 
                              method: 'PUT', 
                              headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey }, 
                              body: JSON.stringify({ settings: systemStatus }) 
                            });
                            if (r.ok) alert('✅ First deposit bonus saved!');
                            else alert('Failed to save');
                          } catch(e) { alert('Failed'); }
                        }}
                        style={{ padding: '10px 16px', borderRadius: 8, background: '#22C55E', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', marginTop: 18 }}
                      >
                        Save
                      </button>
                    </div>
                  )}
                  
                  {systemStatus.first_deposit_bonus_enabled && (
                    <div style={{ background: C.bg, borderRadius: 10, padding: 12, marginTop: 12 }}>
                      <p style={{ color: '#22C55E', fontSize: 13, fontWeight: 600, margin: '0 0 4px' }}>🛡️ Anti-Fraud Protection ACTIVE</p>
                      <p style={{ color: C.textMuted, fontSize: 12, margin: 0 }}>
                        User deposits ₦{systemStatus.first_deposit_minimum || 300}+ → Gets ₦{systemStatus.first_deposit_bonus_amount || 100} bonus (one-time only)
                      </p>
                      <p style={{ color: C.textMuted, fontSize: 11, marginTop: 6, marginBottom: 0 }}>
                        ✓ Fraudsters must spend money first to get bonus<br/>
                        ✓ Each user can only receive this bonus once
                      </p>
                    </div>
                  )}
                </div>
              </div>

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
