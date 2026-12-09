import { useEffect, useMemo, useState } from 'react';
import { getStudySchedules, getTopics } from '../services/api';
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
  if (confidence <= 35) return 'High';
  if (confidence > 0) {
    return confidence < 75 ? 'Medium' : 'Low';
  }
  const id = item?.materialId ?? item?.id;
  const saved = priorityMap?.[id] ?? priorityMap?.[String(id)];
  if (saved === 'High' || saved === 'Medium' || saved === 'Low') {
    return saved;
  }
  if (item?.priority === 'High' || item?.priority === 'Medium' || item?.priority === 'Low') {
    return item.priority;
  }
  return 'Medium';
}

export default function Dashboard({ exams, setCurrentView, currentUser }) {
  const [now, setNow] = useState(() => new Date());
  const [scheduledItem, setScheduledItem] = useState(() => readSavedSchedule());
  const [studyBlocks, setStudyBlocks] = useState(() => readStudyBlocks());
  const [priorityMap, setPriorityMap] = useState(() => readSavedPrioritiesMap());
  const [categoryMap, setCategoryMap] = useState(() => readSavedCategoriesMap());
  const [activityRange, setActivityRange] = useState('This week');
  const [confidenceTick, setConfidenceTick] = useState(0);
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
    const loadSchedules = () => {
      getStudySchedules(currentUserId || undefined)
        .then((rows) => {
          if (!cancelled && Array.isArray(rows)) {
            setStudyBlocks(rows);
            writeUserJson(STUDY_BLOCKS_STORAGE_KEY, rows);
          }
        })
        .catch(() => {});
    };
    loadSchedules();
    window.addEventListener('examerp:study-blocks-updated', loadSchedules);
    window.addEventListener('examerp:topic-completion-updated', loadSchedules);
    window.addEventListener('focus', loadSchedules);
    return () => {
      cancelled = true;
      window.removeEventListener('examerp:study-blocks-updated', loadSchedules);
      window.removeEventListener('examerp:topic-completion-updated', loadSchedules);
      window.removeEventListener('focus', loadSchedules);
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
        completed: Boolean(b.completed),
      }))
      .sort((a, b) => a.start.localeCompare(b.start));
  }, [studyBlocks, todayIso]);

  const upcomingTodayItems = useMemo(
    () => todayScheduleItems.filter((item) => !item.completed),
    [todayScheduleItems]
  );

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

      const matchingBlocks = studyBlocks.filter((b) => b && b.date === targetIso && Boolean(b.completed));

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
    if (upcomingTodayItems.length > 0) {
      return `Next session at ${formatTime12h(upcomingTodayItems[0].start)}`;
    }
    if (todayScheduleItems.length > 0) {
      return 'All sessions completed today';
    }
    return 'No sessions scheduled today';
  }, [upcomingTodayItems, todayScheduleItems]);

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
            {upcomingTodayItems.length} <span>today</span>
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
    </div>
  );
}
