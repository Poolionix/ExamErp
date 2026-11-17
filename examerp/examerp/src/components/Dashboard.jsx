import React from 'react';
import './Dashboard.css';

export default function Dashboard({ exams, setCurrentView, currentUser }) {
  let raw = currentUser?.fullName || currentUser?.name || currentUser?.username || 'User';
  
  if (raw.includes('@')) {
    raw = raw.split('@')[0];
  }
  
  let spaced = raw.replace(/([A-Z])/g, ' $1').replace(/[._\-]/g, ' ').trim();
  const words = spaced.split(/\s+/).filter(Boolean);

  let displayName = 'User';
  if (words.length > 1) {
    const firstNames = words.slice(0, words.length - 1);
    displayName = firstNames.map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  } else if (words.length === 1) {
    displayName = words[0].charAt(0).toUpperCase() + words[0].slice(1).toLowerCase();
  }

  // Kwentahon nato ang overall readiness average gikan sa mga exams/materials sa database
  const totalConfidence = exams && exams.length > 0 
    ? exams.reduce((acc, curr) => acc + (curr.confidence || 50), 0) 
    : 0;
  const overallReadiness = exams && exams.length > 0 ? Math.round(totalConfidence / exams.length) : 0;

  return (
    <div className="dashboard-content">
      <div className="dash-top-header">
        <div className="dash-greeting-box">
          <span className="dash-date">Tuesday, May 14</span>
          <h1>Good Day, {displayName}</h1>
          <p>Your exams are getting closer. Let's focus on what matters most.</p>
        </div>
        <button className="dash-study-plan-btn" type="button" onClick={() => setCurrentView && setCurrentView('calendar')}>
          <span>📅</span> View study plan
        </button>
      </div>

      <div className="dash-next-exam-banner">
        <div className="dash-next-exam-info">
          <div className="dash-next-exam-tag">
            <span>⏱</span> NEXT EXAM
          </div>
          <h2>{exams && exams.length > 0 ? exams[0].name : 'No upcoming exams'}</h2>
          <p>{exams && exams.length > 0 ? `${exams[0].code} • Uploaded material` : 'Add materials to begin'}</p>
        </div>
        <div className="dash-countdown-group">
          <div className="dash-countdown-box">
            <span className="dash-countdown-num">09</span>
            <span className="dash-countdown-label">DAYS</span>
          </div>
          <div className="dash-countdown-box">
            <span className="dash-countdown-num">14</span>
            <span className="dash-countdown-label">HRS</span>
          </div>
          <div className="dash-countdown-box">
            <span className="dash-countdown-num">32</span>
            <span className="dash-countdown-label">MIN</span>
          </div>
        </div>
      </div>

      <div className="dash-middle-grid">
        <div className="dash-card overall-readiness-card">
          <div className="dash-card-header-row">
            <div>
              <h3>Overall readiness</h3>
              <p>Across all upcoming exams</p>
            </div>
            <span className="dash-readiness-percent">{overallReadiness}%</span>
          </div>
          <div className="dash-progress-track">
            <div className="dash-progress-fill" style={{ width: `${overallReadiness}%` }}></div>
          </div>
          <div className="dash-card-footer-row">
            <span className="dash-status-text">Needs attention</span>
            <span className="dash-status-ready">Exam ready</span>
          </div>
        </div>

        <div className="dash-card high-priority-card">
          <div className="dash-hp-left-bar"></div>
          <div className="dash-hp-content">
            <div className="dash-hp-tag">
              <span>⚠️</span> HIGH PRIORITY
            </div>
            <h4>{exams && exams.length > 0 ? exams[0].name : 'Get Started'}</h4>
            <p>Low confidence and likely to appear in your tests.</p>
            <button className="dash-practice-btn" type="button" onClick={() => setCurrentView && setCurrentView('quiz')}>
              Practice now <span>→</span>
            </button>
          </div>
        </div>
      </div>

      <div className="dash-section-header">
        <h3>Course readiness</h3>
        <a href="#all-materials" onClick={(e) => { e.preventDefault(); setCurrentView && setCurrentView('materials'); }}>View all materials</a>
      </div>

      <div className="dash-courses-grid">
        {(!exams || exams.length === 0) ? (
          <p style={{ color: '#64748b', padding: '1rem 0' }}>No materials found. Add materials to see course readiness.</p>
        ) : (
          exams.map((ex) => (
            <div key={ex.id || ex.materialId} className="dash-card course-card">
              <div className="course-card-top">
                <span className="course-badge cs">{ex.code || ex.courseCode || 'FILE'}</span>
                <span className="course-date">{ex.date || '2026-06-01'}</span>
              </div>
              <h4>{ex.name || ex.fileName}</h4>
              <div className="course-progress-info">
                <span>Confidence</span>
                <span className="course-percent">{ex.confidence || 50}%</span>
              </div>
              <div className="dash-progress-track small">
                <div className="dash-progress-fill purple" style={{ width: `${ex.confidence || 50}%` }}></div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}