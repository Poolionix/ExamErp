import { useEffect, useState } from 'react';
import {
  getSavedThemeMode,
  loginUser,
  saveThemeMode,
  subscribeThemeChange,
} from '../services/api';
import './Login.css';

export default function Login({ isDarkMode, onToggleTheme, onLoginSuccess, onSwitchToRegister, onSwitchToForgot }) {
  const [localDarkMode, setLocalDarkMode] = useState(() => getSavedThemeMode());
  const resolvedDarkMode = typeof isDarkMode === 'boolean' ? isDarkMode : localDarkMode;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    saveThemeMode(resolvedDarkMode);
  }, [resolvedDarkMode]);

  useEffect(() => {
    const unsubscribe = subscribeThemeChange((nextDark) => {
      setLocalDarkMode(Boolean(nextDark));
    });
    return unsubscribe;
  }, []);

  const handleThemeToggleClick = () => {
    if (typeof onToggleTheme === 'function') {
      onToggleTheme();
      return;
    }
    setLocalDarkMode((prev) => !prev);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const userData = await loginUser({ username: email, password });

      console.log('Login Success:', userData);
      if (onLoginSuccess) {
        onLoginSuccess(userData);
      }
    } catch (err) {
      setError(err?.message || 'Invalid email or password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`auth-container ${resolvedDarkMode ? 'dark-theme' : ''}`}>
      <div className="auth-left-panel">
        <div className="auth-brand-header">
          <div className="auth-logo-box">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 3v18h18" />
              <path d="M18 17V9" />
              <path d="M13 17V5" />
              <path d="M8 17v-3" />
            </svg>
          </div>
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
            <div className="auth-mini-avatar">AM</div>
            <div className="auth-mini-avatar">JL</div>
            <div className="auth-mini-avatar">SK</div>
          </div>
          <span className="auth-students-text">Join 2,400+ focused students</span>
        </div>
      </div>

      <div className="auth-right-panel">
        <button
          className="auth-theme-toggle"
          onClick={handleThemeToggleClick}
          type="button"
          title="Toggle Theme"
        >
          {resolvedDarkMode ? (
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
            <span className="auth-welcome-back">WELCOME BACK</span>
            <h2>Sign in to ExamErp</h2>
            <p>Pick up where you left off and keep your study plan moving.</p>
          </div>

          <div className="auth-tabs">
            <button className="auth-tab-btn active" type="button">Sign in</button>
            <button className="auth-tab-btn" type="button" onClick={onSwitchToRegister}>Create account</button>
          </div>

          {error && <div style={{ color: '#ef4444', fontSize: '15px', marginBottom: '12px', textAlign: 'center' }}>{error}</div>}

          <form className="auth-form" onSubmit={handleSubmit}>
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
              <div className="auth-label-row">
                <label>Password</label>
                <button type="button" className="forgot-link" onClick={onSwitchToForgot}>Forgot password?</button>
              </div>
              <div className="password-input-wrapper">
                <input
                  type={showPassword ? 'text' : 'password'}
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
            </div>

            <button type="submit" className="auth-submit-btn" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign in to dashboard'} <span>→</span>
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