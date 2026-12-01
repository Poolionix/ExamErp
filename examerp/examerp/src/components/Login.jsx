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
    } catch {
      setError('Invalid email or password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`auth-container ${resolvedDarkMode ? 'dark-theme' : ''}`}>
      <style>{`
        .auth-container {
          min-height: 100vh;
          width: 100%;
          display: grid;
          grid-template-columns: 1.08fr 1fr;
          background-color: #f8fafc;
          color: #0f172a;
          box-sizing: border-box;
        }

        .auth-container.dark-theme {
          background-color: #090d16;
          color: #f8fafc;
        }

        .auth-left-panel {
          background: radial-gradient(circle at 85% 15%, #2b1a6e 0%, #17123b 48%, #0b0d1f 100%);
          color: #ffffff;
          padding: 3rem 3.5rem;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 2.5rem;
          box-sizing: border-box;
        }

        .auth-brand-header {
          display: flex;
          align-items: center;
          gap: 14px;
        }

        .auth-logo-box {
          width: 56px;
          height: 56px;
          border-radius: 16px;
          background: linear-gradient(135deg, #5b52f7 0%, #4338ca 100%);
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 10px 24px rgba(79, 70, 229, 0.35);
          flex-shrink: 0;
        }

        .auth-brand-text {
          display: flex;
          flex-direction: column;
          gap: 3px;
        }

        .auth-brand-title {
          font-size: 1.45rem;
          font-weight: 800;
          letter-spacing: -0.02em;
          color: #ffffff;
          line-height: 1.15;
        }

        .auth-brand-subtitle {
          font-size: 0.78rem;
          font-weight: 700;
          letter-spacing: 0.1em;
          color: #a5b4fc;
          text-transform: uppercase;
        }

        .auth-hero-content {
          max-width: 580px;
        }

        .auth-badge {
          display: inline-block;
          font-size: 0.78rem;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #ddd6fe;
          background: rgba(139, 92, 246, 0.16);
          border: 1px solid rgba(167, 139, 250, 0.25);
          padding: 0.42rem 0.95rem;
          border-radius: 999px;
          margin-bottom: 1.4rem;
        }

        .auth-hero-heading {
          font-size: 3.35rem;
          font-weight: 800;
          line-height: 1.1;
          letter-spacing: -0.03em;
          color: #ffffff;
          margin: 0 0 1.15rem 0;
        }

        .auth-hero-desc {
          font-size: 1.15rem;
          line-height: 1.58;
          color: #cbd5e1;
          margin: 0 0 2.2rem 0;
          max-width: 520px;
        }

        .auth-stats-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }

        .auth-stat-card {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.11);
          border-radius: 16px;
          padding: 1.2rem 1.25rem;
          display: flex;
          flex-direction: column;
          gap: 6px;
          backdrop-filter: blur(6px);
        }

        .auth-stat-value {
          font-size: 1.7rem;
          font-weight: 800;
          color: #ffffff;
          line-height: 1.15;
        }

        .auth-stat-label {
          font-size: 0.88rem;
          color: #cbd5e1;
          font-weight: 500;
        }

        .auth-footer-students {
          display: flex;
          align-items: center;
          gap: 14px;
        }

        .auth-avatars-group {
          display: flex;
          align-items: center;
        }

        .auth-mini-avatar {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          background: #4f46e5;
          border: 2px solid #141033;
          color: #ffffff;
          font-size: 0.78rem;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-left: -9px;
        }

        .auth-mini-avatar:first-child {
          margin-left: 0;
        }

        .auth-students-text {
          font-size: 0.98rem;
          color: #e2e8f0;
          font-weight: 500;
        }

        .auth-right-panel {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 2.5rem;
          background-color: #ffffff;
          color: #0f172a;
          box-sizing: border-box;
        }

        .auth-container.dark-theme .auth-right-panel {
          background-color: #0b101d;
          color: #f8fafc;
        }

        .auth-theme-toggle {
          position: absolute;
          top: 24px;
          right: 24px;
          width: 42px;
          height: 42px;
          border-radius: 10px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #0f172a;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }

        .auth-container.dark-theme .auth-theme-toggle {
          background: #111827;
          border-color: #1e293b;
          color: #f8fafc;
        }

        .auth-form-wrapper {
          width: 100%;
          max-width: 430px;
        }

        .auth-welcome-back {
          font-size: 0.78rem;
          font-weight: 700;
          letter-spacing: 0.08em;
          color: #6366f1;
          display: block;
          margin-bottom: 6px;
        }

        .auth-form-header h2 {
          margin: 0 0 8px 0;
          font-size: 2.05rem;
          font-weight: 800;
          line-height: 1.15;
        }

        .auth-form-header p {
          margin: 0 0 22px 0;
          font-size: 1rem;
          line-height: 1.5;
          color: #64748b;
        }

        .auth-container.dark-theme .auth-form-header p {
          color: #94a3b8;
        }

        .auth-tabs {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 6px;
          background: #f1f5f9;
          padding: 4px;
          border-radius: 12px;
          margin-bottom: 18px;
        }

        .auth-container.dark-theme .auth-tabs {
          background: #111827;
        }

        .auth-tab-btn {
          border: none;
          background: transparent;
          padding: 9px 12px;
          border-radius: 9px;
          font-size: 0.92rem;
          font-weight: 600;
          color: #64748b;
          cursor: pointer;
        }

        .auth-tab-btn.active {
          background: #ffffff;
          color: #0f172a;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
        }

        .auth-container.dark-theme .auth-tab-btn.active {
          background: #1e293b;
          color: #ffffff;
        }

        .auth-form {
          display: flex;
          flex-direction: column;
          gap: 15px;
        }

        .auth-input-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .auth-input-group label {
          font-size: 0.9rem;
          font-weight: 600;
        }

        .auth-label-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .forgot-link {
          background: transparent;
          border: none;
          color: #6366f1;
          font-size: 0.85rem;
          font-weight: 600;
          cursor: pointer;
          padding: 0;
        }

        .auth-input-group input {
          width: 100%;
          padding: 11px 13px;
          border-radius: 10px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #0f172a;
          font-size: 0.98rem;
          box-sizing: border-box;
        }

        .auth-container.dark-theme .auth-input-group input {
          background: #111827;
          border-color: #273249;
          color: #f8fafc;
        }

        .password-input-wrapper {
          position: relative;
          display: flex;
          align-items: center;
        }

        .password-input-wrapper input {
          padding-right: 42px;
        }

        .eye-btn {
          position: absolute;
          right: 10px;
          background: transparent;
          border: none;
          color: #64748b;
          cursor: pointer;
          display: flex;
          align-items: center;
        }

        .auth-submit-btn {
          margin-top: 6px;
          width: 100%;
          padding: 12px 16px;
          border-radius: 10px;
          border: none;
          background: #4f46e5;
          color: #ffffff;
          font-size: 1rem;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }

        .auth-submit-btn:hover {
          background: #4338ca;
        }

        .auth-security-note {
          margin-top: 16px;
          font-size: 0.82rem;
          line-height: 1.45;
          color: #64748b;
          text-align: center;
        }

        .auth-container.dark-theme .auth-security-note {
          color: #94a3b8;
        }

        @media (max-width: 900px) {
          .auth-container {
            grid-template-columns: 1fr;
          }

          .auth-left-panel {
            padding: 2.25rem 1.5rem;
          }

          .auth-hero-heading {
            font-size: 2.45rem;
          }

          .auth-hero-desc {
            font-size: 1.05rem;
          }

          .auth-right-panel {
            padding: 3.5rem 1.25rem 2.5rem;
          }
        }

        @media (max-width: 480px) {
          .auth-stats-grid {
            grid-template-columns: 1fr;
          }

          .auth-hero-heading {
            font-size: 2.05rem;
          }

          .auth-form-header h2 {
            font-size: 1.7rem;
          }
        }
      `}</style>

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