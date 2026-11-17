import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import MaterialsView from './components/MaterialsView';
import DiagnosticQuizView from './components/DiagnosticQuiz';
import StudyCalendarView from './components/StudyCalendar';
import Login from './components/Login';
import Register from './components/Register';
import ForgotPassword from './components/ForgotPassword';
import { getMaterials } from './services/api';
import './App.css';

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [authView, setAuthView] = useState('login'); 

  const [currentView, setCurrentView] = useState('dashboard');
  const [darkMode, setDarkMode] = useState(false);

  const [exams, setExams] = useState([]);

  const [studyTasks, setStudyTasks] = useState([
    { id: 1, date: '2026-05-18', time: '9:00 • 60 MIN', title: 'Graph traversal', course: 'CS301', priority: 'high' },
    { id: 2, date: '2026-05-18', time: '14:00 • 45 MIN', title: 'Vector spaces', course: 'MA202', priority: 'normal' },
    { id: 3, date: '2026-05-19', time: '10:00 • 60 MIN', title: 'Dynamic programming', course: 'CS301', priority: 'high' },
    { id: 4, date: '2026-05-19', time: '16:00 • 45 MIN', title: 'Quantum states', course: 'PH104', priority: 'normal' },
    { id: 5, date: '2026-05-20', time: '9:30 • 60 MIN', title: 'Practice quiz', course: 'CS301', priority: 'normal' },
    { id: 6, date: '2026-05-21', time: '11:00 • 60 MIN', title: 'Weak topics review', course: 'CS301', priority: 'high' },
  ]);

  // Mo-fetch sa materials gikan sa database inig-load sa app
  useEffect(() => {
    getMaterials()
      .then((data) => {
        if (data && data.length > 0) {
          const formatted = data.map((item) => ({
            id: item.materialId,
            code: item.courseCode || 'FILE',
            name: item.fileName,
            date: item.uploadedAt ? item.uploadedAt.substring(0, 10) : '2026-06-01',
            confidence: 50,
            status: 'In progress',
            material: `${(item.fileType || 'file').toUpperCase()} • ${item.fileSize ? Math.round(item.fileSize / 1024) + ' KB' : 'File'}`,
          }));
          setExams(formatted);
        }
      })
      .catch((error) => console.error('Error fetching materials in App:', error));
  }, []);

  const handleAddMaterial = (newMaterial) => {
    setExams((prev) => [newMaterial, ...prev]);
  };

  const handleUpdateConfidence = (id, newConfidence) => {
    setExams((prev) =>
      prev.map((ex) => (ex.id === id ? { ...ex, confidence: newConfidence } : ex))
    );
  };

  const handleAddTask = (newTask) => {
    setStudyTasks((prev) => [...prev, newTask]);
  };

  const handleDeleteTask = (id) => {
    setStudyTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleLoginSuccess = (userData) => {
    setCurrentUser(userData);
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setIsAuthenticated(false);
  };

  if (!isAuthenticated) {
    return (
      <div className={darkMode ? 'dark' : ''}>
        {authView === 'login' && (
          <Login 
            isDarkMode={darkMode}
            onToggleTheme={() => setDarkMode(!darkMode)}
            onLoginSuccess={handleLoginSuccess} 
            onSwitchToRegister={() => setAuthView('register')} 
            onSwitchToForgot={() => setAuthView('forgot')}
          />
        )}
        {authView === 'register' && (
          <Register 
            isDarkMode={darkMode}
            onToggleTheme={() => setDarkMode(!darkMode)}
            onRegisterSuccess={() => setAuthView('login')} 
            onSwitchToLogin={() => setAuthView('login')} 
          />
        )}
        {authView === 'forgot' && (
          <ForgotPassword 
            isDarkMode={darkMode}
            onToggleTheme={() => setDarkMode(!darkMode)}
            onSwitchToLogin={() => setAuthView('login')} 
          />
        )}
      </div>
    );
  }

  return (
    <div className={`app-container ${darkMode ? 'dark' : ''}`}>
      <Sidebar currentView={currentView} setCurrentView={setCurrentView} />
      <div className="main-wrapper">
        <Header 
          darkMode={darkMode} 
          setDarkMode={setDarkMode} 
          onLogout={handleLogout}
          currentUser={currentUser}
        />
        <main className="content-body">
          {currentView === 'dashboard' && (
            <Dashboard 
              exams={exams} 
              setCurrentView={setCurrentView} 
              currentUser={currentUser} 
            />
          )}
          {currentView === 'materials' && (
            <MaterialsView 
              exams={exams} 
              onAddMaterial={handleAddMaterial} 
              onUpdateConfidence={handleUpdateConfidence} 
            />
          )}
          {currentView === 'quiz' && (
            <DiagnosticQuizView 
              exams={exams} 
              onCompleteQuiz={(updatedExams) => setExams(updatedExams)}
              setCurrentView={setCurrentView}
            />
          )}
          {currentView === 'calendar' && (
            <StudyCalendarView 
              studyTasks={studyTasks} 
              onAddTask={handleAddTask} 
              onDeleteTask={handleDeleteTask} 
            />
          )}
        </main>
      </div>
    </div>
  ); 
}