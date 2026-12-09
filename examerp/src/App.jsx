import { lazy, Suspense, useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Login from './components/Login';
import Register from './components/Register';
import ForgotPassword from './components/ForgotPassword';
import AdminWorkspace from './components/AdminWorkspace';
import {
  getMaterials,
  getSavedThemeMode,
  recordQuizAttempt,
  saveThemeMode,
} from './services/api';
import { getItemConfidence } from './utils/confidenceStore';
import {
  filterItemsByCurrentUser,
  getStoredUserId,
  migrateLegacyStorageForUser,
  readUserJson,
  writeUserJson,
} from './utils/userStorage';
import {
  EXAM_ENDED_EVENT,
  EXAM_PROFILES_UPDATED_EVENT,
  formatTime12h,
  getActiveEndedExamNotices,
  syncEndedExamProfiles,
} from './utils/examProfileLifecycle';
import { dismissReminderIds } from './utils/reminderUtils';
import './App.css';

const Dashboard = lazy(() => import('./components/Dashboard'));
const ExamProfiles = lazy(() => import('./components/ExamProfiles'));
const MaterialsView = lazy(() => import('./components/MaterialsView'));
const DiagnosticQuizView = lazy(() => import('./components/DiagnosticQuiz'));
const StudyCalendarView = lazy(() => import('./components/StudyCalendar'));
const PersonalizedPlan = lazy(() => import('./components/PersonalizedPlan'));
const MyProfile = lazy(() => import('./components/MyProfile'));

function isAdminUser(user) {
  return String(user?.role || '').trim().toUpperCase() === 'ADMIN';
}

const AUTH_SESSION_KEY = 'examerp_auth_user_v1';
const VIEW_SESSION_KEY = 'examerp_current_view_v1';

function readSavedAuthUser() {
  try {
    const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    void err;
    return null;
  }
}

function readSavedView() {
  try {
    return sessionStorage.getItem(VIEW_SESSION_KEY) || 'dashboard';
  } catch (err) {
    void err;
    return 'dashboard';
  }
}

export default function App() {
  const [currentUser, setCurrentUser] = useState(() => readSavedAuthUser());
  const isAuthenticated = Boolean(currentUser);
  const isAdmin = isAdminUser(currentUser);
  const [authView, setAuthView] = useState('login');

  const [currentView, setCurrentView] = useState(() => readSavedView());
  const [darkMode, setDarkMode] = useState(() => getSavedThemeMode());
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [endedNotices, setEndedNotices] = useState(() =>
    readSavedAuthUser() ? getActiveEndedExamNotices() : []
  );

  const [exams, setExams] = useState([]);

  const currentUserId = getStoredUserId(currentUser);

  useEffect(() => {
    try {
      sessionStorage.setItem(VIEW_SESSION_KEY, currentView);
    } catch (err) {
      void err;
    }
  }, [currentView]);

  useEffect(() => {
    saveThemeMode(darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isAuthenticated && isAdmin) {
      if (window.location.pathname !== '/admin') {
        window.history.replaceState(null, '', '/admin');
      }
    } else if (window.location.pathname.startsWith('/admin')) {
      window.history.replaceState(null, '', '/');
    }
  }, [isAuthenticated, isAdmin]);

  useEffect(() => {
    if (!isAuthenticated || isAdmin) {
      return undefined;
    }

    const syncNotices = () => {
      syncEndedExamProfiles(new Date());
      setEndedNotices(getActiveEndedExamNotices());
    };

    const handleEndedEvent = () => {
      setEndedNotices(getActiveEndedExamNotices());
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNotices();
      }
    };

    const initTimer = setTimeout(syncNotices, 0);
    const interval = setInterval(syncNotices, 2000);
    window.addEventListener(EXAM_ENDED_EVENT, handleEndedEvent);
    window.addEventListener(EXAM_PROFILES_UPDATED_EVENT, handleEndedEvent);
    window.addEventListener('focus', syncNotices);
    window.addEventListener('storage', syncNotices);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
      window.removeEventListener(EXAM_ENDED_EVENT, handleEndedEvent);
      window.removeEventListener(EXAM_PROFILES_UPDATED_EVENT, handleEndedEvent);
      window.removeEventListener('focus', syncNotices);
      window.removeEventListener('storage', syncNotices);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isAuthenticated, isAdmin, currentUserId]);

  useEffect(() => {
    if (!isAuthenticated || isAdmin) return;
    migrateLegacyStorageForUser(currentUser);
    let cancelled = false;

    getMaterials(currentUserId)
      .then((data) => {
        if (cancelled || !Array.isArray(data)) return;
        const userMaterials = filterItemsByCurrentUser(data, currentUser);
        const formatted = userMaterials.map((item) => ({
          id: item.materialId,
          materialId: item.materialId,
          code: item.courseCode || 'FILE',
          name: item.fileName,
          fileType: item.fileType || '',
          extractedText: item.extractedText || '',
          date: item.uploadedAt ? item.uploadedAt.substring(0, 10) : '2026-06-01',
          confidence: getItemConfidence('material', item.materialId, 0) ?? 0,
          status: 'In progress',
          material: `${(item.fileType || 'file').toUpperCase()} • ${item.fileSize ? Math.round(item.fileSize / 1024) + ' KB' : 'File'}`,
        }));
        setExams(formatted);
      })
      .catch((error) => console.error('Error fetching materials in App:', error));

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isAdmin, currentUserId, currentUser]);

  const handleToggleTheme = () => {
    setDarkMode((prev) => !prev);
  };

  const handleAddMaterial = (newMaterial) => {
    setExams((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      return [newMaterial, ...list];
    });
  };

  const handleDeleteMaterial = (deletedId) => {
    setExams((prev) =>
      (Array.isArray(prev) ? prev : []).filter(
        (ex) => String(ex.id ?? ex.materialId) !== String(deletedId)
      )
    );
  };

  const handleUpdateConfidence = (id, newConfidence) => {
    setExams((prev) =>
      (Array.isArray(prev) ? prev : []).map((ex) =>
        ex.id === id || ex.materialId === id ? { ...ex, confidence: newConfidence } : ex
      )
    );
  };

  const handleCompleteQuiz = (result) => {
    if (!result || typeof result !== 'object') return;
    if (Array.isArray(result)) {
      setExams(result);
      return;
    }

    const targetId = result.topic?.id ?? result.topic?.materialId;
    const score = Number(result.score);
    const total = Number(result.total);
    const computedConfidence =
      Number.isFinite(score) && Number.isFinite(total) && total > 0
        ? Math.round((score / total) * 100)
        : null;

    if (targetId && computedConfidence !== null) {
      const autoPriority =
        computedConfidence <= 35 ? 'High' : computedConfidence < 75 ? 'Medium' : 'Low';
      const existingPrioMap = readUserJson('examerp_topic_priorities_v1', {});
      const updatedPrioMap = {
        ...(existingPrioMap && typeof existingPrioMap === 'object' ? existingPrioMap : {}),
        [String(targetId)]: autoPriority,
      };
      writeUserJson('examerp_topic_priorities_v1', updatedPrioMap);
      window.dispatchEvent(
        new CustomEvent('examerp:priorities-updated', { detail: updatedPrioMap })
      );

      setExams((prev) =>
        (Array.isArray(prev) ? prev : []).map((ex) =>
          ex.id === targetId || ex.materialId === targetId
            ? { ...ex, confidence: computedConfidence, priority: autoPriority, status: 'Completed' }
            : ex
        )
      );
    }

    if (Number.isFinite(score) && Number.isFinite(total) && total > 0 && currentUser?.id) {
      const topicObj = result.topic || {};
      const topicTitle = topicObj.name || topicObj.fileName || topicObj.title || 'Diagnostic Quiz';
      const categoryMap = readUserJson('examerp_topic_categories_v1', {});
      const matId = topicObj.materialId ?? (typeof topicObj.id === 'number' ? topicObj.id : null);
      const mappedCode = matId != null ? String(categoryMap?.[String(matId)] || '').trim().toUpperCase() : '';
      const rawCode = String(topicObj.code || topicObj.courseCode || '').trim().toUpperCase();
      const code = mappedCode || (rawCode && rawCode !== 'FILE' ? rawCode : '');

      const rawProfiles = readUserJson('examerp_exam_profiles_v1', []);
      const profiles = Array.isArray(rawProfiles) ? rawProfiles : [];
      const matchedProfile = code
        ? profiles.find((p) => String(p?.courseCode || '').trim().toUpperCase() === code) || null
        : null;

      const examProfileLabel = code || '';

      recordQuizAttempt(
        {
          examProfileId: matchedProfile?.profileId ?? null,
          examProfileLabel,
          topicTitle,
          materialId: topicObj.materialId ?? (typeof topicObj.id === 'number' ? topicObj.id : null),
          difficulty: result.difficulty || 'Medium',
          score,
          totalQuestions: total,
          source: result.source || 'LOCAL_FALLBACK',
        },
        currentUser.id
      )
        .then(() => {
          window.dispatchEvent(new CustomEvent('examerp:quiz-history-updated'));
        })
        .catch(() => {});
    }
  };

  const handleLoginSuccess = (responseData) => {
    const rawUser = responseData?.user || responseData?.data || responseData;
    try {
      sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(rawUser));
    } catch (err) {
      void err;
    }
    if (isAdminUser(rawUser)) {
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '/admin');
      }
      setEndedNotices([]);
      setExams([]);
      setCurrentUser(rawUser);
      return;
    }
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      window.history.replaceState(null, '', '/');
    }
    migrateLegacyStorageForUser(rawUser);
    syncEndedExamProfiles(new Date());
    setEndedNotices(getActiveEndedExamNotices());
    setExams([]);
    setCurrentUser(rawUser);
    setCurrentView('dashboard');
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem(AUTH_SESSION_KEY);
      sessionStorage.removeItem(VIEW_SESSION_KEY);
    } catch (err) {
      void err;
    }
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      window.history.replaceState(null, '', '/');
    }
    setShowLogoutConfirm(false);
    setIsMobileMenuOpen(false);
    setEndedNotices([]);
    setCurrentUser(null);
    setExams([]);
    setCurrentView('dashboard');
  };

  const requestLogout = () => {
    setIsMobileMenuOpen(false);
    setShowLogoutConfirm(true);
  };

  if (!isAuthenticated) {
    return (
      <div className={darkMode ? 'dark' : ''}>
        {authView === 'login' && (
          <Login
            isDarkMode={darkMode}
            onToggleTheme={handleToggleTheme}
            onLoginSuccess={handleLoginSuccess}
            onSwitchToRegister={() => setAuthView('register')}
            onSwitchToForgot={() => setAuthView('forgot')}
          />
        )}
        {authView === 'register' && (
          <Register
            isDarkMode={darkMode}
            onToggleTheme={handleToggleTheme}
            onRegisterSuccess={() => setAuthView('login')}
            onSwitchToLogin={() => setAuthView('login')}
          />
        )}
        {authView === 'forgot' && (
          <ForgotPassword
            isDarkMode={darkMode}
            onToggleTheme={handleToggleTheme}
            onSwitchToLogin={() => setAuthView('login')}
          />
        )}
      </div>
    );
  }

  if (isAdmin) {
    return (
      <div className={darkMode ? 'app-container dark' : 'app-container'}>
        <AdminWorkspace
          currentUser={currentUser}
          darkMode={darkMode}
          onToggleTheme={handleToggleTheme}
          onLogout={requestLogout}
        />
        {showLogoutConfirm && (
          <div
            className="logout-modal-backdrop"
            onClick={() => setShowLogoutConfirm(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
          >
            <div className="logout-modal-card" onClick={(e) => e.stopPropagation()}>
              <h3 id="logout-confirm-title" className="logout-modal-title">
                Are you sure you want to logout?
              </h3>
              <p className="logout-modal-sub">
                You will be signed out of your current ExamErp session.
              </p>
              <div className="logout-modal-actions">
                <button
                  type="button"
                  className="logout-cancel-btn"
                  onClick={() => setShowLogoutConfirm(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="logout-confirm-btn"
                  onClick={handleLogout}
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`app-container ${darkMode ? 'dark' : ''}`}>
      <Sidebar
        currentView={currentView}
        setCurrentView={setCurrentView}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobileMenu={() => setIsMobileMenuOpen(false)}
        onLogout={requestLogout}
      />
      <div className="main-wrapper">
        <Header
          darkMode={darkMode}
          setDarkMode={setDarkMode}
          onLogout={requestLogout}
          currentUser={currentUser}
          setCurrentView={setCurrentView}
          exams={exams}
          onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        />
        {endedNotices.length > 0 && (
          <div className="exam-ended-banner-stack" role="status" aria-live="polite">
            {endedNotices.map((notice) => (
              <div key={notice.id} className="exam-ended-banner">
                <div className="exam-ended-banner-main">
                  <span className="exam-ended-pill">
                    {notice.profileType === 'quiz' ? 'Quiz Ended' : 'Exam Ended'}
                  </span>
                  <div className="exam-ended-copy">
                    <strong>{notice.label}</strong>
                    <span>
                      Ended {notice.examDate}
                      {notice.endTime ? ` at ${formatTime12h(notice.endTime)}` : ''} &bull; Automatically set to non-active in Exam Profiles.
                    </span>
                  </div>
                </div>
                <div className="exam-ended-actions">
                  <button
                    type="button"
                    className="exam-ended-view-btn"
                    onClick={() => {
                      dismissReminderIds([notice.id]);
                      setEndedNotices(getActiveEndedExamNotices());
                      setCurrentView('profiles');
                    }}
                  >
                    Exam Profiles
                  </button>
                  <button
                    type="button"
                    className="exam-ended-dismiss-btn"
                    aria-label="Dismiss notification"
                    onClick={() => {
                      dismissReminderIds([notice.id]);
                      setEndedNotices(getActiveEndedExamNotices());
                    }}
                  >
                    &times;
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <main className="content-body" key={currentUserId || 'anon'}>
          <Suspense fallback={<div style={{ padding: '1rem', opacity: 0.7 }}>Loading view...</div>}>
            {currentView === 'dashboard' && (
              <Dashboard
                exams={exams}
                setCurrentView={setCurrentView}
                currentUser={currentUser}
              />
            )}
            {(currentView === 'profiles' || currentView === 'exam-profiles') && (
              <ExamProfiles
                isDarkMode={darkMode}
                exams={exams}
                setCurrentView={setCurrentView}
                currentUser={currentUser}
              />
            )}
            {currentView === 'materials' && (
              <MaterialsView
                exams={exams}
                onAddMaterial={handleAddMaterial}
                onDeleteMaterial={handleDeleteMaterial}
                onUpdateConfidence={handleUpdateConfidence}
                setCurrentView={setCurrentView}
              />
            )}
            {currentView === 'quiz' && (
              <DiagnosticQuizView
                exams={exams}
                onCompleteQuiz={handleCompleteQuiz}
                setCurrentView={setCurrentView}
              />
            )}
            {currentView === 'calendar' && (
              <StudyCalendarView isDarkMode={darkMode} />
            )}
            {currentView === 'plan' && (
              <PersonalizedPlan
                exams={exams}
                setCurrentView={setCurrentView}
              />
            )}
            {currentView === 'profile' && (
              <MyProfile
                currentUser={currentUser}
                exams={exams}
              />
            )}
          </Suspense>
        </main>
      </div>
      {showLogoutConfirm && (
        <div
          className="logout-modal-backdrop"
          onClick={() => setShowLogoutConfirm(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
        >
          <div className="logout-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 id="logout-confirm-title" className="logout-modal-title">
              Are you sure you want to logout?
            </h3>
            <p className="logout-modal-sub">
              You will be signed out of your current ExamErp session.
            </p>
            <div className="logout-modal-actions">
              <button
                type="button"
                className="logout-cancel-btn"
                onClick={() => setShowLogoutConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="logout-confirm-btn"
                onClick={handleLogout}
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}