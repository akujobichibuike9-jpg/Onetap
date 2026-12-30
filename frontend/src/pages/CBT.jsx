import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Clock, BookOpen, Brain, MessageCircle, Send, ChevronLeft, ChevronRight, AlertCircle, Loader2, CheckCircle, History, Trash2 } from 'lucide-react';
import api from '../lib/api';
import { useUser } from '../lib/user';
import { Shapes, naira as formatNaira, AppFrame } from '../components/ui';

// JAMB CBT Configuration
const CBT_PRICE = 2000; // ₦2,000 for CBT access
const EXAM_DURATION = 7200; // 2 hours in seconds
const ENGLISH_QUESTIONS = 60; // English is compulsory with 60 questions
const OTHER_SUBJECT_QUESTIONS = 40; // Other 3 subjects have 40 questions each
const TOTAL_JAMB_SCORE = 400; // Total JAMB score
const TOTAL_QUESTIONS = ENGLISH_QUESTIONS + (OTHER_SUBJECT_QUESTIONS * 3); // 60 + 40*3 = 180
const MARKS_PER_QUESTION = TOTAL_JAMB_SCORE / TOTAL_QUESTIONS; // ≈ 2.22 marks per question

const SUBJECTS = [
  { id: 'use-of-english', name: 'Use of English', icon: '📝', required: true, questions: ENGLISH_QUESTIONS },
  { id: 'mathematics', name: 'Mathematics', icon: '📐', questions: OTHER_SUBJECT_QUESTIONS },
  { id: 'physics', name: 'Physics', icon: '⚡', questions: OTHER_SUBJECT_QUESTIONS },
  { id: 'chemistry', name: 'Chemistry', icon: '🧪', questions: OTHER_SUBJECT_QUESTIONS },
  { id: 'biology', name: 'Biology', icon: '🧬', questions: OTHER_SUBJECT_QUESTIONS },
  { id: 'government', name: 'Government', icon: '🏛️', questions: OTHER_SUBJECT_QUESTIONS },
  { id: 'literature-in-english', name: 'Literature', icon: '📚', questions: OTHER_SUBJECT_QUESTIONS },
  { id: 'accounting', name: 'Accounting', icon: '💹', questions: OTHER_SUBJECT_QUESTIONS },
  { id: 'commerce', name: 'Commerce', icon: '🏪', questions: OTHER_SUBJECT_QUESTIONS },
  { id: 'geography', name: 'Geography', icon: '🌍', questions: OTHER_SUBJECT_QUESTIONS },
  { id: 'computer-studies', name: 'Computer Studies', icon: '💻', questions: OTHER_SUBJECT_QUESTIONS },
];

// Clean white theme
const theme = {
  bg: 'transparent',
  card: 'rgba(255,255,255,.93)',
  primary: '#111111',
  primaryLight: 'rgba(17,17,17,.08)',
  text: '#111111',
  textMuted: 'rgba(17,17,17,.62)',
  border: 'rgba(17,17,17,.10)',
  error: '#B3261E',
  success: '#12753F',
  warning: '#B26A00',
};

// LocalStorage helper for AI Tutor memory
const TUTOR_MEMORY_KEY = 'onetap_cbt_tutor_memory';

function getTutorMemory() {
  try {
    const data = localStorage.getItem(TUTOR_MEMORY_KEY);
    return data ? JSON.parse(data) : {
      conversations: [],
      examHistory: [],
      strengths: [],
      weaknesses: [],
      studyRecommendations: [],
      lastUpdated: null
    };
  } catch {
    return { conversations: [], examHistory: [], strengths: [], weaknesses: [], studyRecommendations: [], lastUpdated: null };
  }
}

function saveTutorMemory(memory) {
  try {
    memory.lastUpdated = new Date().toISOString();
    localStorage.setItem(TUTOR_MEMORY_KEY, JSON.stringify(memory));
  } catch (e) {
    console.error('Failed to save tutor memory:', e);
  }
}

function addExamToMemory(examData) {
  const memory = getTutorMemory();
  memory.examHistory.unshift({
    date: new Date().toISOString(),
    ...examData
  });
  // Keep only last 20 exams
  memory.examHistory = memory.examHistory.slice(0, 20);
  
  // Update strengths/weaknesses based on performance
  updateStrengthsWeaknesses(memory, examData);
  saveTutorMemory(memory);
}

function updateStrengthsWeaknesses(memory, examData) {
  const { scores } = examData;
  const strengths = [];
  const weaknesses = [];
  
  Object.entries(scores).forEach(([subject, data]) => {
    const percentage = data.percentage || 0;
    const subjectInfo = SUBJECTS.find(s => s.id === subject);
    const name = subjectInfo?.name || subject;
    
    if (percentage >= 70) {
      strengths.push(name);
    } else if (percentage < 50) {
      weaknesses.push(name);
    }
  });
  
  // Merge with existing, keeping unique values
  memory.strengths = [...new Set([...strengths, ...memory.strengths])].slice(0, 10);
  memory.weaknesses = [...new Set([...weaknesses, ...memory.weaknesses])].slice(0, 10);
}

function addConversationToMemory(messages) {
  const memory = getTutorMemory();
  memory.conversations.push({
    date: new Date().toISOString(),
    messages: messages.slice(-10) // Keep last 10 messages per conversation
  });
  // Keep only last 10 conversations
  memory.conversations = memory.conversations.slice(-10);
  saveTutorMemory(memory);
}

function getMemorySummary() {
  const memory = getTutorMemory();
  const recentExams = memory.examHistory.slice(0, 5);
  
  let summary = '';
  
  if (recentExams.length > 0) {
    const avgScore = Math.round(recentExams.reduce((sum, e) => sum + (e.jambScore || 0), 0) / recentExams.length);
    summary += `Student's recent average: ${avgScore}/400. `;
  }
  
  if (memory.strengths.length > 0) {
    summary += `Strengths: ${memory.strengths.slice(0, 3).join(', ')}. `;
  }
  
  if (memory.weaknesses.length > 0) {
    summary += `Areas needing work: ${memory.weaknesses.slice(0, 3).join(', ')}. `;
  }
  
  if (memory.conversations.length > 0) {
    summary += `Previous conversations: ${memory.conversations.length}. `;
  }
  
  return summary || 'New student, no history yet.';
}

function CBTInner() {
  const navigate = useNavigate();
  const { user, refreshUser } = useUser();
  
  const [screen, setScreen] = useState('loading');
  const [hasAccess, setHasAccess] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [purchaseError, setPurchaseError] = useState('');
  const [selectedSubjects, setSelectedSubjects] = useState(['use-of-english']); // English always selected
  const [questions, setQuestions] = useState({});
  const [answers, setAnswers] = useState({});
  const [currentSubjectIndex, setCurrentSubjectIndex] = useState(0);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(EXAM_DURATION);
  const [examStartTime, setExamStartTime] = useState(null);
  const [examSessionId, setExamSessionId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [resultId, setResultId] = useState(null);
  const [analysis, setAnalysis] = useState('');
  const [analysing, setAnalysing] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const chatEndRef = useRef(null);
  const timerRef = useRef(null);

  const balance = parseFloat(user?.balance || 0);

  useEffect(() => { checkAccess(); }, []);

  useEffect(() => {
    if (screen === 'exam' && timeRemaining > 0) {
      timerRef.current = setInterval(() => {
        setTimeRemaining(prev => {
          if (prev <= 1) { clearInterval(timerRef.current); handleSubmitExam(); return 0; }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timerRef.current);
  }, [screen]);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [chatMessages]);

  // Load previous chat when entering chat screen
  useEffect(() => {
    if (screen === 'chat' && chatMessages.length === 0) {
      const memory = getTutorMemory();
      if (memory.conversations.length > 0) {
        // Show a welcome back message
        setChatMessages([{
          role: 'ai',
          text: `Welcome back! I remember our previous conversations. ${memory.weaknesses.length > 0 ? `Last time we discussed improving your ${memory.weaknesses[0]} skills.` : ''} How can I help you today?`
        }]);
      }
    }
  }, [screen]);

  const checkAccess = async () => {
    try {
      const res = await api.get('/cbt/access');
      setHasAccess(res.data?.hasAccess || false);
      setScreen(res.data?.hasAccess ? 'dashboard' : 'payment');
    } catch { setScreen('payment'); }
  };

  const handlePurchase = async () => {
    if (balance < CBT_PRICE) { setPurchaseError(`Insufficient balance. You need ${formatNaira(CBT_PRICE)}`); return; }
    setPurchasing(true); setPurchaseError('');
    try {
      const res = await api.post('/cbt/purchase');
      if (res.data?.success) { setHasAccess(true); refreshUser(); setScreen('dashboard'); }
      else setPurchaseError(res.data?.error || 'Purchase failed');
    } catch (e) { setPurchaseError(e.response?.data?.error || 'Purchase failed'); }
    setPurchasing(false);
  };

  const toggleSubject = (id) => {
    if (id === 'use-of-english') return; // English is always required
    setSelectedSubjects(prev => {
      if (prev.includes(id)) return prev.filter(s => s !== id);
      if (prev.length >= 4) return prev; // Max 4 subjects total
      return [...prev, id];
    });
  };

  const canStartExam = () => selectedSubjects.length === 4 && selectedSubjects.includes('use-of-english');

  const startExam = async () => {
    if (!canStartExam()) return;
    setLoading(true);
    try {
      const res = await api.post('/cbt/start', { subjects: selectedSubjects });
      if (res.data?.success) {
        setQuestions(res.data.questions);
        setExamSessionId(res.data.examSessionId);
        setTimeRemaining(res.data.totalTime || EXAM_DURATION);
        setExamStartTime(Date.now());
        setAnswers({});
        setCurrentSubjectIndex(0);
        setCurrentQuestionIndex(0);
        setScreen('exam');
      }
    } catch (e) { alert(e.response?.data?.error || 'Failed to start exam'); }
    setLoading(false);
  };

  const getCurrentSubject = () => selectedSubjects[currentSubjectIndex];
  const getCurrentQuestions = () => questions[getCurrentSubject()] || [];
  const getCurrentQuestion = () => getCurrentQuestions()[currentQuestionIndex];
  const getTotalQuestions = () => Object.values(questions).reduce((sum, qs) => sum + qs.length, 0);
  
  const getGlobalQuestionNumber = () => {
    let count = 0;
    for (let i = 0; i < currentSubjectIndex; i++) count += (questions[selectedSubjects[i]] || []).length;
    return count + currentQuestionIndex + 1;
  };

  const selectAnswer = (qId, idx) => {
    const subject = getCurrentSubject();
    setAnswers(prev => ({ ...prev, [subject]: { ...(prev[subject] || {}), [qId]: idx } }));
  };

  const nextQuestion = () => {
    const qs = getCurrentQuestions();
    if (currentQuestionIndex < qs.length - 1) setCurrentQuestionIndex(p => p + 1);
    else if (currentSubjectIndex < selectedSubjects.length - 1) { setCurrentSubjectIndex(p => p + 1); setCurrentQuestionIndex(0); }
  };

  const prevQuestion = () => {
    if (currentQuestionIndex > 0) setCurrentQuestionIndex(p => p - 1);
    else if (currentSubjectIndex > 0) {
      const prevQs = questions[selectedSubjects[currentSubjectIndex - 1]] || [];
      setCurrentSubjectIndex(p => p - 1);
      setCurrentQuestionIndex(prevQs.length - 1);
    }
  };

  const handleSubmitExam = async () => {
    clearInterval(timerRef.current);
    setSubmitting(true);
    setShowSubmitConfirm(false);
    const timeUsed = Math.floor((Date.now() - examStartTime) / 1000);
    try {
      const res = await api.post('/cbt/submit', { examSessionId, subjects: selectedSubjects, answers, timeUsed });
      if (res.data?.success) {
        setResults(res.data);
        setResultId(res.data.resultId);
        
        // Save to local memory for AI tutor - FIXED: Use correct field names
        addExamToMemory({
          subjects: selectedSubjects,
          scores: res.data.scores,
          totalCorrect: res.data.totalCorrect,      // FIXED: was totalScore
          totalAnswered: res.data.totalAnswered,    // FIXED: was totalQuestions
          jambScore: res.data.jambScore,            // FIXED: was estimatedJamb
          timeUsed
        });
        
        setScreen('results');
      }
    } catch { alert('Failed to submit exam'); }
    setSubmitting(false);
  };

  const formatTime = (s) => {
    const hours = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hours > 0) return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };
  
  const getAnsweredCount = () => Object.values(answers).reduce((sum, a) => sum + Object.keys(a).length, 0);
  const getProgress = () => { const t = getTotalQuestions(); return t > 0 ? (getGlobalQuestionNumber() / t) * 100 : 0; };

  const handleAnalyse = async () => {
    setAnalysing(true); setScreen('analysis');
    try {
      const memory = getTutorMemory();
      const res = await api.post('/cbt/analyse', { 
        resultId,
        studentHistory: {
          previousExams: memory.examHistory.slice(0, 5),
          strengths: memory.strengths,
          weaknesses: memory.weaknesses
        }
      });
      if (res.data?.success && res.data?.analysis) {
        setAnalysis(res.data.analysis);
      } else {
        setAnalysis(res.data?.error || 'Analysis not available. Please try again.');
      }
    } catch (e) {
      console.error('Analysis error:', e);
      const serverError = e.response?.data?.error;
      setAnalysis(serverError || 'Failed to generate analysis. Please check your internet connection and try again.');
    }
    setAnalysing(false);
  };

  const handleChatSend = async () => {
    if (!chatInput.trim() || chatLoading) return;
    
    const newMessages = [...chatMessages, { role: 'user', text: chatInput }];
    setChatMessages(newMessages);
    const msg = chatInput; 
    setChatInput(''); 
    setChatLoading(true);
    
    try {
      const memory = getTutorMemory();
      // FIXED: Use correct field name jambScore instead of estimatedJamb
      const context = results 
        ? `Current exam scores: ${Object.entries(results.scores).map(([s, d]) => `${s}: ${d.correct}/${d.expected}`).join(', ')}. JAMB Score: ${results.jambScore}/400.`
        : '';
      
      const res = await api.post('/cbt/chat', { 
        message: msg, 
        context,
        studentMemory: getMemorySummary(),
        history: chatMessages.slice(-6)
      });
      
      const aiReply = res.data?.reply || 'Sorry, I could not respond. Please try again.';
      const updatedMessages = [...newMessages, { role: 'ai', text: aiReply }];
      setChatMessages(updatedMessages);
      
      // Save conversation to memory
      addConversationToMemory(updatedMessages);
      
    } catch (e) {
      console.error('Chat error:', e);
      const serverError = e.response?.data?.error;
      setChatMessages(prev => [...prev, { role: 'ai', text: serverError || 'Sorry, I\'m having trouble connecting. Please try again.' }]);
    }
    setChatLoading(false);
  };

  const clearTutorMemory = () => {
    if (confirm('Clear all AI Tutor memory? This will delete conversation history and performance tracking.')) {
      localStorage.removeItem(TUTOR_MEMORY_KEY);
      setChatMessages([]);
      alert('Memory cleared!');
    }
  };

  const resetExam = () => {
    setSelectedSubjects(['use-of-english']); setQuestions({}); setAnswers({}); setResults(null);
    setResultId(null); setExamSessionId(null); setAnalysis(''); setChatMessages([]);
    setTimeRemaining(EXAM_DURATION); setScreen('dashboard');
  };

  // LOADING
  if (screen === 'loading') return (
    <div style={{ minHeight: '100vh', background: theme.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Loader2 size={32} color={theme.primary} className="animate-spin" />
    </div>
  );

  // PAYMENT
  if (screen === 'payment') return (
    <div style={{ minHeight: '100vh', background: theme.bg }}>
      <div style={{ background: theme.card, padding: 16, display: 'flex', alignItems: 'center', gap: 16, borderBottom: `1px solid ${theme.border}` }}>
        <button onClick={() => navigate('/home')} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><ArrowLeft size={24} color={theme.text} /></button>
        <h1 style={{ fontSize: 18, fontWeight: 600, color: theme.text, margin: 0 }}>JAMB CBT Practice</h1>
      </div>
      <div style={{ padding: 20, maxWidth: 'var(--cbt-narrow, 400px)', margin: '0 auto' }}>
        <div style={{ background: theme.card, borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <div style={{ width: 60, height: 60, background: theme.primaryLight, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <BookOpen size={28} color={theme.primary} />
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 8px', color: theme.text }}>JAMB CBT Premium</h2>
            <p style={{ color: theme.textMuted, fontSize: 14, margin: 0 }}>Unlimited practice with real past questions</p>
          </div>
          <div style={{ marginBottom: 24 }}>
            {['Real JAMB Past Questions', '11 Subjects Available', 'Jamb Standard Questions', 'Free Analysis To Help you After Every Attempt', 'Personal Tutor Tracking Your Progress',].map((f, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: i < 4 ? `1px solid ${theme.border}` : 'none' }}>
                <CheckCircle size={18} color={theme.primary} /><span style={{ fontSize: 14, color: theme.text }}>{f}</span>
              </div>
            ))}
          </div>
          <div style={{ background: theme.bg, borderRadius: 12, padding: 16, marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ color: theme.textMuted }}>Price</span>
              <span style={{ fontSize: 24, fontWeight: 700, color: theme.primary }}>{formatNaira(CBT_PRICE)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: theme.textMuted }}>Balance</span>
              <span style={{ fontWeight: 600, color: balance >= CBT_PRICE ? theme.success : theme.error }}>{formatNaira(balance)}</span>
            </div>
          </div>
          {purchaseError && <div style={{ background: '#FEE2E2', borderRadius: 8, padding: 12, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}><AlertCircle size={16} color={theme.error} /><span style={{ color: theme.error, fontSize: 13 }}>{purchaseError}</span></div>}
          <button onClick={handlePurchase} disabled={purchasing || balance < CBT_PRICE} style={{ width: '100%', background: balance >= CBT_PRICE ? theme.primary : theme.border, border: 'none', borderRadius: 12, padding: 16, color: balance >= CBT_PRICE ? '#fff' : theme.textMuted, fontWeight: 600, fontSize: 16, cursor: purchasing || balance < CBT_PRICE ? 'not-allowed' : 'pointer' }}>
            {purchasing ? 'Processing...' : balance < CBT_PRICE ? 'Insufficient Balance' : 'Pay Now'}
          </button>
          {balance < CBT_PRICE && <button onClick={() => navigate('/fund')} style={{ width: '100%', marginTop: 12, background: 'none', border: `1px solid ${theme.primary}`, borderRadius: 12, padding: 14, color: theme.primary, fontWeight: 600, cursor: 'pointer' }}>Fund Wallet</button>}
        </div>
      </div>
      
    </div>
  );

  // DASHBOARD
  if (screen === 'dashboard') return (
    <div style={{ minHeight: '100vh', background: theme.bg }}>
      <div style={{ background: theme.card, padding: 16, display: 'flex', alignItems: 'center', gap: 16, borderBottom: `1px solid ${theme.border}` }}>
        <button onClick={() => navigate('/home')} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><ArrowLeft size={24} color={theme.text} /></button>
        <div><h1 style={{ fontSize: 18, fontWeight: 600, color: theme.text, margin: 0 }}>JAMB CBT Practice</h1><p style={{ color: theme.textMuted, fontSize: 12, margin: 0 }}>English + 3 subjects (4 total)</p></div>
      </div>
      <div style={{ padding: 16, maxWidth: 'var(--cbt-mid, 500px)', margin: '0 auto' }}>
        {/* Info Banner */}
        <div style={{ background: theme.primaryLight, borderRadius: 12, padding: 16, marginBottom: 16, display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <AlertCircle size={20} color={theme.primary} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <p style={{ color: theme.primary, fontWeight: 600, fontSize: 14, margin: '0 0 4px' }}>JAMB Practice Questions</p>
            <p style={{ color: theme.text, fontSize: 12, margin: 0 }}>
              Use of English (60 questions) is compulsory. Select 3 more subjects (40 questions each).
            </p>
          </div>
        </div>

        {/* English - Always Selected */}
        <div style={{ marginBottom: 12 }}>
          <p style={{ fontSize: 12, fontWeight: 600, color: theme.textMuted, marginBottom: 8 }}>COMPULSORY SUBJECT</p>
          <div style={{ background: theme.primaryLight, border: `2px solid ${theme.primary}`, borderRadius: 12, padding: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 28 }}>📝</span>
            <div style={{ flex: 1 }}>
              <p style={{ fontWeight: 600, fontSize: 15, margin: 0, color: theme.text }}>Use of English</p>
              <p style={{ fontSize: 12, color: theme.textMuted, margin: 0 }}>60 questions (Compulsory)</p>
            </div>
            <div style={{ width: 24, height: 24, background: theme.primary, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Check size={14} color="#fff" />
            </div>
          </div>
        </div>

        {/* Other Subjects */}
        <p style={{ fontSize: 12, fontWeight: 600, color: theme.textMuted, marginBottom: 8 }}>SELECT 3 MORE SUBJECTS</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'var(--cbt-cols, repeat(2, 1fr))', gap: 10, marginBottom: 20 }}>
          {SUBJECTS.filter(s => s.id !== 'use-of-english').map(s => {
            const sel = selectedSubjects.includes(s.id);
            const dis = !sel && selectedSubjects.length >= 4;
            return (
              <button key={s.id} onClick={() => !dis && toggleSubject(s.id)} style={{ background: sel ? theme.primaryLight : theme.card, border: `2px solid ${sel ? theme.primary : theme.border}`, borderRadius: 12, padding: 14, textAlign: 'left', cursor: dis ? 'not-allowed' : 'pointer', opacity: dis ? 0.5 : 1, position: 'relative' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 22 }}>{s.icon}</span>
                  <div><p style={{ fontWeight: 600, fontSize: 13, margin: 0, color: theme.text }}>{s.name}</p><p style={{ fontSize: 11, color: theme.textMuted, margin: 0 }}>{s.questions} questions</p></div>
                </div>
                {sel && <div style={{ position: 'absolute', top: 8, right: 8, width: 20, height: 20, background: theme.primary, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Check size={12} color="#fff" /></div>}
              </button>
            );
          })}
        </div>

        {/* Selected Summary */}
        {selectedSubjects.length > 1 && (
          <div style={{ background: theme.card, borderRadius: 12, padding: 16, marginBottom: 16 }}>
            <p style={{ fontSize: 14, fontWeight: 600, margin: '0 0 12px', color: theme.text }}>Selected Subjects ({selectedSubjects.length}/4)</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {selectedSubjects.map(id => { 
                const s = SUBJECTS.find(x => x.id === id); 
                return <span key={id} style={{ background: theme.primaryLight, color: theme.primary, padding: '6px 12px', borderRadius: 20, fontSize: 12, fontWeight: 500 }}>{s?.icon} {s?.name}</span>; 
              })}
            </div>
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${theme.border}` }}>
              <p style={{ fontSize: 12, color: theme.textMuted, margin: 0 }}>
                Total: {selectedSubjects.reduce((sum, id) => sum + (SUBJECTS.find(s => s.id === id)?.questions || 0), 0)} questions • 2 hours • 400 marks
              </p>
            </div>
          </div>
        )}

        <button onClick={startExam} disabled={!canStartExam() || loading} style={{ width: '100%', background: canStartExam() ? theme.primary : theme.border, border: 'none', borderRadius: 12, padding: 18, color: canStartExam() ? '#fff' : theme.textMuted, fontWeight: 700, fontSize: 16, cursor: !canStartExam() || loading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          {loading && <Loader2 size={20} className="animate-spin" />}
          {loading ? 'Loading Questions...' : canStartExam() ? 'START EXAM' : `Select ${4 - selectedSubjects.length} more subject${4 - selectedSubjects.length !== 1 ? 's' : ''}`}
        </button>
      </div>
    </div>
  );

  // EXAM
  if (screen === 'exam') {
    const q = getCurrentQuestion(), subj = getCurrentSubject(), qs = getCurrentQuestions();
    const info = SUBJECTS.find(s => s.id === subj), selAns = answers[subj]?.[q?.id];
    const isLast = currentSubjectIndex === selectedSubjects.length - 1 && currentQuestionIndex === qs.length - 1;
    const answered = getAnsweredCount();
    const total = getTotalQuestions();
    
    return (
      <div className="cbt-exam" style={{ minHeight: '100vh', background: theme.bg, display: 'flex', flexDirection: 'column' }}>
        {/* Header */}
        <div style={{ background: theme.card, padding: '12px 16px', borderBottom: `1px solid ${theme.border}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 18 }}>{info?.icon}</span>
              <span style={{ fontSize: 14, fontWeight: 600, color: theme.text }}>{info?.name || subj}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {/* Submit Button - Always Visible */}
              <button 
                onClick={() => setShowSubmitConfirm(true)}
                style={{ 
                  background: theme.error, 
                  border: 'none', 
                  borderRadius: 8, 
                  padding: '8px 16px', 
                  color: '#fff', 
                  fontWeight: 600, 
                  fontSize: 12, 
                  cursor: 'pointer'
                }}
              >
                Submit
              </button>
              {/* Timer */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: timeRemaining < 300 ? '#FEE2E2' : theme.primaryLight, padding: '6px 12px', borderRadius: 20 }}>
                <Clock size={14} color={timeRemaining < 300 ? theme.error : theme.primary} />
                <span style={{ fontWeight: 700, fontSize: 14, color: timeRemaining < 300 ? theme.error : theme.primary }}>{formatTime(timeRemaining)}</span>
              </div>
            </div>
          </div>
          {/* Progress Bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1, height: 4, background: theme.border, borderRadius: 2 }}>
              <div style={{ height: '100%', background: theme.primary, borderRadius: 2, width: `${getProgress()}%`, transition: 'width 0.3s' }} />
            </div>
            <span style={{ fontSize: 11, color: theme.textMuted, whiteSpace: 'nowrap' }}>{answered}/{total} answered</span>
          </div>
        </div>

        {/* Subject Tabs */}
        <div style={{ background: theme.card, borderBottom: `1px solid ${theme.border}`, padding: '8px 12px', overflowX: 'auto' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {selectedSubjects.map((subjId, idx) => {
              const subjInfo = SUBJECTS.find(s => s.id === subjId);
              const subjQs = questions[subjId] || [];
              const subjAnswered = Object.keys(answers[subjId] || {}).length;
              const isActive = idx === currentSubjectIndex;
              return (
                <button
                  key={subjId}
                  onClick={() => { setCurrentSubjectIndex(idx); setCurrentQuestionIndex(0); }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 20,
                    border: 'none',
                    background: isActive ? theme.primary : theme.bg,
                    color: isActive ? '#fff' : theme.text,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <span>{subjInfo?.icon}</span>
                  <span>{subjAnswered}/{subjQs.length}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Question Content */}
        <div style={{ flex: 1, padding: 20, maxWidth: 'var(--cbt-read, 600px)', margin: '0 auto', width: '100%', boxSizing: 'border-box', overflowY: 'auto' }}>
          <p style={{ color: theme.textMuted, fontSize: 13, marginBottom: 8 }}>Question {currentQuestionIndex + 1} of {qs.length}</p>
          <div style={{ background: theme.card, borderRadius: 16, padding: 20, marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
            <p style={{ fontSize: 16, lineHeight: 1.6, margin: 0, color: theme.text }}>{q?.question}</p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {q?.options?.map((opt, idx) => {
              const sel = selAns === idx;
              return (
                <button key={idx} onClick={() => selectAnswer(q.id, idx)} style={{ background: sel ? theme.primaryLight : theme.card, border: `2px solid ${sel ? theme.primary : theme.border}`, borderRadius: 12, padding: 16, textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 28, height: 28, borderRadius: '50%', border: `2px solid ${sel ? theme.primary : theme.border}`, background: sel ? theme.primary : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 12, fontWeight: 600, color: sel ? '#fff' : theme.textMuted }}>
                    {sel ? <Check size={14} color="#fff" /> : String.fromCharCode(65 + idx)}
                  </div>
                  <span style={{ fontSize: 14, color: theme.text }}>{opt}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Navigation Footer */}
        <div style={{ background: theme.card, borderTop: `1px solid ${theme.border}`, padding: 16 }}>
          <div style={{ display: 'flex', gap: 12, maxWidth: 'var(--cbt-read, 600px)', margin: '0 auto' }}>
            <button onClick={prevQuestion} disabled={currentSubjectIndex === 0 && currentQuestionIndex === 0} style={{ flex: 1, background: theme.bg, border: `1px solid ${theme.border}`, borderRadius: 12, padding: 14, color: theme.text, fontWeight: 600, cursor: 'pointer', opacity: currentSubjectIndex === 0 && currentQuestionIndex === 0 ? 0.5 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <ChevronLeft size={18} /> Previous
            </button>
            <button onClick={nextQuestion} disabled={isLast} style={{ flex: 1, background: isLast ? theme.border : theme.primary, border: 'none', borderRadius: 12, padding: 14, color: isLast ? theme.textMuted : '#fff', fontWeight: 600, cursor: isLast ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              Next <ChevronRight size={18} />
            </button>
          </div>
        </div>

        {/* Submit Confirmation Modal */}
        {showSubmitConfirm && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
            <div style={{ background: theme.card, borderRadius: 20, padding: 24, maxWidth: 360, width: '100%' }}>
              <div style={{ textAlign: 'center', marginBottom: 20 }}>
                <div style={{ width: 60, height: 60, background: '#FEF3C7', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                  <AlertCircle size={30} color={theme.warning} />
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 8px', color: theme.text }}>Submit Exam?</h3>
                <p style={{ color: theme.textMuted, fontSize: 14, margin: 0 }}>
                  You have answered {answered} out of {total} questions.
                </p>
                {answered < total && (
                  <p style={{ color: theme.warning, fontSize: 13, marginTop: 8 }}>
                    ⚠️ {total - answered} questions are unanswered and will be marked wrong!
                  </p>
                )}
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <button onClick={() => setShowSubmitConfirm(false)} style={{ flex: 1, padding: 14, borderRadius: 12, border: `1px solid ${theme.border}`, background: theme.card, color: theme.text, fontWeight: 600, cursor: 'pointer' }}>
                  Continue
                </button>
                <button onClick={handleSubmitExam} disabled={submitting} style={{ flex: 1, padding: 14, borderRadius: 12, border: 'none', background: theme.primary, color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                  {submitting ? 'Submitting...' : 'Submit'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // RESULTS - FIXED: Using correct field names from backend
  if (screen === 'results' && results) {
    // FIXED: Use correct field names from backend response
    const correctAnswers = results.totalCorrect || 0;                    // FIXED: was results.totalScore
    const jambScore = results.jambScore || Math.round(correctAnswers * MARKS_PER_QUESTION);  // FIXED: was results.estimatedJamb
    const percentage = results.percentage || Math.round((jambScore / TOTAL_JAMB_SCORE) * 100);
    
    return (
      <div style={{ minHeight: '100vh', background: theme.bg }}>
        <div style={{ background: theme.card, padding: 16, display: 'flex', alignItems: 'center', gap: 16, borderBottom: `1px solid ${theme.border}` }}>
          <button onClick={resetExam} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><ArrowLeft size={24} color={theme.text} /></button>
          <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0, color: theme.text }}>Exam Results</h1>
        </div>
        <div style={{ padding: 20, maxWidth: 'var(--cbt-mid, 500px)', margin: '0 auto' }}>
          {/* Main Score Card */}
          <div style={{ background: theme.card, borderRadius: 16, padding: 24, marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: 24 }}>
              {/* Circular Progress */}
              <div style={{ position: 'relative', width: 100, height: 100 }}>
                <svg width="100" height="100" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="50" cy="50" r="42" fill="none" stroke={theme.border} strokeWidth="8" />
                  <circle 
                    cx="50" cy="50" r="42" fill="none" 
                    stroke={theme.primary} strokeWidth="8" 
                    strokeDasharray={`${(percentage / 100) * 264} 264`}
                    strokeLinecap="round"
                  />
                </svg>
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ fontSize: 20, fontWeight: 700, color: theme.primary }}>{percentage}%</span>
                </div>
              </div>
              <div>
                <p style={{ fontSize: 13, color: theme.textMuted, margin: '0 0 4px' }}>JAMB Score</p>
                <p style={{ fontSize: 32, fontWeight: 700, margin: 0, color: theme.primary }}>{jambScore}<span style={{ fontSize: 18, color: theme.textMuted }}>/400</span></p>
              </div>
            </div>
            
            <div style={{ background: theme.bg, borderRadius: 12, padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ color: theme.textMuted, fontSize: 14 }}>Correct Answers</span>
                <span style={{ fontWeight: 700, color: theme.text }}>{correctAnswers} / {TOTAL_QUESTIONS}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ color: theme.textMuted, fontSize: 14 }}>Questions Answered</span>
                <span style={{ fontWeight: 600, color: theme.text }}>{results.totalAnswered || 0} / {TOTAL_QUESTIONS}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: theme.textMuted, fontSize: 14 }}>Time Used</span>
                <span style={{ fontWeight: 600, color: theme.text }}>{formatTime(results.timeUsed || 0)}</span>
              </div>
            </div>
          </div>

          {/* Subject Breakdown */}
          <div style={{ background: theme.card, borderRadius: 16, padding: 20, marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 16px', color: theme.text }}>Subject Breakdown</h3>
            {Object.entries(results.scores || {}).map(([sub, d]) => {
              const info = SUBJECTS.find(s => s.id === sub);
              const expectedQs = sub === 'use-of-english' ? ENGLISH_QUESTIONS : OTHER_SUBJECT_QUESTIONS;
              const subjectCorrect = d.correct || 0;
              const subjectMarks = Math.round(subjectCorrect * MARKS_PER_QUESTION);
              const subjectPct = Math.round((subjectCorrect / expectedQs) * 100);
              
              return (
                <div key={sub} style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 14, color: theme.text, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>{info?.icon}</span> {info?.name || sub}
                    </span>
                    <span style={{ fontWeight: 600, color: theme.text, fontSize: 13 }}>
                      {subjectCorrect}/{expectedQs} ({subjectMarks} marks)
                    </span>
                  </div>
                  <div style={{ height: 6, background: theme.border, borderRadius: 3 }}>
                    <div style={{ height: '100%', background: theme.primary, borderRadius: 3, width: `${subjectPct}%`, transition: 'width 0.3s' }} />
                  </div>
                </div>
              );
            })}
          </div>

          <button onClick={handleAnalyse} style={{ width: '100%', background: theme.primary, border: 'none', borderRadius: 12, padding: 16, color: '#fff', fontWeight: 600, marginBottom: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Brain size={20} /> Get AI Analysis
          </button>
          <button onClick={resetExam} style={{ width: '100%', background: theme.card, border: `1px solid ${theme.border}`, borderRadius: 12, padding: 16, color: theme.text, fontWeight: 600, cursor: 'pointer' }}>
            Take Another Test
          </button>
        </div>
      </div>
    );
  }

  // ANALYSIS
  if (screen === 'analysis') return (
    <div style={{ minHeight: '100vh', background: theme.bg }}>
      <div style={{ background: theme.card, padding: 16, display: 'flex', alignItems: 'center', gap: 16, borderBottom: `1px solid ${theme.border}` }}>
        <button onClick={() => setScreen('results')} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><ArrowLeft size={24} color={theme.text} /></button>
        <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0, color: theme.text }}>AI Analysis</h1>
      </div>
      <div style={{ padding: 20, maxWidth: 'var(--cbt-mid, 500px)', margin: '0 auto' }}>
        {analysing ? (
          <div style={{ background: theme.card, borderRadius: 16, padding: 40, textAlign: 'center' }}>
            {/* Fun animated brain icon */}
            <div style={{ position: 'relative', width: 80, height: 80, margin: '0 auto 20px' }}>
              <div style={{ 
                position: 'absolute', inset: 0, 
                border: `3px solid ${theme.border}`, borderRadius: '50%',
                borderTopColor: theme.primary,
                animation: 'spin 1s linear infinite'
              }} />
              <div style={{ 
                position: 'absolute', inset: 8, 
                background: theme.primaryLight, borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>
                <Brain size={32} color={theme.primary} />
              </div>
            </div>
            <p style={{ fontWeight: 600, color: theme.text, marginBottom: 8 }}>Your tutor is reviewing your work...</p>
            <p style={{ color: theme.textMuted, fontSize: 13, marginBottom: 16 }}>Checking each answer carefully</p>
            {/* Animated progress dots */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i} style={{
                  width: 8, height: 8, borderRadius: '50%', background: theme.primary,
                  animation: `pulse 1.4s ease-in-out ${i * 0.15}s infinite`
                }} />
              ))}
            </div>
            <style>{`
              @keyframes spin { to { transform: rotate(360deg); } }
              @keyframes pulse { 0%, 80%, 100% { opacity: 0.3; transform: scale(0.8); } 40% { opacity: 1; transform: scale(1.1); } }
            `}</style>
          </div>
        ) : (
          <>
            <div style={{ background: theme.card, borderRadius: 16, padding: 20, marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.8, color: theme.text }}>{analysis}</div>
            </div>
            <button onClick={() => setScreen('chat')} style={{ width: '100%', background: theme.primary, border: 'none', borderRadius: 12, padding: 16, color: '#fff', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 12 }}>
              <MessageCircle size={20} /> Chat With AI Tutor
            </button>
            <button onClick={resetExam} style={{ width: '100%', background: theme.card, border: `1px solid ${theme.border}`, borderRadius: 12, padding: 16, color: theme.text, fontWeight: 600, cursor: 'pointer' }}>
              Take Another Test
            </button>
          </>
        )}
      </div>
    </div>
  );

  // CHAT with AI Tutor
  if (screen === 'chat') {
    const memory = getTutorMemory();
    
    return (
      <div style={{ minHeight: '100vh', background: theme.bg, display: 'flex', flexDirection: 'column' }}>
        <div style={{ background: theme.card, padding: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${theme.border}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <button onClick={() => setScreen('analysis')} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><ArrowLeft size={24} color={theme.text} /></button>
            <div>
              <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0, color: theme.text }}>AI Tutor</h1>
              <p style={{ color: theme.textMuted, fontSize: 12, margin: 0 }}>
                {memory.examHistory.length > 0 ? `${memory.examHistory.length} exams tracked` : 'Your personal study assistant'}
              </p>
            </div>
          </div>
          <button onClick={clearTutorMemory} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 8 }} title="Clear memory">
            <Trash2 size={18} color={theme.textMuted} />
          </button>
        </div>
        
        {/* Memory Summary */}
        {memory.examHistory.length > 0 && (
          <div style={{ background: theme.primaryLight, padding: 12, borderBottom: `1px solid ${theme.border}` }}>
            <div style={{ maxWidth: 'var(--cbt-mid, 500px)', margin: '0 auto', display: 'flex', alignItems: 'center', gap: 8 }}>
              <History size={14} color={theme.primary} />
              <p style={{ fontSize: 12, color: theme.primary, margin: 0 }}>
                {memory.strengths.length > 0 && `Strong in: ${memory.strengths.slice(0, 2).join(', ')}. `}
                {memory.weaknesses.length > 0 && `Work on: ${memory.weaknesses.slice(0, 2).join(', ')}.`}
              </p>
            </div>
          </div>
        )}
        
        <div style={{ flex: 1, padding: 20, overflowY: 'auto', maxWidth: 'var(--cbt-mid, 500px)', margin: '0 auto', width: '100%' }}>
          {chatMessages.length === 0 && (
            <div style={{ textAlign: 'center', padding: 40 }}>
              <Brain size={48} color={theme.primary} style={{ marginBottom: 16, opacity: 0.5 }} />
              <p style={{ fontWeight: 600, color: theme.text }}>Your AI Tutor</p>
              <p style={{ color: theme.textMuted, fontSize: 13, marginBottom: 20 }}>
                I remember your progress and can help you improve. Ask me anything!
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                {['Explain my weak areas', 'How can I improve?', 'Give me study tips', 'What should I focus on?'].map((q, i) => (
                  <button
                    key={i}
                    onClick={() => { setChatInput(q); }}
                    style={{ background: theme.card, border: `1px solid ${theme.border}`, borderRadius: 20, padding: '8px 16px', fontSize: 12, color: theme.text, cursor: 'pointer' }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}
          {chatMessages.map((m, i) => (
            <div key={i} style={{ marginBottom: 16, display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
              <div style={{ maxWidth: '85%', background: m.role === 'user' ? theme.primary : theme.card, color: m.role === 'user' ? '#fff' : theme.text, borderRadius: 16, padding: '12px 16px', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
                <p style={{ fontSize: 14, lineHeight: 1.6, margin: 0, whiteSpace: 'pre-wrap' }}>{m.text}</p>
              </div>
            </div>
          ))}
          {chatLoading && (
            <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: 16 }}>
              <div style={{ background: theme.card, borderRadius: 16, padding: '12px 20px' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: theme.textMuted, animation: 'pulse 1s infinite' }} />
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: theme.textMuted, animation: 'pulse 1s infinite 0.2s' }} />
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: theme.textMuted, animation: 'pulse 1s infinite 0.4s' }} />
                </div>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>
        
        <div style={{ background: theme.card, borderTop: `1px solid ${theme.border}`, padding: 16 }}>
          <div style={{ display: 'flex', gap: 12, maxWidth: 'var(--cbt-mid, 500px)', margin: '0 auto' }}>
            <input 
              type="text" 
              value={chatInput} 
              onChange={e => setChatInput(e.target.value)} 
              onKeyDown={e => e.key === 'Enter' && handleChatSend()} 
              placeholder="Ask your tutor anything..." 
              style={{ flex: 1, background: theme.bg, border: `1px solid ${theme.border}`, borderRadius: 12, padding: 14, color: theme.text, fontSize: 14 }} 
            />
            <button onClick={handleChatSend} disabled={chatLoading || !chatInput.trim()} style={{ background: theme.primary, border: 'none', borderRadius: 12, padding: '14px 18px', color: '#fff', cursor: 'pointer', opacity: chatLoading || !chatInput.trim() ? 0.5 : 1 }}>
              <Send size={18} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}


export default function CBT() {
  return (<AppFrame><Shapes count={3} salt={231} /><div style={{ position: 'relative' }}><CBTInner /></div></AppFrame>);
}
