import { useEffect, useMemo, useRef, useState } from 'react';
import {
  changePassword,
  deleteAdminMaterial,
  deleteAdminUser,
  getAdminMaterials,
  getAdminOverview,
  getAdminQuizAttempts,
  getAdminQuizLogs,
  getAdminUsers,
  toggleAdminUserStatus,
  updateAdminMaterialModeration,
} from '../services/api';
import './AdminWorkspace.css';

function getInitials(name, fallback = 'SA') {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  if (words.length === 1) {
    return words[0].substring(0, 2).toUpperCase();
  }
  return fallback;
}

function formatShortDate(dateValue) {
  if (!dateValue) return '—';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return String(dateValue);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatAttemptTopicTitle(attempt, materials = []) {
  const topicTitle = String(attempt?.topicTitle || 'Diagnostic Quiz').trim();
  const matchedMat = (Array.isArray(materials) ? materials : []).find((m) => {
    if (attempt?.materialId != null && Number(m?.materialId) === Number(attempt.materialId)) {
      return true;
    }
    return m?.fileName && String(m.fileName).trim().toLowerCase() === topicTitle.toLowerCase();
  });
  if (matchedMat) {
    const matCode = String(matchedMat.courseCode || '').trim().toUpperCase();
    return matCode && matCode !== 'FILE' ? `${matCode} — ${topicTitle}` : topicTitle;
  }
  const rawLabel = String(attempt?.examProfileLabel || '').trim();
  if (/final[\s-]*exam/i.test(rawLabel)) {
    return topicTitle;
  }
  const cleanedLabel = rawLabel.split(/\s*[—-]\s*/)[0].trim();
  return cleanedLabel ? `${cleanedLabel} — ${topicTitle}` : topicTitle;
}

function TrashIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

export default function AdminWorkspace({
  currentUser,
  darkMode,
  onToggleTheme,
  onLogout,
}) {
  const [activeTab, setActiveTab] = useState('overview');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [timeframeDays, setTimeframeDays] = useState(30);
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [quizLogs, setQuizLogs] = useState([]);
  const [quizAttempts, setQuizAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userStatusFilter, setUserStatusFilter] = useState('all');

  const [materialSearch, setMaterialSearch] = useState('');
  const [materialReadinessFilter, setMaterialReadinessFilter] = useState('all');
  const [materialModerationFilter, setMaterialModerationFilter] = useState('all');

  const [inspectMaterial, setInspectMaterial] = useState(null);
  const [showGovernanceModal, setShowGovernanceModal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [showNotifMenu, setShowNotifMenu] = useState(false);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const mainScrollRef = useRef(null);
  const overviewSectionRef = useRef(null);
  const usersSectionRef = useRef(null);
  const materialsSectionRef = useRef(null);
  const isProgrammaticScrollRef = useRef(false);
  const scrollUnlockTimerRef = useRef(null);

  const isOverviewMode =
    activeTab === 'overview' || activeTab === 'users' || activeTab === 'materials';

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getAdminOverview(timeframeDays),
      getAdminUsers(),
      getAdminMaterials(),
      getAdminQuizLogs(),
      getAdminQuizAttempts().catch(() => []),
    ])
      .then(([ov, userList, matList, logs, attempts]) => {
        if (cancelled) return;
        setOverview(ov);
        setUsers(Array.isArray(userList) ? userList : []);
        setMaterials(Array.isArray(matList) ? matList : []);
        setQuizLogs(Array.isArray(logs) ? logs : []);
        setQuizAttempts(Array.isArray(attempts) ? attempts : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setFeedback({ type: 'error', message: err?.message || 'Unable to reach admin backend API.' });
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [timeframeDays]);

  useEffect(() => {
    return () => {
      if (scrollUnlockTimerRef.current) {
        clearTimeout(scrollUnlockTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOverviewMode || loading) {
      return undefined;
    }

    const scrollContainer = mainScrollRef.current;
    let frameId = null;

    const updateActiveSectionFromScroll = () => {
      frameId = null;
      if (isProgrammaticScrollRef.current) {
        return;
      }

      const isContainerScrollable =
        scrollContainer &&
        scrollContainer.scrollHeight > scrollContainer.clientHeight + 4;

      if (isContainerScrollable) {
        const atBottom =
          scrollContainer.scrollHeight -
            scrollContainer.scrollTop -
            scrollContainer.clientHeight <=
          24;
        if (atBottom) {
          setActiveTab((prev) => (prev === 'materials' ? prev : 'materials'));
          return;
        }
      } else {
        const atWindowBottom =
          document.documentElement.scrollHeight -
            window.scrollY -
            window.innerHeight <=
          24;
        if (atWindowBottom) {
          setActiveTab((prev) => (prev === 'materials' ? prev : 'materials'));
          return;
        }
      }

      const containerTop = isContainerScrollable
        ? scrollContainer.getBoundingClientRect().top
        : 0;
      const thresholdTop = containerTop + 150;

      const sections = [
        { id: 'materials', el: materialsSectionRef.current },
        { id: 'users', el: usersSectionRef.current },
        { id: 'overview', el: overviewSectionRef.current },
      ];

      let matchedId = 'overview';
      for (const sec of sections) {
        if (!sec.el) continue;
        const rect = sec.el.getBoundingClientRect();
        if (rect.top <= thresholdTop) {
          matchedId = sec.id;
          break;
        }
      }

      setActiveTab((prev) => (prev === matchedId ? prev : matchedId));
    };

    const handleScroll = () => {
      if (frameId !== null) return;
      frameId = window.requestAnimationFrame(updateActiveSectionFromScroll);
    };

    if (scrollContainer) {
      scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
    }
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
      if (scrollContainer) {
        scrollContainer.removeEventListener('scroll', handleScroll);
      }
      window.removeEventListener('scroll', handleScroll);
    };
  }, [isOverviewMode, loading]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && String(u.role).toLowerCase() !== userRoleFilter) {
        return false;
      }
      if (userStatusFilter === 'active' && !u.active) {
        return false;
      }
      if (userStatusFilter === 'deactivated' && u.active) {
        return false;
      }
      if (!q) return true;
      return (
        String(u.fullName || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.username || '').toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userRoleFilter, userStatusFilter]);

  const filteredMaterials = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    return materials.filter((m) => {
      if (materialReadinessFilter === 'ready' && !m.ready) return false;
      if (materialReadinessFilter === 'unreadable' && m.ready) return false;
      if (
        materialModerationFilter !== 'all' &&
        String(m.moderationStatus || '').toLowerCase() !== materialModerationFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(m.fileName || '').toLowerCase().includes(q) ||
        String(m.ownerName || '').toLowerCase().includes(q) ||
        String(m.courseCode || '').toLowerCase().includes(q)
      );
    });
  }, [materials, materialSearch, materialReadinessFilter, materialModerationFilter]);

  const flaggedMaterialsList = useMemo(
    () => materials.filter((m) => String(m.moderationStatus).toLowerCase() === 'flagged for review'),
    [materials]
  );

  const handleToggleUserStatus = async (userRow) => {
    setFeedback({ type: '', message: '' });
    try {
      const updated = await toggleAdminUserStatus(userRow.id, !userRow.active);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      const ov = await getAdminOverview(timeframeDays);
      setOverview(ov);
      setFeedback({
        type: 'success',
        message: `${updated.fullName} is now ${updated.status}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to update user status.' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setFeedback({ type: '', message: '' });
    try {
      if (confirmDelete.kind === 'user') {
        await deleteAdminUser(confirmDelete.id);
        setUsers((prev) => prev.filter((u) => u.id !== confirmDelete.id));
        setFeedback({ type: 'success', message: `Deleted student account "${confirmDelete.label}".` });
      } else if (confirmDelete.kind === 'material') {
        await deleteAdminMaterial(confirmDelete.id);
        setMaterials((prev) => prev.filter((m) => m.materialId !== confirmDelete.id));
        setFeedback({ type: 'success', message: `Deleted material "${confirmDelete.label}".` });
      }
      setConfirmDelete(null);
      const ov = await getAdminOverview(timeframeDays);
      setOverview(ov);
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Delete action failed.' });
      setConfirmDelete(null);
    }
  };

  const handleToggleModeration = async (matRow, explicitStatus = null) => {
    setFeedback({ type: '', message: '' });
    const nextStatus =
      explicitStatus ||
      (matRow.moderationStatus === 'Approved' ? 'Flagged for review' : 'Approved');
    try {
      const updated = await updateAdminMaterialModeration(matRow.materialId, nextStatus);
      setMaterials((prev) => prev.map((m) => (m.materialId === updated.materialId ? updated : m)));
      if (inspectMaterial && inspectMaterial.materialId === updated.materialId) {
        setInspectMaterial(updated);
      }
      const ov = await getAdminOverview(timeframeDays);
      setOverview(ov);
      setFeedback({
        type: 'success',
        message: `"${updated.fileName}" marked as ${updated.moderationStatus}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to update moderation status.' });
    }
  };

  const handleExportModerationLog = () => {
    const header = ['Material ID', 'File Name', 'Owner', 'Extracted Chars', 'Extracted Status', 'Moderation Status'];
    const rows = materials.map((m) => [
      m.materialId,
      `"${String(m.fileName || '').replace(/"/g, '""')}"`,
      `"${String(m.ownerName || '').replace(/"/g, '""')}"`,
      m.extractedLength ?? 0,
      `"${m.readiness}"`,
      `"${m.moderationStatus}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'examerp-moderation-log.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleAdminPasswordSubmit = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', message: '' });
    if (newPw.length < 8) {
      setFeedback({ type: 'error', message: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPw !== confirmPw) {
      setFeedback({ type: 'error', message: 'Passwords do not match.' });
      return;
    }
    setPwSaving(true);
    try {
      await changePassword(currentUser.id, { currentPassword: currentPw, newPassword: newPw });
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setFeedback({ type: 'success', message: 'System Admin password updated.' });
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Could not update password.' });
    } finally {
      setPwSaving(false);
    }
  };

  const formattedHeaderDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const adminName = currentUser?.fullName || 'System Admin';
  const dailySeries = overview?.dailyQuizSeries || [];
  const maxBarValue = Math.max(
    1,
    ...dailySeries.map((d) => Math.max(Number(d.gemini || 0), Number(d.fallback || 0)))
  );

  const navItems = [
    {
      id: 'overview',
      label: 'Overview',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      ),
    },
    {
      id: 'users',
      label: 'User Management',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      id: 'materials',
      label: 'Study Materials',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      ),
    },
    {
      id: 'quiz-logs',
      label: 'AI Quiz & Logs',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z" />
        </svg>
      ),
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.79 1.02 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
    },
  ];

  const selectTab = (tabId) => {
    setIsMobileSidebarOpen(false);
    if (scrollUnlockTimerRef.current) {
      clearTimeout(scrollUnlockTimerRef.current);
      scrollUnlockTimerRef.current = null;
    }

    if (tabId === 'overview' || tabId === 'users' || tabId === 'materials') {
      const wasOverviewMode = isOverviewMode;
      setActiveTab(tabId);
      isProgrammaticScrollRef.current = true;
      scrollUnlockTimerRef.current = setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 750);

      const scrollToTarget = () => {
        const refMap = {
          overview: overviewSectionRef,
          users: usersSectionRef,
          materials: materialsSectionRef,
        };
        const targetEl = refMap[tabId]?.current;
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };

      if (wasOverviewMode) {
        window.requestAnimationFrame(scrollToTarget);
      } else {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(scrollToTarget);
        });
      }
      return;
    }

    isProgrammaticScrollRef.current = false;
    setActiveTab(tabId);
    window.requestAnimationFrame(() => {
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTo({ top: 0, behavior: 'auto' });
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const renderQuizReliabilityCard = () => (
    <div className="admin-panel-card">
      <div className="admin-card-head">
        <div>
          <h3 className="admin-card-title">Quiz Generation & AI Reliability</h3>
          <p className="admin-card-sub">Generation sources over the last {timeframeDays} days</p>
        </div>
        <select
          className="admin-select"
          value={timeframeDays}
          onChange={(e) => setTimeframeDays(Number(e.target.value))}
          aria-label="Quiz metrics timeframe"
        >
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>

      <div className="admin-legend-row">
        <span className="admin-legend-item">
          <span className="admin-dot-indigo" /> Gemini AI
        </span>
        <span className="admin-legend-item">
          <span className="admin-dot-amber" /> Local fallback
        </span>
      </div>

      <div className="admin-chart-split">
        <div className="admin-bar-chart">
          {dailySeries.map((day) => {
            const gemH = day.gemini > 0 ? Math.max(18, Math.round((day.gemini / maxBarValue) * 130)) : 8;
            const fbH = day.fallback > 0 ? Math.max(14, Math.round((day.fallback / maxBarValue) * 130)) : 6;
            return (
              <div key={day.date} className="admin-bar-group" title={`${day.label}: ${day.gemini} Gemini, ${day.fallback} Fallback`}>
                <div className="admin-bars-pair">
                  <div className="admin-bar gemini" style={{ height: `${gemH}px` }} />
                  <div className="admin-bar fallback" style={{ height: `${fbH}px` }} />
                </div>
                <span className="admin-bar-label">{day.label}</span>
              </div>
            );
          })}
        </div>

        <div className="admin-chart-boxes">
          <div className="admin-stat-box indigo">
            <span className="admin-stat-box-label">Gemini generated</span>
            <span className="admin-stat-box-num">{overview?.geminiCount ?? 0}</span>
            <span className="admin-stat-box-sub">{overview?.geminiPercent ?? 0}% of all quizzes</span>
          </div>
          <div className="admin-stat-box amber">
            <span className="admin-stat-box-label">Local fallback</span>
            <span className="admin-stat-box-num">{overview?.fallbackCount ?? 0}</span>
            <span className="admin-stat-box-sub">{overview?.fallbackPercent ?? 0}% • continuity secured</span>
          </div>
        </div>
      </div>

      <div className="admin-service-strip-row">
        <div className="admin-service-pill-box">
          <span className="admin-service-name">
            <span className={`admin-health-dot ${overview?.geminiConfigured ? '' : 'warn'}`} />
            Gemini API service
          </span>
          <span className={`admin-service-val ${overview?.geminiConfigured ? '' : 'warn'}`}>
            {overview?.aiServiceStatus || 'Healthy'} ({overview?.configuredModel || 'gemini'})
          </span>
        </div>
        <div className="admin-service-pill-box">
          <span className="admin-service-name">
            <span className="admin-health-dot" />
            Material grounding
          </span>
          <span className="admin-service-val">Checks passing • {overview?.groundingRate ?? 100}%</span>
        </div>
      </div>
    </div>
  );

  const renderUserAccountsCard = () => (
    <div className={`admin-panel-card ${activeTab === 'users' ? 'section-highlighted' : ''}`}>
      <div className="admin-card-head">
        <div>
          <h3 className="admin-card-title">User Accounts</h3>
          <p className="admin-card-sub">Manage access, roles, and account status.</p>
        </div>
      </div>

      <div className="admin-filter-bar">
        <div className="admin-search-wrap">
          <span className="admin-search-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </span>
          <input
            type="text"
            className="admin-search-input"
            placeholder="Search by student name or email..."
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
          />
        </div>

        <select
          className="admin-select"
          value={userRoleFilter}
          onChange={(e) => setUserRoleFilter(e.target.value)}
          aria-label="Filter users by role"
        >
          <option value="all">All roles</option>
          <option value="student">STUDENT</option>
          <option value="admin">ADMIN</option>
        </select>

        <select
          className="admin-select"
          value={userStatusFilter}
          onChange={(e) => setUserStatusFilter(e.target.value)}
          aria-label="Filter users by status"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
        </select>
      </div>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>STUDENT NAME</th>
              <th>EMAIL</th>
              <th>ROLE</th>
              <th>EXAM PROFILES</th>
              <th>STATUS</th>
              <th style={{ textAlign: 'right' }}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: '1.5rem' }}>
                  No matching user accounts found.
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => {
                const isAdmin = u.role === 'ADMIN';
                return (
                  <tr key={u.id}>
                    <td>
                      <div className="admin-user-cell">
                        <span className="admin-row-avatar">{getInitials(u.fullName, 'ST')}</span>
                        <strong>{u.fullName}</strong>
                      </div>
                    </td>
                    <td>{u.email || u.username}</td>
                    <td>
                      <span className={`admin-role-pill ${isAdmin ? 'admin' : ''}`}>{u.role}</span>
                    </td>
                    <td>{u.examProfilesCount ?? 0}</td>
                    <td>
                      <span className={`admin-status-tag ${u.active ? 'active' : 'deactivated'}`}>
                        &bull; {u.active ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td>
                      <div className="admin-actions-cell">
                        {isAdmin ? (
                          <span className="admin-protected-tag">Single Admin</span>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="admin-outline-btn"
                              onClick={() => handleToggleUserStatus(u)}
                            >
                              {u.active ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              className="admin-trash-btn"
                              title="Delete student account"
                              onClick={() =>
                                setConfirmDelete({ kind: 'user', id: u.id, label: u.fullName })
                              }
                            >
                              <TrashIcon />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="admin-table-footer">
        <span>Showing {filteredUsers.length} of {users.length} accounts</span>
        {(userSearch || userRoleFilter !== 'all' || userStatusFilter !== 'all' || activeTab !== 'users') && (
          <button
            type="button"
            className="admin-link-action"
            onClick={() => {
              setUserSearch('');
              setUserRoleFilter('all');
              setUserStatusFilter('all');
              selectTab('users');
            }}
          >
            View all {users.length} users
          </button>
        )}
      </div>
    </div>
  );

  const renderMaterialsCard = () => (
    <div className={`admin-panel-card ${activeTab === 'materials' ? 'section-highlighted' : ''}`}>
      <div className="admin-card-head">
        <div>
          <h3 className="admin-card-title">Uploaded Study Materials</h3>
          <p className="admin-card-sub">Review extraction quality and moderation status.</p>
        </div>
        <button type="button" className="admin-outline-btn" onClick={handleExportModerationLog}>
          Export moderation log
        </button>
      </div>

      {isOverviewMode && (
        <div className="admin-filter-bar">
          <div className="admin-search-wrap">
            <span className="admin-search-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Search material title, student, or course..."
              value={materialSearch}
              onChange={(e) => setMaterialSearch(e.target.value)}
            />
          </div>
          <select
            className="admin-select"
            value={materialReadinessFilter}
            onChange={(e) => setMaterialReadinessFilter(e.target.value)}
            aria-label="Filter materials by extracted readiness"
          >
            <option value="all">All extraction states</option>
            <option value="ready">Ready</option>
            <option value="unreadable">Empty or unreadable</option>
          </select>
          <select
            className="admin-select"
            value={materialModerationFilter}
            onChange={(e) => setMaterialModerationFilter(e.target.value)}
            aria-label="Filter materials by moderation status"
          >
            <option value="all">All moderation statuses</option>
            <option value="approved">Approved</option>
            <option value="flagged for review">Flagged for review</option>
          </select>
        </div>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>MATERIAL TITLE / FILE</th>
              <th>OWNER / STUDENT</th>
              <th>EXTRACTED TEXT</th>
              <th>MODERATION STATUS</th>
              <th style={{ textAlign: 'right' }}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {filteredMaterials.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: '1.5rem' }}>
                  No study materials found.
                </td>
              </tr>
            ) : (
              filteredMaterials.map((m) => {
                const isApproved = m.moderationStatus === 'Approved';
                return (
                  <tr key={m.materialId}>
                    <td>
                      <div className="admin-file-cell">
                        <span className="admin-file-icon">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                          </svg>
                        </span>
                        <strong>{m.fileName}</strong>
                      </div>
                    </td>
                    <td>{m.ownerName}</td>
                    <td>
                      <span className={`admin-readiness-tag ${m.ready ? 'ready' : 'unreadable'}`}>
                        &bull; {m.readiness}
                      </span>
                    </td>
                    <td>
                      <span className={`admin-status-tag ${isApproved ? 'approved' : 'flagged'}`}>
                        {m.moderationStatus}
                      </span>
                    </td>
                    <td>
                      <div className="admin-actions-cell">
                        <button
                          type="button"
                          className="admin-link-action"
                          onClick={() => setInspectMaterial(m)}
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          className="admin-outline-btn"
                          onClick={() => handleToggleModeration(m)}
                        >
                          {isApproved ? 'Flag' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          className="admin-trash-btn"
                          title="Delete invalid study material"
                          onClick={() =>
                            setConfirmDelete({ kind: 'material', id: m.materialId, label: m.fileName })
                          }
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const pageMeta = {
    overview: {
      eyebrow: 'PLATFORM INTELLIGENCE',
      title: 'Admin Overview',
      subtitle: 'Monitor platform activity, AI quiz generation, and content governance.',
    },
    users: {
      eyebrow: 'ACCESS CONTROL',
      title: 'User Management',
      subtitle: 'Manage student accounts, active status, and exam profile counts.',
    },
    materials: {
      eyebrow: 'CONTENT GOVERNANCE',
      title: 'Study Materials',
      subtitle: 'Human-in-the-loop review of extracted material text and moderation flags.',
    },
    'quiz-logs': {
      eyebrow: 'AI RELIABILITY',
      title: 'AI Quiz & Logs',
      subtitle: 'Audit Gemini AI vs. local fallback generation and grounding verification.',
    },
    settings: {
      eyebrow: 'SYSTEM POLICY',
      title: 'Admin Settings',
      subtitle: 'Single-Admin enforcement, AI fallback configuration, and security.',
    },
  }[isOverviewMode ? 'overview' : activeTab];

  return (
    <div className={`admin-layout ${darkMode ? 'dark' : ''}`}>
      {isMobileSidebarOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={() => setIsMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`admin-sidebar ${isMobileSidebarOpen ? 'mobile-open' : ''}`}>
        <div className="admin-sidebar-brand-row">
          <div className="admin-brand-left">
            <div className="admin-brand-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 3v18h18" />
                <path d="M18 17V9" />
                <path d="M13 17V5" />
                <path d="M8 17v-3" />
              </svg>
            </div>
            <div>
              <h2 className="admin-brand-title">ExamErp</h2>
              <span className="admin-brand-sub">ADMIN WORKSPACE</span>
            </div>
          </div>
          <button
            type="button"
            className="admin-sidebar-close"
            onClick={() => setIsMobileSidebarOpen(false)}
            aria-label="Close admin sidebar"
          >
            &times;
          </button>
        </div>

        <span className="admin-nav-section-label">MANAGEMENT</span>
        <nav className="admin-nav-links">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`admin-nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => selectTab(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="admin-sidebar-bottom">
          <div className="admin-health-card">
            <div className="admin-health-head">
              <span className="admin-health-dot" />
              <span>System health</span>
            </div>
            <p className="admin-health-copy">
              {overview?.geminiConfigured
                ? 'AI service and content checks are running normally.'
                : 'Fallback quiz engine active and content checks running.'}
            </p>
          </div>

          <button type="button" className="admin-signout-btn" onClick={onLogout}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="admin-main-wrap">
        <header className="admin-header">
          <div className="admin-header-left">
            <button
              type="button"
              className="admin-mobile-menu-btn"
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Open admin menu"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <div>
              <div className="admin-header-welcome">Welcome to ExamErp</div>
              <div className="admin-header-sub">{formattedHeaderDate} &bull; Platform administration</div>
            </div>
          </div>

          <div className="admin-header-right">
            <div className="admin-icon-btn-wrap">
              <button
                type="button"
                className="admin-icon-btn"
                onClick={() => setShowNotifMenu((prev) => !prev)}
                aria-label="Admin alerts"
                title="Governance Alerts"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {flaggedMaterialsList.length > 0 && (
                  <span className="admin-bell-badge">{flaggedMaterialsList.length}</span>
                )}
              </button>

              {showNotifMenu && (
                <div className="admin-notif-dropdown">
                  <div className="admin-notif-head">
                    <span>Content Governance Alerts</span>
                    <button
                      type="button"
                      className="admin-link-action"
                      onClick={() => setShowNotifMenu(false)}
                    >
                      Close
                    </button>
                  </div>
                  <div className="admin-notif-list">
                    {flaggedMaterialsList.length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: '#64748b', padding: '0.5rem 0' }}>
                        All uploaded study materials are approved.
                      </div>
                    ) : (
                      flaggedMaterialsList.map((mat) => (
                        <button
                          key={mat.materialId}
                          type="button"
                          className="admin-notif-row"
                          onClick={() => {
                            setShowNotifMenu(false);
                            setInspectMaterial(mat);
                          }}
                        >
                          <strong>{mat.fileName}</strong>
                          <span>
                            {mat.readiness} &bull; Owner: {mat.ownerName}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              className="admin-icon-btn"
              onClick={onToggleTheme}
              title="Toggle theme"
              aria-label="Toggle theme"
            >
              {darkMode ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2" />
                  <path d="M12 20v2" />
                  <path d="m4.93 4.93 1.41 1.41" />
                  <path d="m17.66 17.66 1.41 1.41" />
                  <path d="M2 12h2" />
                  <path d="M20 12h2" />
                  <path d="m6.34 17.66-1.41 1.41" />
                  <path d="m19.07 4.93-1.41 1.41" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              )}
            </button>

            <div className="admin-profile-chip">
              <div className="admin-profile-meta">
                <span className="admin-profile-name">{adminName}</span>
                <span className="admin-profile-role">Super Admin</span>
              </div>
              <div className="admin-avatar-circle">{getInitials(adminName, 'SA')}</div>
            </div>
          </div>
        </header>

        <main className="admin-body" ref={mainScrollRef}>
          <div className="admin-content-stack">
            {isOverviewMode ? (
              <>
                <section
                  id="section-overview"
                  ref={overviewSectionRef}
                  className="admin-scroll-section"
                  style={{ scrollMarginTop: '96px' }}
                >
                  <div className="admin-page-head">
                    <div>
                      <div className="admin-eyebrow">{pageMeta.eyebrow}</div>
                      <h1 className="admin-page-title">{pageMeta.title}</h1>
                      <p className="admin-page-subtitle">{pageMeta.subtitle}</p>
                    </div>
                    <span className={`admin-status-pill ${overview?.geminiConfigured === false ? 'warn' : ''}`}>
                      <span className={`admin-health-dot ${overview?.geminiConfigured === false ? 'warn' : ''}`} />
                      {overview?.geminiConfigured === false
                        ? 'Operational (Local fallback ready)'
                        : 'All systems operational'}
                    </span>
                  </div>

                  {feedback.message && (
                    <div className={feedback.type === 'error' ? 'admin-alert-error' : 'admin-alert-success'}>
                      {feedback.message}
                    </div>
                  )}

                  {loading && !overview ? (
                    <div className="admin-panel-card" style={{ textAlign: 'center', padding: '2.5rem' }}>
                      Loading platform intelligence...
                    </div>
                  ) : (
                    <>
                      <div className="admin-kpi-grid">
                        <div className="admin-kpi-card">
                          <div className="admin-kpi-top">
                            <span className="admin-kpi-icon indigo">
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                                <circle cx="9" cy="7" r="4" />
                              </svg>
                            </span>
                            <span className="admin-kpi-pill">Students</span>
                          </div>
                          <span className="admin-kpi-label">Total Students</span>
                          <span className="admin-kpi-val">{overview?.totalStudents ?? 0}</span>
                          <span className="admin-kpi-sub">
                            {overview?.activeStudents ?? 0} active accounts
                          </span>
                        </div>

                        <div className="admin-kpi-card">
                          <div className="admin-kpi-top">
                            <span className="admin-kpi-icon violet">
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                                <rect x="14" y="14" width="7" height="7" rx="1.5" />
                                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                              </svg>
                            </span>
                            <span className="admin-kpi-pill">Profiles</span>
                          </div>
                          <span className="admin-kpi-label">Active Exam Profiles</span>
                          <span className="admin-kpi-val">{overview?.activeExamProfiles ?? 0}</span>
                          <span className="admin-kpi-sub">
                            Across {overview?.distinctTopicsCount ?? 0} topics & subjects
                          </span>
                        </div>

                        <div className="admin-kpi-card">
                          <div className="admin-kpi-top">
                            <span className="admin-kpi-icon cyan">
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                <polyline points="14 2 14 8 20 8" />
                              </svg>
                            </span>
                            <span className="admin-kpi-pill">{overview?.readyMaterials ?? 0} Ready</span>
                          </div>
                          <span className="admin-kpi-label">Uploaded Materials</span>
                          <span className="admin-kpi-val">{overview?.uploadedMaterials ?? 0}</span>
                          <span className="admin-kpi-sub">PDFs & study notes</span>
                        </div>

                        <div className="admin-kpi-card">
                          <div className="admin-kpi-top">
                            <span className="admin-kpi-icon amber">
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z" />
                              </svg>
                            </span>
                            <span className="admin-kpi-pill">{overview?.geminiPercent ?? 0}% AI</span>
                          </div>
                          <span className="admin-kpi-label">Quizzes Generated</span>
                          <span className="admin-kpi-val">{overview?.quizzesGenerated ?? 0}</span>
                          <span className="admin-kpi-sub">
                            {overview?.geminiPercent ?? 0}% Gemini AI &bull; {overview?.fallbackPercent ?? 0}% fallback
                          </span>
                        </div>
                      </div>

                      <div className="admin-split-grid">
                        {renderQuizReliabilityCard()}

                        <div className="admin-panel-card">
                          <div className="admin-card-head">
                            <div>
                              <h3 className="admin-card-title">AI & Content Governance</h3>
                              <p className="admin-card-sub">Ethical AI and quality controls</p>
                            </div>
                            <span className="admin-shield-badge">
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                <polyline points="9 12 11 14 15 10" />
                              </svg>
                            </span>
                          </div>

                          <div className="admin-gov-list">
                            <div className="admin-gov-item">
                              <div className="admin-gov-left">
                                <span className="admin-gov-dot green" />
                                <div>
                                  <div className="admin-gov-title">Material grounding verification</div>
                                  <div className="admin-gov-sub">
                                    {overview?.groundedChecksPassed ?? 0} of {overview?.groundedChecksTotal ?? 0} checks passed
                                  </div>
                                </div>
                              </div>
                              <span className="admin-gov-right">{overview?.groundingRate ?? 100}%</span>
                            </div>

                            <div className="admin-gov-item">
                              <div className="admin-gov-left">
                                <span className={`admin-gov-dot ${(overview?.flaggedMaterials ?? 0) > 0 ? 'amber' : 'green'}`} />
                                <div>
                                  <div className="admin-gov-title">Unreadable file flags</div>
                                  <div className="admin-gov-sub">
                                    {overview?.flaggedMaterials ?? 0} materials need review
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="admin-gov-review-btn"
                                onClick={() => selectTab('materials')}
                              >
                                Review
                              </button>
                            </div>

                            <div className="admin-gov-item">
                              <div className="admin-gov-left">
                                <span className="admin-gov-dot green" />
                                <div>
                                  <div className="admin-gov-title">Fallback readiness</div>
                                  <div className="admin-gov-sub">
                                    Local generator verified &bull; Continuity active
                                  </div>
                                </div>
                              </div>
                              <span className="admin-gov-right">Ready</span>
                            </div>

                            <div className="admin-gov-item">
                              <div className="admin-gov-left">
                                <span className="admin-gov-dot indigo" />
                                <div>
                                  <div className="admin-gov-title">Bias & quality sampling</div>
                                  <div className="admin-gov-sub">Human-in-the-loop audit active</div>
                                </div>
                              </div>
                              <span className="admin-gov-right">On track</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            className="admin-primary-btn"
                            onClick={() => setShowGovernanceModal(true)}
                          >
                            View governance report
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </section>

                {!loading && overview && (
                  <>
                    <section
                      id="section-user-management"
                      ref={usersSectionRef}
                      className="admin-scroll-section"
                      style={{ scrollMarginTop: '96px' }}
                    >
                      {renderUserAccountsCard()}
                    </section>

                    <section
                      id="section-study-materials"
                      ref={materialsSectionRef}
                      className="admin-scroll-section"
                      style={{ scrollMarginTop: '96px' }}
                    >
                      {renderMaterialsCard()}
                    </section>
                    <div className="admin-panel-card">
                      <div className="admin-card-head">
                        <div>
                          <h3 className="admin-card-title">Student Quiz Attempts</h3>
                          <p className="admin-card-sub">Read-only record of completed student quiz scores and AI sources</p>
                        </div>
                      </div>
                      <div className="admin-table-wrap">
                        <table className="admin-table">
                          <thead>
                            <tr>
                              <th>STUDENT</th>
                              <th>EXAM / TOPIC</th>
                              <th>DIFFICULTY</th>
                              <th>SCORE</th>
                              <th>SOURCE</th>
                              <th>COMPLETED AT</th>
                            </tr>
                          </thead>
                          <tbody>
                            {quizAttempts.length === 0 ? (
                              <tr>
                                <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: '1.5rem' }}>
                                  No student quiz attempts recorded yet.
                                </td>
                              </tr>
                            ) : (
                              quizAttempts.map((attempt) => (
                                <tr key={attempt.attemptId}>
                                  <td>
                                    <strong>{attempt.studentName}</strong>
                                    {attempt.studentEmail && (
                                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{attempt.studentEmail}</div>
                                    )}
                                  </td>
                                  <td>
                                    {formatAttemptTopicTitle(attempt, materials)}
                                  </td>
                                  <td>{attempt.difficulty}</td>
                                  <td>
                                    <strong>
                                      {attempt.score} / {attempt.totalQuestions} ({attempt.percentage}%)
                                    </strong>
                                  </td>
                                  <td>
                                    <span className={`admin-status-tag ${attempt.source === 'GEMINI' ? 'approved' : 'flagged'}`}>
                                      {attempt.sourceLabel || (attempt.source === 'GEMINI' ? 'Gemini AI' : 'Local Backup')}
                                    </span>
                                  </td>
                                  <td>{formatShortDate(attempt.completedAt)}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="admin-page-head">
                  <div>
                    <div className="admin-eyebrow">{pageMeta.eyebrow}</div>
                    <h1 className="admin-page-title">{pageMeta.title}</h1>
                    <p className="admin-page-subtitle">{pageMeta.subtitle}</p>
                  </div>
                  <span className={`admin-status-pill ${overview?.geminiConfigured === false ? 'warn' : ''}`}>
                    <span className={`admin-health-dot ${overview?.geminiConfigured === false ? 'warn' : ''}`} />
                    {overview?.geminiConfigured === false
                      ? 'Operational (Local fallback ready)'
                      : 'All systems operational'}
                  </span>
                </div>

                {feedback.message && (
                  <div className={feedback.type === 'error' ? 'admin-alert-error' : 'admin-alert-success'}>
                    {feedback.message}
                  </div>
                )}

                {activeTab === 'quiz-logs' && (
                  <>
                    {renderQuizReliabilityCard()}
                    <div className="admin-panel-card">
                      <div className="admin-card-head">
                        <div>
                          <h3 className="admin-card-title">Quiz Generation Audit Logs</h3>
                          <p className="admin-card-sub">Recent Gemini AI and local fallback quiz generations</p>
                        </div>
                      </div>
                      <div className="admin-table-wrap">
                        <table className="admin-table">
                          <thead>
                            <tr>
                              <th>MATERIAL / FILE</th>
                              <th>SOURCE</th>
                              <th>DIFFICULTY</th>
                              <th>QUESTIONS</th>
                              <th>GROUNDED</th>
                              <th>GENERATED AT</th>
                            </tr>
                          </thead>
                          <tbody>
                            {quizLogs.length === 0 ? (
                              <tr>
                                <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: '1.5rem' }}>
                                  No quizzes generated yet. Generate a quiz in Student Workspace to record logs.
                                </td>
                              </tr>
                            ) : (
                              quizLogs.map((log) => (
                                <tr key={log.id}>
                                  <td><strong>{log.fileName}</strong></td>
                                  <td>
                                    <span className={`admin-status-tag ${log.sourceKey === 'GEMINI' || log.sourceKey === 'gemini' ? 'approved' : 'flagged'}`}>
                                      {log.source}
                                    </span>
                                  </td>
                                  <td>{log.difficulty}</td>
                                  <td>{log.questionCount}</td>
                                  <td>{log.groundedCount}/{log.questionCount}</td>
                                  <td>{formatShortDate(log.createdAt)}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <div className="admin-panel-card">
                      <div className="admin-card-head">
                        <div>
                          <h3 className="admin-card-title">Student Quiz Attempts</h3>
                          <p className="admin-card-sub">Read-only record of completed student quiz scores and AI sources</p>
                        </div>
                      </div>
                      <div className="admin-table-wrap">
                        <table className="admin-table">
                          <thead>
                            <tr>
                              <th>STUDENT</th>
                              <th>EXAM / TOPIC</th>
                              <th>DIFFICULTY</th>
                              <th>SCORE</th>
                              <th>SOURCE</th>
                              <th>COMPLETED AT</th>
                            </tr>
                          </thead>
                          <tbody>
                            {quizAttempts.length === 0 ? (
                              <tr>
                                <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: '1.5rem' }}>
                                  No student quiz attempts recorded yet.
                                </td>
                              </tr>
                            ) : (
                              quizAttempts.map((attempt) => (
                                <tr key={attempt.attemptId}>
                                  <td>
                                    <strong>{attempt.studentName}</strong>
                                    {attempt.studentEmail && (
                                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{attempt.studentEmail}</div>
                                    )}
                                  </td>
                                  <td>
                                    {formatAttemptTopicTitle(attempt, materials)}
                                  </td>
                                  <td>{attempt.difficulty}</td>
                                  <td>
                                    <strong>
                                      {attempt.score} / {attempt.totalQuestions} ({attempt.percentage}%)
                                    </strong>
                                  </td>
                                  <td>
                                    <span className={`admin-status-tag ${attempt.source === 'GEMINI' ? 'approved' : 'flagged'}`}>
                                      {attempt.sourceLabel || (attempt.source === 'GEMINI' ? 'Gemini AI' : 'Local Backup')}
                                    </span>
                                  </td>
                                  <td>{formatShortDate(attempt.completedAt)}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}

                {activeTab === 'settings' && (
                  <div className="admin-settings-grid">
                    <div className="admin-panel-card">
                      <div>
                        <h3 className="admin-card-title">Single-Admin Security Policy</h3>
                        <p className="admin-card-sub">Role-based access control rules enforced on the server</p>
                      </div>
                      <div className="admin-gov-list">
                        <div className="admin-gov-item">
                          <div>
                            <div className="admin-gov-title">Primary System Admin</div>
                            <div className="admin-gov-sub">{currentUser?.email || 'admin@examerp.edu'}</div>
                          </div>
                          <span className="admin-role-pill admin">ADMIN</span>
                        </div>
                        <div className="admin-gov-item">
                          <div>
                            <div className="admin-gov-title">Single Admin Enforcement</div>
                            <div className="admin-gov-sub">Public registration strictly creates STUDENT accounts</div>
                          </div>
                          <span className="admin-status-tag active">Enforced</span>
                        </div>
                        <div className="admin-gov-item">
                          <div>
                            <div className="admin-gov-title">AI Quiz Model</div>
                            <div className="admin-gov-sub">
                              {overview?.configuredModel || 'gemini-3.8-flash'} &bull; Local fallback always active
                            </div>
                          </div>
                          <span className="admin-status-tag active">Ready</span>
                        </div>
                      </div>
                    </div>

                    <form className="admin-panel-card" onSubmit={handleAdminPasswordSubmit}>
                      <div>
                        <h3 className="admin-card-title">Update Admin Password</h3>
                        <p className="admin-card-sub">Keep your single System Admin credentials secure</p>
                      </div>
                      <div className="admin-form-group">
                        <label>Current password</label>
                        <input
                          type="password"
                          value={currentPw}
                          onChange={(e) => setCurrentPw(e.target.value)}
                          required
                        />
                      </div>
                      <div className="admin-form-group">
                        <label>New password (min 8 characters)</label>
                        <input
                          type="password"
                          value={newPw}
                          onChange={(e) => setNewPw(e.target.value)}
                          minLength={8}
                          required
                        />
                      </div>
                      <div className="admin-form-group">
                        <label>Confirm new password</label>
                        <input
                          type="password"
                          value={confirmPw}
                          onChange={(e) => setConfirmPw(e.target.value)}
                          minLength={8}
                          required
                        />
                      </div>
                      <button type="submit" className="admin-primary-btn" disabled={pwSaving}>
                        {pwSaving ? 'Updating...' : 'Update password'}
                      </button>
                    </form>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {inspectMaterial && (
        <div className="admin-modal-backdrop" onClick={() => setInspectMaterial(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-card-head">
              <div>
                <h3 className="admin-card-title">{inspectMaterial.fileName}</h3>
                <p className="admin-card-sub">
                  Owner: {inspectMaterial.ownerName} &bull; Extracted length: {inspectMaterial.extractedLength ?? 0} chars
                </p>
              </div>
              <span className={`admin-status-tag ${inspectMaterial.moderationStatus === 'Approved' ? 'approved' : 'flagged'}`}>
                {inspectMaterial.moderationStatus}
              </span>
            </div>

            <div className="admin-preview-box">
              {inspectMaterial.extractedTextPreview
                ? inspectMaterial.extractedTextPreview
                : 'No readable text could be extracted from this uploaded material.'}
            </div>

            <div className="admin-actions-cell">
              <button
                type="button"
                className="admin-outline-btn"
                onClick={() =>
                  handleToggleModeration(
                    inspectMaterial,
                    inspectMaterial.moderationStatus === 'Approved' ? 'Flagged for review' : 'Approved'
                  )
                }
              >
                {inspectMaterial.moderationStatus === 'Approved' ? 'Flag for review' : 'Approve material'}
              </button>
              <button
                type="button"
                className="admin-primary-btn"
                style={{ width: 'auto', padding: '0.48rem 1rem' }}
                onClick={() => setInspectMaterial(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showGovernanceModal && (
        <div className="admin-modal-backdrop" onClick={() => setShowGovernanceModal(false)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-card-head">
              <div>
                <h3 className="admin-card-title">AI & Content Governance Report</h3>
                <p className="admin-card-sub">Human-in-the-loop personalized learning oversight summary</p>
              </div>
            </div>
            <div className="admin-gov-list">
              <div className="admin-gov-item">
                <div>
                  <div className="admin-gov-title">Grounding Pass Rate</div>
                  <div className="admin-gov-sub">
                    {overview?.groundedChecksPassed ?? 0} of {overview?.groundedChecksTotal ?? 0} quiz items verified against source text
                  </div>
                </div>
                <strong>{overview?.groundingRate ?? 100}%</strong>
              </div>
              <div className="admin-gov-item">
                <div>
                  <div className="admin-gov-title">Material Extraction Health</div>
                  <div className="admin-gov-sub">
                    {overview?.readyMaterials ?? 0} ready &bull; {overview?.unreadableMaterials ?? 0} unreadable
                  </div>
                </div>
                <strong>{overview?.flaggedMaterials ?? 0} flagged</strong>
              </div>
              <div className="admin-gov-item">
                <div>
                  <div className="admin-gov-title">AI Continuity (Gemini + Local Fallback)</div>
                  <div className="admin-gov-sub">
                    {overview?.geminiCount ?? 0} Gemini AI &bull; {overview?.fallbackCount ?? 0} Local fallback
                  </div>
                </div>
                <strong>{overview?.quizzesGenerated ?? 0} total</strong>
              </div>
            </div>
            <div className="admin-actions-cell">
              <button type="button" className="admin-outline-btn" onClick={handleExportModerationLog}>
                Export CSV log
              </button>
              <button
                type="button"
                className="admin-primary-btn"
                style={{ width: 'auto', padding: '0.48rem 1rem' }}
                onClick={() => setShowGovernanceModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="admin-modal-backdrop" onClick={() => setConfirmDelete(null)}>
          <div className="admin-modal-card" style={{ maxWidth: '420px' }} onClick={(e) => e.stopPropagation()}>
            <h3 className="admin-card-title">
              Delete {confirmDelete.kind === 'user' ? 'student account' : 'study material'}?
            </h3>
            <p className="admin-card-sub">
              {confirmDelete.kind === 'user'
                ? `This will permanently remove "${confirmDelete.label}" and all of their exam profiles, topics, and materials.`
                : `This will permanently remove "${confirmDelete.label}" from the database.`}
            </p>
            <div className="admin-actions-cell">
              <button
                type="button"
                className="admin-outline-btn"
                onClick={() => setConfirmDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="admin-primary-btn"
                style={{ width: 'auto', background: '#ef4444', padding: '0.48rem 1rem' }}
                onClick={handleConfirmDelete}
              >
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
