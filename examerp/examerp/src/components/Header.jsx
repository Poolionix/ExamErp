import React, { useState, useRef, useEffect } from 'react';
import './Header.css';

export default function Header({ darkMode, setDarkMode, onLogout, currentUser }) {
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getUserProfile = () => {
    let raw = currentUser?.fullName || currentUser?.name || currentUser?.username || 'Student User';
    
    if (raw.includes('@')) {
      raw = raw.split('@')[0];
    }

    let spaced = raw.replace(/([A-Z])/g, ' $1').replace(/[._\-]/g, ' ').trim();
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

  const { fullName, initials } = getUserProfile();

  return (
    <header className="header-container">
      <div className="header-left">
        <span className="course-tag">Welcome to ExamErp</span>
      </div>

      <div className="header-right">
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

        <div className="user-profile-container" ref={dropdownRef}>
          <div 
            className="user-profile" 
            onClick={() => setShowDropdown(!showDropdown)}
          >
            <div className="user-avatar-small">{initials}</div>
          </div>

          {showDropdown && (
            <div className="fb-dropdown-menu">
              <div 
                className="fb-profile-card" 
                onClick={() => { alert('Account Information clicked'); setShowDropdown(false); }}
              >
                <div className="fb-avatar-large">{initials}</div>
                <div className="fb-profile-info">
                  <span className="fb-profile-name">{fullName}</span>
                  <span className="fb-profile-sub">See your profile</span>
                </div>
              </div>

              <div className="fb-divider"></div>

              <button className="fb-dropdown-item" onClick={() => { alert('Account Information clicked'); setShowDropdown(false); }}>
                Account Information
              </button>
              
              <button className="fb-dropdown-item" onClick={() => { alert('Settings clicked'); setShowDropdown(false); }}>
                Settings
              </button>

              <button className="fb-dropdown-item" onClick={() => { alert('Preferences clicked'); setShowDropdown(false); }}>
                Preferences
              </button>

              <button className="fb-dropdown-item" onClick={() => { alert('History clicked'); setShowDropdown(false); }}>
                History
              </button>

              <button className="fb-dropdown-item" onClick={() => { alert('Account Management clicked'); setShowDropdown(false); }}>
                Account Management
              </button>

              <div className="fb-divider"></div>

              <button className="fb-dropdown-item logout" onClick={onLogout}>
                Log out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}