import { useEffect, useMemo, useState } from 'react';
import { getStudentQuizHistory, getTopics } from '../services/api';
import { getItemConfidence, subscribeConfidenceUpdates } from '../utils/confidenceStore';
import { predictExamReadiness } from '../utils/readinessPredictor';
import {
  getUserStorageKey,
  readUserJson,
  removeUserStorage,
  writeUserJson,
} from '../utils/userStorage';
import {
  EXAM_PROFILES_STORAGE_KEY,
  EXAM_PROFILES_UPDATED_EVENT,
  SCHEDULE_STORAGE_KEY,
  SCHEDULE_UPDATED_EVENT,
  mapActiveProfileToSchedule,
  syncEndedExamProfiles,
} from '../utils/examProfileLifecycle';
import './Dashboard.css';

const STUDY_BLOCKS_STORAGE_KEY = 'examerp_study_blocks_v1';
const BLOCKS_UPDATED_EVENT = 'examerp:study-blocks-updated';
const TOPIC_PRIORITIES_STORAGE_KEY = 'examerp_topic_priorities_v1';
const PRIORITIES_UPDATED_EVENT = 'examerp:priorities-updated';
const TOPIC_CATEGORIES_STORAGE_KEY = 'examerp_topic_categories_v1';

function CalendarIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function BookOpenIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

function TrendUpIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
      <polyline points="16 7 22 7 22 13" />
    </svg>
  );
}

function CheckIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function ClockIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function SparkleIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z" />
    </svg>
  );
}

function readSavedPrioritiesMap() {
  const parsed = readUserJson(TOPIC_PRIORITIES_STORAGE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function readSavedCategoriesMap() {
  const parsed = readUserJson(TOPIC_CATEGORIES_STORAGE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function readSavedSchedule() {
  const synced = syncEndedExamProfiles(new Date());
  const fromProfiles = mapActiveProfileToSchedule(synced.profiles);
  if (fromProfiles) return fromProfiles;

  return readUserJson(SCHEDULE_STORAGE_KEY, null);
}

function writeSavedSchedule(itemObj) {
  try {
    if (!itemObj) {
      removeUserStorage(SCHEDULE_STORAGE_KEY);
    } else {
      writeUserJson(SCHEDULE_STORAGE_KEY, itemObj);
    }
    window.dispatchEvent(new CustomEvent(SCHEDULE_UPDATED_EVENT, { detail: itemObj }));
  } catch (err) {
    void err;
  }
}

function readStudyBlocks() {
  const parsed = readUserJson(STUDY_BLOCKS_STORAGE_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

function toLocalIsoDate(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addOneHourToTime(timeStr) {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return '10:00';
  const [hh, mm] = timeStr.split(':').map(Number);
  const nextH = (hh + 1) % 24;
  return `${String(nextH).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatTime12h(timeStr) {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return '';
  const [hh, mm] = timeStr.split(':').map(Number);
  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${period}`;
}

function parseLocalDateParts(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function buildLocalTargetDate(dateStr, timeStr) {
  const parts = parseLocalDateParts(dateStr);
  if (!parts) return null;

  const safeTime = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '09:00';
  const [hh, mm] = safeTime.split(':').map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;

  return new Date(parts.year, parts.month - 1, parts.day, hh, mm, 0, 0);
}

function computeCountdown(targetDateStr, targetTimeStr, nowMs) {
  const targetDate = buildLocalTargetDate(targetDateStr, targetTimeStr);
  if (!targetDate) {
    return { daysNumber: 0, days: '00', hrs: '00', min: '00', expired: false };
  }

  const diffMs = targetDate.getTime() - nowMs;
  if (diffMs <= 0) {
    return { daysNumber: 0, days: '00', hrs: '00', min: '00', expired: true };
  }

  const totalMinutes = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hrs = Math.floor((totalMinutes % (60 * 24)) / 60);
  const min = totalMinutes % 60;

  return {
    daysNumber: days,
    days: String(days).padStart(2, '0'),
    hrs: String(hrs).padStart(2, '0'),
    min: String(min).padStart(2, '0'),
    expired: false,
  };
}

function getExamConfidence(item) {
  const id = item?.materialId ?? item?.id;
  const stored = getItemConfidence('material', id, null);
  if (typeof stored === 'number') {
    return stored;
  }
  return 0;
}

function resolveTopicPriority(item, confidence, priorityMap) {
  const id = item?.materialId ?? item?.id;
  const saved = priorityMap?.[id] ?? priorityMap?.[String(id)];
  if (saved === 'High' || saved === 'Medium' || saved === 'Low') {
    return saved;
  }
  if (item?.priority === 'High' || item?.priority === 'Medium' || item?.priority === 'Low') {
    return item.priority;
  }
  if (confidence < 50) return 'High';
  if (confidence < 85) return 'Medium';
  return 'Low';
}

function formatAttemptDateTime(isoValue) {
  if (!isoValue) return 'Just now';
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) return String(isoValue);
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function resolveScoreTone(pct) {
  if (pct >= 80) return 'high';
  if (pct >= 50) return 'mid';
  return 'low';
}

export default function Dashboard({ exams, setCurrentView, currentUser }) {
  const [now, setNow] = useState(() => new Date());
  const [scheduledItem, setScheduledItem] = useState(() => readSavedSchedule());
  const [studyBlocks, setStudyBlocks] = useState(() => readStudyBlocks());
  const [priorityMap, setPriorityMap] = useState(() => readSavedPrioritiesMap());
  const [categoryMap, setCategoryMap] = useState(() => readSavedCategoriesMap());
  const [activityRange, setActivityRange] = useState('This week');
  const [confidenceTick, setConfidenceTick] = useState(0);
  const [quizHistory, setQuizHistory] = useState([]);
  const [quizHistoryLoading, setQuizHistoryLoading] = useState(true);
  const [historyFilter, setHistoryFilter] = useState('');
  const [topicsList, setTopicsList] = useState([]);

  const currentUserId = currentUser?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    const loadTopics = () => {
      getTopics(currentUserId || undefined)
        .then((list) => {
          if (!cancelled) {
            setTopicsList(Array.isArray(list) ? list : []);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setTopicsList([]);
          }
        });
    };
    loadTopics();
    window.addEventListener('examerp:topic-completion-updated', loadTopics);
    window.addEventListener('focus', loadTopics);
    return () => {
      cancelled = true;
      window.removeEventListener('examerp:topic-completion-updated', loadTopics);
      window.removeEventListener('focus', loadTopics);
    };
  }, [currentUserId]);

  useEffect(() => {
    let cancelled = false;
    const loadHistory = () => {
      if (!currentUserId) {
        Promise.resolve().then(() => {
          if (!cancelled) {
            setQuizHistory([]);
            setQuizHistoryLoading(false);
          }
        });
        return;
      }
      getStudentQuizHistory({}, currentUserId)
        .then((rows) => {
          if (!cancelled) {
            setQuizHistory(Array.isArray(rows) ? rows : []);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setQuizHistory([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setQuizHistoryLoading(false);
          }
        });
    };

    loadHistory();
    window.addEventListener('examerp:quiz-history-updated', loadHistory);
    window.addEventListener('focus', loadHistory);
    return () => {
      cancelled = true;
      window.removeEventListener('examerp:quiz-history-updated', loadHistory);
      window.removeEventListener('focus', loadHistory);
    };
  }, [currentUserId]);

  useEffect(() => {
    const syncClock = () => {
      const currentNow = new Date();
      setNow(currentNow);
      const res = syncEndedExamProfiles(currentNow);
      if (res.updated || res.newlyEnded.length > 0) {
        const mapped = mapActiveProfileToSchedule(res.profiles);
        setScheduledItem(mapped);
      }
    };
    const interval = setInterval(syncClock, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    const syncFromProfiles = () => {
      const res = syncEndedExamProfiles(new Date());
      const profiles = res.profiles;
      const mapped = mapActiveProfileToSchedule(profiles);
      if (mapped) {
        setScheduledItem(mapped);
        writeSavedSchedule(mapped);
      } else if (profiles.length > 0 || !localStorage.getItem(getUserStorageKey(SCHEDULE_STORAGE_KEY))) {
        setScheduledItem(null);
        writeSavedSchedule(null);
      }
    };

    const syncLocalMaps = () => {
      setPriorityMap(readSavedPrioritiesMap());
      setCategoryMap(readSavedCategoriesMap());
    };

    syncFromProfiles();
    syncLocalMaps();

    const unsubscribe = subscribeConfidenceUpdates(() => {
      setConfidenceTick((t) => t + 1);
    });

    const syncBlocksFromStorage = (nextList) => {
      setStudyBlocks(Array.isArray(nextList) ? nextList : readStudyBlocks());
    };

    const handleBlocksCustom = (e) => {
      syncBlocksFromStorage(e?.detail);
    };

    const handleScheduleCustom = (e) => {
      setScheduledItem(e?.detail ?? readSavedSchedule());
    };

    const handlePrioritiesCustom = (e) => {
      if (e?.detail && typeof e.detail === 'object') {
        setPriorityMap(e.detail);
      } else {
        setPriorityMap(readSavedPrioritiesMap());
      }
    };

    const handleCategoriesCustom = (e) => {
      if (e?.detail && typeof e.detail === 'object') {
        setCategoryMap(e.detail);
      } else {
        setCategoryMap(readSavedCategoriesMap());
      }
    };

    const handleFocus = () => {
      syncFromProfiles();
      syncLocalMaps();
    };

    const handleStorage = (e) => {
      if (e.key === getUserStorageKey(STUDY_BLOCKS_STORAGE_KEY)) {
        syncBlocksFromStorage(readStudyBlocks());
      } else if (e.key === getUserStorageKey(SCHEDULE_STORAGE_KEY)) {
        setScheduledItem(readSavedSchedule());
      } else if (e.key === getUserStorageKey(EXAM_PROFILES_STORAGE_KEY)) {
        syncFromProfiles();
      } else if (e.key === getUserStorageKey(TOPIC_PRIORITIES_STORAGE_KEY)) {
        setPriorityMap(readSavedPrioritiesMap());
      } else if (e.key === getUserStorageKey(TOPIC_CATEGORIES_STORAGE_KEY)) {
        setCategoryMap(readSavedCategoriesMap());
      }
    };

    window.addEventListener(BLOCKS_UPDATED_EVENT, handleBlocksCustom);
    window.addEventListener(SCHEDULE_UPDATED_EVENT, handleScheduleCustom);
    window.addEventListener(EXAM_PROFILES_UPDATED_EVENT, syncFromProfiles);
    window.addEventListener(PRIORITIES_UPDATED_EVENT, handlePrioritiesCustom);
    window.addEventListener('examerp:categories-updated', handleCategoriesCustom);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleFocus);

    return () => {
      unsubscribe();
      window.removeEventListener(BLOCKS_UPDATED_EVENT, handleBlocksCustom);
      window.removeEventListener(SCHEDULE_UPDATED_EVENT, handleScheduleCustom);
      window.removeEventListener(EXAM_PROFILES_UPDATED_EVENT, syncFromProfiles);
      window.removeEventListener(PRIORITIES_UPDATED_EVENT, handlePrioritiesCustom);
      window.removeEventListener('examerp:categories-updated', handleCategoriesCustom);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  let raw = currentUser?.fullName || currentUser?.name || currentUser?.username || 'User';

  if (raw.includes('@')) {
    raw = raw.split('@')[0];
  }

  const spaced = raw.replace(/([A-Z])/g, ' $1').replace(/[._-]/g, ' ').trim();
  const words = spaced.split(/\s+/).filter(Boolean);

  let displayName = 'User';
  if (words.length > 1) {
    const firstNames = words.slice(0, words.length - 1);
    displayName = firstNames
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');
  } else if (words.length === 1) {
    displayName = words[0].charAt(0).toUpperCase() + words[0].slice(1).toLowerCase();
  }

  const examList = useMemo(() => (Array.isArray(exams) ? exams : []), [exams]);

  const topicRows = useMemo(() => {
    void confidenceTick;
    const topicById = new Map();
    const topicByName = new Map();
    topicsList.forEach((t) => {
      const tid = Number(t?.topicId ?? t?.id);
      if (tid > 0) topicById.set(tid, t);
      const tname = String(t?.topicName || '').trim().toLowerCase();
      if (tname) topicByName.set(tname, t);
    });

    return examList.map((ex, idx) => {
      const id = ex.id ?? ex.materialId ?? idx;
      const conf = getExamConfidence(ex);
      const priorityLabel = resolveTopicPriority(ex, conf, priorityMap);
      const priorityTone =
        priorityLabel === 'High' ? 'high' : priorityLabel === 'Medium' ? 'medium' : 'low';
      const savedCat = categoryMap?.[id] ?? categoryMap?.[String(id)];
      const code =
        savedCat ||
        (ex.code && String(ex.code).toUpperCase() !== 'FILE'
          ? ex.code
          : ex.courseCode && String(ex.courseCode).toUpperCase() !== 'FILE'
          ? ex.courseCode
          : 'MATERIAL');
      const rawTitle = ex.name || ex.fileName || `Topic ${idx + 1}`;
      const cleanName = String(rawTitle).replace(/\.[^/.]+$/, '').trim().toLowerCase();
      const matchedTopic =
        (ex.topicId != null ? topicById.get(Number(ex.topicId)) : null) ||
        topicByName.get(cleanName) ||
        null;
      const completed = Boolean(ex.completed ?? matchedTopic?.completed);

      return {
        id,
        title: rawTitle,
        sub: `${code} • ${ex.date || 'Scheduled'}`,
        priorityLabel,
        priorityTone,
        progress: conf,
        completed,
      };
    });
  }, [examList, priorityMap, categoryMap, confidenceTick, topicsList]);

  const completedTopicsCount = topicRows.filter((row) => row.completed).length;

  const overallReadiness =
    topicRows.length > 0 ? Math.round((completedTopicsCount * 100) / topicRows.length) : 0;

  const todayIso = useMemo(() => toLocalIsoDate(now), [now]);

  const todayScheduleItems = useMemo(() => {
    return studyBlocks
      .filter((b) => b.date === todayIso)
      .map((b, i) => ({
        id: b.id || `block-${i}`,
        start: b.startTime || '09:00',
        end: b.endTime || addOneHourToTime(b.startTime || '09:00'),
        title: b.title || 'Study Session',
        meta: b.code || (b.type === 'high-priority-card' ? 'High Priority' : 'Study Block'),
        tone: b.type === 'high-priority-card' ? 'amber' : 'indigo',
      }))
      .sort((a, b) => a.start.localeCompare(b.start));
  }, [studyBlocks, todayIso]);

  const filteredQuizHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return quizHistory;
    return quizHistory.filter((item) => {
      const profileText = String(item?.examProfileLabel || '').toLowerCase();
      const topicText = String(item?.topicTitle || '').toLowerCase();
      return profileText.includes(q) || topicText.includes(q);
    });
  }, [quizHistory, historyFilter]);

  const quizHistorySummary = useMemo(() => {
    const totalAttempts = quizHistory.length;
    if (totalAttempts === 0) {
      return {
        totalAttempts: 0,
        averagePct: 0,
        latestText: '—',
      };
    }
    const pctSum = quizHistory.reduce((acc, item) => acc + (Number(item?.percentage) || 0), 0);
    const averagePct = Math.round(pctSum / totalAttempts);
    const latest = quizHistory[0];
    const latestText = `${latest.score} / ${latest.totalQuestions} (${latest.percentage}%)`;
    return { totalAttempts, averagePct, latestText };
  }, [quizHistory]);

  const weeklyActivity = useMemo(() => {
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const goalHours = 4;

    const currentMonday = new Date(now);
    currentMonday.setHours(0, 0, 0, 0);
    const jsToday = currentMonday.getDay();
    const diffToMon = jsToday === 0 ? -6 : 1 - jsToday;
    currentMonday.setDate(currentMonday.getDate() + diffToMon);
    if (activityRange === 'Last week') {
      currentMonday.setDate(currentMonday.getDate() - 7);
    }

    return dayNames.map((day, idx) => {
      const targetDay = new Date(currentMonday);
      targetDay.setDate(currentMonday.getDate() + idx);
      const targetIso = toLocalIsoDate(targetDay);

      const matchingBlocks = studyBlocks.filter((b) => b && b.date === targetIso);

      const hoursFromBlocks = matchingBlocks.reduce((sum, b) => {
        if (b.startTime && b.endTime && /^\d{2}:\d{2}$/.test(b.startTime) && /^\d{2}:\d{2}$/.test(b.endTime)) {
          const [sh, sm] = b.startTime.split(':').map(Number);
          const [eh, em] = b.endTime.split(':').map(Number);
          const diffHrs = Math.max(0.5, (eh * 60 + em - (sh * 60 + sm)) / 60);
          return sum + diffHrs;
        }
        return sum + 1;
      }, 0);

      const studyHours = Math.min(6, Number(hoursFromBlocks.toFixed(1)));

      return {
        day,
        studyHours,
        goalHours,
        studyPct: Math.min(100, Math.round((studyHours / 6) * 100)),
        goalPct: Math.min(100, Math.round((goalHours / 6) * 100)),
      };
    });
  }, [studyBlocks, activityRange, now]);

  const totalStudyHours = useMemo(() => {
    const sum = weeklyActivity.reduce((acc, d) => acc + d.studyHours, 0);
    return Number(sum.toFixed(1));
  }, [weeklyActivity]);

  const nextSessionLabel = useMemo(() => {
    if (todayScheduleItems.length > 0) {
      return `Next session at ${formatTime12h(todayScheduleItems[0].start)}`;
    }
    return 'No sessions scheduled today';
  }, [todayScheduleItems]);

  const recommendedTopic = useMemo(() => {
    if (topicRows.length === 0) return null;
    const rank = { High: 0, Medium: 1, Low: 2 };
    return [...topicRows].sort((a, b) => {
      const pDiff = (rank[a.priorityLabel] ?? 1) - (rank[b.priorityLabel] ?? 1);
      if (pDiff !== 0) return pDiff;
      return a.progress - b.progress;
    })[0];
  }, [topicRows]);

  const hasActiveSchedule = Boolean(scheduledItem?.subject && scheduledItem?.date);
  const isQuizType = scheduledItem?.type === 'quiz';
  const bannerStatusBadgeText = hasActiveSchedule
    ? (isQuizType ? 'Active quiz' : 'Active exam')
    : 'None active';

  const bannerTitleText = hasActiveSchedule
    ? scheduledItem.subject
    : 'No upcoming quiz or exams';

  const effectiveStart = scheduledItem?.startTime || scheduledItem?.time || '09:00';
  const effectiveEnd = scheduledItem?.endTime || '';
  const parsedScheduleDate = buildLocalTargetDate(scheduledItem?.date, effectiveStart);

  const formattedExamDateShort =
    hasActiveSchedule && parsedScheduleDate
      ? parsedScheduleDate.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : '—';

  const formattedExamTimeRange =
    hasActiveSchedule && effectiveStart
      ? `${formatTime12h(effectiveStart)}${effectiveEnd ? ` - ${formatTime12h(effectiveEnd)}` : ''}`
      : '';

  const bannerSubtitleText =
    hasActiveSchedule && parsedScheduleDate
      ? 'Synced from active Exam Profiles • Stay consistent. Your future self will thank you.'
      : 'No active exam or quiz profile selected. Activate one in Exam Profiles.';

  const countdown = useMemo(() => {
    if (!hasActiveSchedule || !scheduledItem?.date) {
      return { daysNumber: 0, days: '00', hrs: '00', min: '00', expired: false };
    }
    const startForCountdown = scheduledItem.startTime || scheduledItem.time || '09:00';
    return computeCountdown(scheduledItem.date, startForCountdown, now.getTime());
  }, [hasActiveSchedule, scheduledItem, now]);

  const readinessForecast = useMemo(
    () =>
      predictExamReadiness({
        topicProgressList: topicRows.map((row) => row.progress),
        weeklyStudyHours: totalStudyHours,
        daysUntilExam: hasActiveSchedule ? countdown.daysNumber : null,
        hasActiveExam: hasActiveSchedule,
      }),
    [topicRows, totalStudyHours, hasActiveSchedule, countdown]
  );

  const formattedCurrentDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const todayShortLabel = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="dashboard-content">
      <style>{`
        .dash-date-inline {
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }
        .dash-active-strip {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          padding: 16px 20px;
          border-radius: 16px;
          background: linear-gradient(120deg, rgba(79, 70, 229, 0.12), rgba(129, 140, 248, 0.06));
          border: 1px solid rgba(79, 70, 229, 0.24);
          margin-bottom: 20px;
          flex-wrap: wrap;
        }
        .dark .dash-active-strip,
        .app-container.dark .dash-active-strip {
          background: linear-gradient(120deg, rgba(49, 46, 129, 0.34), rgba(17, 24, 39, 0.92));
          border-color: rgba(129, 140, 248, 0.3);
        }
        .dash-active-strip-left {
          display: flex;
          align-items: flex-start;
          gap: 14px;
          flex: 1;
          min-width: 260px;
        }
        .dash-active-icon-box {
          width: 44px;
          height: 44px;
          border-radius: 12px;
          background: #ffffff;
          color: #4f46e5;
          border: 1px solid rgba(79, 70, 229, 0.2);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          box-shadow: 0 4px 12px rgba(79, 70, 229, 0.08);
        }
        .dark .dash-active-icon-box,
        .app-container.dark .dash-active-icon-box {
          background: #171f38;
          color: #c7d2fe;
          border-color: rgba(129, 140, 248, 0.3);
          box-shadow: none;
        }
        .dash-active-body {
          display: flex;
          flex-direction: column;
          gap: 4px;
          min-width: 0;
        }
        .dash-active-title-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .dash-active-title {
          margin: 0;
          font-size: 1.1rem;
          font-weight: 800;
          letter-spacing: -0.01em;
        }
        .dash-active-pill {
          font-size: 0.72rem;
          font-weight: 700;
          padding: 2px 9px;
          border-radius: 999px;
          background: rgba(16, 185, 129, 0.16);
          color: #059669;
        }
        .dark .dash-active-pill,
        .app-container.dark .dash-active-pill {
          background: rgba(16, 185, 129, 0.2);
          color: #6ee7b7;
        }
        .dash-active-pill.muted {
          background: rgba(148, 163, 184, 0.18);
          color: #64748b;
        }
        .dark .dash-active-pill.muted,
        .app-container.dark .dash-active-pill.muted {
          background: rgba(148, 163, 184, 0.16);
          color: #94a3b8;
        }
        .dash-active-sub {
          margin: 0;
          font-size: 0.82rem;
          color: #64748b;
        }
        .dark .dash-active-sub,
        .app-container.dark .dash-active-sub {
          color: #94a3b8;
        }

        .dash-active-strip-right {
          display: flex;
          align-items: center;
          gap: 16px;
          flex-wrap: wrap;
        }
        .dash-exam-date-meta {
          display: flex;
          flex-direction: column;
          text-align: right;
          gap: 2px;
        }
        .dash-exam-date-kicker {
          font-size: 0.72rem;
          font-weight: 600;
          color: #64748b;
        }
        .dark .dash-exam-date-kicker,
        .app-container.dark .dash-exam-date-kicker {
          color: #94a3b8;
        }
        .dash-exam-date-val {
          font-size: 0.9rem;
          font-weight: 800;
        }
        .dash-strip-divider {
          width: 1px;
          height: 36px;
          background: rgba(148, 163, 184, 0.35);
        }
        .dash-days-stat {
          display: flex;
          align-items: baseline;
          gap: 5px;
        }
        .dash-days-big {
          font-size: 1.55rem;
          font-weight: 800;
          color: #4f46e5;
          line-height: 1;
        }
        .dark .dash-days-big,
        .app-container.dark .dash-days-big {
          color: #a5b4fc;
        }
        .dash-days-label {
          font-size: 0.8rem;
          font-weight: 600;
          color: #64748b;
        }
        .dark .dash-days-label,
        .app-container.dark .dash-days-label {
          color: #94a3b8;
        }
        .dash-strip-subclock {
          font-size: 0.7rem;
          color: #64748b;
          margin-top: 2px;
        }
        .dash-strip-actions {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .dash-strip-edit-btn {
          background: rgba(255, 255, 255, 0.85);
          color: #1e293b;
          border: 1px solid rgba(148, 163, 184, 0.45);
          padding: 7px 11px;
          border-radius: 10px;
          font-size: 0.76rem;
          font-weight: 700;
          cursor: pointer;
        }
        .dark .dash-strip-edit-btn,
        .app-container.dark .dash-strip-edit-btn {
          background: #111827;
          color: #f8fafc;
          border-color: #273249;
        }
        .dash-strip-arrow-btn {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background: #ffffff;
          color: #4f46e5;
          border: 1px solid rgba(79, 70, 229, 0.25);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 1rem;
          font-weight: 700;
          cursor: pointer;
        }
        .dark .dash-strip-arrow-btn,
        .app-container.dark .dash-strip-arrow-btn {
          background: #171f38;
          color: #c7d2fe;
          border-color: rgba(129, 140, 248, 0.3);
        }

        .dash-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 16px;
          margin-bottom: 20px;
        }
        .dash-kpi-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 10px;
        }
        .dark .dash-kpi-card,
        .app-container.dark .dash-kpi-card {
          background: #111827;
          border-color: #1e293b;
        }
        .dash-kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .dash-kpi-label {
          font-size: 0.85rem;
          font-weight: 600;
          color: #475569;
        }
        .dark .dash-kpi-label,
        .app-container.dark .dash-kpi-label {
          color: #cbd5e1;
        }
        .dash-kpi-icon {
          width: 32px;
          height: 32px;
          border-radius: 9px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: rgba(79, 70, 229, 0.12);
          color: #4f46e5;
          flex-shrink: 0;
        }
        .dark .dash-kpi-icon,
        .app-container.dark .dash-kpi-icon {
          background: rgba(99, 102, 241, 0.2);
          color: #c7d2fe;
        }
        .dash-kpi-value {
          font-size: 1.85rem;
          font-weight: 800;
          line-height: 1.15;
          letter-spacing: -0.02em;
        }
        .dash-kpi-value span {
          font-size: 0.95rem;
          font-weight: 600;
          color: #64748b;
          margin-left: 4px;
        }
        .dash-kpi-sub {
          font-size: 0.78rem;
          color: #64748b;
          line-height: 1.35;
        }
        .dark .dash-kpi-sub,
        .app-container.dark .dash-kpi-sub {
          color: #94a3b8;
        }
        .dash-kpi-accent {
          color: #4f46e5;
          font-weight: 700;
        }
        .dark .dash-kpi-accent,
        .app-container.dark .dash-kpi-accent {
          color: #a5b4fc;
        }
        .dash-forecast-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .dash-forecast-pill {
          font-size: 0.7rem;
          font-weight: 700;
          padding: 3px 8px;
          border-radius: 999px;
          background: rgba(16, 185, 129, 0.14);
          color: #059669;
          white-space: nowrap;
        }
        .dash-forecast-pill.warn {
          background: rgba(245, 158, 11, 0.16);
          color: #d97706;
        }
        .dash-forecast-pill.risk {
          background: rgba(239, 68, 68, 0.14);
          color: #dc2626;
        }
        .dash-forecast-pill.muted {
          background: rgba(148, 163, 184, 0.16);
          color: #64748b;
        }
        .dark .dash-forecast-pill,
        .app-container.dark .dash-forecast-pill {
          color: #6ee7b7;
        }
        .dark .dash-forecast-pill.warn,
        .app-container.dark .dash-forecast-pill.warn {
          color: #fcd34d;
        }
        .dark .dash-forecast-pill.risk,
        .app-container.dark .dash-forecast-pill.risk {
          color: #fca5a5;
        }
        .dark .dash-forecast-pill.muted,
        .app-container.dark .dash-forecast-pill.muted {
          color: #94a3b8;
        }

        .dash-workspace-split {
          display: grid;
          grid-template-columns: minmax(0, 1.75fr) minmax(290px, 1fr);
          gap: 18px;
          align-items: start;
          margin-bottom: 24px;
        }
        .dash-main-stack,
        .dash-side-stack {
          display: flex;
          flex-direction: column;
          gap: 18px;
          min-width: 0;
        }
        .dash-panel-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          padding: 20px;
          box-sizing: border-box;
        }
        .dark .dash-panel-card,
        .app-container.dark .dash-panel-card {
          background: #111827;
          border-color: #1e293b;
        }
        .dash-panel-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 14px;
        }
        .dash-panel-title {
          margin: 0;
          font-size: 1.05rem;
          font-weight: 700;
        }
        .dash-panel-sub {
          margin: 3px 0 0;
          font-size: 0.82rem;
          color: #64748b;
        }
        .dark .dash-panel-sub,
        .app-container.dark .dash-panel-sub {
          color: #94a3b8;
        }
        .dash-range-select {
          padding: 6px 10px;
          border-radius: 9px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #0f172a;
          font-size: 0.78rem;
          font-weight: 600;
          cursor: pointer;
        }
        .dark .dash-range-select,
        .app-container.dark .dash-range-select {
          background: #0b1020;
          border-color: #273249;
          color: #f8fafc;
        }
        .dash-chart-legend {
          display: flex;
          align-items: center;
          gap: 16px;
          font-size: 0.76rem;
          font-weight: 600;
          color: #64748b;
          margin-bottom: 10px;
        }
        .dash-legend-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          display: inline-block;
          margin-right: 6px;
        }
        .dash-legend-dot.study { background: #4f46e5; }
        .dash-legend-dot.goal { background: #cbd5e1; }
        .dark .dash-legend-dot.goal,
        .app-container.dark .dash-legend-dot.goal {
          background: #334155;
        }

        .dash-bar-chart {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 10px;
          align-items: end;
          height: 168px;
          padding-top: 10px;
        }
        .dash-bar-col {
          display: flex;
          flex-direction: column;
          align-items: center;
          height: 100%;
          gap: 6px;
        }
        .dash-bar-track-pair {
          flex: 1;
          width: 100%;
          display: flex;
          align-items: flex-end;
          justify-content: center;
          gap: 5px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.25);
          padding-bottom: 4px;
        }
        .dash-bar-study {
          width: 12px;
          border-radius: 6px 6px 2px 2px;
          background: #4f46e5;
          min-height: 4px;
          transition: height 0.25s ease;
        }
        .dash-bar-goal {
          width: 12px;
          border-radius: 6px 6px 2px 2px;
          background: rgba(148, 163, 184, 0.28);
          min-height: 4px;
        }
        .dash-bar-day {
          font-size: 0.74rem;
          font-weight: 600;
          color: #64748b;
        }
        .dash-bar-hr {
          font-size: 0.68rem;
          color: #94a3b8;
        }
        .dash-chart-footer-note {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          margin-top: 12px;
          padding-top: 10px;
          border-top: 1px solid rgba(148, 163, 184, 0.2);
          width: 100%;
          font-size: 0.78rem;
          color: #64748b;
        }

        .dash-date-pill {
          font-size: 0.74rem;
          font-weight: 700;
          padding: 4px 10px;
          border-radius: 999px;
          background: rgba(79, 70, 229, 0.12);
          color: #4f46e5;
          white-space: nowrap;
        }
        .dark .dash-date-pill,
        .app-container.dark .dash-date-pill {
          background: rgba(99, 102, 241, 0.2);
          color: #c7d2fe;
        }
        .dash-today-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
          max-height: 290px;
          overflow-y: auto;
          padding-right: 4px;
        }
        .dash-today-list::-webkit-scrollbar {
          width: 6px;
        }
        .dash-today-list::-webkit-scrollbar-track {
          background: transparent;
        }
        .dash-today-list::-webkit-scrollbar-thumb {
          background: rgba(148, 163, 184, 0.35);
          border-radius: 999px;
        }
        .dash-today-list::-webkit-scrollbar-thumb:hover {
          background: rgba(129, 140, 248, 0.55);
        }
        .dash-today-row {
          display: flex;
          align-items: stretch;
          gap: 10px;
        }
        .dash-today-time {
          width: 46px;
          font-size: 0.72rem;
          font-weight: 600;
          color: #64748b;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          flex-shrink: 0;
        }
        .dash-today-slot {
          flex: 1;
          border-radius: 10px;
          padding: 9px 12px;
          border-left: 3px solid #4f46e5;
          background: rgba(79, 70, 229, 0.08);
          min-width: 0;
        }
        .dash-today-slot.amber {
          border-left-color: #d97706;
          background: rgba(245, 158, 11, 0.1);
        }
        .dash-today-slot.emerald {
          border-left-color: #059669;
          background: rgba(16, 185, 129, 0.1);
        }
        .dash-today-slot-title {
          font-size: 0.85rem;
          font-weight: 700;
          margin: 0;
        }
        .dash-today-slot-meta {
          font-size: 0.74rem;
          color: #64748b;
          margin-top: 2px;
        }
        .dash-link-btn {
          background: transparent;
          border: none;
          padding: 0;
          color: #4f46e5;
          font-size: 0.82rem;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .dark .dash-link-btn,
        .app-container.dark .dash-link-btn {
          color: #a5b4fc;
        }
        .dash-side-footer-link {
          margin-top: 14px;
          text-align: center;
        }

        .dash-edge-card {
          background: linear-gradient(145deg, rgba(79, 70, 229, 0.09), rgba(129, 140, 248, 0.04));
          border: 1px solid rgba(79, 70, 229, 0.22);
          border-radius: 16px;
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .dark .dash-edge-card,
        .app-container.dark .dash-edge-card {
          background: linear-gradient(145deg, rgba(49, 46, 129, 0.28), rgba(17, 24, 39, 0.9));
          border-color: rgba(129, 140, 248, 0.28);
        }
        .dash-edge-badge-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .dash-edge-kicker {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 0.82rem;
          font-weight: 700;
          color: #4f46e5;
        }
        .dark .dash-edge-kicker,
        .app-container.dark .dash-edge-kicker {
          color: #c7d2fe;
        }
        .dash-ai-pill {
          font-size: 0.65rem;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 6px;
          background: rgba(79, 70, 229, 0.16);
          color: #4f46e5;
        }
        .dark .dash-ai-pill,
        .app-container.dark .dash-ai-pill {
          background: rgba(129, 140, 248, 0.22);
          color: #e0e7ff;
        }
        .dash-edge-heading {
          margin: 0;
          font-size: 1.05rem;
          font-weight: 800;
        }
        .dash-edge-copy {
          margin: 0;
          font-size: 0.82rem;
          color: #64748b;
          line-height: 1.45;
        }
        .dark .dash-edge-copy,
        .app-container.dark .dash-edge-copy {
          color: #cbd5e1;
        }
        .dash-edge-cta {
          margin-top: 4px;
          width: 100%;
          padding: 10px 14px;
          border-radius: 10px;
          border: none;
          background: #4f46e5;
          color: #ffffff;
          font-size: 0.85rem;
          font-weight: 700;
          cursor: pointer;
        }
        .dash-edge-cta:hover {
          background: #4338ca;
        }

        .dash-topics-table-wrap {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .dash-topics-head {
          display: grid;
          grid-template-columns: minmax(0, 2fr) 105px minmax(0, 1.4fr) 105px;
          gap: 12px;
          padding: 0 4px 10px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.22);
          font-size: 0.7rem;
          font-weight: 700;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: #64748b;
        }
        .dash-topic-row {
          display: grid;
          grid-template-columns: minmax(0, 2fr) 105px minmax(0, 1.4fr) 105px;
          gap: 12px;
          align-items: center;
          padding: 12px 4px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.14);
        }
        .dash-topic-row:last-child {
          border-bottom: none;
        }
        .dash-topic-title {
          font-size: 0.9rem;
          font-weight: 700;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .dash-topic-sub {
          font-size: 0.74rem;
          color: #64748b;
          margin-top: 2px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .dash-priority-chip {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 0.74rem;
          font-weight: 700;
          padding: 3px 9px;
          border-radius: 999px;
          width: fit-content;
        }
        .dash-priority-chip.high {
          background: rgba(245, 158, 11, 0.15);
          color: #d97706;
        }
        .dash-priority-chip.medium {
          background: rgba(79, 70, 229, 0.14);
          color: #4f46e5;
        }
        .dash-priority-chip.low {
          background: rgba(16, 185, 129, 0.15);
          color: #059669;
        }
        .dark .dash-priority-chip.medium,
        .app-container.dark .dash-priority-chip.medium {
          color: #c7d2fe;
        }
        .dash-progress-cell {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .dash-progress-track {
          flex: 1;
          height: 6px;
          border-radius: 999px;
          background: rgba(148, 163, 184, 0.25);
          overflow: hidden;
        }
        .dash-progress-fill {
          height: 100%;
          border-radius: 999px;
          background: #4f46e5;
        }
        .dash-progress-pct {
          font-size: 0.78rem;
          font-weight: 700;
          min-width: 34px;
          text-align: right;
        }
        .dash-status-pill {
          font-size: 0.72rem;
          font-weight: 600;
          padding: 4px 10px;
          border-radius: 8px;
          border: 1px solid rgba(148, 163, 184, 0.35);
          text-align: center;
          white-space: nowrap;
        }

        .dash-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(2, 6, 23, 0.65);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1200;
          padding: 16px;
        }
        .dash-modal-card {
          width: 100%;
          max-width: 440px;
          background: #ffffff;
          color: #0f172a;
          border-radius: 16px;
          padding: 20px;
          box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3);
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .dark .dash-modal-card,
        .app-container.dark .dash-modal-card {
          background: #111827;
          color: #f8fafc;
          border: 1px solid #1e293b;
        }
        .dash-modal-field {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .dash-modal-field label {
          font-size: 0.8rem;
          font-weight: 600;
        }
        .dash-modal-field input,
        .dash-modal-field select {
          padding: 9px 11px;
          border-radius: 9px;
          border: 1px solid #cbd5e1;
          font-size: 0.88rem;
          background: #ffffff;
          color: #0f172a;
        }
        .dark .dash-modal-field input,
        .dark .dash-modal-field select,
        .app-container.dark .dash-modal-field input,
        .app-container.dark .dash-modal-field select {
          background: #0b1020;
          color: #f8fafc;
          border-color: #334155;
        }
        .dash-time-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        .dash-modal-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-top: 6px;
        }
        .dash-modal-right-actions {
          display: flex;
          gap: 8px;
        }
        .dash-btn-secondary {
          padding: 8px 14px;
          border-radius: 9px;
          border: 1px solid #cbd5e1;
          background: transparent;
          color: inherit;
          font-size: 0.84rem;
          font-weight: 600;
          cursor: pointer;
        }
        .dash-btn-primary {
          padding: 8px 16px;
          border-radius: 9px;
          border: none;
          background: #4f46e5;
          color: #ffffff;
          font-size: 0.84rem;
          font-weight: 700;
          cursor: pointer;
        }
        .dash-btn-danger-ghost {
          padding: 8px 10px;
          border-radius: 9px;
          border: none;
          background: transparent;
          color: #ef4444;
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
        }

        @media (max-width: 1100px) {
          .dash-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .dash-workspace-split {
            grid-template-columns: 1fr;
          }
        }
        @media (max-width: 768px) {
          .dash-kpi-grid {
            grid-template-columns: 1fr;
          }
          .dash-topics-head {
            display: none;
          }
          .dash-topic-row {
            grid-template-columns: 1fr;
            gap: 8px;
            padding: 12px 0;
          }
          .dash-active-strip-right {
            width: 100%;
            justify-content: space-between;
          }
          .dash-exam-date-meta {
            text-align: left;
          }
        }
        @media (max-width: 480px) {
          .dash-active-strip {
            padding: 14px;
            gap: 12px;
          }
          .dash-active-strip-left {
            min-width: 0;
          }
          .dash-active-strip-right {
            gap: 12px;
          }
          .dash-strip-divider {
            display: none;
          }
        }
        .dash-history-card {
          margin-top: 20px;
        }
        .dash-history-controls {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .dash-history-filter {
          padding: 7px 12px;
          border-radius: 10px;
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          color: #0f172a;
          font-size: 0.8rem;
          min-width: 210px;
        }
        .dark .dash-history-filter,
        .app-container.dark .dash-history-filter {
          background: #0f172a;
          border-color: #273249;
          color: #f8fafc;
        }
        .dash-history-summary {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          margin: 14px 0 16px;
        }
        .dash-history-stat {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 12px 14px;
        }
        .dark .dash-history-stat,
        .app-container.dark .dash-history-stat {
          background: #0f172a;
          border-color: #1e293b;
        }
        .dash-history-stat-label {
          font-size: 0.72rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #64748b;
        }
        .dark .dash-history-stat-label,
        .app-container.dark .dash-history-stat-label {
          color: #94a3b8;
        }
        .dash-history-stat-value {
          font-size: 1.25rem;
          font-weight: 800;
          color: #0f172a;
          margin-top: 4px;
        }
        .dark .dash-history-stat-value,
        .app-container.dark .dash-history-stat-value {
          color: #f8fafc;
        }
        .dash-history-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .dash-history-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          padding: 12px 14px;
          border-radius: 12px;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          flex-wrap: wrap;
        }
        .dark .dash-history-row,
        .app-container.dark .dash-history-row {
          background: #0f172a;
          border-color: #1e293b;
        }
        .dash-history-main {
          min-width: 0;
          flex: 1 1 240px;
        }
        .dash-history-title {
          font-size: 0.92rem;
          font-weight: 700;
          color: #0f172a;
        }
        .dark .dash-history-title,
        .app-container.dark .dash-history-title {
          color: #f8fafc;
        }
        .dash-history-meta {
          font-size: 0.78rem;
          color: #64748b;
          margin-top: 3px;
        }
        .dark .dash-history-meta,
        .app-container.dark .dash-history-meta {
          color: #94a3b8;
        }
        .dash-history-badges {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .dash-score-pill {
          padding: 5px 10px;
          border-radius: 999px;
          font-size: 0.78rem;
          font-weight: 800;
        }
        .dash-score-pill.high {
          background: rgba(16, 185, 129, 0.14);
          color: #059669;
        }
        .dash-score-pill.mid {
          background: rgba(79, 61, 245, 0.12);
          color: #4f3df5;
        }
        .dash-score-pill.low {
          background: rgba(239, 68, 68, 0.12);
          color: #dc2626;
        }
        .dark .dash-score-pill.mid,
        .app-container.dark .dash-score-pill.mid {
          color: #a5b4fc;
        }
        .dash-source-badge {
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 0.74rem;
          font-weight: 700;
        }
        .dash-source-badge.gemini {
          background: rgba(79, 61, 245, 0.12);
          color: #4f3df5;
        }
        .dash-source-badge.fallback {
          background: rgba(245, 158, 11, 0.16);
          color: #b45309;
        }
        .dark .dash-source-badge.gemini,
        .app-container.dark .dash-source-badge.gemini {
          color: #c7d2fe;
        }
        .dark .dash-source-badge.fallback,
        .app-container.dark .dash-source-badge.fallback {
          color: #fcd34d;
        }
        @media (max-width: 720px) {
          .dash-history-summary {
            grid-template-columns: 1fr;
          }
          .dash-history-filter {
            width: 100%;
          }
        }
      `}</style>

      <div className="welcome-header">
        <div>
          <h1 className="welcome-title">Good Day, {displayName}</h1>
          <p className="welcome-subtitle">Your next chapter of progress starts here.</p>
        </div>
        <div className="date-display">
          <span className="dash-date-inline">
            <CalendarIcon size={15} />
            {formattedCurrentDate}
          </span>
        </div>
      </div>

      <div className="dash-active-strip">
        <div className="dash-active-strip-left">
          <div className="dash-active-icon-box">
            <BookOpenIcon size={20} />
          </div>
          <div className="dash-active-body">
            <div className="dash-active-title-row">
              <h2 className="dash-active-title">{bannerTitleText}</h2>
              <span className={`dash-active-pill ${hasActiveSchedule ? '' : 'muted'}`}>
                {bannerStatusBadgeText}
              </span>
            </div>
            <p className="dash-active-sub">{bannerSubtitleText}</p>
          </div>
        </div>

        <div className="dash-active-strip-right">
          <div className="dash-exam-date-meta">
            <span className="dash-exam-date-kicker">{isQuizType ? 'Quiz date' : 'Exam date'}</span>
            <span className="dash-exam-date-val">{formattedExamDateShort}</span>
            {formattedExamTimeRange && (
              <span className="dash-exam-date-kicker">{formattedExamTimeRange}</span>
            )}
          </div>

          <div className="dash-strip-divider" />

          <div>
            <div className="dash-days-stat">
              <span className="dash-days-big">
                {hasActiveSchedule ? (countdown.expired ? '0' : countdown.daysNumber) : '—'}
              </span>
              <span className="dash-days-label">
                {hasActiveSchedule
                  ? (countdown.expired ? 'days (started)' : 'days to go')
                  : 'no upcoming exam'}
              </span>
            </div>
            <div className="dash-strip-subclock">
              {hasActiveSchedule ? `${countdown.days}d : ${countdown.hrs}h : ${countdown.min}m` : '00d : 00h : 00m'}
            </div>
          </div>

          <div className="dash-strip-actions">
            <button
              type="button"
              className="dash-strip-arrow-btn"
              title="Open Exam Profiles"
              onClick={() => setCurrentView && setCurrentView('profiles')}
            >
              &rsaquo;
            </button>
          </div>
        </div>
      </div>

      <div className="dash-kpi-grid">
        <div className="dash-kpi-card">
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Overall completion</span>
            <span className="dash-kpi-icon">
              <TrendUpIcon size={16} />
            </span>
          </div>
          <div className="dash-forecast-row">
            <div className="dash-kpi-value">{overallReadiness}%</div>
            <span className={`dash-forecast-pill ${readinessForecast.tone}`}>
              Projected {readinessForecast.projectedReadiness}% • {readinessForecast.riskLevel}
            </span>
          </div>
          <div className="dash-kpi-sub">
            <span className="dash-kpi-accent">
              {topicRows.length > 0 ? `${topicRows.length} active topics` : 'No topics yet'}
            </span>{' '}
            • {readinessForecast.summaryNote}
          </div>
        </div>

        <div className="dash-kpi-card">
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Topics completed</span>
            <span className="dash-kpi-icon">
              <CheckIcon size={16} />
            </span>
          </div>
          <div className="dash-kpi-value">
            {completedTopicsCount} <span>/ {topicRows.length}</span>
          </div>
          <div className="dash-kpi-sub">Every topic is a step forward</div>
        </div>

        <div className="dash-kpi-card">
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Study time this week</span>
            <span className="dash-kpi-icon">
              <ClockIcon size={16} />
            </span>
          </div>
          <div className="dash-kpi-value">
            {totalStudyHours} <span>hrs</span>
          </div>
          <div className="dash-kpi-sub">Weekly goal: 24 hrs</div>
        </div>

        <div className="dash-kpi-card">
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Upcoming sessions</span>
            <span className="dash-kpi-icon">
              <CalendarIcon size={16} />
            </span>
          </div>
          <div className="dash-kpi-value">
            {todayScheduleItems.length} <span>today</span>
          </div>
          <div className="dash-kpi-sub">{nextSessionLabel}</div>
        </div>
      </div>

      <div className="dash-workspace-split">
        <div className="dash-main-stack">
          <div className="dash-panel-card">
            <div className="dash-panel-head">
              <div>
                <h2 className="dash-panel-title">Study activity</h2>
                <p className="dash-panel-sub">Building consistency, one day at a time.</p>
              </div>
              <select
                className="dash-range-select"
                aria-label="Study activity range"
                value={activityRange}
                onChange={(e) => setActivityRange(e.target.value)}
              >
                <option value="This week">This week</option>
                <option value="Last week">Last week</option>
              </select>
            </div>

            <div className="dash-chart-legend">
              <span>
                <i className="dash-legend-dot study" />
                Study hours
              </span>
              <span>
                <i className="dash-legend-dot goal" />
                Daily goal (4h)
              </span>
            </div>

            <div className="dash-bar-chart">
              {weeklyActivity.map((d) => (
                <div key={d.day} className="dash-bar-col">
                  <div className="dash-bar-track-pair">
                    <div
                      className="dash-bar-study"
                      style={{ height: `${d.studyPct}%` }}
                      title={`${d.day}: ${d.studyHours}h studied`}
                    />
                    <div
                      className="dash-bar-goal"
                      style={{ height: `${d.goalPct}%` }}
                      title={`${d.day}: ${d.goalHours}h daily goal`}
                    />
                  </div>
                  <span className="dash-bar-day">{d.day}</span>
                  <span className="dash-bar-hr">{d.studyHours}h</span>
                </div>
              ))}
            </div>

            <div className="dash-chart-footer-note">
              <SparkleIcon size={14} />
              <span>Consistent daily review builds stronger recall before exam day.</span>
            </div>
          </div>

          <div className="dash-panel-card">
            <div className="dash-panel-head">
              <div>
                <h2 className="dash-panel-title">Your study topics</h2>
                <p className="dash-panel-sub">A little progress, every day.</p>
              </div>
              <button
                type="button"
                className="dash-link-btn"
                onClick={() => setCurrentView && setCurrentView('materials')}
              >
                View all topics &rarr;
              </button>
            </div>

            {topicRows.length === 0 ? (
              <p style={{ margin: '12px 0', fontSize: '0.85rem', color: '#64748b' }}>
                No study topics added yet. Upload a lecture file in Materials &amp; Topics to track progress.
              </p>
            ) : (
              <div className="dash-topics-table-wrap">
                <div className="dash-topics-head">
                  <span>Topic name</span>
                  <span>Priority</span>
                  <span>Progress</span>
                  <span>Status</span>
                </div>
                {topicRows.slice(0, 5).map((row) => (
                  <div key={row.id} className="dash-topic-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="dash-topic-title">{row.title}</div>
                      <div className="dash-topic-sub">{row.sub}</div>
                    </div>
                    <span className={`dash-priority-chip ${row.priorityTone}`}>
                      • {row.priorityLabel}
                    </span>
                    <div className="dash-progress-cell">
                      <div className="dash-progress-track">
                        <div
                          className="dash-progress-fill"
                          style={{ width: `${row.progress}%` }}
                        />
                      </div>
                      <span className="dash-progress-pct">{row.progress}%</span>
                    </div>
                    <span className="dash-status-pill">
                      {row.completed ? 'Completed' : 'In progress'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="dash-side-stack">
          <div className="dash-panel-card">
            <div className="dash-panel-head">
              <div>
                <h2 className="dash-panel-title">Today&apos;s schedule</h2>
              </div>
              <span className="dash-date-pill">{todayShortLabel}</span>
            </div>

            {todayScheduleItems.length === 0 ? (
              <p style={{ margin: '8px 0 4px', fontSize: '0.82rem', color: '#64748b' }}>
                No study blocks scheduled for today yet.
              </p>
            ) : (
              <div className="dash-today-list">
                {todayScheduleItems.map((slot) => (
                  <div key={slot.id} className="dash-today-row">
                    <div className="dash-today-time">
                      <span>{slot.start}</span>
                      <span>{slot.end}</span>
                    </div>
                    <div className={`dash-today-slot ${slot.tone}`}>
                      <p className="dash-today-slot-title">{slot.title}</p>
                      <div className="dash-today-slot-meta">{slot.meta}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="dash-side-footer-link">
              <button
                type="button"
                className="dash-link-btn"
                onClick={() => setCurrentView && setCurrentView('calendar')}
              >
                View full schedule &rarr;
              </button>
            </div>
          </div>

          <div className="dash-edge-card">
            <div className="dash-edge-badge-row">
              <span className="dash-edge-kicker">
                <SparkleIcon size={14} />
                <span>Your personalized edge</span>
              </span>
              <span className="dash-ai-pill">FOCUS</span>
            </div>
            <h3 className="dash-edge-heading">
              {recommendedTopic
                ? `Boost ${recommendedTopic.title}`
                : 'Start a diagnostic check'}
            </h3>
            <p className="dash-edge-copy">
              {recommendedTopic
                ? `Priority: ${recommendedTopic.priorityLabel} • Current readiness is ${recommendedTopic.progress}% (Projected overall: ${readinessForecast.projectedReadiness}%). A focused diagnostic quiz helps turn weak spots into exam points.`
                : 'Upload study materials and take a diagnostic quiz to pinpoint priority topics.'}
            </p>
            <button
              type="button"
              className="dash-edge-cta"
              onClick={() => setCurrentView && setCurrentView('quiz')}
            >
              Practice now &rarr;
            </button>
          </div>
        </div>
      </div>

      <div className="dash-panel-card dash-history-card">
        <div className="dash-panel-head">
          <div>
            <h2 className="dash-panel-title">Quiz Score History</h2>
            <p className="dash-panel-sub">Track your diagnostic quiz attempts, scores, and AI sources over time.</p>
          </div>
          <div className="dash-history-controls">
            <input
              type="text"
              className="dash-history-filter"
              placeholder="Filter by exam or topic..."
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
            />
            <button
              type="button"
              className="dash-link-btn"
              onClick={() => setCurrentView && setCurrentView('quiz')}
            >
              Take a quiz &rarr;
            </button>
          </div>
        </div>

        <div className="dash-history-summary">
          <div className="dash-history-stat">
            <div className="dash-history-stat-label">Total attempts</div>
            <div className="dash-history-stat-value">{quizHistorySummary.totalAttempts}</div>
          </div>
          <div className="dash-history-stat">
            <div className="dash-history-stat-label">Average score</div>
            <div className="dash-history-stat-value">{quizHistorySummary.averagePct}%</div>
          </div>
          <div className="dash-history-stat">
            <div className="dash-history-stat-label">Latest score</div>
            <div className="dash-history-stat-value">{quizHistorySummary.latestText}</div>
          </div>
        </div>

        {quizHistoryLoading ? (
          <p style={{ margin: '12px 0', fontSize: '0.85rem', color: '#64748b' }}>
            Loading quiz score history...
          </p>
        ) : filteredQuizHistory.length === 0 ? (
          <p style={{ margin: '12px 0', fontSize: '0.85rem', color: '#64748b' }}>
            {quizHistory.length === 0
              ? 'No quiz attempts recorded yet. Complete a diagnostic quiz to track your scores.'
              : 'No quiz attempts match that filter.'}
          </p>
        ) : (
          <div className="dash-history-list">
            {filteredQuizHistory.slice(0, 10).map((item) => {
              const isGemini = item.source === 'GEMINI';
              const tone = resolveScoreTone(Number(item.percentage) || 0);
              const categoryMap = readUserJson(TOPIC_CATEGORIES_STORAGE_KEY, {});
              const matKey = item.materialId != null ? String(item.materialId) : '';
              const hasMappedCategory = matKey && Object.prototype.hasOwnProperty.call(categoryMap, matKey);
              const rawLabel = String(item.examProfileLabel || '').trim();
              const cleanedLabel = rawLabel
                .replace(/\s*[—-]\s*FINAL[\s-]*EXAM\b/gi, '')
                .split(/\s*[—-]\s*/)[0]
                .trim();
              const resolvedCategory = hasMappedCategory
                ? String(categoryMap[matKey] || '').trim().toUpperCase()
                : cleanedLabel;
              const displayTitle = resolvedCategory
                ? `${resolvedCategory} — ${item.topicTitle}`
                : item.topicTitle;
              return (
                <div key={item.attemptId} className="dash-history-row">
                  <div className="dash-history-main">
                    <div className="dash-history-title">
                      {displayTitle}
                    </div>
                    <div className="dash-history-meta">
                      {item.difficulty || 'Medium'} &bull; {formatAttemptDateTime(item.completedAt)}
                    </div>
                  </div>
                  <div className="dash-history-badges">
                    <span className={`dash-score-pill ${tone}`}>
                      {item.score} / {item.totalQuestions} ({item.percentage}%)
                    </span>
                    <span className={`dash-source-badge ${isGemini ? 'gemini' : 'fallback'}`}>
                      {isGemini ? 'Gemini AI' : 'Local Backup'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}