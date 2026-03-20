import { useNavigate } from 'react-router-dom';

// Lightweight Welcome - no heavy animations, fast loading
export default function Welcome() {
  const navigate = useNavigate();

  const services = [
    { icon: '📱', title: 'Airtime', color: '#8B5CF6' },
    { icon: '📶', title: 'Data', color: '#06B6D4' },
    { icon: '💡', title: 'Electricity', color: '#F59E0B' },
    { icon: '📺', title: 'Cable TV', color: '#EF4444' },
    { icon: '🎁', title: 'Gift Cards', color: '#EC4899' },
    { icon: '🌍', title: 'Intl Topup', color: '#3B82F6' },
  ];

  return (
    <div style={styles.container}>
      {/* Simple gradient background - no animations */}
      <div style={styles.bgGradient} />
      
      {/* Header */}
      <header style={styles.header}>
        <div style={styles.logo}>
          <span style={styles.logoIcon}>⚡</span>
          <span style={styles.logoText}>onetap</span>
        </div>
        <button onClick={() => navigate('/auth')} style={styles.loginBtn}>
          Log In
        </button>
      </header>

      {/* Hero Section */}
      <main style={styles.main}>
        <div style={styles.badge}>
          <span style={styles.badgeDot} />
          CAC Registered • RC 9247692
        </div>

        <h1 style={styles.title}>
          Do More With<br />
          <span style={styles.gradientText}>OneTap.</span>
        </h1>

        <p style={styles.subtitle}>
          Airtime, data, electricity, cable TV, gift cards, intl top up, JAMB CBT, plus more — everything you need in one app.
        </p>

        {/* CTA Buttons */}
        <div style={styles.ctaGroup}>
          <button onClick={() => navigate('/auth?mode=signup')} style={styles.primaryBtn}>
            Create Free Account
          </button>
          <button onClick={() => navigate('/auth')} style={styles.secondaryBtn}>
            I Have an Account
          </button>
        </div>

        {/* Services Grid */}
        <div style={styles.servicesGrid}>
          {services.map((s, i) => (
            <div key={i} style={styles.serviceItem}>
              <div style={{
                ...styles.serviceIcon,
                background: `${s.color}20`,
                border: `1px solid ${s.color}40`,
              }}>
                {s.icon}
              </div>
              <span style={styles.serviceTitle}>{s.title}</span>
            </div>
          ))}
        </div>

        {/* Trust indicators */}
        <div style={styles.trustRow}>
          <div style={styles.trustItem}>
            <span style={styles.trustValue}>13+</span>
            <span style={styles.trustLabel}>Services</span>
          </div>
          <div style={styles.trustDivider} />
          <div style={styles.trustItem}>
            <span style={styles.trustValue}>24/7</span>
            <span style={styles.trustLabel}>Support</span>
          </div>
          <div style={styles.trustDivider} />
          <div style={styles.trustItem}>
            <span style={styles.trustValue}>Instant</span>
            <span style={styles.trustLabel}>Delivery</span>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer style={styles.footer}>
        <p>© 2026 Chivera Technologies Ltd</p>
        <button onClick={() => navigate('/privacy')} style={styles.footerLink}>
          Privacy Policy
        </button>
      </footer>
    </div>
  );
}

const styles = {
  container: {
    minHeight: '100vh',
    background: '#0a0a0f',
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
    overflow: 'hidden',
  },
  bgGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '60%',
    background: 'radial-gradient(ellipse at top, rgba(139,92,246,0.15) 0%, transparent 60%)',
    pointerEvents: 'none',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    position: 'relative',
    zIndex: 10,
  },
  logo: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  logoIcon: {
    fontSize: 24,
  },
  logoText: {
    fontSize: 20,
    fontWeight: 700,
    color: '#fff',
  },
  loginBtn: {
    padding: '10px 20px',
    background: 'rgba(255,255,255,0.08)',
    border: '1px solid rgba(255,255,255,0.15)',
    borderRadius: 10,
    color: '#fff',
    fontSize: 14,
    fontWeight: 500,
    cursor: 'pointer',
  },
  main: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
    textAlign: 'center',
    position: 'relative',
    zIndex: 10,
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 16px',
    background: 'rgba(16,185,129,0.1)',
    border: '1px solid rgba(16,185,129,0.3)',
    borderRadius: 50,
    fontSize: 12,
    color: '#10B981',
    marginBottom: 24,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: '50%',
    background: '#10B981',
  },
  title: {
    fontSize: 'clamp(32px, 8vw, 48px)',
    fontWeight: 800,
    color: '#fff',
    lineHeight: 1.1,
    marginBottom: 16,
  },
  gradientText: {
    background: 'linear-gradient(135deg, #8B5CF6, #06B6D4)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
  },
  subtitle: {
    fontSize: 16,
    color: 'rgba(255,255,255,0.6)',
    maxWidth: 320,
    lineHeight: 1.5,
    marginBottom: 32,
  },
  ctaGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    width: '100%',
    maxWidth: 320,
    marginBottom: 40,
  },
  primaryBtn: {
    padding: '16px 24px',
    background: 'linear-gradient(135deg, #8B5CF6, #7C3AED)',
    border: 'none',
    borderRadius: 14,
    color: '#fff',
    fontSize: 16,
    fontWeight: 600,
    cursor: 'pointer',
    boxShadow: '0 4px 20px rgba(139,92,246,0.4)',
  },
  secondaryBtn: {
    padding: '16px 24px',
    background: 'transparent',
    border: '1px solid rgba(255,255,255,0.2)',
    borderRadius: 14,
    color: '#fff',
    fontSize: 16,
    fontWeight: 500,
    cursor: 'pointer',
  },
  servicesGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 16,
    width: '100%',
    maxWidth: 340,
    marginBottom: 32,
  },
  serviceItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
  },
  serviceIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 22,
  },
  serviceTitle: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.7)',
    fontWeight: 500,
  },
  trustRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 20,
    padding: '20px 24px',
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.06)',
    borderRadius: 16,
  },
  trustItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
  },
  trustValue: {
    fontSize: 18,
    fontWeight: 700,
    color: '#fff',
  },
  trustLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.5)',
  },
  trustDivider: {
    width: 1,
    height: 30,
    background: 'rgba(255,255,255,0.1)',
  },
  footer: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    fontSize: 12,
    color: 'rgba(255,255,255,0.4)',
    position: 'relative',
    zIndex: 10,
  },
  footerLink: {
    background: 'none',
    border: 'none',
    color: 'rgba(255,255,255,0.4)',
    fontSize: 12,
    cursor: 'pointer',
  },
};
