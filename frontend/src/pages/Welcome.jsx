import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const Welcome = () => {
  const navigate = useNavigate();
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    setIsLoaded(true);
    const handleMouseMove = (e) => {
      setMousePosition({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  const services = [
    { icon: '📱', title: 'Airtime', desc: 'Instant recharge', color: '#8B5CF6' },
    { icon: '📶', title: 'Data', desc: '57 cheap plans', color: '#06B6D4' },
    { icon: '💡', title: 'Electricity', desc: 'Pay bills fast', color: '#F59E0B' },
    { icon: '📺', title: 'Cable TV', desc: 'GOtv • DStv', color: '#EF4444' },
    { icon: '💸', title: 'P2P Transfer', desc: 'Send money free', color: '#10B981' },
    { icon: '🎁', title: 'Gift Cards', desc: '300+ brands', color: '#EC4899' },
    { icon: '🌍', title: 'Intl Topup', desc: '140+ countries', color: '#3B82F6' },
    { icon: '🎰', title: 'Betting', desc: '14 platforms', color: '#F97316' },
    { icon: '📚', title: 'JAMB CBT', desc: '3,749 questions', color: '#8B5CF6' },
    { icon: '🤖', title: 'AI Study Hub', desc: 'Smart learning', color: '#06B6D4' },
    { icon: '🎓', title: 'Edu PINs', desc: 'WAEC • JAMB', color: '#10B981' },
    { icon: '🔍', title: 'KYC', desc: 'NIN • BVN', color: '#6366F1' },
  ];

  const stats = [
    { value: '13+', label: 'Services' },
    { value: '57', label: 'Data Plans' },
    { value: '300+', label: 'Gift Cards' },
    { value: '140+', label: 'Countries' },
  ];

  return (
    <div style={styles.container}>
      {/* Animated Background */}
      <div style={styles.bgGradient} />
      <div style={styles.gridOverlay} />
      
      {/* Floating Orbs */}
      <div style={{
        ...styles.orb,
        ...styles.orb1,
        transform: `translate(${mousePosition.x * 0.02}px, ${mousePosition.y * 0.02}px)`,
      }} />
      <div style={{
        ...styles.orb,
        ...styles.orb2,
        transform: `translate(${mousePosition.x * -0.015}px, ${mousePosition.y * -0.015}px)`,
      }} />
      <div style={{
        ...styles.orb,
        ...styles.orb3,
        transform: `translate(${mousePosition.x * 0.01}px, ${mousePosition.y * -0.01}px)`,
      }} />

      {/* Navigation */}
      <nav style={styles.nav}>
        <div style={styles.logo}>
          <span style={styles.logoIcon}>⚡</span>
          <span style={styles.logoText}>onetap</span>
        </div>
        <div style={styles.navButtons}>
          <button onClick={() => navigate('/auth')} style={styles.loginBtn}>
            Log In
          </button>
          <button onClick={() => navigate('/auth')} style={styles.signupBtn}>
            Get Started
          </button>
        </div>
      </nav>

      {/* Hero Section */}
      <section style={styles.hero}>
        <div style={{
          ...styles.heroContent,
          opacity: isLoaded ? 1 : 0,
          transform: isLoaded ? 'translateY(0)' : 'translateY(30px)',
        }}>
          <div style={styles.badge}>
            <span style={styles.badgeDot} />
            <span>CAC Registered • RC 9247692</span>
          </div>
          
          <h1 style={styles.heroTitle}>
            <span style={styles.gradientText}>Everything</span> You Need.
            <br />
            <span style={styles.gradientText2}>One Tap</span> Away.
          </h1>
          
          <p style={styles.heroSubtitle}>
            Nigeria's most advanced super app. Buy airtime, pay bills, send money, 
            trade gift cards, and access AI-powered learning — all in one place.
          </p>

          <div style={styles.heroCTA}>
            <button onClick={() => navigate('/auth')} style={styles.primaryBtn}>
              <span>Create Free Account</span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 12h14M12 5l7 7-7 7"/>
              </svg>
            </button>
            <button onClick={() => navigate('/auth')} style={styles.secondaryBtn}>
              <span>I Have an Account</span>
            </button>
          </div>

          {/* Stats */}
          <div style={styles.statsRow}>
            {stats.map((stat, i) => (
              <div key={i} style={styles.statItem}>
                <span style={styles.statValue}>{stat.value}</span>
                <span style={styles.statLabel}>{stat.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Hero Image - Brand Ambassador */}
        <div style={{
          ...styles.heroImage,
          opacity: isLoaded ? 1 : 0,
          transform: isLoaded ? 'translateX(0)' : 'translateX(50px)',
        }}>
          <div style={styles.imageGlow} />
          <div style={styles.imageContainer}>
            <img 
              src="/ambassador.png" 
              alt="OneTap Brand Ambassador"
              style={styles.ambassadorImg}
            />
          </div>
        </div>
      </section>

      {/* Services Section */}
      <section style={styles.servicesSection}>
        <div style={styles.sectionHeader}>
          <span style={styles.sectionTag}>SERVICES</span>
          <h2 style={styles.sectionTitle}>
            <span style={styles.gradientText}>13 Services.</span> One Super App.
          </h2>
          <p style={styles.sectionSubtitle}>
            From airtime to AI tutoring, we've got everything covered.
          </p>
        </div>

        <div style={styles.servicesGrid}>
          {services.map((service, i) => (
            <div 
              key={i} 
              style={{
                ...styles.serviceCard,
                animationDelay: `${i * 0.05}s`,
              }}
              className="service-card"
            >
              <div style={{
                ...styles.serviceIcon,
                background: `linear-gradient(135deg, ${service.color}20, ${service.color}10)`,
                border: `1px solid ${service.color}40`,
              }}>
                {service.icon}
              </div>
              <h3 style={styles.serviceTitle}>{service.title}</h3>
              <p style={styles.serviceDesc}>{service.desc}</p>
              <div style={{
                ...styles.serviceGlow,
                background: `radial-gradient(circle at center, ${service.color}15 0%, transparent 70%)`,
              }} />
            </div>
          ))}
        </div>
      </section>

      {/* AI Section */}
      <section style={styles.aiSection}>
        <div style={styles.aiContent}>
          <span style={styles.sectionTag}>AI-POWERED</span>
          <h2 style={styles.aiTitle}>
            Meet <span style={styles.gradientText}>PAY ENGINE</span>
          </h2>
          <p style={styles.aiSubtitle}>
            Your personal AI assistant that understands Nigerian pidgin, 
            executes transactions, and helps you study for JAMB.
          </p>
          
          <div style={styles.aiFeatures}>
            <div style={styles.aiFeature}>
              <span style={styles.aiFeatureIcon}>💬</span>
              <div>
                <h4 style={styles.aiFeatureTitle}>Natural Conversations</h4>
                <p style={styles.aiFeatureDesc}>Just say "Send 5k to 08012345678"</p>
              </div>
            </div>
            <div style={styles.aiFeature}>
              <span style={styles.aiFeatureIcon}>⚡</span>
              <div>
                <h4 style={styles.aiFeatureTitle}>Instant Execution</h4>
                <p style={styles.aiFeatureDesc}>Transactions complete in seconds</p>
              </div>
            </div>
            <div style={styles.aiFeature}>
              <span style={styles.aiFeatureIcon}>🧠</span>
              <div>
                <h4 style={styles.aiFeatureTitle}>Smart Learning</h4>
                <p style={styles.aiFeatureDesc}>AI tutor for CBT practice</p>
              </div>
            </div>
          </div>

          <button onClick={() => navigate('/auth')} style={styles.aiCTA}>
            Try PAY ENGINE Free
          </button>
        </div>

        <div style={styles.aiVisual}>
          <div style={styles.chatWindow}>
            <div style={styles.chatHeader}>
              <div style={styles.chatAvatar}>🤖</div>
              <div>
                <div style={styles.chatName}>PAY ENGINE</div>
                <div style={styles.chatStatus}>● Online</div>
              </div>
            </div>
            <div style={styles.chatMessages}>
              <div style={styles.userMessage}>
                Buy MTN 1GB for my line
              </div>
              <div style={styles.aiMessage}>
                <div style={styles.aiTyping}>
                  No wahala! 🔥 Getting you 1GB MTN data on your line...
                </div>
                <div style={styles.aiSuccess}>
                  ✅ Done! 1GB activated. Balance: ₦4,750
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section style={styles.ctaSection}>
        <div style={styles.ctaGlow} />
        <h2 style={styles.ctaTitle}>
          Ready to Experience the Future?
        </h2>
        <p style={styles.ctaSubtitle}>
          Join 50,000+ Nigerians using OneTap daily
        </p>
        <div style={styles.ctaButtons}>
          <button onClick={() => navigate('/auth')} style={styles.ctaPrimary}>
            Create Free Account
          </button>
          <button onClick={() => navigate('/auth')} style={styles.ctaSecondary}>
            Sign In
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer style={styles.footer}>
        <div style={styles.footerContent}>
          <div style={styles.footerBrand}>
            <div style={styles.logo}>
              <span style={styles.logoIcon}>⚡</span>
              <span style={styles.logoText}>onetap</span>
            </div>
            <p style={styles.footerTagline}>by CHIVERA</p>
          </div>
          <div style={styles.footerLinks}>
            <a href="#" style={styles.footerLink}>Terms</a>
            <a href="#" style={styles.footerLink}>Privacy</a>
            <a href="#" style={styles.footerLink}>Support</a>
          </div>
          <p style={styles.copyright}>
            © 2026 CHIVERA. RC 9247692. All rights reserved.
          </p>
        </div>
      </footer>

      <style>{`
        @keyframes float {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-20px); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes glow {
          0%, 100% { box-shadow: 0 0 20px rgba(139, 92, 246, 0.3); }
          50% { box-shadow: 0 0 40px rgba(139, 92, 246, 0.5); }
        }
        .service-card:hover {
          transform: translateY(-8px) scale(1.02);
          border-color: rgba(139, 92, 246, 0.5) !important;
        }
        .service-card {
          animation: slideUp 0.6s ease forwards;
          opacity: 0;
        }
        * {
          scrollbar-width: thin;
          scrollbar-color: rgba(139, 92, 246, 0.5) transparent;
        }
        *::-webkit-scrollbar {
          width: 6px;
        }
        *::-webkit-scrollbar-track {
          background: transparent;
        }
        *::-webkit-scrollbar-thumb {
          background: rgba(139, 92, 246, 0.5);
          border-radius: 3px;
        }
      `}</style>
    </div>
  );
};

const styles = {
  container: {
    minHeight: '100vh',
    background: '#030014',
    color: '#fff',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    overflow: 'hidden',
    position: 'relative',
  },
  bgGradient: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: `
      radial-gradient(ellipse 80% 50% at 50% -20%, rgba(139, 92, 246, 0.15), transparent),
      radial-gradient(ellipse 60% 40% at 100% 0%, rgba(6, 182, 212, 0.1), transparent),
      radial-gradient(ellipse 50% 30% at 0% 100%, rgba(236, 72, 153, 0.1), transparent)
    `,
    pointerEvents: 'none',
  },
  gridOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage: `
      linear-gradient(rgba(139, 92, 246, 0.03) 1px, transparent 1px),
      linear-gradient(90deg, rgba(139, 92, 246, 0.03) 1px, transparent 1px)
    `,
    backgroundSize: '50px 50px',
    pointerEvents: 'none',
  },
  orb: {
    position: 'fixed',
    borderRadius: '50%',
    filter: 'blur(60px)',
    pointerEvents: 'none',
    transition: 'transform 0.3s ease-out',
  },
  orb1: {
    width: '400px',
    height: '400px',
    background: 'rgba(139, 92, 246, 0.15)',
    top: '10%',
    right: '10%',
  },
  orb2: {
    width: '300px',
    height: '300px',
    background: 'rgba(6, 182, 212, 0.12)',
    bottom: '20%',
    left: '5%',
  },
  orb3: {
    width: '250px',
    height: '250px',
    background: 'rgba(236, 72, 153, 0.1)',
    top: '50%',
    left: '40%',
  },

  // Navigation
  nav: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '20px 5%',
    position: 'relative',
    zIndex: 100,
  },
  logo: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  logoIcon: {
    fontSize: '28px',
    filter: 'drop-shadow(0 0 10px rgba(139, 92, 246, 0.5))',
  },
  logoText: {
    fontSize: '24px',
    fontWeight: '700',
    background: 'linear-gradient(135deg, #fff, rgba(255,255,255,0.7))',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
  },
  navButtons: {
    display: 'flex',
    gap: '12px',
  },
  loginBtn: {
    padding: '10px 24px',
    background: 'transparent',
    border: '1px solid rgba(255,255,255,0.2)',
    borderRadius: '12px',
    color: '#fff',
    fontSize: '14px',
    fontWeight: '500',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
  },
  signupBtn: {
    padding: '10px 24px',
    background: 'linear-gradient(135deg, #8B5CF6, #06B6D4)',
    border: 'none',
    borderRadius: '12px',
    color: '#fff',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
  },

  // Hero
  hero: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '60px 5% 100px',
    gap: '60px',
    position: 'relative',
    zIndex: 10,
    flexWrap: 'wrap',
  },
  heroContent: {
    flex: '1',
    minWidth: '300px',
    maxWidth: '600px',
    transition: 'all 0.8s ease',
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    padding: '8px 16px',
    background: 'rgba(139, 92, 246, 0.1)',
    border: '1px solid rgba(139, 92, 246, 0.3)',
    borderRadius: '50px',
    fontSize: '12px',
    fontWeight: '500',
    color: '#A78BFA',
    marginBottom: '24px',
  },
  badgeDot: {
    width: '6px',
    height: '6px',
    background: '#10B981',
    borderRadius: '50%',
    animation: 'pulse 2s infinite',
  },
  heroTitle: {
    fontSize: 'clamp(36px, 6vw, 64px)',
    fontWeight: '800',
    lineHeight: '1.1',
    marginBottom: '24px',
    color: '#fff',
  },
  gradientText: {
    background: 'linear-gradient(135deg, #8B5CF6, #06B6D4)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
  },
  gradientText2: {
    background: 'linear-gradient(135deg, #06B6D4, #10B981)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
  },
  heroSubtitle: {
    fontSize: '18px',
    color: 'rgba(255,255,255,0.6)',
    lineHeight: '1.7',
    marginBottom: '32px',
  },
  heroCTA: {
    display: 'flex',
    gap: '16px',
    flexWrap: 'wrap',
    marginBottom: '48px',
  },
  primaryBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '16px 32px',
    background: 'linear-gradient(135deg, #8B5CF6, #7C3AED)',
    border: 'none',
    borderRadius: '16px',
    color: '#fff',
    fontSize: '16px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
    boxShadow: '0 4px 20px rgba(139, 92, 246, 0.4)',
  },
  secondaryBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '16px 32px',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '16px',
    color: '#fff',
    fontSize: '16px',
    fontWeight: '500',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
  },
  statsRow: {
    display: 'flex',
    gap: '32px',
    flexWrap: 'wrap',
  },
  statItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  statValue: {
    fontSize: '28px',
    fontWeight: '700',
    background: 'linear-gradient(135deg, #fff, rgba(255,255,255,0.8))',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
  },
  statLabel: {
    fontSize: '13px',
    color: 'rgba(255,255,255,0.5)',
  },

  // Hero Image
  heroImage: {
    flex: '1',
    minWidth: '300px',
    maxWidth: '500px',
    position: 'relative',
    transition: 'all 0.8s ease 0.2s',
  },
  imageGlow: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: '120%',
    height: '120%',
    background: 'radial-gradient(circle, rgba(6, 182, 212, 0.25) 0%, rgba(139, 92, 246, 0.15) 40%, transparent 70%)',
    filter: 'blur(50px)',
  },
  imageContainer: {
    position: 'relative',
    borderRadius: '24px',
    overflow: 'hidden',
  },
  ambassadorImg: {
    width: '100%',
    height: 'auto',
    borderRadius: '24px',
    border: '2px solid rgba(6, 182, 212, 0.4)',
    boxShadow: '0 25px 80px rgba(0, 0, 0, 0.6), 0 0 60px rgba(6, 182, 212, 0.2)',
  },

  // Services
  servicesSection: {
    padding: '100px 5%',
    position: 'relative',
    zIndex: 10,
  },
  sectionHeader: {
    textAlign: 'center',
    marginBottom: '60px',
  },
  sectionTag: {
    display: 'inline-block',
    padding: '6px 14px',
    background: 'rgba(139, 92, 246, 0.1)',
    border: '1px solid rgba(139, 92, 246, 0.3)',
    borderRadius: '50px',
    fontSize: '11px',
    fontWeight: '600',
    letterSpacing: '1px',
    color: '#A78BFA',
    marginBottom: '16px',
  },
  sectionTitle: {
    fontSize: 'clamp(28px, 4vw, 42px)',
    fontWeight: '700',
    marginBottom: '16px',
    color: '#fff',
  },
  sectionSubtitle: {
    fontSize: '16px',
    color: 'rgba(255,255,255,0.5)',
    maxWidth: '500px',
    margin: '0 auto',
  },
  servicesGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: '20px',
    maxWidth: '1200px',
    margin: '0 auto',
  },
  serviceCard: {
    position: 'relative',
    padding: '28px 24px',
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '20px',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
    overflow: 'hidden',
  },
  serviceIcon: {
    width: '50px',
    height: '50px',
    borderRadius: '14px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '24px',
    marginBottom: '16px',
  },
  serviceTitle: {
    fontSize: '16px',
    fontWeight: '600',
    marginBottom: '6px',
    color: '#fff',
  },
  serviceDesc: {
    fontSize: '13px',
    color: 'rgba(255,255,255,0.5)',
  },
  serviceGlow: {
    position: 'absolute',
    bottom: '-50%',
    left: '-50%',
    width: '200%',
    height: '200%',
    pointerEvents: 'none',
    opacity: 0,
    transition: 'opacity 0.3s ease',
  },

  // AI Section
  aiSection: {
    display: 'flex',
    alignItems: 'center',
    gap: '60px',
    padding: '100px 5%',
    position: 'relative',
    zIndex: 10,
    flexWrap: 'wrap',
  },
  aiContent: {
    flex: '1',
    minWidth: '300px',
  },
  aiTitle: {
    fontSize: 'clamp(28px, 4vw, 42px)',
    fontWeight: '700',
    marginBottom: '20px',
    color: '#fff',
  },
  aiSubtitle: {
    fontSize: '16px',
    color: 'rgba(255,255,255,0.6)',
    lineHeight: '1.7',
    marginBottom: '32px',
    maxWidth: '450px',
  },
  aiFeatures: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    marginBottom: '32px',
  },
  aiFeature: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '16px',
  },
  aiFeatureIcon: {
    fontSize: '24px',
    padding: '10px',
    background: 'rgba(139, 92, 246, 0.1)',
    borderRadius: '12px',
  },
  aiFeatureTitle: {
    fontSize: '15px',
    fontWeight: '600',
    marginBottom: '4px',
    color: '#fff',
  },
  aiFeatureDesc: {
    fontSize: '13px',
    color: 'rgba(255,255,255,0.5)',
  },
  aiCTA: {
    padding: '14px 28px',
    background: 'linear-gradient(135deg, #06B6D4, #8B5CF6)',
    border: 'none',
    borderRadius: '14px',
    color: '#fff',
    fontSize: '15px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
    boxShadow: '0 4px 20px rgba(6, 182, 212, 0.3)',
  },
  aiVisual: {
    flex: '1',
    minWidth: '300px',
    maxWidth: '450px',
  },
  chatWindow: {
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '24px',
    overflow: 'hidden',
    boxShadow: '0 20px 60px rgba(0, 0, 0, 0.3)',
  },
  chatHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '20px',
    borderBottom: '1px solid rgba(255,255,255,0.08)',
  },
  chatAvatar: {
    width: '44px',
    height: '44px',
    background: 'linear-gradient(135deg, #8B5CF6, #06B6D4)',
    borderRadius: '14px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '20px',
  },
  chatName: {
    fontWeight: '600',
    fontSize: '15px',
  },
  chatStatus: {
    fontSize: '12px',
    color: '#10B981',
  },
  chatMessages: {
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  userMessage: {
    alignSelf: 'flex-end',
    padding: '14px 18px',
    background: 'linear-gradient(135deg, #8B5CF6, #7C3AED)',
    borderRadius: '18px 18px 4px 18px',
    fontSize: '14px',
    maxWidth: '80%',
  },
  aiMessage: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    maxWidth: '85%',
  },
  aiTyping: {
    padding: '14px 18px',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '18px 18px 18px 4px',
    fontSize: '14px',
    color: 'rgba(255,255,255,0.8)',
  },
  aiSuccess: {
    padding: '14px 18px',
    background: 'rgba(16, 185, 129, 0.15)',
    border: '1px solid rgba(16, 185, 129, 0.3)',
    borderRadius: '18px',
    fontSize: '14px',
    color: '#10B981',
  },

  // CTA Section
  ctaSection: {
    textAlign: 'center',
    padding: '100px 5%',
    position: 'relative',
    zIndex: 10,
  },
  ctaGlow: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: '600px',
    height: '400px',
    background: 'radial-gradient(circle, rgba(139, 92, 246, 0.15) 0%, transparent 60%)',
    filter: 'blur(60px)',
    pointerEvents: 'none',
  },
  ctaTitle: {
    fontSize: 'clamp(28px, 4vw, 42px)',
    fontWeight: '700',
    marginBottom: '16px',
    color: '#fff',
  },
  ctaSubtitle: {
    fontSize: '16px',
    color: 'rgba(255,255,255,0.5)',
    marginBottom: '32px',
  },
  ctaButtons: {
    display: 'flex',
    justifyContent: 'center',
    gap: '16px',
    flexWrap: 'wrap',
  },
  ctaPrimary: {
    padding: '16px 40px',
    background: 'linear-gradient(135deg, #8B5CF6, #06B6D4)',
    border: 'none',
    borderRadius: '16px',
    color: '#fff',
    fontSize: '16px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
    boxShadow: '0 4px 20px rgba(139, 92, 246, 0.4)',
  },
  ctaSecondary: {
    padding: '16px 40px',
    background: 'transparent',
    border: '1px solid rgba(255,255,255,0.2)',
    borderRadius: '16px',
    color: '#fff',
    fontSize: '16px',
    fontWeight: '500',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
  },

  // Footer
  footer: {
    borderTop: '1px solid rgba(255,255,255,0.08)',
    padding: '40px 5%',
    position: 'relative',
    zIndex: 10,
  },
  footerContent: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '24px',
  },
  footerBrand: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  footerTagline: {
    fontSize: '12px',
    color: 'rgba(255,255,255,0.4)',
    marginLeft: '38px',
  },
  footerLinks: {
    display: 'flex',
    gap: '24px',
  },
  footerLink: {
    fontSize: '14px',
    color: 'rgba(255,255,255,0.5)',
    textDecoration: 'none',
    transition: 'color 0.3s ease',
  },
  copyright: {
    fontSize: '12px',
    color: 'rgba(255,255,255,0.3)',
  },
};

export default Welcome;
