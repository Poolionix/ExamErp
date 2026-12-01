import { useState } from 'react';
import { registerUser } from '../services/api';
import './Register.css';

const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER_CHARS = 'abcdefghijkmnopqrstuvwxyz';
const DIGIT_CHARS = '23456789';
const SYMBOL_CHARS = '!@#$%^&*_-+=';
const ALL_PASSWORD_CHARS = UPPER_CHARS + LOWER_CHARS + DIGIT_CHARS + SYMBOL_CHARS;

function randomIndex(max) {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return arr[0] % max;
  }
  return Math.floor(Math.random() * max);
}

function generateStrongPassword(length = 14) {
  const required = [
    UPPER_CHARS[randomIndex(UPPER_CHARS.length)],
    LOWER_CHARS[randomIndex(LOWER_CHARS.length)],
    DIGIT_CHARS[randomIndex(DIGIT_CHARS.length)],
    SYMBOL_CHARS[randomIndex(SYMBOL_CHARS.length)],
  ];
  const chars = [...required];
  while (chars.length < length) {
    chars.push(ALL_PASSWORD_CHARS[randomIndex(ALL_PASSWORD_CHARS.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function evaluatePasswordStrength(pwd) {
  if (!pwd) {
    return null;
  }
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score += 1;
  if (/\d/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (pwd.length < 8 || score <= 2) {
    return { label: 'Weak', tone: 'weak', percent: 30 };
  }
  if (score === 3) {
    return { label: 'Fair', tone: 'fair', percent: 55 };
  }
  if (score === 4) {
    return { label: 'Good', tone: 'good', percent: 80 };
  }
  return { label: 'Strong', tone: 'strong', percent: 100 };
}

export default function Register({ isDarkMode, onToggleTheme, onRegisterSuccess, onSwitchToLogin }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordMode, setPasswordMode] = useState('custom');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const strength = evaluatePasswordStrength(password);

  const handlePasswordModeChange = (mode) => {
    setPasswordMode(mode);
    setCopiedPassword(false);
    if (mode === 'auto') {
      const strongPwd = generateStrongPassword(14);
      setPassword(strongPwd);
      setShowPassword(true);
    } else {
      setPassword('');
      setShowPassword(false);
    }
  };

  const handleRegeneratePassword = () => {
    const strongPwd = generateStrongPassword(14);
    setPassword(strongPwd);
    setShowPassword(true);
    setCopiedPassword(false);
  };

  const handleCopyPassword = async () => {
    if (!password || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(password);
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 2000);
    } catch (err) {
      void err;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (!agreed) {
      alert('Please agree to the terms and privacy policy.');
      return;
    }

    const cleanFullName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    setError('');
    setLoading(true);

    try {
      const userData = await registerUser({
        fullName: cleanFullName,
        username: cleanEmail,
        email: cleanEmail,
        password,
        role: "STUDENT"
      });

      console.log("Register Success:", userData);
      if (onRegisterSuccess) {
        onRegisterSuccess(userData);
      }
    } catch (err) {
      setError(err?.message || 'An account with this email already exists.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`auth-container ${isDarkMode ? 'dark-theme' : ''}`}>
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

          {error && <div className="auth-error-banner" role="alert">{error}</div>}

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
              <div className="pw-label-row">
                <label>Password</label>
              </div>
              <div className="pw-mode-toggle" role="group" aria-label="Password creation mode">
                <button
                  type="button"
                  className={`pw-mode-btn ${passwordMode === 'custom' ? 'active' : ''}`}
                  onClick={() => handlePasswordModeChange('custom')}
                >
                  Choose my own
                </button>
                <button
                  type="button"
                  className={`pw-mode-btn ${passwordMode === 'auto' ? 'active' : ''}`}
                  onClick={() => handlePasswordModeChange('auto')}
                >
                  Auto-generate strong
                </button>
              </div>
              <div className="password-input-wrapper">
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder={passwordMode === 'auto' ? "Strong password generated" : "At least 8 characters"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setCopiedPassword(false);
                  }}
                  autoComplete="new-password"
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
              {passwordMode === 'auto' && (
                <div className="pw-auto-actions">
                  <span className="pw-auto-badge">Strong password ready</span>
                  <div className="pw-auto-btns">
                    <button type="button" className="pw-mini-btn" onClick={handleRegeneratePassword}>
                      Regenerate
                    </button>
                    <button type="button" className="pw-mini-btn" onClick={handleCopyPassword}>
                      {copiedPassword ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
              {strength && (
                <div className="pw-strength-row">
                  <div className="pw-strength-track">
                    <div
                      className={`pw-strength-fill ${strength.tone}`}
                      style={{ width: `${strength.percent}%` }}
                    />
                  </div>
                  <span className={`pw-strength-label ${strength.tone}`}>{strength.label}</span>
                </div>
              )}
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