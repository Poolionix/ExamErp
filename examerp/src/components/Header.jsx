import { useEffect, useMemo, useRef, useState } from 'react';
import { subscribeConfidenceUpdates } from '../utils/confidenceStore';
import {
  buildAutomatedReminders,
  dismissReminderIds,
  getBrowserAlertsEnabled,
  getDismissedReminderIds,
  setBrowserAlertsEnabled,
  triggerBrowserNotifications,
} from '../utils/reminderUtils';
import './Header.css';

export default function Header({
  darkMode,
  setDarkMode,
  currentUser,
  setCurrentView,
  exams = [],
  onToggleMobileMenu,
}) {
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [syncTick, setSyncTick] = useState(0);
  const [dismissedIds, setDismissedIds] = useState(() => getDismissedReminderIds());
  const [browserAlertsOn, setBrowserAlertsOn] = useState(() => getBrowserAlertsEnabled());
  const [permissionNote, setPermissionNote] = useState('');
  const notifContainerRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    const bump = () => setSyncTick((t) => t + 1);
    const unsubConfidence = subscribeConfidenceUpdates(bump);

    window.addEventListener('examerp:study-blocks-updated', bump);
    window.addEventListener('examerp:schedule-updated', bump);
    window.addEventListener('examerp:exam-profiles-updated', bump);
    window.addEventListener('examerp:exam-ended', bump);
    window.addEventListener('storage', bump);
    window.addEventListener('focus', bump);

    return () => {
      clearInterval(timer);
      unsubConfidence();
      window.removeEventListener('examerp:study-blocks-updated', bump);
      window.removeEventListener('examerp:schedule-updated', bump);
      window.removeEventListener('examerp:exam-profiles-updated', bump);
      window.removeEventListener('examerp:exam-ended', bump);
      window.removeEventListener('storage', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(event.target)) {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const reminders = useMemo(() => {
    void syncTick;
    return buildAutomatedReminders(exams, now);
  }, [exams, now, syncTick]);

  useEffect(() => {
    if (browserAlertsOn) {
      triggerBrowserNotifications(reminders);
    }
  }, [reminders, browserAlertsOn]);

  const unreadReminders = reminders.filter((r) => !dismissedIds.includes(r.id));
  const unreadCount = unreadReminders.length;

  const handleToggleBrowserAlerts = async () => {
    setPermissionNote('');
    if (browserAlertsOn) {
      setBrowserAlertsEnabled(false);
      setBrowserAlertsOn(false);
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermissionNote('Browser notifications are not supported here.');
      return;
    }

    let perm = window.Notification.permission;
    if (perm === 'default') {
      perm = await window.Notification.requestPermission();
    }

    if (perm === 'granted') {
      setBrowserAlertsEnabled(true);
      setBrowserAlertsOn(true);
      triggerBrowserNotifications(reminders);
    } else {
      setBrowserAlertsEnabled(false);
      setBrowserAlertsOn(false);
      setPermissionNote('Allow notifications in browser settings to receive desktop alerts.');
    }
  };

  const handleMarkAllRead = () => {
    const ids = reminders.map((r) => r.id);
    dismissReminderIds(ids);
    setDismissedIds(getDismissedReminderIds());
  };

  const handleReminderClick = (item) => {
    dismissReminderIds([item.id]);
    setDismissedIds(getDismissedReminderIds());
    setIsNotifOpen(false);
    if (item.targetView && setCurrentView) {
      setCurrentView(item.targetView);
    }
  };

  const getUserProfile = () => {
    const combinedName = `${currentUser?.firstName || currentUser?.first_name || ''} ${
      currentUser?.lastName || currentUser?.last_name || ''
    }`.trim();

    let raw =
      currentUser?.fullName ||
      currentUser?.full_name ||
      currentUser?.name ||
      combinedName ||
      (currentUser?.username && !currentUser.username.includes('@')
        ? currentUser.username
        : '') ||
      'Student User';

    let spaced = raw.replace(/([A-Z])/g, ' $1').replace(/[._-]/g, ' ').trim();
    const words = spaced.split(/\s+/).filter(Boolean);

    let initials = 'SU';
    let fullDisplayName = 'Student User';

    if (words.length >= 2) {
      initials = (words[0][0] + words[1][0]).toUpperCase();
      fullDisplayName = words.map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    } else if (words.length === 1) {
      let word = words[0];
      initials = word.substring(0, 2).toUpperCase();
      fullDisplayName = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }

    return { fullName: fullDisplayName, initials };
  };

  const { initials } = getUserProfile();
  const formattedHeaderDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <header className="header-container">
      <div className="header-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={() => onToggleMobileMenu && onToggleMobileMenu()}
          aria-label="Open navigation menu"
          title="Menu"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
        </button>
        <div>
          <div className="header-welcome-title">Welcome to ExamErp</div>
          <div className="header-welcome-sub">{formattedHeaderDate} &bull; Student workspace</div>
        </div>
      </div>

      <div className="header-right">
        <div className="notif-wrapper" ref={notifContainerRef}>
          <button
            className="notif-toggle-btn"
            onClick={() => setIsNotifOpen((prev) => !prev)}
            type="button"
            title="Study Reminders"
            aria-label="Study Reminders"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
            </svg>
            {unreadCount > 0 && (
              <span className="notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
            )}
          </button>

          {isNotifOpen && (
            <div className="notif-dropdown-menu">
              <div className="notif-dropdown-head">
                <div>
                  <div className="notif-dropdown-title">Study reminders</div>
                  <div className="notif-dropdown-sub">
                    {unreadCount > 0 ? `${unreadCount} active alert${unreadCount === 1 ? '' : 's'}` : 'All caught up'}
                  </div>
                </div>
                {reminders.length > 0 && unreadCount > 0 && (
                  <button type="button" className="notif-mark-read-btn" onClick={handleMarkAllRead}>
                    Mark all read
                  </button>
                )}
              </div>

              <div className="notif-alerts-toggle-row">
                <span>Desktop notifications</span>
                <button
                  type="button"
                  className={`notif-switch-btn ${browserAlertsOn ? 'on' : ''}`}
                  onClick={handleToggleBrowserAlerts}
                >
                  {browserAlertsOn ? 'On' : 'Enable'}
                </button>
              </div>

              {permissionNote && (
                <div className="notif-permission-note">{permissionNote}</div>
              )}

              <div className="notif-list">
                {reminders.length === 0 ? (
                  <div className="notif-empty">
                    No upcoming blocks or urgent deadlines right now.
                  </div>
                ) : (
                  reminders.map((item) => {
                    const isRead = dismissedIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`notif-item ${item.urgency} ${isRead ? 'is-read' : ''}`}
                        onClick={() => handleReminderClick(item)}
                      >
                        <span className={`notif-dot ${item.urgency}`} />
                        <div className="notif-item-body">
                          <div className="notif-item-title">{item.title}</div>
                          <div className="notif-item-detail">{item.detail}</div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <button 
          className="theme-toggle-btn" 
          onClick={() => setDarkMode(!darkMode)}
          type="button"
          title="Toggle Theme"
        >
          {darkMode ? (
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

        <div className="user-profile-container">
          <div 
            className="user-profile" 
            onClick={() => setCurrentView && setCurrentView('profile')}
            title="My Profile"
            style={{ cursor: 'pointer' }}
          >
            <div className="user-avatar-small">{initials}</div>
          </div>
        </div>
      </div>
    </header>
  );
}