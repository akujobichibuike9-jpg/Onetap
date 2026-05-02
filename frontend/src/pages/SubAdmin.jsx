import { useState, useEffect, useRef } from 'react';
import { C, formatNaira } from '../App';
import { MessageCircle, Send, ArrowLeft, Loader, Search, Users, CreditCard, FileText, Plus, Minus, Clock, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';

export default function SubAdmin() {
  // Auth state
  const [loggedIn, setLoggedIn] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [pwdInput, setPwdInput] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  
  // Data state
  const [tab, setTab] = useState('messages');
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState([]);
  const [txs, setTxs] = useState([]);
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');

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

  // Transaction filter
  const [txFilter, setTxFilter] = useState('all');

  // Action request state
  const [showActionModal, setShowActionModal] = useState(false);
  const [actionType, setActionType] = useState('credit');
  const [actionUserId, setActionUserId] = useState(null);
  const [actionUserName, setActionUserName] = useState('');
  const [actionUserStatus, setActionUserStatus] = useState('active');
  const [actionAmount, setActionAmount] = useState('');
  const [actionReason, setActionReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // My requests
  const [myRequests, setMyRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  // Login
  const login = async () => {
    if (!pwdInput) return setLoginErr('Enter password');
    setLoginLoading(true);
    setLoginErr('');
    try {
      const r = await fetch('/api/subadmin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pwdInput })
      });
      const data = await r.json();
      if (data.success) {
        setAdminKey(data.key);
        setLoggedIn(true);
        // No localStorage - always require password on refresh
      } else {
        setLoginErr(data.error || 'Invalid password');
        if (data.remainingAttempts !== undefined) {
          setLoginErr(`Invalid password. ${data.remainingAttempts} attempts remaining.`);
        }
      }
    } catch (e) {
      setLoginErr('Login failed');
    }
    setLoginLoading(false);
  };

  // No auto-login from localStorage - always require password on refresh

  // Logout
  const logout = () => {
    setLoggedIn(false);
    setAdminKey('');
    setPwdInput('');
  };

  // Fetch data
  const fetchData = async () => {
    if (!adminKey) return;
    setLoading(true);
    const h = { 'x-admin-key': adminKey };
    try {
      const [u, t, l] = await Promise.all([
        fetch(`/api/subadmin/users${search ? `?search=${search}` : ''}`, { headers: h }).then(r => r.json()),
        fetch('/api/subadmin/transactions', { headers: h }).then(r => r.json()),
        fetch('/api/subadmin/logs', { headers: h }).then(r => r.json())
      ]);
      if (u?.users) setUsers(u.users);
      if (t?.transactions) setTxs(t.transactions);
      if (l?.logs) setLogs(l.logs);
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  // Load my action requests
  const loadMyRequests = async () => {
    setLoadingRequests(true);
    try {
      const r = await fetch('/api/subadmin/my-requests', { headers: { 'x-admin-key': adminKey } });
      const data = await r.json();
      if (data.requests) setMyRequests(data.requests);
    } catch (e) { console.error('Load requests error:', e); }
    setLoadingRequests(false);
  };

  // Submit action request
  const submitActionRequest = async () => {
    // Only require amount for credit/debit
    if (['credit', 'debit'].includes(actionType) && (!actionAmount || parseFloat(actionAmount) <= 0)) {
      setActionError('Enter a valid amount');
      return;
    }
    if (!actionReason.trim()) {
      setActionError('Please provide a reason');
      return;
    }
    setActionLoading(true);
    setActionError('');
    setActionSuccess('');
    try {
      const r = await fetch('/api/subadmin/request-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({
          action_type: actionType,
          target_user_id: actionUserId,
          amount: ['credit', 'debit'].includes(actionType) ? parseFloat(actionAmount) : 0,
          reason: actionReason.trim()
        })
      });
      const data = await r.json();
      if (data.success) {
        setActionSuccess('Request submitted! Awaiting admin approval.');
        setActionAmount('');
        setActionReason('');
        loadMyRequests();
        setTimeout(() => {
          setShowActionModal(false);
          setActionSuccess('');
        }, 2000);
      } else {
        setActionError(data.error || 'Failed to submit request');
      }
    } catch (e) {
      setActionError('Failed to submit request');
    }
    setActionLoading(false);
  };

  // Open action modal for a user
  const openActionModal = (user, type) => {
    setActionUserId(user.id);
    setActionUserName(`${user.first_name} ${user.last_name}`);
    setActionUserStatus(user.status || 'active');
    setActionType(type);
    setActionAmount('');
    setActionReason('');
    setActionError('');
    setActionSuccess('');
    setShowActionModal(true);
  };

  // Support functions
  const loadConversations = async () => {
    setLoadingConvos(true);
    try {
      const r = await fetch('/api/subadmin/support/conversations', { headers: { 'x-admin-key': adminKey } });
      const data = await r.json();
      if (data.conversations) setConversations(data.conversations);
    } catch (e) { console.error('Load conversations error:', e); }
    setLoadingConvos(false);
  };

  const loadUnreadSupportCount = async () => {
    try {
      const r = await fetch('/api/subadmin/support/unread', { headers: { 'x-admin-key': adminKey } });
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
      const r = await fetch(`/api/subadmin/support/messages/${userId}`, { headers: { 'x-admin-key': adminKey } });
      const data = await r.json();
      setConvoMessages(data.messages || []);
      setConvoUser(data.user || null);
      loadConversations();
      loadUnreadSupportCount();
    } catch (e) { 
      console.error('Load messages error:', e);
      const user = users.find(u => u.id === userId);
      if (user) {
        setConvoUser({ id: user.id, first_name: user.first_name, last_name: user.last_name, email: user.email, phone: user.phone });
      }
    }
    setLoadingMessages(false);
  };

  const sendReply = async () => {
    if (!replyInput.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const r = await fetch('/api/subadmin/support/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ userId: selectedConvo, message: replyInput.trim() })
      });
      const data = await r.json();
      if (data.success) {
        setConvoMessages(prev => [...prev, data.message]);
        setReplyInput('');
        loadConversations();
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
      }
    } catch (e) { console.error('Send reply error:', e); }
    setSendingReply(false);
  };

  const closeConversation = () => {
    setSelectedConvo(null);
    setConvoMessages([]);
    setConvoUser(null);
    setReplyInput('');
  };

  // Effects
  useEffect(() => { 
    if (loggedIn && adminKey) fetchData();
  }, [loggedIn, adminKey]);

  useEffect(() => { 
    if (loggedIn && adminKey && tab === 'users') { 
      const t = setTimeout(fetchData, 400); 
      return () => clearTimeout(t); 
    } 
  }, [search, tab]);

  useEffect(() => {
    if (loggedIn && adminKey && tab === 'messages') loadConversations();
  }, [tab, loggedIn, adminKey]);

  useEffect(() => {
    if (loggedIn && adminKey && tab === 'requests') loadMyRequests();
  }, [tab, loggedIn, adminKey]);

  useEffect(() => {
    if (loggedIn && adminKey) {
      loadUnreadSupportCount();
      const interval = setInterval(loadUnreadSupportCount, 30000);
      return () => clearInterval(interval);
    }
  }, [loggedIn, adminKey]);

  useEffect(() => {
    if (selectedConvo && convoMessages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [convoMessages]);

  // Filter transactions
  const filteredTxs = txs.filter(tx => txFilter === 'all' || tx.category === txFilter);
  const categories = [...new Set(txs.map(tx => tx.category).filter(Boolean))];

  // Pending requests count
  const pendingCount = myRequests.filter(r => r.status === 'pending').length;

  // LOGIN SCREEN
  if (!loggedIn) {
    return (
      <div style={{ minHeight: '100vh', background: C.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ width: '100%', maxWidth: 380, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 20, padding: 32 }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ width: 60, height: 60, borderRadius: 16, background: 'linear-gradient(135deg, #10B981, #06B6D4)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', fontSize: 24 }}>🎧</div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, marginBottom: 8 }}>Support Panel</h1>
            <p style={{ color: C.textMuted, fontSize: 14 }}>Customer Service Access</p>
          </div>
          {loginErr && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 10, padding: 12, marginBottom: 16, color: '#ef4444', fontSize: 14, textAlign: 'center' }}>{loginErr}</div>}
          <input type="password" value={pwdInput} onChange={e => setPwdInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && login()} placeholder="Support Password" autoFocus style={{ width: '100%', padding: 14, borderRadius: 12, background: C.bg, border: `1px solid ${C.border}`, color: C.text, fontSize: 16, marginBottom: 16, boxSizing: 'border-box' }} />
          <button onClick={login} disabled={loginLoading} style={{ width: '100%', padding: 14, borderRadius: 12, background: 'linear-gradient(135deg, #10B981, #06B6D4)', border: 'none', color: '#fff', fontSize: 16, fontWeight: 600, cursor: loginLoading ? 'wait' : 'pointer', opacity: loginLoading ? 0.7 : 1 }}>
            {loginLoading ? 'Checking...' : 'Login'}
          </button>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: 'messages', name: 'Messages', icon: MessageCircle, count: unreadSupportCount },
    { id: 'users', name: 'Users', icon: Users },
    { id: 'requests', name: 'My Requests', icon: Clock, count: pendingCount },
    { id: 'transactions', name: 'Transactions', icon: CreditCard },
    { id: 'logs', name: 'Logs', icon: FileText }
  ];

  return (
    <div style={{ minHeight: '100vh', background: C.bg }}>
      {/* HEADER */}
      <div style={{ background: '#1F2C34', padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, zIndex: 100 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: 'linear-gradient(135deg, #10B981, #06B6D4)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>🎧</div>
          <div>
            <h1 style={{ fontSize: 16, fontWeight: 600, color: '#E9EDEF', margin: 0 }}>Support Panel</h1>
            <p style={{ fontSize: 11, color: '#8696A0', margin: 0 }}>Customer Service</p>
          </div>
        </div>
        <button onClick={logout} style={{ padding: '8px 16px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 13, fontWeight: 500 }}>Logout</button>
      </div>

      {/* TABS */}
      <div style={{ background: '#111B21', padding: '12px 20px', display: 'flex', gap: 8, overflowX: 'auto', borderBottom: '1px solid #222D34' }}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{ padding: '10px 20px', borderRadius: 20, border: 'none', background: tab === t.id ? '#00A884' : '#2A3942', color: tab === t.id ? '#fff' : '#8696A0', cursor: 'pointer', fontSize: 13, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
            <t.icon size={16} />
            {t.name}
            {t.count > 0 && <span style={{ background: '#fff', color: '#00A884', fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 10 }}>{t.count}</span>}
          </button>
        ))}
      </div>

      {/* CONTENT */}
      <div style={{ padding: 20 }}>
        
        {/* MESSAGES TAB */}
        {tab === 'messages' && (
          <div style={{ height: 'calc(100vh - 180px)', background: '#111B21', borderRadius: 12, overflow: 'hidden' }}>
            {!selectedConvo ? (
              <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '16px 20px', background: '#1F2C34' }}>
                  <h3 style={{ color: '#E9EDEF', fontSize: 18, fontWeight: 600, margin: 0 }}>Chats</h3>
                </div>
                <div style={{ flex: 1, overflowY: 'auto' }}>
                  {loadingConvos ? (
                    <div style={{ padding: 60, textAlign: 'center', color: '#8696A0' }}><Loader size={24} style={{ animation: 'spin 1s linear infinite' }} /></div>
                  ) : conversations.length === 0 ? (
                    <div style={{ padding: '80px 20px', textAlign: 'center' }}>
                      <MessageCircle size={48} style={{ opacity: 0.3, marginBottom: 16, color: '#8696A0' }} />
                      <p style={{ color: '#8696A0', fontSize: 15 }}>No messages yet</p>
                    </div>
                  ) : (
                    conversations.map(convo => (
                      <div key={convo.user_id} onClick={() => openConversation(convo.user_id)} style={{ padding: '12px 16px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 14, borderBottom: '1px solid #222D34' }}>
                        <div style={{ width: 50, height: 50, borderRadius: '50%', background: '#00A884', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 18, fontWeight: 500, flexShrink: 0 }}>{convo.first_name?.[0]}{convo.last_name?.[0]}</div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <p style={{ color: '#E9EDEF', fontSize: 16, margin: 0 }}>{convo.first_name} {convo.last_name}</p>
                            <span style={{ color: convo.unread_count > 0 ? '#00A884' : '#8696A0', fontSize: 12 }}>{convo.last_message_time ? new Date(convo.last_message_time).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <p style={{ color: '#8696A0', fontSize: 14, margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '85%' }}>{convo.last_message?.slice(0, 45)}...</p>
                            {convo.unread_count > 0 && <span style={{ minWidth: 20, height: 20, borderRadius: '50%', background: '#00A884', color: '#111B21', fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px' }}>{convo.unread_count}</span>}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: '#0B141A' }}>
                <div style={{ padding: '10px 16px', background: '#1F2C34', display: 'flex', alignItems: 'center', gap: 12 }}>
                  <button onClick={closeConversation} style={{ background: 'none', border: 'none', color: '#8696A0', cursor: 'pointer', padding: 4 }}><ArrowLeft size={22} /></button>
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: '#00A884', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 14, fontWeight: 500 }}>{convoUser?.first_name?.[0]}{convoUser?.last_name?.[0]}</div>
                  <div style={{ flex: 1 }}>
                    <p style={{ color: '#E9EDEF', fontSize: 16, margin: 0 }}>{convoUser?.first_name} {convoUser?.last_name}</p>
                    <p style={{ color: '#8696A0', fontSize: 12, margin: 0 }}>{convoUser?.email}</p>
                  </div>
                </div>
                <div style={{ flex: 1, overflowY: 'auto', padding: '16px 60px', background: '#0B141A' }}>
                  {loadingMessages ? (
                    <div style={{ textAlign: 'center', padding: 60, color: '#8696A0' }}><Loader size={24} style={{ animation: 'spin 1s linear infinite' }} /></div>
                  ) : convoMessages.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 60 }}><p style={{ color: '#8696A0', fontSize: 14, background: '#1F2C34', padding: '8px 16px', borderRadius: 8, display: 'inline-block' }}>Send a message to start the conversation</p></div>
                  ) : (
                    convoMessages.map((msg, i) => (
                      <div key={msg.id || i} style={{ display: 'flex', justifyContent: msg.sender === 'admin' ? 'flex-end' : 'flex-start', marginBottom: 4 }}>
                        <div style={{ maxWidth: '65%', padding: '8px 12px', borderRadius: msg.sender === 'admin' ? '8px 8px 0 8px' : '8px 8px 8px 0', fontSize: 14, lineHeight: 1.4, background: msg.sender === 'admin' ? '#005C4B' : '#1F2C34', color: '#E9EDEF', position: 'relative' }}>
                          <p style={{ margin: 0, paddingRight: 50 }}>{msg.message}</p>
                          <span style={{ position: 'absolute', right: 8, bottom: 6, fontSize: 11, color: '#8696A0' }}>{new Date(msg.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={messagesEndRef} />
                </div>
                <div style={{ padding: '10px 16px', background: '#1F2C34', display: 'flex', gap: 10, alignItems: 'center' }}>
                  <input value={replyInput} onChange={e => setReplyInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendReply()} placeholder="Type a message" disabled={sendingReply} style={{ flex: 1, padding: '10px 16px', borderRadius: 8, background: '#2A3942', border: 'none', color: '#E9EDEF', fontSize: 15, outline: 'none' }} />
                  <button onClick={sendReply} disabled={!replyInput.trim() || sendingReply} style={{ width: 42, height: 42, borderRadius: '50%', background: replyInput.trim() && !sendingReply ? '#00A884' : '#2A3942', border: 'none', color: replyInput.trim() && !sendingReply ? '#fff' : '#8696A0', cursor: replyInput.trim() && !sendingReply ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {sendingReply ? <Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={18} />}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* USERS TAB - With Action Buttons */}
        {tab === 'users' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ fontSize: 20, fontWeight: 600, color: '#E9EDEF', margin: 0 }}>Users ({users.length})</h2>
              <div style={{ position: 'relative' }}>
                <Search size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#8696A0' }} />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search users..." style={{ padding: '10px 12px 10px 40px', borderRadius: 8, background: '#2A3942', border: 'none', color: '#E9EDEF', fontSize: 14, width: 250, outline: 'none' }} />
              </div>
            </div>

            <div style={{ background: '#1F2C34', borderRadius: 12, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#111B21' }}>
                    <th style={{ padding: 14, textAlign: 'left', color: '#8696A0', fontSize: 12, fontWeight: 600 }}>USER</th>
                    <th style={{ padding: 14, textAlign: 'left', color: '#8696A0', fontSize: 12, fontWeight: 600 }}>BALANCE</th>
                    <th style={{ padding: 14, textAlign: 'left', color: '#8696A0', fontSize: 12, fontWeight: 600 }}>STATUS</th>
                    <th style={{ padding: 14, textAlign: 'left', color: '#8696A0', fontSize: 12, fontWeight: 600 }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u.id} style={{ borderBottom: '1px solid #222D34' }}>
                      <td style={{ padding: 14 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#00A884', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 12, fontWeight: 600 }}>{u.first_name?.[0]}{u.last_name?.[0]}</div>
                          <div>
                            <p style={{ color: '#E9EDEF', fontSize: 14, margin: 0 }}>{u.first_name} {u.last_name}</p>
                            <p style={{ color: '#8696A0', fontSize: 11, margin: 0 }}>{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: 14, color: '#00A884', fontSize: 14, fontWeight: 600 }}>{formatNaira(u.balance || 0)}</td>
                      <td style={{ padding: 14 }}>
                        <span style={{ padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: u.status === 'active' ? 'rgba(0,168,132,0.1)' : 'rgba(239,68,68,0.1)', color: u.status === 'active' ? '#00A884' : '#ef4444' }}>{u.status}</span>
                      </td>
                      <td style={{ padding: 14 }}>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button onClick={() => openActionModal(u, 'credit')} style={{ padding: '6px 12px', borderRadius: 6, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#10B981', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Plus size={14} /> Credit
                          </button>
                          <button onClick={() => openActionModal(u, 'debit')} style={{ padding: '6px 12px', borderRadius: 6, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Minus size={14} /> Debit
                          </button>
                          <button onClick={() => openActionModal(u, u.status === 'active' ? 'suspend' : 'activate')} style={{ padding: '6px 12px', borderRadius: 6, background: u.status === 'active' ? 'rgba(245,158,11,0.15)' : 'rgba(16,185,129,0.15)', border: `1px solid ${u.status === 'active' ? 'rgba(245,158,11,0.3)' : 'rgba(16,185,129,0.3)'}`, color: u.status === 'active' ? '#F59E0B' : '#10B981', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                            {u.status === 'active' ? '⏸ Suspend' : '▶ Activate'}
                          </button>
                          <button onClick={() => openActionModal(u, 'delete')} style={{ padding: '6px 12px', borderRadius: 6, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                            🗑 Delete
                          </button>
                          <button onClick={() => { setTab('messages'); setTimeout(() => openConversation(u.id), 100); }} style={{ padding: '6px 12px', borderRadius: 6, background: '#00A884', border: 'none', color: '#fff', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <MessageCircle size={14} /> Chat
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {users.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: '#8696A0' }}>No users found</div>}
            </div>
          </div>
        )}

        {/* MY REQUESTS TAB */}
        {tab === 'requests' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ fontSize: 20, fontWeight: 600, color: '#E9EDEF', margin: 0 }}>My Action Requests</h2>
              <button onClick={loadMyRequests} disabled={loadingRequests} style={{ padding: '8px 16px', borderRadius: 8, background: '#2A3942', border: 'none', color: '#8696A0', cursor: 'pointer', fontSize: 13 }}>
                {loadingRequests ? 'Loading...' : 'Refresh'}
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12, marginBottom: 24 }}>
              <div style={{ background: 'rgba(245,158,11,0.1)', borderRadius: 12, padding: 16, textAlign: 'center' }}>
                <Clock size={24} color="#F59E0B" style={{ marginBottom: 8 }} />
                <p style={{ fontSize: 24, fontWeight: 700, color: '#F59E0B', margin: 0 }}>{myRequests.filter(r => r.status === 'pending').length}</p>
                <p style={{ fontSize: 12, color: '#8696A0', margin: 0 }}>Pending</p>
              </div>
              <div style={{ background: 'rgba(16,185,129,0.1)', borderRadius: 12, padding: 16, textAlign: 'center' }}>
                <CheckCircle size={24} color="#10B981" style={{ marginBottom: 8 }} />
                <p style={{ fontSize: 24, fontWeight: 700, color: '#10B981', margin: 0 }}>{myRequests.filter(r => r.status === 'approved').length}</p>
                <p style={{ fontSize: 12, color: '#8696A0', margin: 0 }}>Approved</p>
              </div>
              <div style={{ background: 'rgba(239,68,68,0.1)', borderRadius: 12, padding: 16, textAlign: 'center' }}>
                <XCircle size={24} color="#EF4444" style={{ marginBottom: 8 }} />
                <p style={{ fontSize: 24, fontWeight: 700, color: '#EF4444', margin: 0 }}>{myRequests.filter(r => r.status === 'rejected').length}</p>
                <p style={{ fontSize: 12, color: '#8696A0', margin: 0 }}>Rejected</p>
              </div>
            </div>

            <div style={{ background: '#1F2C34', borderRadius: 12, overflow: 'hidden' }}>
              {loadingRequests ? (
                <div style={{ padding: 60, textAlign: 'center', color: '#8696A0' }}><Loader size={24} style={{ animation: 'spin 1s linear infinite' }} /></div>
              ) : myRequests.length === 0 ? (
                <div style={{ padding: 60, textAlign: 'center', color: '#8696A0' }}>
                  <Clock size={48} style={{ opacity: 0.3, marginBottom: 16 }} />
                  <p>No action requests yet</p>
                </div>
              ) : (
                myRequests.map(req => (
                  <div key={req.id} style={{ padding: 16, borderBottom: '1px solid #222D34', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                        <span style={{ padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600, background: req.action_type === 'credit' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)', color: req.action_type === 'credit' ? '#10B981' : '#EF4444', textTransform: 'uppercase' }}>{req.action_type}</span>
                        <span style={{ color: '#E9EDEF', fontWeight: 600 }}>{formatNaira(req.amount)}</span>
                      </div>
                      <p style={{ color: '#8696A0', fontSize: 13, margin: 0 }}>To: {req.user_name || `User #${req.target_user_id}`}</p>
                      <p style={{ color: '#8696A0', fontSize: 12, margin: '4px 0 0' }}>Reason: {req.reason}</p>
                      <p style={{ color: '#666', fontSize: 11, margin: '4px 0 0' }}>{new Date(req.created_at).toLocaleString()}</p>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ 
                        padding: '6px 14px', borderRadius: 20, fontSize: 12, fontWeight: 600,
                        background: req.status === 'pending' ? 'rgba(245,158,11,0.15)' : req.status === 'approved' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                        color: req.status === 'pending' ? '#F59E0B' : req.status === 'approved' ? '#10B981' : '#EF4444'
                      }}>
                        {req.status === 'pending' ? '⏳ Pending' : req.status === 'approved' ? '✓ Approved' : '✗ Rejected'}
                      </span>
                      {req.reviewed_at && <p style={{ color: '#666', fontSize: 11, margin: '8px 0 0' }}>Reviewed: {new Date(req.reviewed_at).toLocaleString()}</p>}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TRANSACTIONS TAB */}
        {tab === 'transactions' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ fontSize: 20, fontWeight: 600, color: '#E9EDEF', margin: 0 }}>Transactions ({filteredTxs.length})</h2>
              <select value={txFilter} onChange={e => setTxFilter(e.target.value)} style={{ padding: '10px 14px', borderRadius: 8, background: '#2A3942', border: 'none', color: '#E9EDEF', fontSize: 14 }}>
                <option value="all">All Categories</option>
                {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </div>
            <div style={{ background: '#1F2C34', borderRadius: 12, overflow: 'hidden' }}>
              {filteredTxs.map(tx => (
                <div key={tx.id} style={{ padding: 14, borderBottom: '1px solid #222D34', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <p style={{ color: '#E9EDEF', fontSize: 14, margin: 0 }}>{tx.description?.slice(0, 50)}</p>
                    <p style={{ color: '#8696A0', fontSize: 12, margin: '4px 0 0' }}>{tx.email || `User #${tx.user_id}`} • {new Date(tx.created_at).toLocaleString()}</p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <p style={{ color: tx.type === 'credit' ? '#00A884' : '#E9EDEF', fontSize: 14, fontWeight: 600, margin: 0 }}>{tx.type === 'credit' ? '+' : '-'}{formatNaira(tx.amount)}</p>
                    <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 10, background: tx.status === 'success' ? 'rgba(0,168,132,0.1)' : 'rgba(239,68,68,0.1)', color: tx.status === 'success' ? '#00A884' : '#ef4444' }}>{tx.status}</span>
                  </div>
                </div>
              ))}
              {filteredTxs.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: '#8696A0' }}>No transactions</div>}
            </div>
          </div>
        )}

        {/* LOGS TAB */}
        {tab === 'logs' && (
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: '#E9EDEF', margin: '0 0 20px' }}>Activity Logs ({logs.length})</h2>
            <div style={{ background: '#1F2C34', borderRadius: 12, overflow: 'hidden' }}>
              {logs.slice(0, 100).map(l => (
                <div key={l.id} style={{ padding: 14, borderBottom: '1px solid #222D34' }}>
                  <p style={{ color: '#E9EDEF', fontSize: 14, margin: 0 }}>{l.action}</p>
                  <p style={{ color: '#8696A0', fontSize: 12, margin: '4px 0 0' }}>{l.email || `User #${l.user_id}`} • {l.device_type} • {l.ip_address} • {new Date(l.created_at).toLocaleString()}</p>
                </div>
              ))}
              {logs.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: '#8696A0' }}>No logs</div>}
            </div>
          </div>
        )}
      </div>

      {/* ACTION REQUEST MODAL */}
      {showActionModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }} onClick={() => setShowActionModal(false)}>
          <div style={{ width: '100%', maxWidth: 420, background: '#1F2C34', borderRadius: 16, overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: 20, borderBottom: '1px solid #222D34', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ color: '#E9EDEF', fontSize: 18, fontWeight: 600, margin: 0 }}>
                {actionType === 'credit' && '➕ Request Credit'}
                {actionType === 'debit' && '➖ Request Debit'}
                {actionType === 'suspend' && '⏸ Request Suspend'}
                {actionType === 'activate' && '▶ Request Activate'}
                {actionType === 'delete' && '🗑 Request Delete'}
              </h3>
              <button onClick={() => setShowActionModal(false)} style={{ background: 'none', border: 'none', color: '#8696A0', cursor: 'pointer', fontSize: 20 }}>×</button>
            </div>
            
            <div style={{ padding: 20 }}>
              <div style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 10, padding: 12, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
                <AlertTriangle size={18} color="#F59E0B" />
                <p style={{ color: '#F59E0B', fontSize: 13, margin: 0 }}>This action requires Admin approval</p>
              </div>

              {actionType === 'delete' && (
                <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 10, padding: 12, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <AlertTriangle size={18} color="#EF4444" />
                  <p style={{ color: '#EF4444', fontSize: 13, margin: 0 }}>⚠️ This will permanently delete the user account!</p>
                </div>
              )}

              <div style={{ background: '#111B21', borderRadius: 10, padding: 14, marginBottom: 20 }}>
                <p style={{ color: '#8696A0', fontSize: 12, margin: '0 0 4px' }}>User</p>
                <p style={{ color: '#E9EDEF', fontSize: 16, fontWeight: 600, margin: 0 }}>{actionUserName}</p>
                <p style={{ color: '#8696A0', fontSize: 12, margin: '4px 0 0' }}>Status: <span style={{ color: actionUserStatus === 'active' ? '#10B981' : '#EF4444' }}>{actionUserStatus}</span></p>
              </div>

              {['credit', 'debit'].includes(actionType) && (
                <div style={{ marginBottom: 16 }}>
                  <label style={{ color: '#8696A0', fontSize: 13, display: 'block', marginBottom: 8 }}>Amount (₦)</label>
                  <input type="number" value={actionAmount} onChange={e => setActionAmount(e.target.value)} placeholder="Enter amount" style={{ width: '100%', padding: 14, borderRadius: 10, background: '#111B21', border: '1px solid #222D34', color: '#E9EDEF', fontSize: 16, boxSizing: 'border-box' }} />
                </div>
              )}

              <div style={{ marginBottom: 20 }}>
                <label style={{ color: '#8696A0', fontSize: 13, display: 'block', marginBottom: 8 }}>Reason (required)</label>
                <textarea value={actionReason} onChange={e => setActionReason(e.target.value)} placeholder={
                  actionType === 'credit' ? 'Why credit this user?' :
                  actionType === 'debit' ? 'Why debit this user?' :
                  actionType === 'suspend' ? 'Why suspend this user?' :
                  actionType === 'activate' ? 'Why activate this user?' :
                  'Why delete this user?'
                } rows={3} style={{ width: '100%', padding: 14, borderRadius: 10, background: '#111B21', border: '1px solid #222D34', color: '#E9EDEF', fontSize: 14, resize: 'none', boxSizing: 'border-box' }} />
              </div>

              {actionError && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 10, padding: 12, marginBottom: 16, color: '#ef4444', fontSize: 14 }}>{actionError}</div>}
              {actionSuccess && <div style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 10, padding: 12, marginBottom: 16, color: '#10B981', fontSize: 14 }}>{actionSuccess}</div>}

              <button onClick={submitActionRequest} disabled={actionLoading} style={{ 
                width: '100%', padding: 14, borderRadius: 10, 
                background: actionType === 'credit' ? 'linear-gradient(135deg, #10B981, #06B6D4)' : 
                           actionType === 'activate' ? 'linear-gradient(135deg, #10B981, #06B6D4)' :
                           actionType === 'delete' ? 'linear-gradient(135deg, #EF4444, #DC2626)' :
                           actionType === 'suspend' ? 'linear-gradient(135deg, #F59E0B, #D97706)' :
                           'linear-gradient(135deg, #EF4444, #DC2626)', 
                border: 'none', color: '#fff', fontSize: 15, fontWeight: 600, 
                cursor: actionLoading ? 'wait' : 'pointer', opacity: actionLoading ? 0.7 : 1 
              }}>
                {actionLoading ? 'Submitting...' : 'Submit Request for Approval'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Loading overlay */}
      {loading && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <Loader size={40} style={{ animation: 'spin 1s linear infinite', color: '#00A884' }} />
        </div>
      )}
    </div>
  );
}
