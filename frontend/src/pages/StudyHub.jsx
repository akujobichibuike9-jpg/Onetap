// ===========================================
// FIX 3: AI STUDY HUB - FRONTEND FIX
// ===========================================
// The backend is CORRECT - it prevents double charging.
// The problem is the frontend keeps showing the purchase screen.

// Find your Study Hub component (likely StudyHub.jsx or similar)
// and add this access check at the beginning:

import { useState, useEffect } from 'react';
import axios from 'axios';

function StudyHub() {
  const [loading, setLoading] = useState(true);
  const [hasAccess, setHasAccess] = useState(false);
  const [purchaseDate, setPurchaseDate] = useState(null);
  const [purchasing, setPurchasing] = useState(false);
  const [error, setError] = useState('');

  // Check access on component mount
  useEffect(() => {
    checkAccess();
  }, []);

  const checkAccess = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const res = await axios.get('/api/services/studyhub/access', {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (res.data.hasAccess) {
        setHasAccess(true);
        setPurchaseDate(res.data.purchasedAt);
      } else {
        setHasAccess(false);
      }
    } catch (err) {
      console.error('Access check failed:', err);
      setError('Failed to check access. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handlePurchase = async () => {
    try {
      setPurchasing(true);
      setError('');
      
      const token = localStorage.getItem('token');
      const res = await axios.post('/api/services/studyhub/purchase', {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (res.data.success) {
        // Refresh access status
        setHasAccess(true);
        // Show success message
        alert(res.data.message || 'Purchase successful!');
      }
    } catch (err) {
      const message = err.response?.data?.error || 'Purchase failed. Please try again.';
      setError(message);
    } finally {
      setPurchasing(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
      </div>
    );
  }

  // Has access - show the Study Hub app
  if (hasAccess) {
    return (
      <div>
        {/* Your actual Study Hub app content */}
        <h1>Welcome to AI Study Hub! 🎓</h1>
        {/* ... rest of your app ... */}
      </div>
    );
  }

  // No access - show purchase screen
  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="bg-gray-900 rounded-2xl p-8 max-w-md w-full text-center">
        <div className="text-6xl mb-4">🧠</div>
        <h1 className="text-2xl font-bold text-white mb-2">AI Study Hub</h1>
        <p className="text-gray-400 mb-6">
          Your personal AI-powered study companion. One-time payment, lifetime access!
        </p>
        
        <div className="bg-gray-800 rounded-xl p-4 mb-6">
          <div className="text-3xl font-bold text-teal-400">₦1,000</div>
          <div className="text-gray-500 text-sm">One-time payment</div>
        </div>
        
        <ul className="text-left text-gray-300 mb-6 space-y-2">
          <li>✅ AI-powered note taking</li>
          <li>✅ Smart flashcards</li>
          <li>✅ Exam preparation</li>
          <li>✅ Lifetime access</li>
        </ul>
        
        {error && (
          <div className="bg-red-500/20 text-red-400 p-3 rounded-lg mb-4">
            {error}
          </div>
        )}
        
        <button
          onClick={handlePurchase}
          disabled={purchasing}
          className="w-full bg-teal-500 hover:bg-teal-600 text-white font-bold py-4 px-6 rounded-xl transition-all disabled:opacity-50"
        >
          {purchasing ? 'Processing...' : 'Get Lifetime Access - ₦1,000'}
        </button>
      </div>
    </div>
  );
}

export default StudyHub;

// ===========================================
// KEY POINTS:
// ===========================================
// 1. Always check /api/services/studyhub/access on mount
// 2. Only show purchase screen if hasAccess === false
// 3. After purchase, set hasAccess = true immediately
// 4. The backend already prevents double charging, but
//    this fix prevents the confusing UX of seeing the
//    purchase screen when you already have access
