import React, { useState } from 'react';
import { registerUser } from '../services/api';
import './Register.css';

export default function Register({ isDarkMode, onToggleTheme, onRegisterSuccess, onSwitchToLogin }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!agreed) {
      alert('Please agree to the terms and privacy policy.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const userData = await registerUser({
        fullName,
        username: email,
        email,
        password,
        role: "STUDENT"
      });

      console.log("Register Success:", userData);
      if (onRegisterSuccess) {
        onRegisterSuccess(userData);
      }
    } catch (err) {
      setError('Registration failed. The email might already be in use.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`auth-container ${isDarkMode ? 'dark-theme' : ''}`}>
      <div className="auth-left-panel">
        <div className="auth-brand-header">
          <div className="auth-logo-box">E</div>
          <div className="auth-brand-text">
            <span className="auth-brand-title">ExamErp</span>
            <span className="auth-brand-subtitle">STUDENT WORKSPACE</span>
          </div>
        </div>

        <div className="auth-hero-content">
          <span className="auth-badge">STUDY SMARTER, NOT LONGER</span>
          <h1 className="auth-hero-heading">Turn exam pressure into a clear plan.</h1>
          <p className="auth-hero-desc">
            Know what to study, when to study it, and how ready you really are for every exam.
          </p>

          <div className="auth-stats-grid">
            <div className="auth-stat-card">
              <span className="auth-stat-value">62%</span>
              <span className="auth-stat-label">Readiness tracked</span>
            </div>
            <div className="auth-stat-card">
              <span className="auth-stat-value">18h</span>
              <span className="auth-stat-label">Study time planned</span>
            </div>
            <div className="auth-stat-card">
              <span className="auth-stat-value">3</span>
              <span className="auth-stat-label">Exams organized</span>
            </div>
          </div>
        </div>

        <div className="auth-footer-students">
          <div className="auth-avatars-group">
            <span className="auth-mini-avatar">AM</span>
            <span className="auth-mini-avatar">JL</span>
            <span className="auth-mini-avatar">SK</span>
          </div>
          <span className="auth-students-text">Join 2,400+ focused students</span>
        </div>
      </div>

      <div className="auth-right-panel">
        <button 
          className="auth-theme-toggle" 
          onClick={onToggleTheme} 
          type="button" 
          title="Toggle Theme"
        >
          {isDarkMode ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4"></circle>
              <path d="M12 2v2"></path>
              <path d="M12 20v2"></path>
              <path d="m4.93 4.93 1.41 1.41"></path>
              <path d="m17.66 17.66 1.41 1.41"></path>
              <path d="M2 12h2"></path>
              <path d="M20 12h2"></path>
              <path d="m6.34 17.66-1.41 1.41"></path>
              <path d="m19.07 4.93-1.41 1.41"></path>
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>
            </svg>
          )}
        </button>

        <div className="auth-form-wrapper">
          <div className="auth-form-header">
            <span className="auth-welcome-back">START YOUR JOURNEY</span>
            <h2>Create your account</h2>
            <p>Set up your personal exam command center in minutes.</p>
          </div>

          <div className="auth-tabs">
            <button className="auth-tab-btn" type="button" onClick={onSwitchToLogin}>Sign in</button>
            <button className="auth-tab-btn active" type="button">Create account</button>
          </div>

          <button className="auth-google-btn" type="button">
            <span className="google-icon">G</span> Continue with Google
          </button>

          <div className="auth-divider">
            <span>OR CONTINUE WITH EMAIL</span>
          </div>

          {error && <div style={{ color: '#ef4444', fontSize: '14px', marginBottom: '12px', textAlign: 'center' }}>{error}</div>}

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="auth-input-group">
              <label>Full name</label>
              <input 
                type="text" 
                placeholder="Alex Morgan" 
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required 
              />
            </div>

            <div className="auth-input-group">
              <label>Email</label>
              <input 
                type="email" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required 
              />
            </div>

            <div className="auth-input-group">
              <label>Password</label>
              <div className="password-input-wrapper">
                <input 
                  type={showPassword ? "text" : "password"} 
                  placeholder="At least 8 characters" 
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required 
                />
                <button 
                  type="button" 
                  className="eye-btn" 
                  title="Toggle password visibility"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"></path>
                      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"></path>
                      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"></path>
                      <line x1="2" y1="2" x2="22" y2="22"></line>
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path>
                      <circle cx="12" cy="12" r="3"></circle>
                    </svg>
                  )}
                </button>
              </div>
              <span className="auth-input-hint">Use 8+ characters with a number and a symbol.</span>
            </div>

            <div className="auth-checkbox-group">
              <label className="checkbox-container">
                <input 
                  type="checkbox" 
                  checked={agreed} 
                  onChange={(e) => setAgreed(e.target.checked)} 
                />
                <span>I agree to the <a href="#terms">Terms of Service</a> and <a href="#privacy">Privacy Policy</a>.</span>
              </label>
            </div>

            <button type="submit" className="auth-submit-btn" disabled={loading}>
              {loading ? 'Creating account...' : 'Create my account'} <span>→</span>
            </button>
          </form>

          <p className="auth-security-note">
            Protected by enterprise-grade encryption. Your academic data stays private.
          </p>
        </div>
      </div>
    </div>
  );
}