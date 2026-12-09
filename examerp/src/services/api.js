import { getStoredUserId } from '../utils/userStorage';

const ENV_API_BASE_URL = import.meta.env.VITE_API_BASE_URL;
const API_BASE_URL = import.meta.env.DEV
  ? '/api'
  : ENV_API_BASE_URL && !ENV_API_BASE_URL.includes('xxxx')
    ? ENV_API_BASE_URL
    : 'http://localhost:8086/api';
const DARK_MODE_STORAGE_KEY = 'examerp_dark_mode_v1';
const THEME_CHANGED_EVENT = 'examerp:theme-changed';

export function getSavedThemeMode() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(DARK_MODE_STORAGE_KEY);
    }
    const saved = sessionStorage.getItem(DARK_MODE_STORAGE_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
    return false;
  } catch {
    return false;
  }
}

export function saveThemeMode(isDark) {
  const normalized = Boolean(isDark);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(DARK_MODE_STORAGE_KEY);
    }
    sessionStorage.setItem(DARK_MODE_STORAGE_KEY, String(normalized));
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('dark-mode', normalized);
      document.documentElement.setAttribute('data-theme', normalized ? 'dark' : 'light');
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(THEME_CHANGED_EVENT, { detail: normalized })
      );
    }
  } catch (err) {
    void err;
  }
  return normalized;
}

export function subscribeThemeChange(listener) {
  if (typeof window === 'undefined' || typeof listener !== 'function') {
    return () => { };
  }

  const handleCustom = (event) => {
    listener(
      typeof event?.detail === 'boolean' ? event.detail : getSavedThemeMode()
    );
  };

  const handleStorage = (event) => {
    if (event.key === DARK_MODE_STORAGE_KEY) {
      listener(getSavedThemeMode());
    }
  };

  window.addEventListener(THEME_CHANGED_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener(THEME_CHANGED_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

export async function loginUser(credentials) {
  const response = await fetch(`${API_BASE_URL}/users/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(credentials),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || 'Invalid email or password.');
  }

  return data;
}

export async function registerUser(userData) {
  const response = await fetch(`${API_BASE_URL}/users/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(userData),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || data.error || 'Registration failed');
  }

  return data;
}

export async function forgotPassword(emailData) {
  const payload = typeof emailData === 'string' ? { email: emailData } : emailData;
  const response = await fetch(`${API_BASE_URL}/users/forgot-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || 'Forgot password request failed');
  }

  return data;
}

export async function resetPassword({ email, code, newPassword }) {
  const response = await fetch(`${API_BASE_URL}/users/reset-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, code, newPassword }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || 'Password reset failed');
  }

  return data;
}

export async function changePassword(userId, passwordData) {
  const response = await fetch(`${API_BASE_URL}/users/${userId}/change-password`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(passwordData),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || 'Failed to update password');
  }

  return data;
}

export async function getExamProfiles(userId = getStoredUserId()) {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${API_BASE_URL}/exam-profiles${query}`);
  if (!response.ok) {
    throw new Error('Failed to fetch exam profiles');
  }
  return await response.json();
}

export async function createExamProfile(profileData) {
  const response = await fetch(`${API_BASE_URL}/exam-profiles`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(profileData),
  });

  if (!response.ok) {
    throw new Error('Failed to save exam profile to backend');
  }

  return await response.json();
}

export async function deleteExamProfileApi(profileId) {
  const response = await fetch(`${API_BASE_URL}/exam-profiles/${profileId}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    throw new Error('Failed to delete exam profile from backend');
  }

  return await response.text();
}

export async function updateExamProfileApi(profileId, profileData) {
  const response = await fetch(`${API_BASE_URL}/exam-profiles/${profileId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(profileData),
  });

  if (!response.ok) {
    throw new Error('Failed to update exam profile in backend');
  }

  return await response.json();
}

export async function getMaterials(userId = getStoredUserId()) {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${API_BASE_URL}/materials${query}`);
  if (!response.ok) {
    throw new Error('Failed to fetch materials');
  }
  return await response.json();
}

export async function createMaterial(materialData, userId = getStoredUserId()) {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${API_BASE_URL}/materials${query}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(materialData),
  });

  if (!response.ok) {
    throw new Error('Failed to save material to backend');
  }

  return await response.json();
}

export async function uploadMaterialFile(
  file,
  { userId = getStoredUserId(), topicId = null, courseCode = 'FILE', extractedText = '' } = {}
) {
  const formData = new FormData();
  formData.append('file', file);
  if (userId) formData.append('userId', String(userId));
  if (topicId != null) formData.append('topicId', String(topicId));
  if (courseCode) formData.append('courseCode', courseCode);
  if (extractedText) formData.append('extractedText', extractedText);

  const response = await fetch(`${API_BASE_URL}/materials/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Failed to upload material file');
  }

  return await response.json();
}

export function getMaterialViewUrl(materialId) {
  return `${API_BASE_URL}/materials/${encodeURIComponent(materialId)}/view`;
}

export async function fetchMaterialPreview(materialId) {
  const headers = {};
  const userId = getStoredUserId();
  if (userId) {
    headers['X-User-Id'] = String(userId);
  }
  try {
    const rawAuth = sessionStorage.getItem('examerp_auth_user_v1');
    const parsedAuth = rawAuth ? JSON.parse(rawAuth) : null;
    const token = parsedAuth?.token || parsedAuth?.accessToken || localStorage.getItem('token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  } catch (err) {
    void err;
  }

  const response = await fetch(getMaterialViewUrl(materialId), { headers });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || `Failed to open material (${response.status})`);
  }

  const contentType = response.headers.get('content-type') || '';
  const blob = await response.blob();
  const blobUrl = URL.createObjectURL(blob);
  return { blob, blobUrl, contentType };
}

export async function deleteMaterialApi(materialId) {
  const response = await fetch(`${API_BASE_URL}/materials/${materialId}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    throw new Error('Failed to delete material from backend');
  }

  return await response.text();
}

export async function getTopics(userId = getStoredUserId()) {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${API_BASE_URL}/topics${query}`);
  if (!response.ok) {
    throw new Error('Failed to fetch topics');
  }
  return await response.json();
}

export async function createTopic(topicData, userId = getStoredUserId()) {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${API_BASE_URL}/topics${query}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(topicData),
  });

  if (!response.ok) {
    throw new Error('Failed to save topic to backend');
  }

  return await response.json();
}

export async function updateTopicCompletion(topicId, completed) {
  const response = await fetch(`${API_BASE_URL}/topics/${encodeURIComponent(topicId)}/completion`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ completed: Boolean(completed) }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to update topic completion');
  }

  return data;
}

export async function getDashboardSummary(userId = getStoredUserId()) {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${API_BASE_URL}/dashboard/summary${query}`);
  if (!response.ok) {
    throw new Error('Failed to fetch dashboard summary');
  }
  return await response.json();
}

export async function generateQuizFromFile(file, numQuestions = 5, difficulty = 'Medium') {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('numQuestions', numQuestions);
  formData.append('difficulty', difficulty);

  const response = await fetch(`${API_BASE_URL}/quiz/generate-from-file`, {
    method: 'POST',
    body: formData,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || 'Failed to generate quiz from file');
  }

  return data;
}

export async function generateQuizFromMaterial(materialId, numQuestions = 5, difficulty = 'Medium') {
  const response = await fetch(
    `${API_BASE_URL}/quiz/generate-from-material/${materialId}?numQuestions=${encodeURIComponent(numQuestions)}&difficulty=${encodeURIComponent(difficulty)}`,
    {
      method: 'POST',
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || 'Failed to generate quiz from material');
  }

  return data;
}

export async function getStudySchedules(userId = getStoredUserId(), startDate, endDate) {
  const params = new URLSearchParams();
  if (userId) params.set('userId', userId);
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  const query = params.toString() ? `?${params.toString()}` : '';

  const response = await fetch(`${API_BASE_URL}/study-schedules${query}`);
  if (!response.ok) {
    throw new Error('Failed to fetch study schedules');
  }
  return await response.json();
}

export async function createStudySchedule(scheduleData, userId = getStoredUserId()) {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${API_BASE_URL}/study-schedules${query}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(scheduleData),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Failed to save study schedule');
  }

  return await response.json();
}

export async function createStudySchedulesBatch(schedules, userId = getStoredUserId()) {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const response = await fetch(`${API_BASE_URL}/study-schedules/batch${query}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(schedules),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Failed to save auto-planned schedules');
  }

  return await response.json();
}

export async function updateStudyScheduleApi(scheduleId, scheduleData) {
  const response = await fetch(`${API_BASE_URL}/study-schedules/${scheduleId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(scheduleData),
  });

  if (!response.ok) {
    throw new Error('Failed to update study schedule');
  }

  return await response.json();
}

export async function completeStudyScheduleApi(scheduleId, completed = true) {
  const flag = completed ? 'true' : 'false';
  const response = await fetch(
    `${API_BASE_URL}/study-schedules/${encodeURIComponent(scheduleId)}/complete?completed=${flag}`,
    {
      method: 'PATCH',
    }
  );

  if (!response.ok) {
    throw new Error('Failed to update study session completion');
  }

  return await response.json();
}

export async function deleteStudyScheduleApi(scheduleId) {
  const response = await fetch(`${API_BASE_URL}/study-schedules/${scheduleId}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    throw new Error('Failed to delete study schedule');
  }

  return await response.text();
}

export async function clearAutoPlannedSchedulesApi(userId = getStoredUserId(), startDate, endDate) {
  const params = new URLSearchParams();
  if (userId) params.set('userId', userId);
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);

  const response = await fetch(`${API_BASE_URL}/study-schedules/auto-plan?${params.toString()}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    throw new Error('Failed to clear auto-planned schedules');
  }

  return await response.json();
}

function buildAdminHeaders(extra = {}) {
  const headers = { ...extra };
  const adminId = getStoredUserId();
  if (adminId) {
    headers['X-Admin-User-Id'] = String(adminId);
  }
  return headers;
}

export async function getAdminOverview(days = 30) {
  const response = await fetch(
    `${API_BASE_URL}/admin/overview?days=${encodeURIComponent(days)}`,
    { headers: buildAdminHeaders() }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to load admin overview');
  }
  return data;
}

export async function getAdminUsers({ search = '', status = 'all', role = 'all' } = {}) {
  const params = new URLSearchParams();
  if (search.trim()) params.set('search', search.trim());
  if (status && status !== 'all') params.set('status', status);
  if (role && role !== 'all') params.set('role', role);
  const query = params.toString() ? `?${params.toString()}` : '';

  const response = await fetch(`${API_BASE_URL}/admin/users${query}`, {
    headers: buildAdminHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to load user accounts');
  }
  return data;
}

export async function toggleAdminUserStatus(userId, active) {
  const response = await fetch(`${API_BASE_URL}/admin/users/${userId}/status`, {
    method: 'PATCH',
    headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(typeof active === 'boolean' ? { active } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to update user status');
  }
  return data;
}

export async function deleteAdminUser(userId) {
  const response = await fetch(`${API_BASE_URL}/admin/users/${userId}`, {
    method: 'DELETE',
    headers: buildAdminHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to delete user');
  }
  return data;
}

export async function getAdminMaterials({ search = '', readiness = 'all', moderation = 'all' } = {}) {
  const params = new URLSearchParams();
  if (search.trim()) params.set('search', search.trim());
  if (readiness && readiness !== 'all') params.set('readiness', readiness);
  if (moderation && moderation !== 'all') params.set('moderation', moderation);
  const query = params.toString() ? `?${params.toString()}` : '';

  const response = await fetch(`${API_BASE_URL}/admin/materials${query}`, {
    headers: buildAdminHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to load study materials');
  }
  return data;
}

export async function updateAdminMaterialModeration(materialId, moderationStatus) {
  const response = await fetch(`${API_BASE_URL}/admin/materials/${materialId}/moderation`, {
    method: 'PATCH',
    headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(moderationStatus ? { moderationStatus } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to update moderation status');
  }
  return data;
}

export async function deleteAdminMaterial(materialId) {
  const response = await fetch(`${API_BASE_URL}/admin/materials/${materialId}`, {
    method: 'DELETE',
    headers: buildAdminHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to delete study material');
  }
  return data;
}

export async function getAdminQuizLogs() {
  const response = await fetch(`${API_BASE_URL}/admin/quiz-logs`, {
    headers: buildAdminHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to load quiz logs');
  }
  return data;
}

export async function getAdminQuizAttempts() {
  const response = await fetch(`${API_BASE_URL}/admin/quiz-attempts`, {
    headers: buildAdminHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to load student quiz attempts');
  }
  return data;
}

export async function recordQuizAttempt(attemptData, userId = getStoredUserId()) {
  const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const headers = { 'Content-Type': 'application/json' };
  if (userId) {
    headers['X-User-Id'] = String(userId);
  }
  const response = await fetch(`${API_BASE_URL}/student/quiz-history${query}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(attemptData),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to record quiz attempt');
  }
  return data;
}

export async function getStudentQuizHistory(
  { examProfile = '', topic = '' } = {},
  userId = getStoredUserId()
) {
  if (!userId) {
    return [];
  }
  const params = new URLSearchParams();
  params.set('userId', String(userId));
  if (examProfile && examProfile.trim()) params.set('examProfile', examProfile.trim());
  if (topic && topic.trim()) params.set('topic', topic.trim());

  const response = await fetch(`${API_BASE_URL}/student/quiz-history?${params.toString()}`, {
    headers: { 'X-User-Id': String(userId) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Failed to load quiz history');
  }
  return Array.isArray(data) ? data : [];
}