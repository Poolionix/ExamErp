import { getItemConfidence } from './confidenceStore';
import {
  EXAM_PROFILES_STORAGE_KEY,
  SCHEDULE_STORAGE_KEY,
  dismissAllEndedExamNotices,
  dismissEndedExamNotice,
  formatTime12h,
  readEndedExamNotices,
} from './examProfileLifecycle';
import { getUserStorageKey, readUserJson, writeUserJson } from './userStorage';

const STUDY_BLOCKS_STORAGE_KEY = 'examerp_study_blocks_v1';
const BROWSER_ALERTS_KEY = 'examerp_browser_alerts_v1';
const DISMISSED_REMINDERS_KEY = 'examerp_dismissed_reminders_v1';
const SENT_BROWSER_ALERTS_KEY = 'examerp_sent_browser_alerts_v1';

function readJsonStorage(storage, key, fallback) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    void err;
    return fallback;
  }
}

function writeJsonStorage(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch (err) {
    void err;
  }
}

function toLocalIsoDate(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseMinutes(timeStr) {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  const [hh, mm] = timeStr.split(':').map(Number);
  return hh * 60 + mm;
}

function parseLocalDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0);
}

export function getBrowserAlertsEnabled() {
  return readUserJson(BROWSER_ALERTS_KEY, false) === true;
}

export function setBrowserAlertsEnabled(enabled) {
  writeUserJson(BROWSER_ALERTS_KEY, Boolean(enabled));
}

export function getDismissedReminderIds() {
  const list = readJsonStorage(sessionStorage, getUserStorageKey(DISMISSED_REMINDERS_KEY), []);
  return Array.isArray(list) ? list : [];
}

export function dismissReminderIds(ids) {
  const scopedKey = getUserStorageKey(DISMISSED_REMINDERS_KEY);
  const current = new Set(getDismissedReminderIds());
  const list = Array.isArray(ids) ? ids : [];
  list.forEach((id) => {
    current.add(id);
    if (typeof id === 'string' && id.startsWith('exam-ended-')) {
      dismissEndedExamNotice(id);
    }
  });
  writeJsonStorage(sessionStorage, scopedKey, Array.from(current));
}

export function dismissAllEndedInReminders() {
  dismissAllEndedExamNotices();
}

export function buildAutomatedReminders(exams = [], now = new Date()) {
  const reminders = [];
  const todayIso = toLocalIsoDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const blocks = readUserJson(STUDY_BLOCKS_STORAGE_KEY, []);
  if (Array.isArray(blocks)) {
    blocks
      .filter((b) => b && b.date === todayIso)
      .forEach((block, idx) => {
        const startMins = parseMinutes(block.startTime || '09:00');
        const endMins = parseMinutes(block.endTime || '') ?? (startMins !== null ? startMins + 60 : null);
        if (startMins === null) return;

        const diffMins = startMins - nowMinutes;
        const blockId = block.id || `${todayIso}-${idx}`;

        if (endMins !== null && nowMinutes >= startMins && nowMinutes < endMins) {
          reminders.push({
            id: `block-active-${blockId}`,
            urgency: 'urgent',
            title: `Study block active now: ${block.title || 'Study session'}`,
            detail: `${block.startTime} – ${block.endTime || ''} • ${block.code || 'STUDY'}`,
            targetView: 'calendar',
          });
        } else if (diffMins > 0 && diffMins <= 60) {
          reminders.push({
            id: `block-soon-${blockId}`,
            urgency: 'urgent',
            title: `Starts in ${diffMins} min: ${block.title || 'Study session'}`,
            detail: `Scheduled at ${block.startTime} • ${block.code || 'STUDY'}`,
            targetView: 'calendar',
          });
        } else if (diffMins > 60) {
          reminders.push({
            id: `block-today-${blockId}`,
            urgency: 'info',
            title: `Today at ${block.startTime}: ${block.title || 'Study session'}`,
            detail: `${block.code || 'STUDY'} • Click to view calendar`,
            targetView: 'calendar',
          });
        }
      });
  }

  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const profiles = readUserJson(EXAM_PROFILES_STORAGE_KEY, []);
  const activeProfiles = Array.isArray(profiles)
    ? profiles.filter((p) => p && p.isActive && p.examDate)
    : [];

  if (activeProfiles.length > 0) {
    activeProfiles.forEach((p, idx) => {
      const target = parseLocalDate(p.examDate);
      if (!target) return;
      const daysLeft = Math.round((target.getTime() - todayMidnight.getTime()) / 86400000);
      if (daysLeft >= 0 && daysLeft <= 7) {
        const label = p.courseCode ? `${p.courseCode} — ${p.examName}` : p.examName;
        const timeRange = p.startTime
          ? ` (${p.startTime}${p.endTime ? `–${p.endTime}` : ''})`
          : '';
        reminders.push({
          id: `exam-${p.id ?? idx}-${p.examDate}`,
          urgency: daysLeft <= 2 ? 'urgent' : 'soon',
          title:
            daysLeft === 0
              ? `Exam day today: ${label}`
              : `Exam in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}: ${label}`,
          detail: `Date: ${p.examDate}${timeRange} • Review weak topics`,
          targetView: 'profiles',
        });
      }
    });
  } else {
    const savedSchedule = readUserJson(SCHEDULE_STORAGE_KEY, null);
    if (savedSchedule?.subject && savedSchedule?.date) {
      const target = parseLocalDate(savedSchedule.date);
      if (target) {
        const daysLeft = Math.round((target.getTime() - todayMidnight.getTime()) / 86400000);
        if (daysLeft >= 0 && daysLeft <= 7) {
          reminders.push({
            id: `sched-${savedSchedule.date}`,
            urgency: daysLeft <= 2 ? 'urgent' : 'soon',
            title:
              daysLeft === 0
                ? `Assessment today: ${savedSchedule.subject}`
                : `Assessment in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}: ${savedSchedule.subject}`,
            detail: `Scheduled for ${savedSchedule.date}`,
            targetView: 'dashboard',
          });
        }
      }
    }
  }

  const endedNotices = readEndedExamNotices();
  endedNotices.forEach((notice) => {
    if (!notice?.id) return;
    const typeLabel = notice.profileType === 'quiz' ? 'Quiz' : 'Exam';
    const endedTimeStr = notice.endTime ? formatTime12h(notice.endTime) : '';
    reminders.push({
      id: notice.id,
      urgency: 'urgent',
      title: `${typeLabel} ended: ${notice.label}`,
      detail: `Ended ${notice.examDate}${endedTimeStr ? ` at ${endedTimeStr}` : ''} • Automatically set to non-active`,
      targetView: 'profiles',
    });
  });

  const list = Array.isArray(exams) ? exams : [];
  const lowConfidenceTopics = list.filter((ex) => {
    const id = ex?.materialId ?? ex?.id;
    const conf = getItemConfidence('material', id, null);
    return conf === null || conf < 50;
  });

  if (lowConfidenceTopics.length > 0) {
    const first = lowConfidenceTopics[0];
    const firstName = first?.name || first?.fileName || 'study topic';
    reminders.push({
      id: `quiz-weak-${lowConfidenceTopics.length}-${first?.materialId ?? first?.id ?? '0'}`,
      urgency: 'soon',
      title: `${lowConfidenceTopics.length} ${lowConfidenceTopics.length === 1 ? 'topic needs' : 'topics need'} diagnostic review`,
      detail: `Start with ${firstName} to raise readiness above 50%`,
      targetView: 'quiz',
    });
  }

  const rank = { urgent: 0, soon: 1, info: 2 };
  return reminders.sort((a, b) => (rank[a.urgency] ?? 2) - (rank[b.urgency] ?? 2));
}

export function triggerBrowserNotifications(reminders) {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    window.Notification.permission !== 'granted' ||
    !getBrowserAlertsEnabled()
  ) {
    return;
  }

  const sent = new Set(readJsonStorage(sessionStorage, SENT_BROWSER_ALERTS_KEY, []));
  let changed = false;

  reminders
    .filter((r) => r.urgency === 'urgent' || r.urgency === 'soon')
    .forEach((r) => {
      if (sent.has(r.id)) return;
      try {
        new window.Notification('ExamErp Study Reminder', {
          body: `${r.title} — ${r.detail}`,
        });
        sent.add(r.id);
        changed = true;
      } catch (err) {
        void err;
      }
    });

  if (changed) {
    writeJsonStorage(sessionStorage, SENT_BROWSER_ALERTS_KEY, Array.from(sent));
  }
}
