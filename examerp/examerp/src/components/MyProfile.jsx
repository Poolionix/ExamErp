import { useState, useEffect } from 'react';
import { changePassword } from '../services/api';
import { getItemConfidence, subscribeConfidenceUpdates } from '../utils/confidenceStore';

export default function MyProfile({ currentUser, exams = [] }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [, setConfidenceTick] = useState(0);

  useEffect(() => {
    const unsubscribe = subscribeConfidenceUpdates(() => {
      setConfidenceTick((t) => t + 1);
    });
    return unsubscribe;
  }, []);

  const combinedName = `${currentUser?.firstName || currentUser?.first_name || ''} ${
    currentUser?.lastName || currentUser?.last_name || ''
  }`.trim();

  const rawName =
    currentUser?.fullName ||
    currentUser?.full_name ||
    currentUser?.name ||
    combinedName ||
    (currentUser?.username && !currentUser.username.includes('@')
      ? currentUser.username
      : '') ||
    'Student User';

  const fullName = rawName.trim() || 'Student User';
  const email =
    currentUser?.email ||
    (currentUser?.username && currentUser.username.includes('@')
      ? currentUser.username
      : '') ||
    'No email provided';

  const initials =
    fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || 'SU';

  const totalConfidence =
    exams.length > 0
      ? Math.round(
          exams.reduce((acc, item) => {
            const id = item?.materialId ?? item?.id;
            const stored = getItemConfidence('material', id, null);
            const val = typeof stored === 'number' ? stored : 0;
            return acc + val;
          }, 0) / exams.length
        )
      : 0;

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setStatusMessage('');
    setIsError(false);

    if (!currentPassword) {
      setIsError(true);
      setStatusMessage('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setIsError(true);
      setStatusMessage('New password must be at least 8 characters.');
      return;
    }
    if (!currentUser?.id) {
      setIsError(true);
      setStatusMessage('User ID not found. Please log in again.');
      return;
    }

    setIsUpdating(true);
    try {
      const res = await changePassword(currentUser.id, {
        currentPassword,
        newPassword,
      });
      setIsError(false);
      setStatusMessage(res.message || 'Password updated successfully!');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setIsError(true);
      setStatusMessage(err.message || 'Failed to update password.');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="profile-page" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <style>{`
        .profile-grid-layout {
          display: grid;
          grid-template-columns: minmax(260px, 320px) 1fr;
          gap: 1.5rem;
          align-items: start;
        }
        .profile-info-grid,
        .profile-password-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 1.25rem;
        }
        .profile-password-grid {
          gap: 1rem;
          margin-bottom: 1rem;
        }
        @media (max-width: 820px) {
          .profile-grid-layout {
            grid-template-columns: 1fr;
          }
        }
        @media (max-width: 600px) {
          .profile-info-grid,
          .profile-password-grid {
            grid-template-columns: 1fr;
          }
          .profile-update-btn {
            width: 100%;
          }
        }
      `}</style>
      <div className="profile-header-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem' }}>My profile</h1>
          <p style={{ margin: '0.25rem 0 0', opacity: 0.75 }}>
            Manage your personal information and account security.
          </p>
        </div>
      </div>

      <div className="profile-grid profile-grid-layout">
        <div
          className="profile-card"
          style={{
            borderRadius: '16px',
            padding: '1.75rem',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '72px',
              height: '72px',
              borderRadius: '18px',
              backgroundColor: '#3730a3',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '1.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1rem',
            }}
          >
            {initials}
          </div>

          <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.25rem' }}>{fullName}</h2>
          <p style={{ margin: '0 0 1rem', fontSize: '0.9rem', opacity: 0.75 }}>{email}</p>

          <div
            style={{
              display: 'inline-block',
              padding: '0.3rem 0.75rem',
              borderRadius: '999px',
              fontSize: '0.8rem',
              fontWeight: 600,
              backgroundColor: 'rgba(16, 185, 129, 0.15)',
              color: '#10b981',
              marginBottom: '1.25rem',
            }}
          >
            Verified student
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.75rem',
              borderTop: '1px solid rgba(148, 163, 184, 0.2)',
              paddingTop: '1rem',
            }}
          >
            <div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{exams.length}</div>
              <div style={{ fontSize: '0.78rem', opacity: 0.7 }}>Materials</div>
            </div>
            <div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{totalConfidence}%</div>
              <div style={{ fontSize: '0.78rem', opacity: 0.7 }}>Readiness</div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div
            className="profile-card"
            style={{
              borderRadius: '16px',
              padding: '1.5rem',
              border: '1px solid rgba(148, 163, 184, 0.25)',
            }}
          >
            <h3 style={{ margin: '0 0 0.25rem' }}>Account information</h3>
            <p style={{ margin: '0 0 1.25rem', fontSize: '0.9rem', opacity: 0.75 }}>
              Your ExamErp account details.
            </p>

            <div className="profile-info-grid">
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', opacity: 0.65 }}>
                  FULL NAME
                </div>
                <div style={{ marginTop: '0.35rem', fontWeight: 600 }}>{fullName}</div>
              </div>

              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', opacity: 0.65 }}>
                  EMAIL
                </div>
                <div style={{ marginTop: '0.35rem', fontWeight: 600, wordBreak: 'break-word' }}>{email}</div>
              </div>
            </div>
          </div>

          <form
            onSubmit={handlePasswordSubmit}
            className="profile-card"
            style={{
              borderRadius: '16px',
              padding: '1.5rem',
              border: '1px solid rgba(148, 163, 184, 0.25)',
            }}
          >
            <h3 style={{ margin: '0 0 0.25rem' }}>Change password</h3>
            <p style={{ margin: '0 0 1.25rem', fontSize: '0.9rem', opacity: 0.75 }}>
              Update your password to keep your study data secure.
            </p>

            <div className="profile-password-grid">
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                  Current password
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: 'transparent',
                    color: 'inherit',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                  New password
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: 'transparent',
                    color: 'inherit',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            {statusMessage && (
              <p
                style={{
                  margin: '0 0 0.85rem',
                  fontSize: '0.85rem',
                  fontWeight: 500,
                  color: isError ? '#ef4444' : '#10b981',
                }}
              >
                {statusMessage}
              </p>
            )}

            <button
              type="submit"
              className="profile-update-btn"
              disabled={isUpdating}
              style={{
                padding: '0.65rem 1.15rem',
                borderRadius: '10px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                backgroundColor: '#312e81',
                color: '#ffffff',
                fontWeight: 600,
                cursor: isUpdating ? 'not-allowed' : 'pointer',
                opacity: isUpdating ? 0.7 : 1,
              }}
            >
              {isUpdating ? 'Updating...' : 'Update password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}