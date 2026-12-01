const AUTH_SESSION_KEY = 'examerp_auth_user_v1';
const LEGACY_MIGRATION_DONE_KEY = 'examerp_legacy_migrated_owner_v1';

const LEGACY_USER_KEYS = [
  'examerp_exam_profiles_v1',
  'examerp_upcoming_assessment_v1',
  'examerp_study_blocks_v1',
  'examerp_topic_categories_v1',
  'examerp_custom_categories_v1',
  'examerp_topic_priorities_v1',
  'examerp_confidence_by_item_v1',
];

export function extractAuthUserId(userObj) {
  const rawId =
    userObj?.id ??
    userObj?.userId ??
    userObj?.user_id ??
    userObj?.user?.id ??
    userObj?.user?.userId ??
    null;

  if (rawId === null || rawId === undefined || rawId === '') {
    return null;
  }
  const numId = Number(rawId);
  if (Number.isFinite(numId) && numId > 0) {
    return String(numId);
  }
  return String(rawId).trim() || null;
}

export function getStoredAuthUser() {
  try {
    const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getStoredUserId(userOverride = null) {
  const targetUser = userOverride || getStoredAuthUser();
  return extractAuthUserId(targetUser);
}

export function getUserStorageKey(baseKey, userOverride = null) {
  const uid = getStoredUserId(userOverride);
  return uid ? `${baseKey}:u${uid}` : `${baseKey}:guest`;
}

function getLegacyProfilesOwnerIds() {
  try {
    const raw = localStorage.getItem('examerp_exam_profiles_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const ids = new Set();
    parsed.forEach((p) => {
      const uid = extractAuthUserId(p?.user ? p.user : { userId: p?.userId });
      if (uid) ids.add(uid);
    });
    return Array.from(ids);
  } catch {
    return [];
  }
}

export function migrateLegacyStorageForUser(userOverride = null) {
  try {
    const uid = getStoredUserId(userOverride);
    if (!uid) return;
    if (localStorage.getItem(LEGACY_MIGRATION_DONE_KEY)) return;

    const ownerIds = getLegacyProfilesOwnerIds();
    if (ownerIds.length > 0 && !ownerIds.includes(uid)) {
      return;
    }

    let movedAny = false;
    LEGACY_USER_KEYS.forEach((baseKey) => {
      const legacyRaw = localStorage.getItem(baseKey);
      if (legacyRaw !== null) {
        const scopedKey = `${baseKey}:u${uid}`;
        if (localStorage.getItem(scopedKey) === null) {
          localStorage.setItem(scopedKey, legacyRaw);
        }
        localStorage.removeItem(baseKey);
        movedAny = true;
      }
    });

    if (movedAny) {
      localStorage.setItem(LEGACY_MIGRATION_DONE_KEY, uid);
    }
  } catch (err) {
    void err;
  }
}

export function readUserJson(baseKey, fallback, userOverride = null) {
  try {
    const uid = getStoredUserId(userOverride);
    if (uid) {
      migrateLegacyStorageForUser(userOverride);
    }
    const scopedKey = getUserStorageKey(baseKey, userOverride);
    const raw = localStorage.getItem(scopedKey);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeUserJson(baseKey, value, userOverride = null) {
  try {
    const scopedKey = getUserStorageKey(baseKey, userOverride);
    localStorage.setItem(scopedKey, JSON.stringify(value));
  } catch (err) {
    void err;
  }
}

export function removeUserStorage(baseKey, userOverride = null) {
  try {
    const scopedKey = getUserStorageKey(baseKey, userOverride);
    localStorage.removeItem(scopedKey);
  } catch (err) {
    void err;
  }
}

export function extractItemOwnerId(item) {
  const raw =
    item?.user?.id ??
    item?.user?.userId ??
    item?.user?.user_id ??
    item?.userId ??
    item?.user_id ??
    null;

  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  const num = Number(raw);
  if (Number.isFinite(num) && num > 0) {
    return String(num);
  }
  return String(raw).trim() || null;
}

export function filterItemsByCurrentUser(items, userOverride = null) {
  const list = Array.isArray(items) ? items : [];
  const uid = getStoredUserId(userOverride);
  if (!uid) return [];

  const hasOwnerSchema = list.some(
    (item) =>
      item &&
      typeof item === 'object' &&
      (Object.prototype.hasOwnProperty.call(item, 'userId') ||
        Object.prototype.hasOwnProperty.call(item, 'user_id') ||
        Object.prototype.hasOwnProperty.call(item, 'user'))
  );
  if (!hasOwnerSchema) {
    return list;
  }

  return list.filter((item) => extractItemOwnerId(item) === uid);
}
