import {
  readUserJson,
  removeUserStorage,
  writeUserJson,
} from './userStorage.js';

export const EXAM_PROFILES_STORAGE_KEY = 'examerp_exam_profiles_v1';
export const SCHEDULE_STORAGE_KEY = 'examerp_upcoming_assessment_v1';
export const ENDED_EXAM_NOTICES_STORAGE_KEY = 'examerp_ended_exam_notices_v1';
export const SCHEDULE_UPDATED_EVENT = 'examerp:schedule-updated';
export const EXAM_PROFILES_UPDATED_EVENT = 'examerp:exam-profiles-updated';
export const EXAM_ENDED_EVENT = 'examerp:exam-ended';

function normalizeProfileType(val) {
  return val === 'quiz' ? 'quiz' : 'exam';
}

export function formatTime12h(timeStr) {
  if (!timeStr) return '';
  const match = String(timeStr).match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return String(timeStr);
  const h = Number(match[1]);
  const m = match[2];
  if (!Number.isFinite(h)) return String(timeStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${m} ${period}`;
}

export function buildExamProfileLabel(profile) {
  const code = String(profile?.courseCode || '').trim().toUpperCase();
  const name = String(profile?.examName || profile?.subject || '').trim();
  if (code && name && !name.toUpperCase().startsWith(code)) {
    return `${code} — ${name}`;
  }
  return name || code || 'Active Exam';
}

export function buildProfileEndDateTime(dateStr, endTimeStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);

  let hh = 23;
  let mm = 59;
  if (endTimeStr && /^\d{1,2}:\d{2}$/.test(String(endTimeStr).trim())) {
    const [hStr, mStr] = String(endTimeStr).trim().split(':');
    const parsedH = Number(hStr);
    const parsedM = Number(mStr);
    if (Number.isFinite(parsedH) && Number.isFinite(parsedM)) {
      hh = parsedH;
      mm = parsedM;
    }
  }

  return new Date(year, month, day, hh, mm, 0, 0);
}

export function hasProfileEnded(profile, now = new Date()) {
  const dateStr = profile?.examDate || profile?.date;
  if (!dateStr) return false;
  const endAt = buildProfileEndDateTime(dateStr, profile?.endTime);
  if (!endAt) return false;
  return now.getTime() >= endAt.getTime() + 60000;
}

export function mapActiveProfileToSchedule(profiles) {
  if (!Array.isArray(profiles) || profiles.length === 0) return null;
  const activeProfiles = profiles.filter((p) => p && p.isActive && p.examDate);
  if (activeProfiles.length === 0) return null;

  const nearestActive = [...activeProfiles].sort((a, b) => {
    const aKey = `${a.examDate || ''} ${a.startTime || '09:00'}`;
    const bKey = `${b.examDate || ''} ${b.startTime || '09:00'}`;
    return aKey.localeCompare(bKey);
  })[0];

  if (!nearestActive || !nearestActive.examDate) return null;

  const start = nearestActive.startTime || '09:00';
  const end = nearestActive.endTime || '10:00';

  return {
    subject: buildExamProfileLabel(nearestActive),
    type: normalizeProfileType(nearestActive.profileType),
    date: nearestActive.examDate,
    startTime: start,
    endTime: end,
    time: start,
  };
}

export function syncScheduleFromProfiles(list) {
  try {
    const mappedSchedule = mapActiveProfileToSchedule(list);
    if (mappedSchedule) {
      writeUserJson(SCHEDULE_STORAGE_KEY, mappedSchedule);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(SCHEDULE_UPDATED_EVENT, { detail: mappedSchedule }));
      }
    } else {
      removeUserStorage(SCHEDULE_STORAGE_KEY);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(SCHEDULE_UPDATED_EVENT, { detail: null }));
      }
    }
    return mappedSchedule;
  } catch (err) {
    void err;
    return null;
  }
}

export function buildEndedNoticeId(profile) {
  const idPart = profile?.profileId ?? profile?.id ?? buildExamProfileLabel(profile);
  const datePart = profile?.examDate || profile?.date || '';
  const endPart = profile?.endTime || '23:59';
  return `exam-ended-${String(idPart)}-${datePart}-${endPart}`;
}

export function readEndedExamNotices() {
  const raw = readUserJson(ENDED_EXAM_NOTICES_STORAGE_KEY, []);
  return Array.isArray(raw) ? raw : [];
}

export function getActiveEndedExamNotices() {
  return readEndedExamNotices().filter((item) => item && !item.dismissed);
}

export function dismissEndedExamNotice(noticeId) {
  const list = readEndedExamNotices();
  const next = list.map((item) =>
    item && item.id === noticeId ? { ...item, dismissed: true } : item
  );
  writeUserJson(ENDED_EXAM_NOTICES_STORAGE_KEY, next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EXAM_ENDED_EVENT, { detail: { notices: next } }));
  }
  return next;
}

export function dismissAllEndedExamNotices() {
  const list = readEndedExamNotices();
  if (list.length === 0) return list;
  const next = list.map((item) => (item ? { ...item, dismissed: true } : item));
  writeUserJson(ENDED_EXAM_NOTICES_STORAGE_KEY, next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EXAM_ENDED_EVENT, { detail: { notices: next } }));
  }
  return next;
}

export function clearNoticeForProfile(profileId) {
  if (profileId === null || profileId === undefined) return;
  const list = readEndedExamNotices();
  const next = list.filter((item) => String(item?.profileId) !== String(profileId));
  if (next.length !== list.length) {
    writeUserJson(ENDED_EXAM_NOTICES_STORAGE_KEY, next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(EXAM_ENDED_EVENT, { detail: { notices: next } }));
    }
  }
}

export function deactivateExpiredProfiles(profiles, now = new Date()) {
  const source = Array.isArray(profiles) ? profiles : [];
  const endedProfiles = [];
  let changed = false;

  const nextProfiles = source.map((p) => {
    if (!p || !p.isActive || !p.examDate) return p;
    if (!hasProfileEnded(p, now)) return p;
    changed = true;
    const updated = {
      ...p,
      isActive: false,
      endedAt: p.endedAt || now.toISOString(),
    };
    endedProfiles.push(updated);
    return updated;
  });

  return { nextProfiles, endedProfiles, changed };
}

function appendEndedNotices(endedItems, now = new Date()) {
  if (!Array.isArray(endedItems) || endedItems.length === 0) return [];
  const existing = readEndedExamNotices();
  const existingIds = new Set(existing.map((n) => n?.id).filter(Boolean));
  const newlyAdded = [];

  endedItems.forEach((item) => {
    const id = buildEndedNoticeId(item);
    if (existingIds.has(id)) return;
    existingIds.add(id);
    newlyAdded.push({
      id,
      profileId: item.profileId ?? item.id ?? null,
      profileType: normalizeProfileType(item.profileType),
      label: buildExamProfileLabel(item),
      examDate: item.examDate || item.date || '',
      startTime: item.startTime || item.time || '',
      endTime: item.endTime || '23:59',
      endedAt: now.toISOString(),
      dismissed: false,
    });
  });

  if (newlyAdded.length > 0) {
    const merged = [...newlyAdded, ...existing].slice(0, 20);
    writeUserJson(ENDED_EXAM_NOTICES_STORAGE_KEY, merged);
  }
  return newlyAdded;
}

export function syncEndedExamProfiles(now = new Date()) {
  const rawProfiles = readUserJson(EXAM_PROFILES_STORAGE_KEY, []);
  const profiles = Array.isArray(rawProfiles) ? rawProfiles : [];
  const { nextProfiles, endedProfiles, changed } = deactivateExpiredProfiles(profiles, now);

  let newlyEnded = [];
  if (changed) {
    writeUserJson(EXAM_PROFILES_STORAGE_KEY, nextProfiles);
    syncScheduleFromProfiles(nextProfiles);
    newlyEnded = appendEndedNotices(endedProfiles, now);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(EXAM_PROFILES_UPDATED_EVENT, { detail: nextProfiles }));
    }
  } else {
    const savedSchedule = readUserJson(SCHEDULE_STORAGE_KEY, null);
    if (savedSchedule?.subject && savedSchedule?.date && hasProfileEnded(savedSchedule, now)) {
      removeUserStorage(SCHEDULE_STORAGE_KEY);
      newlyEnded = appendEndedNotices([savedSchedule], now);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(SCHEDULE_UPDATED_EVENT, { detail: null }));
      }
    }
  }

  if (newlyEnded.length > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(EXAM_ENDED_EVENT, {
        detail: { newlyEnded, notices: readEndedExamNotices() },
      })
    );
  }

  return {
    updated: changed,
    newlyEnded,
    profiles: nextProfiles,
  };
}
