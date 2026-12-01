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

  if (!response.ok) {
    throw new Error('Login failed');
  }

  return await response.json();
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