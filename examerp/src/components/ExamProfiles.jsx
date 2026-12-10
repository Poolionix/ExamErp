import { useState, useEffect, useMemo } from 'react';
import {
  getItemConfidence,
  subscribeConfidenceUpdates,
} from '../utils/confidenceStore';
import {
  getExamProfiles,
  createExamProfile,
  updateExamProfileApi,
  deleteExamProfileApi,
} from '../services/api';
import {
  extractAuthUserId,
  filterItemsByCurrentUser,
  readUserJson,
  writeUserJson,
} from '../utils/userStorage';
import {
  EXAM_PROFILES_STORAGE_KEY,
  EXAM_PROFILES_UPDATED_EVENT,
  clearNoticeForProfile,
  hasProfileEnded,
  syncEndedExamProfiles,
  syncScheduleFromProfiles,
} from '../utils/examProfileLifecycle';
import './ExamProfile.css';

const TOPIC_CATEGORIES_STORAGE_KEY = 'examerp_topic_categories_v1';

function readTopicCategoriesMap() {
  const parsed = readUserJson(TOPIC_CATEGORIES_STORAGE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function resolveExamCategory(item, categoryMap) {
  const id = item?.materialId ?? item?.id;
  const savedCat = categoryMap?.[id] ?? categoryMap?.[String(id)];
  const rawCode =
    savedCat ||
    (item?.code && String(item.code).toUpperCase() !== 'FILE'
      ? item.code
      : item?.courseCode && String(item.courseCode).toUpperCase() !== 'FILE'
      ? item.courseCode
      : '');
  const cleaned = String(rawCode || '').trim().toUpperCase();
  return cleaned || 'UNCATEGORIZED';
}

function formatMaterialTopicTitle(item) {
  const rawName = String(item?.name || item?.fileName || 'Untitled Topic').trim();
  const withoutExt = rawName.replace(/\.[^/.]+$/, '').trim();
  return withoutExt || rawName;
}

function getProfileTopicStats(profile, exams, categoryMap) {
  const list = Array.isArray(exams) ? exams : [];
  const profileCode = String(profile?.courseCode || '').trim().toUpperCase();

  const matched = profileCode
    ? list.filter((item) => resolveExamCategory(item, categoryMap) === profileCode)
    : list;

  const total = matched.length;
  if (total === 0) return { count: 0, readiness: 0 };

  const sum = matched.reduce((acc, item) => {
    const id = item?.materialId ?? item?.id;
    const stored = getItemConfidence('material', id, null);
    const val = typeof stored === 'number' ? stored : 0;
    return acc + val;
  }, 0);

  return {
    count: total,
    readiness: Math.round(sum / total),
  };
}

function normalizeProfileType(val) {
  return val === 'quiz' ? 'quiz' : 'exam';
}

function extractUserId(currentUser) {
  const uid = extractAuthUserId(currentUser);
  const numId = Number(uid);
  return Number.isFinite(numId) && numId > 0 ? numId : null;
}

function readProfilesFromStorage() {
  const parsed = readUserJson(EXAM_PROFILES_STORAGE_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.map((p) => ({
    ...p,
    profileType: normalizeProfileType(p?.profileType),
  }));
}

function formatTimeDisplay(timeStr) {
  if (!timeStr) return '';
  const parts = String(timeStr).split(':');
  if (parts.length < 2) return timeStr;
  const h = Number(parts[0]);
  const m = parts[1];
  if (!Number.isFinite(h)) return timeStr;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${m} ${period}`;
}

function writeProfilesToStorage(list) {
  try {
    writeUserJson(EXAM_PROFILES_STORAGE_KEY, list);
    syncScheduleFromProfiles(list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(EXAM_PROFILES_UPDATED_EVENT, { detail: list }));
    }
  } catch (err) {
    void err;
  }
}

function mapBackendProfileToUi(item, existingList = []) {
  const backendId = item?.profileId ?? item?.id;
  const matchedLocal = existingList.find(
    (p) =>
      String(p.profileId ?? p.id) === String(backendId) ||
      (String(p.examName || '').trim() === String(item?.examName || '').trim() &&
        String(p.examDate || '') === String(item?.examDate || ''))
  );

  const rawName = String(item?.examName || '').trim();
  let parsedCode = matchedLocal?.courseCode || '';
  let parsedName = rawName;

  const dashMatch = rawName.match(/^([A-Za-z]{2,8}\d{2,4}[A-Za-z0-9-]*)\s+—\s+(.+)$/);
  if (dashMatch) {
    parsedCode = dashMatch[1].toUpperCase();
    parsedName = dashMatch[2].trim();
  }

  return {
    id: backendId ?? matchedLocal?.id ?? Date.now(),
    profileId: backendId ?? matchedLocal?.profileId ?? null,
    userId: item?.user?.id ?? item?.user?.userId ?? item?.userId ?? matchedLocal?.userId ?? null,
    profileType: normalizeProfileType(matchedLocal?.profileType),
    courseCode: parsedCode,
    examName: parsedName || 'Untitled Profile',
    examDate: item?.examDate ? String(item.examDate).substring(0, 10) : '',
    startTime: matchedLocal?.startTime || '09:00',
    endTime: matchedLocal?.endTime || '10:00',
    description: matchedLocal?.description || '',
    isActive: matchedLocal ? Boolean(matchedLocal.isActive) : false,
    createdAt: item?.createdAt || matchedLocal?.createdAt || null,
  };
}

function getDefaultFutureDate() {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function ExamProfiles({ isDarkMode, exams = [], setCurrentView, currentUser }) {
  const [profiles, setProfiles] = useState(() => readProfilesFromStorage());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confidenceTick, setConfidenceTick] = useState(0);
  const [categoryMap, setCategoryMap] = useState(() => readTopicCategoriesMap());

  const [profileType, setProfileType] = useState('exam');
  const [courseCode, setCourseCode] = useState('');
  const [examName, setExamName] = useState('');
  const [examDate, setExamDate] = useState(() => getDefaultFutureDate());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [description, setDescription] = useState('');
  const [selectedTopicDropdown, setSelectedTopicDropdown] = useState('');
  const [setAsActive, setSetAsActive] = useState(true);

  const resolvedUserId = useMemo(() => extractUserId(currentUser), [currentUser]);

  const groupedMaterialTopics = useMemo(() => {
    const list = Array.isArray(exams) ? exams : [];
    const groupsMap = new Map();

    list.forEach((item, idx) => {
      const category = resolveExamCategory(item, categoryMap);
      const title = formatMaterialTopicTitle(item);
      const id = String(item?.materialId ?? item?.id ?? `topic-${idx}`);
      if (!groupsMap.has(category)) {
        groupsMap.set(category, []);
      }
      groupsMap.get(category).push({ id, title, category });
    });

    return Array.from(groupsMap.entries()).map(([category, items]) => ({
      category,
      items,
    }));
  }, [exams, categoryMap]);

  const availableCategories = useMemo(
    () =>
      groupedMaterialTopics
        .map((g) => g.category)
        .filter((cat) => cat && cat !== 'UNCATEGORIZED'),
    [groupedMaterialTopics]
  );

  const appendTopicsToDescription = (titlesToAdd, pickedCategory) => {
    const existingParts = description
      .split(/[\n,]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    const seen = new Set(existingParts.map((p) => p.toLowerCase()));
    const nextParts = [...existingParts];

    for (const title of titlesToAdd) {
      const clean = String(title || '').trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        nextParts.push(clean);
      }
    }

    setDescription(nextParts.join(', '));
    if (!courseCode.trim() && pickedCategory && pickedCategory !== 'UNCATEGORIZED') {
      setCourseCode(pickedCategory);
    }
  };

  const selectedTopicsList = useMemo(
    () =>
      description
        .split(/[\n,]+/)
        .map((part) => part.trim())
        .filter(Boolean),
    [description]
  );

  const handleRemoveSelectedTopic = (topicToRemove) => {
    const nextList = selectedTopicsList.filter(
      (item) => item.toLowerCase() !== String(topicToRemove).toLowerCase()
    );
    setDescription(nextList.join(', '));
  };

  const handleSelectTopicDropdown = (value) => {
    setSelectedTopicDropdown('');
    if (!value) return;

    if (value.startsWith('CATEGORY::')) {
      const cat = value.slice('CATEGORY::'.length);
      const group = groupedMaterialTopics.find((g) => g.category === cat);
      if (group && group.items.length > 0) {
        appendTopicsToDescription(
          group.items.map((item) => item.title),
          cat
        );
      }
      return;
    }

    if (value.startsWith('TOPIC::')) {
      const targetId = value.slice('TOPIC::'.length);
      for (const group of groupedMaterialTopics) {
        const found = group.items.find((item) => item.id === targetId);
        if (found) {
          appendTopicsToDescription([found.title], found.category);
          break;
        }
      }
    }
  };

  useEffect(() => {
    const unsub = subscribeConfidenceUpdates(() => setConfidenceTick((t) => t + 1));
    const syncCategories = () => setCategoryMap(readTopicCategoriesMap());
    const syncProfilesEvent = (event) => {
      if (Array.isArray(event?.detail)) {
        setProfiles(event.detail);
      } else {
        setProfiles(readProfilesFromStorage());
      }
    };
    const checkExpiredNow = () => {
      const res = syncEndedExamProfiles(new Date());
      if (res.updated) {
        setProfiles(res.profiles);
      }
    };

    const interval = setInterval(checkExpiredNow, 2000);
    window.addEventListener('examerp:categories-updated', syncCategories);
    window.addEventListener(EXAM_PROFILES_UPDATED_EVENT, syncProfilesEvent);
    window.addEventListener('storage', syncCategories);
    window.addEventListener('focus', syncCategories);
    window.addEventListener('focus', checkExpiredNow);
    return () => {
      clearInterval(interval);
      unsub();
      window.removeEventListener('examerp:categories-updated', syncCategories);
      window.removeEventListener(EXAM_PROFILES_UPDATED_EVENT, syncProfilesEvent);
      window.removeEventListener('storage', syncCategories);
      window.removeEventListener('focus', syncCategories);
      window.removeEventListener('focus', checkExpiredNow);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    getExamProfiles(resolvedUserId)
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : [];
        const localList = readProfilesFromStorage();
        const filteredByUser = filterItemsByCurrentUser(
          list,
          resolvedUserId ? { id: resolvedUserId } : null
        );

        const formatted = filteredByUser.map((item) => mapBackendProfileToUi(item, localList));
        writeUserJson(EXAM_PROFILES_STORAGE_KEY, formatted);
        const synced = syncEndedExamProfiles(new Date());
        setProfiles(synced.profiles);
        setErrorMsg('');
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Error loading exam profiles from backend:', err);
        const synced = syncEndedExamProfiles(new Date());
        setProfiles(synced.profiles);
        setErrorMsg('Unable to reach backend API. Showing cached local profiles.');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [resolvedUserId]);

  useEffect(() => {
    syncScheduleFromProfiles(profiles);
  }, [profiles]);

  const activeCount = useMemo(
    () => profiles.filter((p) => p && p.isActive).length,
    [profiles]
  );

  const openCreateModal = () => {
    setEditingId(null);
    setProfileType('exam');
    setCourseCode('');
    setExamName('');
    setExamDate(getDefaultFutureDate());
    setStartTime('09:00');
    setEndTime('10:00');
    setDescription('');
    setSetAsActive(true);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const openEditModal = (profile) => {
    setEditingId(profile.id);
    setProfileType(normalizeProfileType(profile.profileType));
    setCourseCode(profile.courseCode || '');
    setExamName(profile.examName || '');
    setExamDate(profile.examDate || getDefaultFutureDate());
    setStartTime(profile.startTime || '09:00');
    setEndTime(profile.endTime || '10:00');
    setDescription(profile.description || '');
    setSetAsActive(Boolean(profile.isActive));
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const cleanName = examName.trim();
    const cleanCode = courseCode.trim().toUpperCase();
    const cleanType = normalizeProfileType(profileType);
    if (!cleanName || !examDate) return;
    if (startTime && endTime && endTime <= startTime) {
      setErrorMsg('End time must be later than start time.');
      return;
    }
    if (setAsActive && hasProfileEnded({ examDate, endTime: endTime || '10:00' }, new Date())) {
      setErrorMsg('Selected exam date and end time have already ended. Choose a future time or uncheck "Set as active".');
      return;
    }

    const combinedExamName =
      cleanCode && !cleanName.toUpperCase().startsWith(cleanCode)
        ? `${cleanCode} — ${cleanName}`
        : cleanName;

    setSaving(true);
    setErrorMsg('');

    try {
      if (editingId !== null) {
        const existingProfile = profiles.find((p) => p.id === editingId);
        const backendId = existingProfile?.profileId ?? existingProfile?.id;
        let savedRecord = null;

        if (Number(backendId) > 0) {
          try {
            savedRecord = await updateExamProfileApi(backendId, {
              examName: combinedExamName,
              examDate,
              ...(resolvedUserId ? { user: { id: resolvedUserId } } : {}),
            });
          } catch (updateErr) {
            console.error('Error updating exam profile in backend:', updateErr);
            setErrorMsg('Updated locally (backend PUT /api/exam-profiles/{id} unavailable).');
          }
        }

        const updatedList = profiles.map((p) =>
          p.id === editingId
            ? {
                ...p,
                profileId: savedRecord?.profileId ?? p.profileId,
                profileType: cleanType,
                courseCode: cleanCode,
                examName: cleanName,
                examDate: savedRecord?.examDate
                  ? String(savedRecord.examDate).substring(0, 10)
                  : examDate,
                startTime: startTime || '09:00',
                endTime: endTime || '10:00',
                description: description.trim(),
                isActive: setAsActive,
              }
            : p
        );
        clearNoticeForProfile(existingProfile?.profileId ?? existingProfile?.id);
        setProfiles(updatedList);
        writeProfilesToStorage(updatedList);
      } else {
        const payload = {
          examName: combinedExamName,
          examDate,
          ...(resolvedUserId ? { user: { id: resolvedUserId } } : {}),
        };

        const saved = await createExamProfile(payload);
        const createdItem = {
          id: saved?.profileId ?? saved?.id ?? Date.now(),
          profileId: saved?.profileId ?? saved?.id ?? null,
          userId: saved?.user?.id ?? saved?.user?.userId ?? resolvedUserId,
          profileType: cleanType,
          courseCode: cleanCode,
          examName: cleanName,
          examDate: saved?.examDate ? String(saved.examDate).substring(0, 10) : examDate,
          startTime: startTime || '09:00',
          endTime: endTime || '10:00',
          description: description.trim(),
          isActive: setAsActive,
          createdAt: saved?.createdAt || new Date().toISOString(),
        };

        const nextList = [createdItem, ...profiles];
        setProfiles(nextList);
        writeProfilesToStorage(nextList);
      }

      setIsModalOpen(false);
    } catch (err) {
      console.error('Error saving exam profile:', err);
      setErrorMsg(
        resolvedUserId
          ? 'Failed to save to database. Check Spring Boot server and user relation.'
          : 'No logged-in user id found. Ensure currentUser has an id.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProfile = async (profile) => {
    const dbId = profile?.profileId ?? profile?.id;
    setErrorMsg('');

    try {
      if (dbId && Number.isFinite(Number(dbId))) {
        await deleteExamProfileApi(Number(dbId));
      }
      const nextList = profiles.filter((p) => p.id !== profile.id);
      setProfiles(nextList);
      writeProfilesToStorage(nextList);
    } catch (err) {
      console.error('Error deleting exam profile:', err);
      setErrorMsg('Failed to delete exam profile from database.');
    }
  };

  const handleToggleActive = (id) => {
    const target = profiles.find((p) => p.id === id);
    if (target && !target.isActive && hasProfileEnded(target, new Date())) {
      setEditingId(target.id);
      setProfileType(normalizeProfileType(target.profileType));
      setCourseCode(target.courseCode || '');
      setExamName(target.examName || '');
      setExamDate(target.examDate || getDefaultFutureDate());
      setStartTime(target.startTime || '09:00');
      setEndTime(target.endTime || '10:00');
      setDescription(target.description || '');
      setSetAsActive(true);
      setErrorMsg('This schedule has already ended. Update the date or end time to reactivate it.');
      setIsModalOpen(true);
      return;
    }

    setProfiles((prev) => {
      const next = prev.map((p) => (p.id === id ? { ...p, isActive: !p.isActive } : p));
      writeProfilesToStorage(next);
      return next;
    });
  };

  const isQuizForm = normalizeProfileType(profileType) === 'quiz';

  return (
    <div className={`eprof-wrapper ${isDarkMode ? 'dark' : ''}`}>
      <div className="eprof-header">
        <div>
          <span className="eprof-kicker">EXAM PROFILES &bull; TOPIC FOLDERS</span>
          <h1 className="eprof-title">Exam profiles</h1>
          <p className="eprof-subtitle">Group your study topics and materials per exam or quiz.</p>
          {profiles.length > 0 && (
            <p className="eprof-active-summary">
              {activeCount} of {profiles.length} {profiles.length === 1 ? 'profile' : 'profiles'} active
            </p>
          )}
        </div>
        <button type="button" className="eprof-create-btn" onClick={openCreateModal}>
          + Create exam profile
        </button>
      </div>

      {errorMsg && <div className="eprof-alert-banner">{errorMsg}</div>}

      {loading ? (
        <div className="eprof-empty-box">
          <h2 className="eprof-empty-title">Loading exam profiles...</h2>
          <p className="eprof-empty-sub">Syncing with database...</p>
        </div>
      ) : profiles.length === 0 ? (
        <div className="eprof-empty-box">
          <h2 className="eprof-empty-title">No exam profiles yet</h2>
          <p className="eprof-empty-sub">
            Click &ldquo;+ Create exam profile&rdquo; to add your target exam or quiz and date. You can mark multiple profiles active during exam week.
          </p>
          <button type="button" className="eprof-create-btn" onClick={openCreateModal}>
            + Create exam profile
          </button>
        </div>
      ) : (
        <div className="eprof-grid">
          {profiles.map((profile) => {
            const isQuizCard = normalizeProfileType(profile.profileType) === 'quiz';
            const dateLabel = isQuizCard ? 'Quiz date' : 'Exam date';
            void confidenceTick;
            const profileStats = getProfileTopicStats(profile, exams, categoryMap);

            return (
              <div
                key={profile.id}
                className={`eprof-card ${profile.isActive ? 'active-card' : ''}`}
              >
                <div>
                  <div className="eprof-card-top">
                    {profile.isActive ? (
                      <button
                        type="button"
                        className="eprof-active-badge"
                        title="Click to set inactive"
                        onClick={() => handleToggleActive(profile.id)}
                      >
                        {isQuizCard ? 'Active quiz profile' : 'Active exam profile'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="eprof-inactive-btn"
                        title={hasProfileEnded(profile) ? 'Click to update date/time and reactivate' : 'Set as active'}
                        onClick={() => handleToggleActive(profile.id)}
                      >
                        {hasProfileEnded(profile) ? 'Non-active (Ended)' : 'Set as active'}
                      </button>
                    )}

                    <div className="eprof-card-badges">
                      <span className={`eprof-type-pill ${isQuizCard ? 'quiz' : 'exam'}`}>
                        {isQuizCard ? 'Quiz' : 'Exam'}
                      </span>
                      {hasProfileEnded(profile) && (
                        <span className="eprof-ended-pill">Ended</span>
                      )}
                      {profile.courseCode && (
                        <span className="eprof-code-pill">{profile.courseCode}</span>
                      )}
                    </div>
                  </div>

                  <h2 className="eprof-card-title">
                    {profile.courseCode ? `${profile.courseCode} — ${profile.examName}` : profile.examName}
                  </h2>
                  <div className="eprof-card-meta">
                    {dateLabel}: {profile.examDate}
                    {profile.startTime && profile.endTime
                      ? ` (${formatTimeDisplay(profile.startTime)} - ${formatTimeDisplay(profile.endTime)})`
                      : ''}{' '}
                    &bull; {profileStats.count} {profileStats.count === 1 ? 'study topic' : 'study topics'}
                  </div>
                  {profile.description && (
                    <p className="eprof-card-desc">{profile.description}</p>
                  )}
                </div>

                <div>
                  <div className="eprof-prog-head">
                    <span>Topic readiness</span>
                    <span>{profileStats.readiness}%</span>
                  </div>
                  <div className="eprof-prog-track">
                    <div
                      className="eprof-prog-fill"
                      style={{ width: `${profileStats.readiness}%` }}
                    ></div>
                  </div>
                </div>

                <div className="eprof-card-actions">
                  <div className="eprof-left-actions">
                    <button
                      type="button"
                      className="eprof-explore-btn"
                      onClick={() => setCurrentView && setCurrentView('materials')}
                    >
                      Explore topics &rarr;
                    </button>
                    <button
                      type="button"
                      className="eprof-ghost-btn"
                      onClick={() => openEditModal(profile)}
                    >
                      Edit profile
                    </button>
                  </div>

                  <button
                    type="button"
                    className="eprof-del-btn"
                    onClick={() => handleDeleteProfile(profile)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <div
          className="eprof-modal-backdrop"
          onClick={() => setIsModalOpen(false)}
        >
          <form
            className="eprof-modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveProfile}
          >
            <h3 style={{ margin: 0 }}>
              {editingId !== null ? 'Edit Exam / Quiz Profile' : 'Create Exam / Quiz Profile'}
            </h3>

            <div className="eprof-field">
              <label>Type</label>
              <select
                value={profileType}
                onChange={(e) => setProfileType(normalizeProfileType(e.target.value))}
              >
                <option value="exam">Exam</option>
                <option value="quiz">Quiz</option>
              </select>
            </div>

            <div className="eprof-field">
              <label>Subject / Course Code (optional)</label>
              <input
                type="text"
                placeholder="e.g., IT317"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
              />
              {availableCategories.length > 0 && (
                <div className="eprof-cat-suggestions">
                  {availableCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`eprof-cat-chip ${courseCode.trim().toUpperCase() === cat ? 'active' : ''}`}
                      onClick={() => setCourseCode(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="eprof-field">
              <label>{isQuizForm ? 'Quiz Name' : 'Exam Name'}</label>
              <input
                type="text"
                required
                placeholder={isQuizForm ? 'e.g., Chapter 1-3 Diagnostic Quiz' : 'e.g., Project Management Exam'}
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
              />
            </div>

            <div className="eprof-field">
              <label>{isQuizForm ? 'Quiz Date' : 'Exam Date'}</label>
              <div className="eprof-picker-wrap">
                <input
                  type="date"
                  required
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                />
                <span className="eprof-picker-icon" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                  </svg>
                </span>
              </div>
            </div>

            <div className="eprof-time-row">
              <div className="eprof-field">
                <label>Start Time</label>
                <div className="eprof-picker-wrap">
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                  <span className="eprof-picker-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10"></circle>
                      <polyline points="12 6 12 12 16 14"></polyline>
                    </svg>
                  </span>
                </div>
              </div>

              <div className="eprof-field">
                <label>End Time</label>
                <div className="eprof-picker-wrap">
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                  <span className="eprof-picker-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10"></circle>
                      <polyline points="12 6 12 12 16 14"></polyline>
                    </svg>
                  </span>
                </div>
              </div>
            </div>

            <div className="eprof-field">
              <label>Topics to Cover (optional)</label>
              <select
                value={selectedTopicDropdown}
                onChange={(e) => handleSelectTopicDropdown(e.target.value)}
                disabled={groupedMaterialTopics.length === 0}
              >
                <option value="">
                  {groupedMaterialTopics.length > 0
                    ? 'Pick a topic or category from Materials & Topics...'
                    : 'No uploaded topics found in Materials & Topics'}
                </option>
                {groupedMaterialTopics.map((group) => (
                  <optgroup key={group.category} label={group.category}>
                    <option value={`CATEGORY::${group.category}`}>
                      All in {group.category} ({group.items.length} {group.items.length === 1 ? 'topic' : 'topics'})
                    </option>
                    {group.items.map((item) => (
                      <option key={item.id} value={`TOPIC::${item.id}`}>
                        {item.title} [{item.category}]
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {selectedTopicsList.length > 0 && (
                <div className="eprof-selected-topics">
                  {selectedTopicsList.map((topic) => (
                    <span key={topic} className="eprof-selected-chip">
                      <span>{topic}</span>
                      <button
                        type="button"
                        className="eprof-selected-remove"
                        onClick={() => handleRemoveSelectedTopic(topic)}
                        title="Remove topic"
                      >
                        &times;
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <label className="eprof-check-row">
              <input
                type="checkbox"
                checked={setAsActive}
                onChange={(e) => setSetAsActive(e.target.checked)}
              />
              <span>
                {isQuizForm
                  ? 'Mark as active quiz profile (can have multiple active)'
                  : 'Mark as active exam profile (can have multiple active)'}
              </span>
            </label>

            {errorMsg && <div className="eprof-modal-error">{errorMsg}</div>}

            <div className="eprof-modal-actions">
              <button
                type="button"
                className="eprof-ghost-btn"
                onClick={() => setIsModalOpen(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button type="submit" className="eprof-create-btn" disabled={saving}>
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
