// App.jsx - Optimized with lazy loading and performance improvements
import { useState, useEffect, createContext, useContext, Suspense, lazy, useCallback, useMemo } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import api from './api';

// PERFORMANCE: Lazy load all pages
const Auth = lazy(() => import('./pages/Auth'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Airtime = lazy(() => import('./pages/Airtime'));
const Data = lazy(() => import('./pages/Data'));
const Electricity = lazy(() => import('./pages/Electricity'));
const Cable = lazy(() => import('./pages/Cable'));
const Transactions = lazy(() => import('./pages/Transactions'));
const Profile = lazy(() => import('./pages/Profile'));
const Settings = lazy(() => import('./pages/Settings'));
const Wallet = lazy(() => import('./pages/Wallet'));
const GiftCards = lazy(() => import('./pages/GiftCards'));
const CBT = lazy(() => import('./pages/CBT'));
const Betting = lazy(() => import('./pages/Betting'));
const International = lazy(() => import('./pages/International'));
const Admin = lazy(() => import('./pages/Admin'));
const SubAdmin = lazy(() => import('./pages/SubAdmin'));

// Theme colors
export const C = {
  bg: '#0a0a0f',
  bgCard: 'rgba(255,255,255,0.03)',
  bgHover: 'rgba(255,255,255,0.06)',
  text: '#ffffff',
  textMuted: 'rgba(255,255,255,0.5)',
  textLight: 'rgba(255,255,255,0.7)',
  border: 'rgba(255,255,255,0.08)',
  borderLight: 'rgba(255,255,255,0.04)',
  grad1: '#8B5CF6',
  grad2: '#A855F7',
  grad3: '#06B6D4',
  success: '#22C55E',
  error: '#EF4444',
  warning: '#F59E0B',
};

// User context
const UserContext = createContext(null);

export const useUser = () => {
  const context = useContext(UserContext);
  if (!context) throw new Error('useUser must be used within UserProvider');
  return context;
};

// Skeleton loaders
const DashboardSkeleton = () => (
  <div style={{ padding: 20, background: C.bg, minHeight: '100vh' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 24 }}>
      <div>
        <div style={{ width: 150, height: 24, background: C.bgCard, borderRadius: 8, marginBottom: 8, animation: 'pulse 1.5s infinite' }} />
        <div style={{ width: 100, height: 14, background: C.bgCard, borderRadius: 6, animation: 'pulse 1.5s infinite' }} />
      </div>
      <div style={{ width: 40, height: 40, background: C.bgCard, borderRadius: 20, animation: 'pulse 1.5s infinite' }} />
    </div>
    <div style={{ background: 'linear-gradient(135deg, rgba(139,92,246,0.2), rgba(168,85,247,0.2))', borderRadius: 20, padding: 24, marginBottom: 24 }}>
      <div style={{ width: 80, height: 14, background: 'rgba(255,255,255,0.1)', borderRadius: 6, marginBottom: 12, animation: 'pulse 1.5s infinite' }} />
      <div style={{ width: 150, height: 36, background: 'rgba(255,255,255,0.1)', borderRadius: 8, animation: 'pulse 1.5s infinite' }} />
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
      {[...Array(4)].map((_, i) => (
        <div key={i} style={{ background: C.bgCard, borderRadius: 12, padding: 16, textAlign: 'center' }}>
          <div style={{ width: 40, height: 40, background: 'rgba(255,255,255,0.05)', borderRadius: 10, margin: '0 auto 8px', animation: 'pulse 1.5s infinite' }} />
          <div style={{ width: 50, height: 12, background: 'rgba(255,255,255,0.05)', borderRadius: 4, margin: '0 auto', animation: 'pulse 1.5s infinite' }} />
        </div>
      ))}
    </div>
    <style>{`
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.5; }
      }
    `}</style>
  </div>
);

const AuthSkeleton = () => (
  <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 20, background: C.bg }}>
    <div style={{ width: 80, height: 80, background: 'linear-gradient(135deg, #8B5CF6, #06B6D4)', borderRadius: 20, marginBottom: 24, animation: 'pulse 1.5s infinite' }} />
    <div style={{ width: 150, height: 32, background: C.bgCard, borderRadius: 8, marginBottom: 8, animation: 'pulse 1.5s infinite' }} />
    <div style={{ width: 200, height: 16, background: C.bgCard, borderRadius: 6, animation: 'pulse 1.5s infinite' }} />
    <style>{`
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.5; }
      }
    `}</style>
  </div>
);

const ServiceSkeleton = () => (
  <div style={{ padding: 20, background: C.bg, minHeight: '100vh' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
      <div style={{ width: 40, height: 40, background: C.bgCard, borderRadius: 10, animation: 'pulse 1.5s infinite' }} />
      <div style={{ width: 150, height: 24, background: C.bgCard, borderRadius: 8, animation: 'pulse 1.5s infinite' }} />
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {[...Array(4)].map((_, i) => (
        <div key={i}>
          <div style={{ width: 100, height: 14, background: C.bgCard, borderRadius: 6, marginBottom: 8, animation: 'pulse 1.5s infinite' }} />
          <div style={{ height: 50, background: C.bgCard, borderRadius: 12, animation: 'pulse 1.5s infinite' }} />
        </div>
      ))}
    </div>
    <style>{`
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.5; }
      }
    `}</style>
  </div>
);

// OneTap Logo component (memoized)
export const OneTapLogo = ({ size = 50 }) => (
  <div style={{
    width: size,
    height: size,
    background: `linear-gradient(135deg, ${C.grad1}, ${C.grad2}, ${C.grad3})`,
    borderRadius: size * 0.25,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 4px 20px rgba(139, 92, 246, 0.3)',
  }}>
    <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none">
      <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" fill="white"/>
    </svg>
  </div>
);

// Protected route wrapper
const ProtectedRoute = ({ children }) => {
  const { user, loading } = useUser();
  const location = useLocation();
  
  if (loading) return <DashboardSkeleton />;
  if (!user) return <Navigate to="/auth" state={{ from: location }} replace />;
  
  return children;
};

// User Provider
const UserProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState({ balance: 0 });

  // Memoized fetch functions
  const fetchUser = useCallback(async () => {
    try {
      const data = await api.getUser();
      setUser(data.user || data);
      return data.user || data;
    } catch (e) {
      console.error('Fetch user error:', e);
      return null;
    }
  }, []);

  const fetchWallet = useCallback(async () => {
    try {
      const data = await api.getWallet();
      setWallet(data);
      return data;
    } catch (e) {
      console.error('Fetch wallet error:', e);
      return null;
    }
  }, []);

  const refreshUser = useCallback(async () => {
    api.invalidate(['/user', '/wallet']);
    await Promise.all([fetchUser(), fetchWallet()]);
  }, [fetchUser, fetchWallet]);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    api.clearAllCache();
    setUser(null);
    setWallet({ balance: 0 });
  }, []);

  // Initial load
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      Promise.all([fetchUser(), fetchWallet()])
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [fetchUser, fetchWallet]);

  // Memoized context value
  const contextValue = useMemo(() => ({
    user,
    setUser,
    wallet,
    setWallet,
    loading,
    fetchUser,
    fetchWallet,
    refreshUser,
    logout,
  }), [user, wallet, loading, fetchUser, fetchWallet, refreshUser, logout]);

  return (
    <UserContext.Provider value={contextValue}>
      {children}
    </UserContext.Provider>
  );
};

// Main App
function App() {
  return (
    <BrowserRouter>
      <UserProvider>
        <div style={{ 
          minHeight: '100vh', 
          background: C.bg,
          color: C.text,
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        }}>
          <Routes>
            {/* Auth - No protection needed */}
            <Route path="/auth" element={
              <Suspense fallback={<AuthSkeleton />}>
                <Auth />
              </Suspense>
            } />
            
            {/* Protected routes */}
            <Route path="/" element={
              <ProtectedRoute>
                <Suspense fallback={<DashboardSkeleton />}>
                  <Dashboard />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/dashboard" element={
              <ProtectedRoute>
                <Suspense fallback={<DashboardSkeleton />}>
                  <Dashboard />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/airtime" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <Airtime />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/data" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <Data />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/electricity" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <Electricity />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/cable" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <Cable />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/transactions" element={
              <ProtectedRoute>
                <Suspense fallback={<DashboardSkeleton />}>
                  <Transactions />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/profile" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <Profile />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/settings" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <Settings />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/wallet" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <Wallet />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/giftcards" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <GiftCards />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/cbt" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <CBT />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/betting" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <Betting />
                </Suspense>
              </ProtectedRoute>
            } />
            
            <Route path="/international" element={
              <ProtectedRoute>
                <Suspense fallback={<ServiceSkeleton />}>
                  <International />
                </Suspense>
              </ProtectedRoute>
            } />
            
            {/* Admin panels - no auth wrapper, they handle their own auth */}
            <Route path="/admin" element={
              <Suspense fallback={<ServiceSkeleton />}>
                <Admin />
              </Suspense>
            } />
            
            <Route path="/support" element={
              <Suspense fallback={<ServiceSkeleton />}>
                <SubAdmin />
              </Suspense>
            } />
            
            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </UserProvider>
    </BrowserRouter>
  );
}

export default App;
