import { useState } from 'react';
import { forgotPassword, resetPassword } from '../services/api';
import './Login.css';

export default function ForgotPassword({ isDarkMode, onToggleTheme, onSwitchToLogin }) {
  const [step, setStep] = useState('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequestCode = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const res = await forgotPassword({ email: email.trim() });
      setMessage(res.message || 'A 6-digit reset code has been sent to your email.');
      setStep('reset');
    } catch (err) {
      setError(err.message || 'An error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const res = await forgotPassword({ email: email.trim() });
      setMessage(res.message || 'A new 6-digit reset code has been sent.');
    } catch (err) {
      setError(err.message || 'Failed to resend reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');

    const cleanCode = code.trim();
    if (!cleanCode || cleanCode.length < 6) {
      setError('Please enter the 6-digit reset code.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await resetPassword({
        email: email.trim(),
        code: cleanCode,
        newPassword,
      });
      setMessage(res.message || 'Password reset successful! You can now sign in.');
      setCode('');
      setNewPassword('');
      setConfirmPassword('');
      setStep('done');
    } catch (err) {
      setError(err.message || 'Invalid or expired reset code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`auth-container auth-single-panel ${isDarkMode ? 'dark-theme' : ''}`}>
      <div className="auth-right-panel" style={{ width: '100%', maxWidth: '100%', margin: '0 auto' }}>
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
            <span className="auth-welcome-back">ACCOUNT RECOVERY</span>
            <h2>{step === 'reset' ? 'Enter reset code' : step === 'done' ? 'Password updated' : 'Forgot password?'}</h2>
            <p>
              {step === 'request'
                ? 'Enter your email address and we will send a 6-digit code to reset your password.'
                : step === 'reset'
                ? `Enter the 6-digit code sent to ${email.trim()} and choose a new password.`
                : 'Your password has been updated. Sign in with your new credentials.'}
            </p>
          </div>

          {message && <div style={{ color: '#10b981', fontSize: '14px', marginBottom: '12px', textAlign: 'center' }}>{message}</div>}
          {error && <div style={{ color: '#ef4444', fontSize: '14px', marginBottom: '12px', textAlign: 'center' }}>{error}</div>}

          {step === 'request' && (
            <form onSubmit={handleRequestCode} className="auth-form">
              <div className="auth-input-group">
                <label>Email address</label>
                <input 
                  type="email" 
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required 
                />
              </div>

              <button type="submit" className="auth-submit-btn" disabled={loading}>
                {loading ? 'Sending...' : 'Send reset code'} <span>→</span>
              </button>
            </form>
          )}

          {step === 'reset' && (
            <form onSubmit={handleResetSubmit} className="auth-form">
              <div className="auth-input-group">
                <label>6-digit reset code</label>
                <input
                  type="text"
                  name="resetCode"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="e.g., 482910"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </div>

              <div className="auth-input-group">
                <label>New password</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="newPassword"
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={8}
                    required
                    style={{ width: '100%', boxSizing: 'border-box', paddingRight: '56px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#6366f1',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <div className="auth-input-group">
                <label>Confirm new password</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </div>

              <button type="submit" className="auth-submit-btn" disabled={loading}>
                {loading ? 'Updating...' : 'Reset password'} <span>→</span>
              </button>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMessage('');
                    setStep('request');
                  }}
                  style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '13px' }}
                >
                  Change email
                </button>
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={loading}
                  style={{ background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
                >
                  Resend code
                </button>
              </div>
            </form>
          )}

          {step === 'done' && (
            <button
              type="button"
              className="auth-submit-btn"
              onClick={onSwitchToLogin}
            >
              Go to Sign in <span>→</span>
            </button>
          )}

          <div style={{ textAlign: 'center', marginTop: '20px' }}>
            <button 
              type="button" 
              onClick={onSwitchToLogin}
              style={{ background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer', fontSize: '14px', fontWeight: '500' }}
            >
              ← Back to Sign in
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}