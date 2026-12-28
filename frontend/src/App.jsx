import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { UserProvider } from './lib/user';
import Splash from './components/Splash';
import PWAInstallPrompt from './components/PWAInstallPrompt';

// New design
import Landing from './pages/Landing';
import Welcome from './pages/Welcome';
import Login from './pages/Login';
import Signup from './pages/Signup';
import Forgot from './pages/Forgot';
import Home from './pages/Home';
import Services from './pages/Services';
import Buy from './pages/Buy';
import Paying from './pages/Paying';
import Receipt from './pages/Receipt';
import Soon from './pages/Soon';
import Fund from './pages/Fund';
import History from './pages/History';
import Profile from './pages/Profile';
import HomeStyle from './pages/HomeStyle';
import Power from './pages/Power';
import CableTV from './pages/Cable';
import BettingPage from './pages/Betting';
import Exam from './pages/Exam';
import Numbers from './pages/Numbers';
import Send from './pages/Send';
import Notifications from './pages/Notifications';
import Chat from './pages/Chat';
import StudyHub from './pages/StudyHub';
import Privacy from './pages/Privacy';
import Maintenance from './pages/Maintenance';
import CBT from './pages/CBT';
import Support from './pages/Support';
import PaymentCallback from './pages/PaymentCallback';
import Kyc from './pages/Kyc';

// Not redesigned yet: old screens stay reachable until each one is replaced.
const L = (name) => lazy(() => import(`./legacy/pages/${name}.jsx`));
const AdminApp = lazy(() => import('./pages/admin/AdminApp'));
const StaffPortal = lazy(() => import('./pages/staff/StaffPortal'));
const StaffVerify = lazy(() => import('./pages/staff/StaffVerify'));
const Statement = lazy(() => import('./pages/Statement'));
const StatementVerify = lazy(() => import('./pages/StatementVerify'));

const Private = ({ children }) => (localStorage.getItem('token') ? children : <Navigate to="/login" replace />);

export default function App() {
  // Splash once per browser session, short enough not to feel like a wait.
  const first = (() => { try { return !sessionStorage.getItem('ot_splash'); } catch { return true; } })();
  const [splash, setSplash] = useState(first ? 'on' : 'off');
  useEffect(() => {
    if (!first) return undefined;
    try { sessionStorage.setItem('ot_splash', '1'); } catch { /* ignore */ }
    const a = setTimeout(() => setSplash('fade'), 1700);
    const b = setTimeout(() => setSplash('off'), 2100);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [first]);

  // Maintenance mode (switched on from admin): everyone except admin sees the maintenance screen.
  const [down, setDown] = useState(false);
  useEffect(() => {
    const check = () => fetch('/api/system/status').then((r) => r.json()).then((d) => setDown(!!d.maintenance_mode)).catch(() => {});
    check();
    const t = setInterval(check, 60000);
    return () => clearInterval(t);
  }, []);
  const isAdminPath = /^\/(admin|support|staff-)/.test(window.location.pathname);
  if (down && !isAdminPath) return <Maintenance />;

  return (
    <UserProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Landing />} />

            <Route path="/welcome" element={<Welcome />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/forgot" element={<Forgot />} />
            <Route path="/auth" element={<Navigate to="/login" replace />} />
            <Route path="/reset-password" element={<Navigate to="/forgot" replace />} />

            {/* App */}
            <Route path="/home" element={<Private><Home /></Private>} />
            <Route path="/dashboard-old" element={<Navigate to="/home" replace />} />
            <Route path="/dashboard" element={<Navigate to="/home" replace />} />
            <Route path="/services" element={<Private><Services /></Private>} />
            <Route path="/airtime" element={<Private><Buy key="airtime" /></Private>} />
            <Route path="/data" element={<Private><Buy key="data" /></Private>} />
            <Route path="/buy" element={<Private><Buy key="buy" /></Private>} />
            <Route path="/paying" element={<Private><Paying /></Private>} />
            <Route path="/send" element={<Private><Send /></Private>} />
            <Route path="/notifications" element={<Private><Notifications /></Private>} />
            <Route path="/chat" element={<Private><Chat /></Private>} />
            <Route path="/help" element={<Private><Support /></Private>} />
            <Route path="/receipt/:ref" element={<Private><Receipt /></Private>} />
            {['esim', 'dollar-card', 'wallets', 'send-abroad'].map((n) => (
              <Route key={n} path={`/${n}`} element={<Private><Soon name={n} /></Private>} />
            ))}
            <Route path="/electricity" element={<Private><Power /></Private>} />
            <Route path="/cable" element={<Private><CableTV /></Private>} />
            <Route path="/kyc" element={<Private><Kyc /></Private>} />
            <Route path="/fund-wallet" element={<Private><Fund /></Private>} />
            <Route path="/history" element={<Private><History /></Private>} />
            <Route path="/profile" element={<Private><Profile /></Private>} />
            <Route path="/home-style" element={<Private><HomeStyle /></Private>} />
            <Route path="/education" element={<Private><Exam /></Private>} />
            <Route path="/exam-pins" element={<Private><Exam /></Private>} />
            {/* Gift cards and international top-up were taken down (Reloadly billed in pounds; sold at a loss). */}
            <Route path="/giftcards" element={<Navigate to="/services" replace />} />
            <Route path="/international" element={<Navigate to="/services" replace />} />
            <Route path="/betting" element={<Private><BettingPage /></Private>} />
            <Route path="/cbt" element={<Private><CBT /></Private>} />
            <Route path="/virtual-numbers" element={<Private><Numbers key="std" /></Private>} />
            <Route path="/payment/callback" element={<Private><PaymentCallback /></Private>} />
            <Route path="/wallet" element={<Navigate to="/dollar-card" replace />} />

            {/* Staff, admin and public tools (kept as they are) */}
            <Route path="/admin/*" element={<AdminApp />} />
            <Route path="/support/*" element={<AdminApp role="support" />} />
            <Route path="/staff-portal" element={<StaffPortal />} />
            <Route path="/staff-verify" element={<StaffVerify />} />
            <Route path="/statement" element={<Private><Statement /></Private>} />
            <Route path="/statement-verify" element={<StatementVerify />} />
            <Route path="/studyhub" element={<Private><StudyHub /></Private>} />
            <Route path="/virtual-numbers-pro" element={<Private><Numbers pro key="pro" /></Private>} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/maintenance" element={<Maintenance />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <PWAInstallPrompt />
      </BrowserRouter>
      {splash !== 'off' && <Splash done={splash === 'fade'} />}
    </UserProvider>
  );
}
