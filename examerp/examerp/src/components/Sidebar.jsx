import React from 'react';

export default function Sidebar({ currentView, setCurrentView }) {
  return (
    <aside 
      className="sidebar-container" 
      style={{ 
        backgroundColor: '#262669', 
        color: '#ffffff', 
        width: '300px', 
        minWidth: '300px',
        height: '100vh',
        padding: '2rem 1.5rem',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        flexShrink: 0,
        borderRight: '1px solid rgba(255, 255, 255, 0.1)'
      }}
    >
      <div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '2.75rem', paddingLeft: '0.25rem' }}>
          <div style={{ width: '48px', height: '48px', backgroundColor: '#ffffff', color: '#262669', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '1.4rem' }}>E</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '1.35rem', fontWeight: 800, color: '#ffffff', lineHeight: 1.2 }}>ExamErp</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#ffffff', opacity: 0.8, letterSpacing: '0.05em' }}>STUDENT WORKSPACE</span>
          </div>
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <button 
            onClick={() => setCurrentView && setCurrentView('dashboard')}
            style={{
              display: 'flex', alignItems: 'center', gap: '16px', width: '100%',
              backgroundColor: currentView === 'dashboard' ? 'rgba(255, 255, 255, 0.22)' : 'transparent',
              border: currentView === 'dashboard' ? '1px solid rgba(255, 255, 255, 0.4)' : '1px solid transparent',
              padding: '1rem 1.25rem', borderRadius: '14px',
              fontSize: '1.08rem', fontWeight: 600, color: '#ffffff',
              cursor: 'pointer', textAlign: 'left'
            }}
          >
            <span style={{ fontSize: '1.25rem' }}>📊</span>
            <span>Dashboard</span>
          </button>

          <button 
            onClick={() => setCurrentView && setCurrentView('materials')}
            style={{
              display: 'flex', alignItems: 'center', gap: '16px', width: '100%',
              backgroundColor: currentView === 'materials' ? 'rgba(255, 255, 255, 0.22)' : 'transparent',
              border: currentView === 'materials' ? '1px solid rgba(255, 255, 255, 0.4)' : '1px solid transparent',
              padding: '1rem 1.25rem', borderRadius: '14px',
              fontSize: '1.08rem', fontWeight: 600, color: '#ffffff',
              cursor: 'pointer', textAlign: 'left'
            }}
          >
            <span style={{ fontSize: '1.25rem' }}>📖</span>
            <span>Materials & Topics</span>
          </button>

          <button 
            onClick={() => setCurrentView && setCurrentView('quiz')}
            style={{
              display: 'flex', alignItems: 'center', gap: '16px', width: '100%',
              backgroundColor: currentView === 'quiz' ? 'rgba(255, 255, 255, 0.22)' : 'transparent',
              border: currentView === 'quiz' ? '1px solid rgba(255, 255, 255, 0.4)' : '1px solid transparent',
              padding: '1rem 1.25rem', borderRadius: '14px',
              fontSize: '1.08rem', fontWeight: 600, color: '#ffffff',
              cursor: 'pointer', textAlign: 'left'
            }}
          >
            <span style={{ fontSize: '1.25rem' }}>❓</span>
            <span>Diagnostic Quiz</span>
          </button>

          <button 
            onClick={() => setCurrentView && setCurrentView('calendar')}
            style={{
              display: 'flex', alignItems: 'center', gap: '16px', width: '100%',
              backgroundColor: currentView === 'calendar' ? 'rgba(255, 255, 255, 0.22)' : 'transparent',
              border: currentView === 'calendar' ? '1px solid rgba(255, 255, 255, 0.4)' : '1px solid transparent',
              padding: '1rem 1.25rem', borderRadius: '14px',
              fontSize: '1.08rem', fontWeight: 600, color: '#ffffff',
              cursor: 'pointer', textAlign: 'left'
            }}
          >
            <span style={{ fontSize: '1.25rem' }}>📅</span>
            <span>Study Calendar</span>
          </button>
        </nav>
      </div>

      <div style={{ backgroundColor: 'rgba(0, 0, 0, 0.25)', borderRadius: '16px', padding: '1.4rem', color: '#ffffff', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '8px', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#ffffff', opacity: 0.8, letterSpacing: '0.05em' }}>WEEKLY GOAL</span>
        <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#ffffff' }}>8.5 of 12 hours</div>
        <div style={{ width: '100%', height: '7px', backgroundColor: 'rgba(255, 255, 255, 0.2)', borderRadius: '3.5px', overflow: 'hidden', marginTop: '4px' }}>
          <div style={{ height: '100%', width: '70%', backgroundColor: '#ffffff', borderRadius: '3.5px' }}></div>
        </div>
      </div>
    </aside>
  );
}