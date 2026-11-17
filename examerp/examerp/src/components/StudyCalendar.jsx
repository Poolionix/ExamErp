import React, { useState } from 'react';

export default function StudyCalendar({ isDarkMode, onAddStudyBlock }) {
  const [currentWeekIndex, setCurrentWeekIndex] = useState(0);

  const weeksData = [
    {
      range: 'November 9 – 15, 2026',
      days: [
        {
          name: 'MON 9',
          active: false,
          events: [
            { id: 1, time: '9:00 • 60 MIN', title: 'Graph traversal', code: 'CS301', type: 'high-priority-card' },
            { id: 2, time: '14:00 • 45 MIN', title: 'Vector spaces', code: 'MA202', type: 'study-block-card' }
          ]
        },
        {
          name: 'TUE 10',
          active: true,
          events: [
            { id: 3, time: '10:00 • 60 MIN', title: 'Dynamic programming', code: 'CS301', type: 'high-priority-card' },
            { id: 4, time: '16:00 • 45 MIN', title: 'Quantum states', code: 'PH104', type: 'study-block-card' }
          ]
        },
        {
          name: 'WED 11',
          active: false,
          events: [
            { id: 5, time: '9:30 • 60 MIN', title: 'Practice quiz', code: 'CS301', type: 'study-block-card' },
            { id: 6, time: '13:00 • 45 MIN', title: 'Eigenvalues', code: 'MA202', type: 'study-block-card' }
          ]
        },
        {
          name: 'THU 12',
          active: false,
          events: [
            { id: 7, time: '11:00 • 60 MIN', title: 'Weak topics review', code: 'CS301', type: 'high-priority-card' }
          ]
        },
        {
          name: 'FRI 13',
          active: false,
          events: [
            { id: 8, time: '9:00 • 60 MIN', title: 'CS301 Exam', code: 'EXAM', type: 'exam-card' }
          ]
        },
        {
          name: 'SAT 14',
          active: false,
          events: []
        },
        {
          name: 'SUN 15',
          active: false,
          events: []
        }
      ]
    },
    {
      range: 'November 16 – 22, 2026',
      days: [
        {
          name: 'MON 16',
          active: true,
          events: [
            { id: 9, time: '10:00 • 60 MIN', title: 'System Architecture', code: 'IT311', type: 'high-priority-card' }
          ]
        },
        {
          name: 'TUE 17',
          active: false,
          events: [
            { id: 10, time: '14:00 • 60 MIN', title: 'Database Optimization', code: 'CS302', type: 'study-block-card' }
          ]
        },
        {
          name: 'WED 18',
          active: false,
          events: []
        },
        {
          name: 'THU 19',
          active: false,
          events: [
            { id: 11, time: '9:00 • 120 MIN', title: 'Mock Defense', code: 'THESIS', type: 'high-priority-card' }
          ]
        },
        {
          name: 'FRI 20',
          active: false,
          events: []
        },
        {
          name: 'SAT 21',
          active: false,
          events: []
        },
        {
          name: 'SUN 22',
          active: false,
          events: []
        }
      ]
    }
  ];

  const handlePrevWeek = () => {
    setCurrentWeekIndex((prev) => (prev > 0 ? prev - 1 : weeksData.length - 1));
  };

  const handleNextWeek = () => {
    setCurrentWeekIndex((prev) => (prev < weeksData.length - 1 ? prev + 1 : 0));
  };

  const currentWeek = weeksData[currentWeekIndex];

  return (
    <div className={`calendar-view-wrapper ${isDarkMode ? 'dark-mode-on' : ''}`}>
      <style>{`
        .calendar-view-wrapper {
          width: 100%;
          max-width: 100%;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
        }

        .calendar-container {
          width: 100% !important;
          max-width: 100% !important;
          margin: 0 !important;
          padding: 0;
          box-sizing: border-box;
        }

        .calendar-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 1.5rem;
          width: 100%;
        }

        .calendar-kicker {
          font-size: 0.75rem;
          font-weight: 700;
          color: #4f46e5;
          letter-spacing: 0.05em;
          text-transform: uppercase;
        }

        .calendar-title {
          font-size: 2rem;
          font-weight: 700;
          margin: 0.2rem 0;
          letter-spacing: -0.015em;
          color: #0f172a;
        }

        .calendar-view-wrapper.dark-mode-on .calendar-title {
          color: #ffffff !important;
        }

        .calendar-subtitle {
          font-size: 0.925rem;
          margin: 0;
          font-weight: 400;
          color: #64748b;
        }

        .calendar-view-wrapper.dark-mode-on .calendar-subtitle {
          color: #94a3b8 !important;
        }

        .header-actions {
          display: flex;
          gap: 12px;
          align-items: center;
        }

        .add-study-block-btn {
          background-color: #4f46e5;
          color: #ffffff;
          border: none;
          padding: 0.7rem 1.35rem;
          border-radius: 10px;
          font-weight: 600;
          font-size: 0.9rem;
          cursor: pointer;
          white-space: nowrap;
          transition: background-color 0.2s ease;
        }

        .add-study-block-btn:hover {
          background-color: #4338ca;
        }

        .export-btn {
          background-color: #ffffff;
          border: 1px solid #cbd5e1;
          color: #334155;
          padding: 0.65rem 1.25rem;
          border-radius: 10px;
          font-weight: 600;
          font-size: 0.875rem;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 8px;
          white-space: nowrap;
        }

        .calendar-view-wrapper.dark-mode-on .export-btn {
          background-color: rgba(255, 255, 255, 0.05) !important;
          border-color: rgba(255, 255, 255, 0.15) !important;
          color: #f8fafc !important;
        }

        .calendar-nav-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 1.5rem;
          width: 100%;
          background-color: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 0.75rem 1.25rem;
          box-sizing: border-box;
        }

        .calendar-view-wrapper.dark-mode-on .calendar-nav-row {
          background: radial-gradient(circle at 15% 20%, #4338ca 0%, #1e1b4b 45%, #0f172a 100%) !important;
          border-color: rgba(255, 255, 255, 0.15) !important;
        }

        .date-controls {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .nav-arrow-btn {
          background-color: #ffffff;
          border: 1px solid #e2e8f0;
          width: 36px;
          height: 36px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          font-size: 1rem;
          font-weight: bold;
          color: #1e293b;
        }

        .calendar-view-wrapper.dark-mode-on .nav-arrow-btn {
          background-color: rgba(255, 255, 255, 0.08) !important;
          border-color: rgba(255, 255, 255, 0.15) !important;
          color: #f8fafc !important;
        }

        .current-date-range {
          font-size: 0.95rem;
          font-weight: 700;
          margin: 0 4px;
          color: #0f172a;
        }

        .calendar-view-wrapper.dark-mode-on .current-date-range {
          color: #ffffff !important;
        }

        .calendar-legend {
          display: flex;
          gap: 20px;
          font-size: 0.8rem;
          font-weight: 500;
          color: #64748b;
        }

        .calendar-view-wrapper.dark-mode-on .calendar-legend {
          color: #94a3b8 !important;
        }

        .legend-item {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
        }

        .dot.high-priority { background-color: #ef4444; }
        .dot.study-block { background-color: #4f46e5; }

        .calendar-card {
          background-color: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box;
          overflow: hidden;
        }

        /* Diri gi-apply ang exact gradient background color nga imong gusto! */
        .calendar-view-wrapper.dark-mode-on .calendar-card {
          background: radial-gradient(circle at 15% 20%, #4338ca 0%, #1e1b4b 45%, #0f172a 100%) !important;
          border-color: rgba(255, 255, 255, 0.15) !important;
        }

        .calendar-grid {
          display: grid;
          grid-template-columns: repeat(7, 1fr);
          width: 100%;
          min-height: 520px;
        }

        .day-column {
          display: flex;
          flex-direction: column;
          background-color: #ffffff;
          border-right: 1px solid #f1f5f9;
        }

        .calendar-view-wrapper.dark-mode-on .day-column {
          background-color: transparent !important;
          border-right: 1px solid rgba(255, 255, 255, 0.08) !important;
        }

        .day-column:last-child {
          border-right: none;
        }

        .day-header {
          padding: 1.1rem 0;
          text-align: center;
          font-size: 0.75rem;
          font-weight: 700;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          background-color: #f1f5f9;
          color: #94a3b8;
          border-bottom: 1px solid #f1f5f9;
        }

        .calendar-view-wrapper.dark-mode-on .day-header {
          background-color: rgba(255, 255, 255, 0.04) !important;
          color: #c7d2fe !important;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
        }

        .day-header.active-day {
          color: #4f46e5;
          background-color: #f8fafc;
        }

        .calendar-view-wrapper.dark-mode-on .day-header.active-day {
          color: #818cf8 !important;
          background-color: rgba(255, 255, 255, 0.08) !important;
        }

        .day-events {
          padding: 1rem 0.75rem;
          display: flex;
          flex-direction: column;
          gap: 12px;
          flex: 1;
        }

        .empty-day-text {
          font-size: 0.75rem;
          text-align: center;
          margin-top: 2rem;
          font-weight: 500;
          color: #cbd5e1;
        }

        .calendar-view-wrapper.dark-mode-on .empty-day-text {
          color: rgba(255, 255, 255, 0.3) !important;
        }

        .event-card {
          padding: 0.9rem 1.0rem;
          border-radius: 12px;
          display: flex;
          flex-direction: column;
          gap: 4px;
          box-sizing: border-box;
        }

        .high-priority-card {
          background-color: #fff1f2;
          border-left: 4px solid #f43f5e;
        }

        .calendar-view-wrapper.dark-mode-on .high-priority-card {
          background-color: rgba(244, 63, 94, 0.2) !important;
        }

        .study-block-card {
          background-color: #eff6ff;
          border-left: 4px solid #3b82f6;
        }

        .calendar-view-wrapper.dark-mode-on .study-block-card {
          background-color: rgba(59, 130, 246, 0.2) !important;
        }

        .exam-card {
          background-color: #f0fdf4;
          border-left: 4px solid #22c55e;
        }

        .calendar-view-wrapper.dark-mode-on .exam-card {
          background-color: rgba(34, 197, 94, 0.2) !important;
        }

        .event-time {
          font-size: 0.65rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          color: #94a3b8;
        }

        .calendar-view-wrapper.dark-mode-on .event-time {
          color: #94a3b8 !important;
        }

        .event-title {
          margin: 2px 0;
          font-size: 0.85rem;
          font-weight: 700;
          line-height: 1.25;
          color: #0f172a;
        }

        .calendar-view-wrapper.dark-mode-on .event-title {
          color: #ffffff !important;
        }

        .event-code {
          font-size: 0.7rem;
          font-weight: 600;
          color: #64748b;
        }

        .calendar-view-wrapper.dark-mode-on .event-code {
          color: #cbd5e1 !important;
        }
      `}</style>

      <div className="calendar-container">
        <div className="calendar-header">
          <div>
            <span className="calendar-kicker">SMART STUDY PLAN</span>
            <h1 className="calendar-title">Your priority calendar</h1>
            <p className="calendar-subtitle">18 focused hours planned around your confidence and exam dates.</p>
          </div>
          <div className="header-actions">
            <button 
              className="add-study-block-btn" 
              onClick={() => {
                if (typeof onAddStudyBlock === 'function') {
                  onAddStudyBlock();
                } else {
                  alert('Add study block clicked!');
                }
              }}
            >
              + Add study block
            </button>
            <button className="export-btn" onClick={() => alert('Export calendar clicked!')}>
              📥 Export calendar
            </button>
          </div>
        </div>

        <div className="calendar-nav-row">
          <div className="date-controls">
            <button className="nav-arrow-btn" onClick={handlePrevWeek}>&larr;</button>
            <span className="current-date-range">{currentWeek.range}</span>
            <button className="nav-arrow-btn" onClick={handleNextWeek}>&rarr;</button>
          </div>
          <div className="calendar-legend">
            <span className="legend-item"><span className="dot high-priority"></span> High priority</span>
            <span className="legend-item"><span className="dot study-block"></span> Study block</span>
          </div>
        </div>

        <div className="calendar-card">
          <div className="calendar-grid">
            {currentWeek.days.map((day, idx) => (
              <div key={idx} className="day-column">
                <div className={`day-header ${day.active ? 'active-day' : ''}`}>
                  {day.name}
                </div>
                <div className="day-events">
                  {day.events.length > 0 ? (
                    day.events.map((ev) => (
                      <div key={ev.id} className={`event-card ${ev.type}`}>
                        <span className="event-time">{ev.time}</span>
                        <h4 className="event-title">{ev.title}</h4>
                        <span className="event-code">{ev.code}</span>
                      </div>
                    ))
                  ) : (
                    <div className="empty-day-text">No tasks</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}