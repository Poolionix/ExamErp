import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MaterialPreviewModal from './MaterialPreviewModal';
import {
  clearAutoPlannedSchedulesApi,
  completeStudyScheduleApi,
  createStudySchedule,
  createStudySchedulesBatch,
  createTopic,
  deleteStudyScheduleApi,
  fetchMaterialPreview,
  getMaterials,
  getMaterialViewUrl,
  getStudySchedules,
  getTopics,
  updateStudyScheduleApi,
  updateTopicCompletion,
} from '../services/api';
import { getItemConfidence } from '../utils/confidenceStore';
import {
  filterItemsByCurrentUser,
  getStoredUserId,
  getUserStorageKey,
  readUserJson,
  writeUserJson,
} from '../utils/userStorage';

const STORAGE_KEY = 'examerp_study_blocks_v1';
const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function getStartOfWeek(dateInput) {
  const d = new Date(dateInput);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d;
}

function toIsoDate(dateInput) {
  const d = new Date(dateInput);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatWeekRange(mondayDate) {
  const start = new Date(mondayDate);
  const end = new Date(mondayDate);
  end.setDate(start.getDate() + 6);

  const startMonth = start.toLocaleString('en-US', { month: 'short' });
  const endMonth = end.toLocaleString('en-US', { month: 'short' });
  const startDay = start.getDate();
  const endDay = end.getDate();
  const year = end.getFullYear();

  if (startMonth === endMonth) {
    return `${startMonth} ${startDay} – ${endDay}, ${year}`;
  }
  return `${startMonth} ${startDay} – ${endMonth} ${endDay}, ${year}`;
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return 9 * 60;
  const parts = timeStr.split(':');
  const hh = Number(parts[0]);
  const mm = Number(parts[1]);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return 9 * 60;
  return hh * 60 + mm;
}

function minutesToTimeStr(totalMinutes) {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mm = String(normalized % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function computeEndTimeFromStartAndDuration(startTime, durationMinutes) {
  const startMins = parseTimeToMinutes(startTime);
  const safeDuration = Math.max(5, Number(durationMinutes) || 60);
  return minutesToTimeStr(startMins + safeDuration);
}

function computeDurationFromStartAndEnd(startTime, endTime) {
  const startMins = parseTimeToMinutes(startTime);
  let endMins = parseTimeToMinutes(endTime);
  if (endMins <= startMins) {
    endMins += 1440;
  }
  return Math.max(5, endMins - startMins);
}

function toPdfSafeText(str = '') {
  return String(str)
    .replace(/–/g, '-')
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildCalendarPdfBlob(weekLabel, totalHours, days) {
  const pageW = 792;
  const pageH = 612;
  const marginX = 32;
  const gridTopY = 515;
  const gridBottomY = 42;
  const gridH = gridTopY - gridBottomY;
  const headerH = 24;
  const usableW = pageW - marginX * 2;
  const colW = usableW / 7;

  const ops = [];

  ops.push('BT');
  ops.push('/F2 9 Tf');
  ops.push('0.31 0.27 0.90 rg');
  ops.push(`${marginX} 568 Td`);
  ops.push('(EXAMERP - SMART STUDY PLAN) Tj');
  ops.push('ET');

  ops.push('BT');
  ops.push('/F2 18 Tf');
  ops.push('0.06 0.09 0.16 rg');
  ops.push(`${marginX} 548 Td`);
  ops.push('(Your priority calendar) Tj');
  ops.push('ET');

  ops.push('BT');
  ops.push('/F1 10 Tf');
  ops.push('0.39 0.45 0.55 rg');
  ops.push(`${marginX} 531 Td`);
  ops.push(
    `(${toPdfSafeText(`${totalHours} focused hours planned around your confidence and exam dates.`)}) Tj`
  );
  ops.push('ET');

  ops.push('BT');
  ops.push('/F2 11 Tf');
  ops.push('0.12 0.16 0.23 rg');
  ops.push(`520 548 Td`);
  ops.push(`(${toPdfSafeText(weekLabel)}) Tj`);
  ops.push('ET');

  ops.push('0.80 0.83 0.88 RG');
  ops.push('1 w');
  ops.push(`${marginX} ${gridBottomY} ${usableW} ${gridH} re S`);

  days.forEach((day, idx) => {
    const colX = marginX + idx * colW;
    const headY = gridTopY - headerH;

    ops.push('0.95 0.96 0.98 rg');
    ops.push(`${colX} ${headY} ${colW} ${headerH} re f`);

    ops.push('0.80 0.83 0.88 RG');
    ops.push(`${colX} ${headY} ${colW} ${headerH} re S`);
    ops.push(`${colX} ${gridBottomY} ${colW} ${gridH} re S`);

    const dayText = toPdfSafeText(day.name);
    ops.push('BT');
    ops.push('/F2 8.5 Tf');
    if (day.active) {
      ops.push('0.31 0.27 0.90 rg');
    } else {
      ops.push('0.30 0.36 0.46 rg');
    }
    ops.push(`${colX + 8} ${headY + 8} Td`);
    ops.push(`(${dayText}) Tj`);
    ops.push('ET');

    let cursorY = headY - 12;
    if (!day.events || day.events.length === 0) {
      ops.push('BT');
      ops.push('/F1 8 Tf');
      ops.push('0.65 0.70 0.77 rg');
      ops.push(`${colX + 8} ${headY - 28} Td`);
      ops.push('(No tasks) Tj');
      ops.push('ET');
    } else {
      day.events.forEach((ev) => {
        const cardH = 44;
        if (cursorY - cardH < gridBottomY + 4) return;
        const cardY = cursorY - cardH;

        ops.push('0.96 0.97 1.00 rg');
        ops.push(`${colX + 4} ${cardY} ${colW - 8} ${cardH} re f`);

        ops.push('0.31 0.27 0.90 RG');
        ops.push(`${colX + 4} ${cardY} ${colW - 8} ${cardH} re S`);

        ops.push('BT');
        ops.push('/F1 6.8 Tf');
        ops.push('0.39 0.45 0.55 rg');
        ops.push(`${colX + 8} ${cardY + 33} Td`);
        ops.push(`(${toPdfSafeText(ev.timeLabel)}) Tj`);
        ops.push('ET');

        const titleTrimmed = String(ev.title || '').slice(0, 18);
        ops.push('BT');
        ops.push('/F2 8.2 Tf');
        ops.push('0.06 0.09 0.16 rg');
        ops.push(`${colX + 8} ${cardY + 21} Td`);
        ops.push(`(${toPdfSafeText(titleTrimmed)}) Tj`);
        ops.push('ET');

        const metaTrimmed = `${ev.code || 'STUDY'} | ${ev.activityLabel || 'REVIEW'}`.slice(0, 22);
        ops.push('BT');
        ops.push('/F1 7 Tf');
        ops.push('0.31 0.27 0.90 rg');
        ops.push(`${colX + 8} ${cardY + 8} Td`);
        ops.push(`(${toPdfSafeText(metaTrimmed)}) Tj`);
        ops.push('ET');

        cursorY = cardY - 6;
      });
    }
  });

  const streamContent = ops.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];

  objects.forEach((obj) => {
    offsets.push(pdf.length);
    pdf += obj;
  });

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

function downloadPdfFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readSavedBlocks() {
  const saved = readUserJson(STORAGE_KEY, []);
  return Array.isArray(saved) ? saved : [];
}

function resolveCardStyle(priorityType, activityType) {
  if (activityType === 'exam') {
    return 'exam-card';
  }
  if (priorityType === 'high-priority-card') {
    return 'high-priority-card';
  }
  return 'study-block-card';
}

function isAutoPlannedBlock(ev) {
  return Boolean(ev?.autoPlanned) || String(ev?.clientId || ev?.id || '').startsWith('auto-');
}

function normalizeBackendSchedule(row) {
  let parsedSources = [];
  if (Array.isArray(row?.sources)) {
    parsedSources = row.sources;
  } else if (typeof row?.sourcesJson === 'string' && row.sourcesJson.trim()) {
    try {
      const parsed = JSON.parse(row.sourcesJson);
      if (Array.isArray(parsed)) parsedSources = parsed;
    } catch {
      parsedSources = [];
    }
  }

  return {
    ...row,
    id: row.scheduleId ?? row.id,
    scheduleId: row.scheduleId ?? null,
    autoPlanned: isAutoPlannedBlock(row),
    sources: parsedSources,
  };
}

export default function StudyCalendar({ isDarkMode, onAddStudyBlock }) {
  const [now, setNow] = useState(() => new Date());
  const [weekStartDate, setWeekStartDate] = useState(() => getStartOfWeek(new Date()));
  const [topics, setTopics] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [customBlocks, setCustomBlocks] = useState(() => readSavedBlocks());

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBlockId, setEditingBlockId] = useState(null);
  const [selectedSources, setSelectedSources] = useState([]);
  const [autoSyncTitle, setAutoSyncTitle] = useState(true);
  const [blockTitle, setBlockTitle] = useState('');
  const [blockCode, setBlockCode] = useState('STUDY');
  const [blockDate, setBlockDate] = useState(() => toIsoDate(new Date()));
  const [blockTime, setBlockTime] = useState('09:00');
  const [blockEndTime, setBlockEndTime] = useState('10:00');
  const [blockDuration, setBlockDuration] = useState(60);
  const [blockActivity, setBlockActivity] = useState('review');
  const [blockType, setBlockType] = useState('study-block-card');
  const [planNotice, setPlanNotice] = useState('');
  const [isAutoPlanning, setIsAutoPlanning] = useState(false);
  const [sessionPromptTopic, setSessionPromptTopic] = useState(null);
  const [markingSessionTopic, setMarkingSessionTopic] = useState(false);
  const [calendarPreview, setCalendarPreview] = useState(null);
  const [calendarPreviewState, setCalendarPreviewState] = useState({
    loading: false,
    error: '',
    blobUrl: '',
    contentType: '',
    textContent: '',
  });
  const calendarPreviewUrlRef = useRef('');

  const revokeCalendarPreview = useCallback(() => {
    if (calendarPreviewUrlRef.current) {
      URL.revokeObjectURL(calendarPreviewUrlRef.current);
      calendarPreviewUrlRef.current = '';
    }
  }, []);

  useEffect(() => {
    return () => {
      revokeCalendarPreview();
    };
  }, [revokeCalendarPreview]);

  const syncRemoteData = useCallback(async () => {
    try {
      const [topicsRes, materialsRes, schedulesRes] = await Promise.all([
        getTopics().catch(() => []),
        getMaterials().catch(() => []),
        getStudySchedules().catch(() => null),
      ]);
      setTopics(filterItemsByCurrentUser(topicsRes));
      setMaterials(filterItemsByCurrentUser(materialsRes));
      if (Array.isArray(schedulesRes)) {
        setCustomBlocks(schedulesRes.map(normalizeBackendSchedule));
      }
    } catch {
      setTopics([]);
      setMaterials([]);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      getTopics().catch(() => []),
      getMaterials().catch(() => []),
      getStudySchedules().catch(() => null),
    ]).then(([topicsRes, materialsRes, schedulesRes]) => {
      if (cancelled) return;
      setTopics(filterItemsByCurrentUser(topicsRes));
      setMaterials(filterItemsByCurrentUser(materialsRes));
      if (Array.isArray(schedulesRes)) {
        setCustomBlocks(schedulesRes.map(normalizeBackendSchedule));
      }
    });

    const handleFocus = () => {
      setNow(new Date());
      syncRemoteData();
    };

    const handleStorage = (event) => {
      if (event.key === getUserStorageKey(STORAGE_KEY)) {
        setCustomBlocks(readSavedBlocks());
      }
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('storage', handleStorage);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('storage', handleStorage);
    };
  }, [syncRemoteData]);

  useEffect(() => {
    try {
      writeUserJson(STORAGE_KEY, customBlocks);
      window.dispatchEvent(
        new CustomEvent('examerp:study-blocks-updated', { detail: customBlocks })
      );
    } catch (err) {
      void err;
    }
  }, [customBlocks]);

  const sourceOptions = useMemo(() => {
    const topicItems = topics.map((t, i) => {
      const idVal = t.topicId ?? t.id ?? i;
      const cleanName = t.title || t.topicName || t.name || `Topic ${i + 1}`;
      return {
        key: `topic:${idVal}`,
        kind: 'topic',
        name: cleanName,
        badge: 'TOPIC',
        code: t.courseCode || t.subjectCode || t.code || 'TOPIC',
      };
    });

    const materialItems = materials.map((m, i) => {
      const idVal = m.materialId ?? m.id ?? i;
      const rawLabel = m.fileName || m.title || `Material ${i + 1}`;
      const cleanName = rawLabel.replace(/\.[^/.]+$/, '');
      return {
        key: `material:${idVal}`,
        kind: 'material',
        name: cleanName,
        badge: 'MATERIAL',
        code: m.courseCode || 'MATERIAL',
      };
    });

    return [...topicItems, ...materialItems];
  }, [topics, materials]);

  const todayIso = useMemo(() => toIsoDate(now), [now]);

  const weekDays = useMemo(() => {
    return DAY_LABELS.map((label, idx) => {
      const dateObj = new Date(weekStartDate);
      dateObj.setDate(weekStartDate.getDate() + idx);
      const isoDate = toIsoDate(dateObj);
      const dayNumber = dateObj.getDate();

      const dayEvents = customBlocks
        .filter((ev) => ev.date === isoDate)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
        .map((ev) => {
          const start = ev.startTime || '09:00';
          const dur = Number(ev.durationMinutes) || 60;
          const end = ev.endTime || computeEndTimeFromStartAndDuration(start, dur);
          const activityLabel = (ev.activityType || 'review').toUpperCase();
          return {
            ...ev,
            activityLabel,
            cardClass: resolveCardStyle(ev.type, ev.activityType),
            timeLabel: `${start} · ${dur} MIN`,
            rangeLabel: `${start} – ${end}`,
          };
        });

      return {
        name: `${label} ${dayNumber}`,
        isoDate,
        active: isoDate === todayIso,
        events: dayEvents,
      };
    });
  }, [weekStartDate, customBlocks, todayIso]);

  const totalPlannedHours = useMemo(() => {
    const totalMinutes = weekDays.reduce((sum, day) => {
      const dayMins = day.events.reduce(
        (dSum, ev) => dSum + (Number(ev.durationMinutes) || 0),
        0
      );
      return sum + dayMins;
    }, 0);
    const hours = totalMinutes / 60;
    return Number.isInteger(hours) ? hours : hours.toFixed(1);
  }, [weekDays]);

  const handleExportPdf = () => {
    const pdfBlob = buildCalendarPdfBlob(
      formatWeekRange(weekStartDate),
      totalPlannedHours,
      weekDays
    );
    const fileName = `examerp-calendar-${toIsoDate(weekStartDate)}.pdf`;
    downloadPdfFile(pdfBlob, fileName);
  };

  const handlePrevWeek = () => {
    setPlanNotice('');
    setWeekStartDate((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() - 7);
      return next;
    });
  };

  const handleNextWeek = () => {
    setPlanNotice('');
    setWeekStartDate((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() + 7);
      return next;
    });
  };

  const handleJumpToToday = () => {
    const currentNow = new Date();
    setPlanNotice('');
    setNow(currentNow);
    setWeekStartDate(getStartOfWeek(currentNow));
    syncRemoteData();
  };

  const openAddModal = () => {
    syncRemoteData();
    const currentNow = new Date();
    const defaultDate = weekDays.some((d) => d.isoDate === toIsoDate(currentNow))
      ? toIsoDate(currentNow)
      : weekDays[0]?.isoDate || toIsoDate(currentNow);
    const hh = String(currentNow.getHours()).padStart(2, '0');
    const mm = String(currentNow.getMinutes()).padStart(2, '0');
    const initialStart = `${hh}:${mm}`;
    const initialDuration = 60;
    const initialEnd = computeEndTimeFromStartAndDuration(initialStart, initialDuration);

    setEditingBlockId(null);
    setSelectedSources([]);
    setAutoSyncTitle(true);
    setBlockTitle('');
    setBlockCode('STUDY');
    setBlockDate(defaultDate);
    setBlockTime(initialStart);
    setBlockDuration(initialDuration);
    setBlockEndTime(initialEnd);
    setBlockActivity('review');
    setBlockType('study-block-card');
    setSessionPromptTopic(null);
    setIsModalOpen(true);
  };

  const openEditModal = (ev) => {
    syncRemoteData();
    const start = ev.startTime || '09:00';
    const dur = Number(ev.durationMinutes) || 60;
    const end = ev.endTime || computeEndTimeFromStartAndDuration(start, dur);
    const existingSources = Array.isArray(ev.sources) ? ev.sources : [];

    setEditingBlockId(ev.id);
    setSelectedSources(
      existingSources.map((s) => ({
        key: s.key,
        kind: s.kind || 'topic',
        name: s.name,
        badge: (s.kind || 'topic').toUpperCase(),
        code: ev.code || 'STUDY',
      }))
    );
    setAutoSyncTitle(false);
    setBlockTitle(ev.title || '');
    setBlockCode(ev.code || 'STUDY');
    setBlockDate(ev.date || toIsoDate(new Date()));
    setBlockTime(start);
    setBlockDuration(dur);
    setBlockEndTime(end);
    setBlockActivity(ev.activityType || 'review');
    setBlockType(ev.type || 'study-block-card');
    setSessionPromptTopic(null);
    setIsModalOpen(true);
  };

  const resolveModalLinkedTopics = () => {
    const matchedList = [];
    const seen = new Set();
    const pushUnique = (topicObj, fallbackName) => {
      const tid = topicObj?.topicId ?? topicObj?.id ?? null;
      const name = String(topicObj?.topicName || fallbackName || '').trim();
      if (!name) return;
      const key = tid != null ? `id:${tid}` : `name:${name.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      matchedList.push({
        topicId: tid,
        topicName: name,
        completed: Boolean(topicObj?.completed),
      });
    };

    for (const s of selectedSources) {
      if (s.kind === 'topic') {
        const idNum = Number(String(s.key).replace('topic:', ''));
        const matched = topics.find((t) => Number(t.topicId ?? t.id) === idNum);
        pushUnique(matched, s.name);
      }
      if (s.kind === 'material') {
        const matId = Number(String(s.key).replace('material:', ''));
        const mat = materials.find((m) => Number(m.materialId ?? m.id) === matId);
        const matched = mat?.topicId != null
          ? topics.find((t) => Number(t.topicId ?? t.id) === Number(mat.topicId))
          : null;
        pushUnique(matched, mat?.fileName ? mat.fileName.replace(/\.[^/.]+$/, '') : s.name);
      }
    }

    if (matchedList.length === 0) {
      const cleanBlockTitle = String(blockTitle || '').trim().toLowerCase();
      const matched = topics.find((t) => String(t.topicName || '').trim().toLowerCase() === cleanBlockTitle) || null;
      pushUnique(matched, blockTitle || 'this topic');
    }
    return matchedList;
  };

  const resolveModalLinkedMaterial = () => {
    const existing = editingBlockId ? customBlocks.find((b) => b.id === editingBlockId) : null;
    if (existing?.materialId) {
      return {
        materialId: existing.materialId,
        fileName: existing.fileName || existing.title,
        fileType: existing.fileType || '',
        fileUrl: existing.fileUrl || getMaterialViewUrl(existing.materialId),
      };
    }
    for (const s of selectedSources) {
      if (s.kind === 'material') {
        const matId = Number(String(s.key).replace('material:', ''));
        const mat = materials.find((m) => Number(m.materialId ?? m.id) === matId);
        if (mat) {
          return {
            materialId: mat.materialId ?? mat.id,
            fileName: mat.fileName || mat.title,
            fileType: mat.fileType || '',
            fileUrl: getMaterialViewUrl(mat.materialId ?? mat.id),
          };
        }
      }
      if (s.kind === 'topic') {
        const tid = Number(String(s.key).replace('topic:', ''));
        const mat = materials.find((m) => Number(m.topicId) === tid);
        if (mat) {
          return {
            materialId: mat.materialId ?? mat.id,
            fileName: mat.fileName || mat.title,
            fileType: mat.fileType || '',
            fileUrl: getMaterialViewUrl(mat.materialId ?? mat.id),
          };
        }
      }
    }
    const cleanTitle = String(blockTitle || '').trim().toLowerCase();
    const matchedMat = materials.find((m) => {
      const fname = String(m.fileName || '').replace(/\.[^/.]+$/, '').trim().toLowerCase();
      return fname && fname === cleanTitle;
    });
    if (matchedMat) {
      return {
        materialId: matchedMat.materialId ?? matchedMat.id,
        fileName: matchedMat.fileName || matchedMat.title,
        fileType: matchedMat.fileType || '',
        fileUrl: getMaterialViewUrl(matchedMat.materialId ?? matchedMat.id),
      };
    }
    return null;
  };

  const handleOpenCalendarMaterial = async () => {
    const linkedMat = resolveModalLinkedMaterial();
    if (!linkedMat?.materialId) {
      setPlanNotice('No material file is linked to this study session.');
      return;
    }
    revokeCalendarPreview();
    setCalendarPreview(linkedMat);
    setCalendarPreviewState({ loading: true, error: '', blobUrl: '', contentType: '', textContent: '' });
    try {
      const { blob, blobUrl, contentType } = await fetchMaterialPreview(linkedMat.materialId);
      calendarPreviewUrlRef.current = blobUrl;
      let textContent = '';
      if (String(contentType || '').toLowerCase().startsWith('text/')) {
        textContent = await blob.text().catch(() => '');
      }
      setCalendarPreviewState({ loading: false, error: '', blobUrl, contentType, textContent });
    } catch (err) {
      setCalendarPreviewState({
        loading: false,
        error: err?.message || 'Unable to load material preview.',
        blobUrl: '',
        contentType: '',
        textContent: '',
      });
    }
  };

  const handleCloseCalendarPreview = () => {
    revokeCalendarPreview();
    setCalendarPreview(null);
    setCalendarPreviewState({ loading: false, error: '', blobUrl: '', contentType: '', textContent: '' });
  };

  const handleOpenSessionCompletePrompt = async () => {
    const existing = customBlocks.find((item) => item.id === editingBlockId);
    const dbId = existing?.scheduleId ?? (typeof editingBlockId === 'number' ? editingBlockId : null);
    if (dbId != null && !existing?.completed) {
      try {
        const updated = await completeStudyScheduleApi(dbId);
        const normalized = normalizeBackendSchedule(updated);
        setCustomBlocks((prev) =>
          prev.map((item) => (item.id === editingBlockId ? normalized : item))
        );
      } catch (err) {
        setPlanNotice(err?.message || 'Failed to mark session complete.');
      }
    }

    const linkedTopics = resolveModalLinkedTopics();
    const pendingTopics = linkedTopics.filter((t) => !t.completed);
    if (pendingTopics.length === 0) {
      const namesLabel = linkedTopics.map((t) => t.topicName).join(', ') || blockTitle || 'this topic';
      setPlanNotice(`Session completed! "${namesLabel}" is already marked as Completed.`);
      syncRemoteData();
      window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));
      setIsModalOpen(false);
      setEditingBlockId(null);
      return;
    }
    setSessionPromptTopic({
      topics: pendingTopics,
      topicName: pendingTopics.map((t) => t.topicName).join(', '),
    });
  };

  const handleToggleBlockCompleted = async (ev) => {
    if (!ev) return;
    const nextCompleted = !ev.completed;
    const dbId = ev.scheduleId ?? (typeof ev.id === 'number' ? ev.id : null);

    setCustomBlocks((prev) =>
      prev.map((item) =>
        item.id === ev.id
          ? {
              ...item,
              completed: nextCompleted,
              completedAt: nextCompleted ? new Date().toISOString() : null,
            }
          : item
      )
    );

    if (dbId != null) {
      try {
        const updated = await completeStudyScheduleApi(dbId, nextCompleted);
        const normalized = normalizeBackendSchedule(updated);
        setCustomBlocks((prev) => {
          const next = prev.map((item) => (item.id === ev.id ? normalized : item));
          writeUserJson(STORAGE_KEY, next);
          return next;
        });
      } catch (err) {
        setPlanNotice(err?.message || 'Failed to update study session completion.');
      }
    }

    syncRemoteData();
    window.dispatchEvent(new CustomEvent('examerp:study-blocks-updated'));
    window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));
  };

  const handleMarkSessionTopicCompleted = async () => {
    if (!sessionPromptTopic || markingSessionTopic) return;
    setMarkingSessionTopic(true);
    try {
      const targetTopics = Array.isArray(sessionPromptTopic.topics) && sessionPromptTopic.topics.length > 0
        ? sessionPromptTopic.topics
        : [{ topicId: sessionPromptTopic.topicId, topicName: sessionPromptTopic.topicName }];

      for (const item of targetTopics) {
        let tid = item.topicId;
        if (!tid) {
          const created = await createTopic({
            topicName: item.topicName,
            description: blockCode ? `${blockCode} study topic` : 'Study topic',
            completed: false,
          });
          tid = created?.topicId ?? created?.id ?? null;
        }
        if (tid) {
          await updateTopicCompletion(tid, true);
        }
      }

      setPlanNotice(`Marked "${sessionPromptTopic.topicName}" as Completed.`);
      syncRemoteData();
      window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));
      setSessionPromptTopic(null);
      setIsModalOpen(false);
      setEditingBlockId(null);
    } catch (err) {
      setPlanNotice(err.message || 'Failed to mark topic as completed.');
    } finally {
      setMarkingSessionTopic(false);
    }
  };

  const handleStartTimeChange = (newStart) => {
    setBlockTime(newStart);
    const computedEnd = computeEndTimeFromStartAndDuration(newStart, blockDuration);
    setBlockEndTime(computedEnd);
  };

  const handleEndTimeChange = (newEnd) => {
    setBlockEndTime(newEnd);
    const computedMins = computeDurationFromStartAndEnd(blockTime, newEnd);
    setBlockDuration(computedMins);
  };

  const handleDurationChange = (newDurationVal) => {
    setBlockDuration(newDurationVal);
    const parsedMins = Number(newDurationVal);
    if (!Number.isNaN(parsedMins) && parsedMins > 0) {
      setBlockEndTime(computeEndTimeFromStartAndDuration(blockTime, parsedMins));
    }
  };

  const handleActivityChange = (nextActivity) => {
    setBlockActivity(nextActivity);
    const currentCode = (blockCode || '').trim().toUpperCase();
    if (
      currentCode === 'STUDY' ||
      currentCode === 'REVIEW' ||
      currentCode === 'QUIZ' ||
      currentCode === 'EXAM' ||
      currentCode === 'PRACTICE'
    ) {
      if (nextActivity === 'exam') setBlockCode('EXAM');
      else if (nextActivity === 'quiz') setBlockCode('QUIZ');
      else if (nextActivity === 'practice') setBlockCode('PRACTICE');
      else setBlockCode('REVIEW');
    }
  };

  const handleToggleSource = (item) => {
    setSelectedSources((prev) => {
      const exists = prev.some((s) => s.key === item.key);
      const nextList = exists
        ? prev.filter((s) => s.key !== item.key)
        : [...prev, item];

      if (autoSyncTitle) {
        setBlockTitle(nextList.map((s) => s.name).join(', '));
      }
      if (nextList.length > 0 && (blockCode === 'STUDY' || blockCode === 'TOPIC' || blockCode === 'MATERIAL')) {
        setBlockCode(nextList[0].code || 'STUDY');
      }

      return nextList;
    });
  };

  const handleSaveStudyBlock = async (e) => {
    e.preventDefault();
    const trimmedTitle = blockTitle.trim();
    if (!trimmedTitle) return;

    const computedDuration = computeDurationFromStartAndEnd(blockTime, blockEndTime);
    const finalDuration = Number(blockDuration) > 0 ? Number(blockDuration) : computedDuration;

    const sources = selectedSources.map((s) => ({ key: s.key, name: s.name, kind: s.kind }));
    const payloadFields = {
      date: blockDate,
      startTime: blockTime,
      endTime: blockEndTime,
      durationMinutes: finalDuration,
      title: trimmedTitle,
      code: (blockCode || blockActivity.toUpperCase()).trim().toUpperCase(),
      activityType: blockActivity,
      type: blockType,
      sources,
    };

    if (editingBlockId) {
      const existing = customBlocks.find((item) => item.id === editingBlockId);
      const dbId = existing?.scheduleId ?? (typeof editingBlockId === 'number' ? editingBlockId : null);

      try {
        if (dbId != null) {
          const updated = await updateStudyScheduleApi(dbId, {
            ...payloadFields,
            autoPlanned: Boolean(existing?.autoPlanned),
            clientId: existing?.clientId || String(editingBlockId),
            sourcesJson: JSON.stringify(sources),
          });
          const normalized = normalizeBackendSchedule(updated);
          setCustomBlocks((prev) =>
            prev.map((item) => (item.id === editingBlockId ? normalized : item))
          );
        } else {
          setCustomBlocks((prev) =>
            prev.map((item) =>
              item.id === editingBlockId ? { ...item, ...payloadFields } : item
            )
          );
        }
        setIsModalOpen(false);
        setEditingBlockId(null);
      } catch (err) {
        setPlanNotice(err.message || 'Failed to update study block in database.');
      }
      return;
    }

    const clientId = `custom-${Date.now()}`;
    try {
      const saved = await createStudySchedule({
        ...payloadFields,
        clientId,
        autoPlanned: false,
        sourcesJson: JSON.stringify(sources),
      });
      const newBlock = normalizeBackendSchedule(saved);
      setCustomBlocks((prev) => [...prev, newBlock]);
      setIsModalOpen(false);
      setPlanNotice('');

      if (typeof onAddStudyBlock === 'function') {
        await onAddStudyBlock(newBlock);
      }
    } catch (err) {
      setPlanNotice(err.message || 'Failed to save study block to database.');
    }
  };

  const handleDeleteCustomBlock = async (id) => {
    const target = customBlocks.find((item) => item.id === id);
    const dbId = target?.scheduleId ?? (typeof id === 'number' ? id : null);
    try {
      if (dbId != null) {
        await deleteStudyScheduleApi(dbId);
      }
      setCustomBlocks((prev) => prev.filter((item) => item.id !== id));
      setPlanNotice('');
      syncRemoteData();
      window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));
    } catch (err) {
      setPlanNotice(err.message || 'Failed to delete study block from database.');
    }
  };

  const handleAutoPlanWeek = async () => {
    if (isAutoPlanning) return;
    const prioMap = readUserJson('examerp_topic_priorities_v1', {});
    const catMap = readUserJson('examerp_topic_categories_v1', {});
    const rawProfiles = readUserJson('examerp_exam_profiles_v1', []);
    const examProfiles = Array.isArray(rawProfiles)
      ? rawProfiles.filter((p) => p && p.isActive && p.examDate)
      : [];

    const activeExamByCode = new Map();
    examProfiles.forEach((p) => {
      const codeKey = String(p.courseCode || '').trim().toUpperCase();
      if (!codeKey) return;
      const existing = activeExamByCode.get(codeKey);
      const currentKey = `${p.examDate} ${p.startTime || '09:00'}`;
      const existingKey = existing ? `${existing.examDate} ${existing.startTime || '09:00'}` : '';
      if (!existing || currentKey < existingKey) {
        activeExamByCode.set(codeKey, p);
      }
    });

    const completedTopicIds = new Set();
    const completedTopicTitles = new Set();
    topics.forEach((t) => {
      if (t?.completed) {
        if (t.topicId != null) completedTopicIds.add(Number(t.topicId));
        const cleanT = String(t.topicName || '').trim().toLowerCase();
        if (cleanT) completedTopicTitles.add(cleanT);
      }
    });

    const weekIsoSet = new Set(weekDays.map((d) => d.isoDate));
    const scheduledWeekTitles = new Set();
    customBlocks.forEach((b) => {
      if (weekIsoSet.has(b?.date)) {
        const cleanB = String(b?.title || '').trim().toLowerCase();
        if (cleanB) scheduledWeekTitles.add(cleanB);
      }
    });

    const rawPool = materials.length > 0
      ? materials.map((m, idx) => {
        const id = m.materialId ?? m.id ?? idx;
        const conf = getItemConfidence('material', id, null) ?? 0;
        const savedPrio = prioMap?.[id] ?? prioMap?.[String(id)];
        const priority =
          savedPrio === 'High' || savedPrio === 'Medium' || savedPrio === 'Low'
            ? savedPrio
            : conf < 50
              ? 'High'
              : conf < 85
                ? 'Medium'
                : 'Low';
        const savedCat = catMap?.[id] ?? catMap?.[String(id)];
        const code = String(
          savedCat ||
          (m.courseCode && String(m.courseCode).toUpperCase() !== 'FILE'
            ? m.courseCode
            : 'STUDY')
        )
          .trim()
          .toUpperCase();
        const matchedExam = activeExamByCode.get(code) || null;
        return {
          key: `material:${id}`,
          kind: 'material',
          topicId: m.topicId ?? null,
          title: (m.fileName || m.title || `Topic ${idx + 1}`).replace(/\.[^/.]+$/, ''),
          code,
          priority,
          confidence: conf,
          examDate: matchedExam?.examDate || null,
          examStartTime: matchedExam?.startTime || '09:00',
        };
      })
      : topics.map((t, idx) => {
        const code = String(t.courseCode || 'TOPIC').trim().toUpperCase();
        const matchedExam = activeExamByCode.get(code) || null;
        return {
          key: `topic:${t.topicId ?? t.id ?? idx}`,
          kind: 'topic',
          topicId: t.topicId ?? t.id ?? null,
          title: t.topicName || t.title || t.name || `Topic ${idx + 1}`,
          code,
          priority: 'High',
          confidence: 0,
          examDate: matchedExam?.examDate || null,
          examStartTime: matchedExam?.startTime || '09:00',
        };
      });

    const seenPoolTitles = new Set();
    const pool = rawPool.filter((item) => {
      const cleanTitle = String(item.title || '').trim().toLowerCase();
      if (!cleanTitle || seenPoolTitles.has(cleanTitle)) return false;
      if (item.topicId != null && completedTopicIds.has(Number(item.topicId))) return false;
      if (completedTopicTitles.has(cleanTitle)) return false;
      if (scheduledWeekTitles.has(cleanTitle)) return false;
      seenPoolTitles.add(cleanTitle);
      return true;
    });

    if (pool.length === 0) {
      setPlanNotice('All incomplete topics are already scheduled for this week or no topics are available.');
      return;
    }

    const rank = { High: 0, Medium: 1, Low: 2 };
    const sorted = [...pool].sort((a, b) => {
      const aHasUpcomingExam = Boolean(a.examDate && a.examDate >= todayIso);
      const bHasUpcomingExam = Boolean(b.examDate && b.examDate >= todayIso);
      if (aHasUpcomingExam !== bHasUpcomingExam) {
        return aHasUpcomingExam ? -1 : 1;
      }
      if (aHasUpcomingExam && bHasUpcomingExam && a.examDate !== b.examDate) {
        return a.examDate.localeCompare(b.examDate);
      }
      const pDiff = (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1);
      if (pDiff !== 0) return pDiff;
      return a.confidence - b.confidence;
    });

    const currentNow = new Date();
    const currentNowIso = toIsoDate(currentNow);
    const currentNowMinutes = currentNow.getHours() * 60 + currentNow.getMinutes();

    const candidateDays = weekDays.filter((d) => d.isoDate >= currentNowIso);
    const targetDays = candidateDays.length > 0 ? candidateDays : weekDays;
    const allSlotTimes = ['09:00', '14:00', '16:30', '18:30', '20:00'];

    const nextBlocks = [...customBlocks];
    const generatedPayloads = [];
    let addedCount = 0;
    let dayCursor = 0;

    const hasTimeConflict = (dayIso, slotStart, slotDuration) => {
      const slotStartMins = parseTimeToMinutes(slotStart);
      const slotEndMins = slotStartMins + slotDuration;

      const dayBlocks = nextBlocks.filter((b) => b.date === dayIso);
      const blockOverlap = dayBlocks.some((b) => {
        const bStart = parseTimeToMinutes(b.startTime || '09:00');
        const bDur = Number(b.durationMinutes) || 60;
        const bEnd = b.endTime ? parseTimeToMinutes(b.endTime) : bStart + bDur;
        return slotStartMins < bEnd && slotEndMins > bStart;
      });
      if (blockOverlap) return true;

      const examOverlap = examProfiles.some((ex) => {
        if (ex.examDate !== dayIso) return false;
        const eStart = parseTimeToMinutes(ex.startTime || '09:00');
        const eEnd = ex.endTime ? parseTimeToMinutes(ex.endTime) : eStart + 60;
        return slotStartMins < eEnd && slotEndMins > eStart;
      });
      return examOverlap;
    };

    sorted.slice(0, 6).forEach((item) => {
      const orderedDays = item.examDate && item.examDate >= currentNowIso
        ? targetDays.filter((d) => d.isoDate <= item.examDate)
        : targetDays.map((_, idx) => targetDays[(dayCursor + idx) % targetDays.length]);

      for (let i = 0; i < orderedDays.length; i += 1) {
        const day = orderedDays[i];
        const dayBlocks = nextBlocks.filter((b) => b.date === day.isoDate);
        const alreadyScheduled = dayBlocks.some(
          (b) => String(b.title || '').toLowerCase() === item.title.toLowerCase()
        );
        if (alreadyScheduled || dayBlocks.length >= 2) continue;

        const validSlots = allSlotTimes.filter((slot) => {
          const slotMins = parseTimeToMinutes(slot);
          if (day.isoDate === currentNowIso && slotMins <= currentNowMinutes + 10) {
            return false;
          }
          if (item.examDate === day.isoDate && slotMins + 60 > parseTimeToMinutes(item.examStartTime)) {
            return false;
          }
          return !hasTimeConflict(day.isoDate, slot, 60);
        });

        const chosenStart = validSlots[0];
        if (!chosenStart) continue;

        const chosenEnd = computeEndTimeFromStartAndDuration(chosenStart, 60);
        const sources = [{ key: item.key, name: item.title, kind: item.kind }];
        const newItem = {
          clientId: `auto-${Date.now()}-${addedCount}`,
          date: day.isoDate,
          startTime: chosenStart,
          endTime: chosenEnd,
          durationMinutes: 60,
          title: item.title,
          code: item.code,
          activityType: item.confidence < 50 ? 'quiz' : 'review',
          type: item.priority === 'High' ? 'high-priority-card' : 'study-block-card',
          autoPlanned: true,
          sourcesJson: JSON.stringify(sources),
          sources,
        };

        nextBlocks.push(newItem);
        generatedPayloads.push(newItem);
        scheduledWeekTitles.add(String(item.title || '').trim().toLowerCase());
        addedCount += 1;
        if (!item.examDate) {
          dayCursor = (dayCursor + 1) % targetDays.length;
        }
        break;
      }
    });

    if (addedCount === 0) {
      setPlanNotice('This week already has study blocks or no remaining valid time slots for your priority topics.');
      return;
    }

    setIsAutoPlanning(true);
    try {
      const savedList = await createStudySchedulesBatch(generatedPayloads);
      const normalizedSaved = savedList.map(normalizeBackendSchedule);
      setCustomBlocks((prev) => [...prev, ...normalizedSaved]);
      await syncRemoteData();
      window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));
      setPlanNotice(`Scheduled ${addedCount} priority study ${addedCount === 1 ? 'block' : 'blocks'} for ${formatWeekRange(weekStartDate)}.`);
    } catch (err) {
      setPlanNotice(err.message || 'Failed to save auto-planned blocks to database.');
    } finally {
      setIsAutoPlanning(false);
    }
  };

  const completedTopicLookup = useMemo(() => {
    const ids = new Set();
    const titles = new Set();
    topics.forEach((t) => {
      if (t?.completed) {
        if (t.topicId != null) ids.add(Number(t.topicId));
        const clean = String(t.topicName || '').trim().toLowerCase();
        if (clean) titles.add(clean);
      }
    });
    return { ids, titles };
  }, [topics]);

  const isClearableAutoBlock = useCallback(
    (ev) => {
      if (!isAutoPlannedBlock(ev)) return false;
      if (ev?.completed) return false;
      if (ev?.topicId != null && completedTopicLookup.ids.has(Number(ev.topicId))) {
        return false;
      }
      const cleanTitle = String(ev?.title || '').trim().toLowerCase();
      if (cleanTitle && completedTopicLookup.titles.has(cleanTitle)) {
        return false;
      }
      return true;
    },
    [completedTopicLookup]
  );

  const autoCountInWeek = useMemo(() => {
    const weekIsoSet = new Set(weekDays.map((d) => d.isoDate));
    return customBlocks.filter(
      (ev) => weekIsoSet.has(ev?.date) && isClearableAutoBlock(ev)
    ).length;
  }, [weekDays, customBlocks, isClearableAutoBlock]);

  const handleClearAutoPlanWeek = async () => {
    if (isAutoPlanning) return;
    const weekIsoSet = new Set(weekDays.map((d) => d.isoDate));
    const toRemove = customBlocks.filter(
      (ev) => weekIsoSet.has(ev?.date) && isClearableAutoBlock(ev)
    );
    if (toRemove.length === 0) return;

    const weekStartIso = weekDays[0]?.isoDate;
    const weekEndIso = weekDays[weekDays.length - 1]?.isoDate;
    const userId = getStoredUserId();

    setIsAutoPlanning(true);
    try {
      await clearAutoPlannedSchedulesApi(userId, weekStartIso, weekEndIso);

      setCustomBlocks((prev) =>
        prev.filter((ev) => !(weekIsoSet.has(ev?.date) && isClearableAutoBlock(ev)))
      );
      await syncRemoteData();
      window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));
      setPlanNotice(
        `Cleared ${toRemove.length} auto-planned study ${toRemove.length === 1 ? 'block' : 'blocks'} for ${formatWeekRange(weekStartDate)}.`
      );
    } catch (err) {
      setPlanNotice(err.message || 'Failed to clear auto-planned blocks from database.');
    } finally {
      setIsAutoPlanning(false);
    }
  };

  const darkActive = Boolean(isDarkMode);
  const todayBadgeText = now.toLocaleString('en-US', { month: 'short', day: 'numeric' });
  const liveTimeText = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className={`calendar-view-wrapper ${darkActive ? 'dark-mode-on' : ''}`}>
      <style>{`
        .calendar-view-wrapper {
          width: 100%;
          max-width: 100%;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
        }

        .calendar-container {
          width: 100% !important;
          max-width: 100% !important;
          margin: 0 !important;
          padding: 0;
          box-sizing: border-box;
        }

        .calendar-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 1.5rem;
          width: 100%;
          gap: 16px;
          flex-wrap: wrap;
        }

        .calendar-kicker {
          font-size: 0.72rem;
          font-weight: 700;
          color: #6366f1;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          display: block;
          margin-bottom: 0.25rem;
        }

        .calendar-title {
          font-size: 2rem;
          font-weight: 800;
          margin: 0.15rem 0 0.35rem 0;
          letter-spacing: -0.02em;
          color: #0f172a;
        }

        .app-container.dark .calendar-title,
        .calendar-view-wrapper.dark-mode-on .calendar-title {
          color: #ffffff !important;
        }

        .calendar-subtitle {
          font-size: 0.92rem;
          margin: 0;
          font-weight: 400;
          color: #64748b;
        }

        .app-container.dark .calendar-subtitle,
        .calendar-view-wrapper.dark-mode-on .calendar-subtitle {
          color: #94a3b8 !important;
        }

        .header-actions {
          display: flex;
          gap: 10px;
          align-items: center;
          flex-wrap: wrap;
        }

        .add-study-block-btn {
          background-color: #4f46e5;
          color: #ffffff;
          border: 1px solid #6366f1;
          padding: 0.65rem 1.15rem;
          border-radius: 10px;
          font-weight: 600;
          font-size: 0.85rem;
          cursor: pointer;
          white-space: nowrap;
          transition: background-color 0.2s ease;
        }

        .add-study-block-btn:hover {
          background-color: #4338ca;
        }

        .auto-plan-btn {
          background-color: rgba(79, 70, 229, 0.12);
          color: #4f46e5;
          border: 1px solid rgba(79, 70, 229, 0.35);
          padding: 0.65rem 1.1rem;
          border-radius: 10px;
          font-weight: 700;
          font-size: 0.85rem;
          cursor: pointer;
          white-space: nowrap;
          transition: background-color 0.2s ease;
        }

        .auto-plan-btn:hover {
          background-color: rgba(79, 70, 229, 0.2);
        }

        .app-container.dark .auto-plan-btn,
        .calendar-view-wrapper.dark-mode-on .auto-plan-btn {
          background-color: rgba(99, 102, 241, 0.2);
          color: #c7d2fe;
          border-color: rgba(129, 140, 248, 0.45);
        }

        .clear-auto-plan-btn {
          background-color: rgba(239, 68, 68, 0.1);
          color: #dc2626;
          border: 1px solid rgba(239, 68, 68, 0.35);
          padding: 0.65rem 1.05rem;
          border-radius: 10px;
          font-weight: 600;
          font-size: 0.85rem;
          cursor: pointer;
          white-space: nowrap;
          transition: background-color 0.2s ease;
        }

        .clear-auto-plan-btn:hover {
          background-color: rgba(239, 68, 68, 0.18);
        }

        .app-container.dark .clear-auto-plan-btn,
        .calendar-view-wrapper.dark-mode-on .clear-auto-plan-btn {
          background-color: rgba(239, 68, 68, 0.16);
          color: #fca5a5;
          border-color: rgba(248, 113, 113, 0.4);
        }

        .calendar-plan-notice {
          margin: 0 0 1rem;
          padding: 0.65rem 1rem;
          border-radius: 10px;
          background: rgba(79, 70, 229, 0.12);
          border: 1px solid rgba(99, 102, 241, 0.35);
          color: #4338ca;
          font-size: 0.82rem;
          font-weight: 600;
        }

        .app-container.dark .calendar-plan-notice,
        .calendar-view-wrapper.dark-mode-on .calendar-plan-notice {
          color: #c7d2fe;
        }

        .export-btn {
          background-color: #ffffff;
          border: 1px solid #cbd5e1;
          color: #1e293b;
          padding: 0.65rem 1.15rem;
          border-radius: 10px;
          font-weight: 600;
          font-size: 0.85rem;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          white-space: nowrap;
          transition: background-color 0.2s ease, border-color 0.2s ease;
        }

        .app-container.dark .export-btn,
        .calendar-view-wrapper.dark-mode-on .export-btn {
          background-color: #111827 !important;
          border-color: #273249 !important;
          color: #f8fafc !important;
        }

        .app-container.dark .export-btn:hover,
        .calendar-view-wrapper.dark-mode-on .export-btn:hover {
          background-color: #192236 !important;
          border-color: #384663 !important;
        }

        .calendar-nav-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 1.25rem;
          width: 100%;
          gap: 12px;
          flex-wrap: wrap;
        }

        .date-controls {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .nav-arrow-btn {
          background-color: #ffffff;
          border: 1px solid #cbd5e1;
          width: 36px;
          height: 36px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          font-size: 0.95rem;
          font-weight: 700;
          color: #1e293b;
          transition: background-color 0.2s ease, border-color 0.2s ease;
        }

        .app-container.dark .nav-arrow-btn,
        .calendar-view-wrapper.dark-mode-on .nav-arrow-btn {
          background-color: #111827 !important;
          border-color: #273249 !important;
          color: #e2e8f0 !important;
        }

        .app-container.dark .nav-arrow-btn:hover,
        .calendar-view-wrapper.dark-mode-on .nav-arrow-btn:hover {
          background-color: #192236 !important;
          border-color: #384663 !important;
        }

        .current-date-range {
          font-size: 0.95rem;
          font-weight: 700;
          margin: 0 4px;
          color: #0f172a;
        }

        .app-container.dark .current-date-range,
        .calendar-view-wrapper.dark-mode-on .current-date-range {
          color: #f8fafc !important;
        }

        .today-pill-btn {
          background-color: #ffffff;
          border: 1px solid #cbd5e1;
          color: #1e293b;
          padding: 0.35rem 0.75rem;
          border-radius: 999px;
          font-size: 0.76rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
          transition: background-color 0.2s ease, border-color 0.2s ease;
        }

        .today-pill-btn:hover {
          background-color: #f1f5f9;
        }

        .app-container.dark .today-pill-btn,
        .calendar-view-wrapper.dark-mode-on .today-pill-btn {
          background-color: #111827 !important;
          border-color: #273249 !important;
          color: #e2e8f0 !important;
        }

        .app-container.dark .today-pill-btn:hover,
        .calendar-view-wrapper.dark-mode-on .today-pill-btn:hover {
          background-color: #192236 !important;
          border-color: #384663 !important;
        }

        .live-status-badge {
          font-size: 0.75rem;
          font-weight: 600;
          color: #4f46e5;
          background: rgba(79, 70, 229, 0.12);
          padding: 0.35rem 0.7rem;
          border-radius: 999px;
          white-space: nowrap;
        }

        .app-container.dark .live-status-badge,
        .calendar-view-wrapper.dark-mode-on .live-status-badge {
          color: #c7d2fe;
          background: rgba(99, 102, 241, 0.2);
          border: 1px solid rgba(129, 140, 248, 0.25);
        }

        .calendar-legend {
          display: flex;
          gap: 20px;
          font-size: 0.8rem;
          font-weight: 600;
          color: #475569;
        }

        .app-container.dark .calendar-legend,
        .calendar-view-wrapper.dark-mode-on .calendar-legend {
          color: #cbd5e1 !important;
        }

        .legend-item {
          display: flex;
          align-items: center;
          gap: 7px;
        }

        .dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          display: inline-block;
        }

        .dot.high-priority { background-color: #f43f5e; }
        .dot.study-block { background-color: #6366f1; }

        .calendar-card {
          background-color: #ffffff;
          border: 1.5px solid #cbd5e1;
          border-radius: 16px;
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box;
          overflow: hidden;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
        }

        .app-container.dark .calendar-card,
        .calendar-view-wrapper.dark-mode-on .calendar-card {
          background-color: #0b101d !important;
          border-color: #334155 !important;
        }

        .calendar-grid {
          display: grid;
          grid-template-columns: repeat(7, 1fr);
          width: 100%;
          min-height: 480px;
        }

        .day-column {
          display: flex;
          flex-direction: column;
          background-color: transparent;
          border-right: 1px solid #cbd5e1;
          min-width: 0;
        }

        .app-container.dark .day-column,
        .calendar-view-wrapper.dark-mode-on .day-column {
          border-right: 1px solid #334155 !important;
        }

        .day-column:last-child {
          border-right: none;
        }

        .day-header {
          padding: 0.9rem 0.5rem;
          text-align: center;
          font-size: 0.72rem;
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          background-color: #f8fafc;
          color: #64748b;
          border-bottom: 1.5px solid #cbd5e1;
        }

        .app-container.dark .day-header,
        .calendar-view-wrapper.dark-mode-on .day-header {
          background-color: #101729 !important;
          color: #94a3b8 !important;
          border-bottom: 1.5px solid #334155 !important;
        }

        .day-header.active-day {
          color: #4f46e5;
          background-color: #eef2ff;
        }

        .app-container.dark .day-header.active-day,
        .calendar-view-wrapper.dark-mode-on .day-header.active-day {
          color: #c7d2fe !important;
          background-color: #242b52 !important;
        }

        .day-events {
          padding: 0.85rem 0.65rem;
          display: flex;
          flex-direction: column;
          gap: 10px;
          flex: 1;
        }

        .empty-day-text {
          font-size: 0.74rem;
          text-align: center;
          margin-top: 2rem;
          font-weight: 500;
          color: #94a3b8;
        }

        .app-container.dark .empty-day-text,
        .calendar-view-wrapper.dark-mode-on .empty-day-text {
          color: #475569 !important;
        }

        .event-card {
          padding: 0.8rem 0.85rem;
          border-radius: 10px;
          display: flex;
          flex-direction: column;
          gap: 5px;
          box-sizing: border-box;
          position: relative;
          border: 1px solid transparent;
          transition: transform 0.15s ease, border-color 0.15s ease;
        }

        .event-card:hover {
          transform: translateY(-1px);
        }

        .event-card.is-completed {
          opacity: 0.86;
          background-color: #f0fdf4 !important;
          border-color: rgba(16, 185, 129, 0.45) !important;
          border-left: 3px solid #10b981 !important;
        }

        .app-container.dark .event-card.is-completed,
        .calendar-view-wrapper.dark-mode-on .event-card.is-completed {
          background-color: rgba(6, 78, 59, 0.36) !important;
          border-color: rgba(52, 211, 153, 0.4) !important;
          border-left: 3px solid #34d399 !important;
        }

        .event-card.is-completed .event-title {
          opacity: 0.94;
        }

        .event-complete-btn {
          margin-top: 4px;
          width: 100%;
          padding: 4px 8px;
          border-radius: 7px;
          border: 1px solid #cbd5e1;
          background: rgba(255, 255, 255, 0.78);
          color: #334155;
          font-size: 0.7rem;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
        }

        .event-complete-btn:hover {
          border-color: #10b981;
          color: #047857;
          background: #ecfdf5;
        }

        .event-complete-btn.completed {
          border-color: rgba(16, 185, 129, 0.45);
          background: rgba(16, 185, 129, 0.14);
          color: #047857;
        }

        .app-container.dark .event-complete-btn,
        .calendar-view-wrapper.dark-mode-on .event-complete-btn {
          background: rgba(15, 23, 42, 0.65);
          border-color: #334155;
          color: #cbd5e1;
        }

        .app-container.dark .event-complete-btn:hover,
        .calendar-view-wrapper.dark-mode-on .event-complete-btn:hover {
          border-color: #34d399;
          color: #6ee7b7;
          background: rgba(6, 78, 59, 0.45);
        }

        .app-container.dark .event-complete-btn.completed,
        .calendar-view-wrapper.dark-mode-on .event-complete-btn.completed {
          border-color: rgba(52, 211, 153, 0.45);
          background: rgba(16, 185, 129, 0.2);
          color: #6ee7b7;
        }

        .high-priority-card {
          background-color: #fff1f2;
          border-color: rgba(244, 63, 94, 0.35);
          border-left: 3px solid #f43f5e;
        }

        .app-container.dark .high-priority-card,
        .calendar-view-wrapper.dark-mode-on .high-priority-card {
          background-color: #2a1322 !important;
          border-color: rgba(244, 63, 94, 0.38) !important;
          border-left: 3px solid #fb7185 !important;
        }

        .study-block-card {
          background-color: #eef2ff;
          border-color: rgba(99, 102, 241, 0.38);
          border-left: 3px solid #6366f1;
        }

        .app-container.dark .study-block-card,
        .calendar-view-wrapper.dark-mode-on .study-block-card {
          background-color: #161b38 !important;
          border-color: rgba(99, 102, 241, 0.4) !important;
          border-left: 3px solid #818cf8 !important;
        }

        .exam-card {
          background-color: #ecfdf5;
          border-color: rgba(16, 185, 129, 0.38);
          border-left: 3px solid #10b981;
        }

        .app-container.dark .exam-card,
        .calendar-view-wrapper.dark-mode-on .exam-card {
          background-color: #0d2723 !important;
          border-color: rgba(16, 185, 129, 0.4) !important;
          border-left: 3px solid #34d399 !important;
        }

        .event-top-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 6px;
        }

        .event-time {
          font-size: 0.65rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748b;
        }

        .app-container.dark .event-time,
        .calendar-view-wrapper.dark-mode-on .event-time {
          color: #94a3b8 !important;
        }

        .event-card-actions {
          display: flex;
          align-items: center;
          gap: 4px;
        }

        .edit-block-btn,
        .delete-block-btn {
          border: none;
          background: transparent;
          color: #94a3b8;
          cursor: pointer;
          font-size: 0.72rem;
          padding: 0 2px;
          line-height: 1;
        }

        .edit-block-btn:hover {
          color: #818cf8;
        }

        .delete-block-btn:hover {
          color: #fb7185;
        }

        .event-title {
          margin: 1px 0;
          font-size: 0.88rem;
          font-weight: 700;
          line-height: 1.25;
          color: #0f172a;
          word-break: break-word;
        }

        .app-container.dark .event-title,
        .calendar-view-wrapper.dark-mode-on .event-title {
          color: #ffffff !important;
        }

        .event-sources-note {
          font-size: 0.68rem;
          color: #64748b;
          line-height: 1.25;
        }

        .app-container.dark .event-sources-note,
        .calendar-view-wrapper.dark-mode-on .event-sources-note {
          color: #cbd5e1;
        }

        .event-meta-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 6px;
          margin-top: 2px;
        }

        .event-code {
          font-size: 0.66rem;
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          color: #64748b;
        }

        .app-container.dark .event-code,
        .calendar-view-wrapper.dark-mode-on .event-code {
          color: #94a3b8 !important;
        }

        .event-activity-pill {
          font-size: 0.6rem;
          font-weight: 700;
          letter-spacing: 0.04em;
          padding: 2px 6px;
          border-radius: 5px;
          background: rgba(99, 102, 241, 0.14);
          color: #4f46e5;
        }

        .app-container.dark .event-activity-pill,
        .calendar-view-wrapper.dark-mode-on .event-activity-pill {
          background: rgba(255, 255, 255, 0.08);
          color: #e2e8f0;
        }

        .study-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(2, 6, 23, 0.72);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          padding: 16px;
        }

        .study-modal-card {
          width: 100%;
          max-width: 500px;
          max-height: 90vh;
          overflow-y: auto;
          background: #ffffff;
          color: #0f172a;
          border-radius: 16px;
          padding: 20px;
          box-shadow: 0 20px 40px rgba(0, 0, 0, 0.35);
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .app-container.dark .study-modal-card,
        .calendar-view-wrapper.dark-mode-on .study-modal-card {
          background: #111827;
          color: #f8fafc;
          border: 1px solid #273249;
        }

        .study-modal-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .study-modal-header h3 {
          margin: 0;
          font-size: 1.1rem;
          font-weight: 700;
        }

        .modal-close-x {
          background: transparent;
          border: none;
          color: inherit;
          font-size: 1rem;
          cursor: pointer;
          padding: 4px 8px;
        }

        .modal-field {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .modal-label-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
        }

        .modal-field label {
          font-size: 0.8rem;
          font-weight: 600;
        }

        .auto-sync-label {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 0.72rem;
          font-weight: 500;
          cursor: pointer;
        }

        .multi-source-list {
          max-height: 145px;
          overflow-y: auto;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          padding: 8px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          background: #f8fafc;
        }

        .app-container.dark .multi-source-list,
        .calendar-view-wrapper.dark-mode-on .multi-source-list {
          background: #0b101d;
          border-color: #273249;
        }

        .multi-source-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 6px 8px;
          border-radius: 8px;
          cursor: pointer;
          font-size: 0.8rem;
        }

        .multi-source-item:hover {
          background: rgba(99, 102, 241, 0.1);
        }

        .multi-source-left {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }

        .multi-source-badge {
          font-size: 0.65rem;
          font-weight: 700;
          padding: 2px 6px;
          border-radius: 6px;
          background: rgba(99, 102, 241, 0.15);
          color: #6366f1;
          flex-shrink: 0;
        }

        .modal-empty-hint {
          font-size: 0.78rem;
          color: #64748b;
          padding: 6px;
        }

        .modal-field input,
        .modal-field select {
          padding: 9px 11px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          font-size: 0.875rem;
          background: #ffffff;
          color: #0f172a;
        }

        .app-container.dark .modal-field input,
        .app-container.dark .modal-field select,
        .calendar-view-wrapper.dark-mode-on .modal-field input,
        .calendar-view-wrapper.dark-mode-on .modal-field select {
          background: #0b101d;
          color: #f8fafc;
          border-color: #273249;
        }

        .modal-row-2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }

        .modal-row-3 {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 10px;
        }

        .modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          margin-top: 6px;
        }

        .modal-cancel-btn {
          padding: 8px 14px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          background: transparent;
          color: inherit;
          cursor: pointer;
          font-weight: 600;
        }

        .modal-save-btn {
          padding: 8px 16px;
          border-radius: 8px;
          border: none;
          background: #4f46e5;
          color: #ffffff;
          cursor: pointer;
          font-weight: 600;
        }

        @media (max-width: 900px) {
          .calendar-grid {
            grid-template-columns: repeat(2, 1fr);
            min-height: auto;
          }

          .day-column {
            border-right: 1px solid #e2e8f0;
            border-bottom: 1px solid #e2e8f0;
          }

          .app-container.dark .day-column,
          .calendar-view-wrapper.dark-mode-on .day-column {
            border-right: 1px solid #1a2234 !important;
            border-bottom: 1px solid #1a2234 !important;
          }
        }

        @media (max-width: 768px) {
          .calendar-header {
            flex-direction: column;
            align-items: stretch;
          }

          .calendar-title {
            font-size: 1.5rem;
          }

          .header-actions {
            width: 100%;
          }

          .auto-plan-btn,
          .clear-auto-plan-btn,
          .add-study-block-btn,
          .export-btn {
            flex: 1 1 140px;
            justify-content: center;
            text-align: center;
          }

          .date-controls {
            flex-wrap: wrap;
            width: 100%;
          }

          .calendar-nav-row {
            flex-direction: column;
            align-items: flex-start;
          }

          .calendar-grid {
            grid-template-columns: 1fr;
            min-height: auto;
          }

          .day-column {
            border-right: none !important;
            border-bottom: 1px solid #e2e8f0;
          }

          .app-container.dark .day-column,
          .calendar-view-wrapper.dark-mode-on .day-column {
            border-bottom: 1px solid #1a2234 !important;
          }

          .day-column:last-child {
            border-bottom: none;
          }

          .day-events {
            padding: 0.75rem;
          }

          .empty-day-text {
            margin-top: 0.5rem;
            margin-bottom: 0.5rem;
          }

          .modal-row-2,
          .modal-row-3 {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      <div className="calendar-container">
        <div className="calendar-header">
          <div>
            <span className="calendar-kicker">SMART STUDY PLAN</span>
            <h1 className="calendar-title">Your priority calendar</h1>
            <p className="calendar-subtitle">
              {totalPlannedHours} focused hours planned around your confidence and exam dates.
            </p>
          </div>
          <div className="header-actions">
            <button
              className="auto-plan-btn"
              type="button"
              onClick={handleAutoPlanWeek}
              disabled={isAutoPlanning}
            >
              {isAutoPlanning ? 'Planning...' : '✦ Auto-plan week'}
            </button>
            {autoCountInWeek > 0 && (
              <button
                className="clear-auto-plan-btn"
                type="button"
                onClick={handleClearAutoPlanWeek}
                disabled={isAutoPlanning}
              >
                Clear auto-plan ({autoCountInWeek})
              </button>
            )}
            <button
              className="add-study-block-btn"
              type="button"
              onClick={openAddModal}
            >
              + Add study block
            </button>
            <button
              className="export-btn"
              type="button"
              onClick={handleExportPdf}
            >
              <span>⬇</span> Export calendar
            </button>
          </div>
        </div>

        {planNotice && (
          <div className="calendar-plan-notice">{planNotice}</div>
        )}

        <div className="calendar-nav-row">
          <div className="date-controls">
            <button
              className="nav-arrow-btn"
              type="button"
              onClick={handlePrevWeek}
              aria-label="Previous week"
            >
              &larr;
            </button>
            <span className="current-date-range">{formatWeekRange(weekStartDate)}</span>
            <button
              className="nav-arrow-btn"
              type="button"
              onClick={handleNextWeek}
              aria-label="Next week"
            >
              &rarr;
            </button>
            <button
              type="button"
              className="today-pill-btn"
              onClick={handleJumpToToday}
            >
              Today ({todayBadgeText})
            </button>
            <span className="live-status-badge">
              Time &bull; {liveTimeText}
            </span>
          </div>

          <div className="calendar-legend">
            <span className="legend-item">
              <span className="dot high-priority"></span> High priority
            </span>
            <span className="legend-item">
              <span className="dot study-block"></span> Study block
            </span>
          </div>
        </div>

        <div className="calendar-card">
          <div className="calendar-grid">
            {weekDays.map((day) => (
              <div key={day.isoDate} className="day-column">
                <div className={`day-header ${day.active ? 'active-day' : ''}`}>
                  {day.name}
                </div>
                <div className="day-events">
                  {day.events.length === 0 ? (
                    <div className="empty-day-text">No tasks</div>
                  ) : (
                    day.events.map((ev) => (
                      <div key={ev.id} className={`event-card ${ev.cardClass} ${ev.completed ? 'is-completed' : ''}`}>
                        <div className="event-top-row">
                          <span className="event-time">{ev.timeLabel}</span>
                          <div className="event-card-actions">
                            <button
                              type="button"
                              className="edit-block-btn"
                              title="Edit study block"
                              aria-label="Edit study block"
                              onClick={() => openEditModal(ev)}
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              className="delete-block-btn"
                              title="Delete study block"
                              aria-label="Delete study block"
                              onClick={() => handleDeleteCustomBlock(ev.id)}
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        <h4 className="event-title">{ev.title}</h4>

                        {Array.isArray(ev.sources) && ev.sources.length > 1 && (
                          <div className="event-sources-note">
                            {ev.sources.map((s) => s.name).join(' • ')}
                          </div>
                        )}

                        <div className="event-meta-row">
                          <span className="event-code">{ev.code}</span>
                          <span className="event-activity-pill">{ev.activityLabel}</span>
                        </div>

                        <button
                          type="button"
                          className={`event-complete-btn ${ev.completed ? 'completed' : ''}`}
                          onClick={() => handleToggleBlockCompleted(ev)}
                          aria-pressed={Boolean(ev.completed)}
                          title={ev.completed ? 'Click to mark as incomplete' : 'Mark this study session as completed'}
                        >
                          {ev.completed ? '✓ Completed (Undo)' : '○ Mark completed'}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {isModalOpen && (
        <div
          className="study-modal-backdrop"
          onClick={() => {
            setIsModalOpen(false);
            setEditingBlockId(null);
          }}
        >
          <form
            className="study-modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveStudyBlock}
          >
            <div className="study-modal-header">
              <h3>{editingBlockId ? 'Edit Study Block' : 'Add Study Block'}</h3>
              <button
                type="button"
                className="modal-close-x"
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingBlockId(null);
                }}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <div className="modal-field">
              <label>Topics / Materials (Select one or more)</label>
              <div className="multi-source-list">
                {sourceOptions.length === 0 ? (
                  <div className="modal-empty-hint">
                    No topics or materials yet. You can still type a custom title below.
                  </div>
                ) : (
                  sourceOptions.map((item) => {
                    const checked = selectedSources.some((s) => s.key === item.key);
                    return (
                      <label key={item.key} className="multi-source-item">
                        <span className="multi-source-left">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleSource(item)}
                          />
                          <span>{item.name}</span>
                        </span>
                        <span className="multi-source-badge">{item.badge}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="modal-field">
              <div className="modal-label-row">
                <label>Study Block Title</label>
                <label className="auto-sync-label">
                  <input
                    type="checkbox"
                    checked={autoSyncTitle}
                    onChange={(e) => setAutoSyncTitle(e.target.checked)}
                  />
                  Auto-fill from selection
                </label>
              </div>
              <input
                type="text"
                required
                placeholder="e.g., Graph traversal, Dynamic programming"
                value={blockTitle}
                onChange={(e) => {
                  setAutoSyncTitle(false);
                  setBlockTitle(e.target.value);
                }}
              />
            </div>

            <div className="modal-row-2">
              <div className="modal-field">
                <label>Course / Tag Code</label>
                <input
                  type="text"
                  placeholder="e.g., CS301, EXAM"
                  value={blockCode}
                  onChange={(e) => setBlockCode(e.target.value)}
                />
              </div>

              <div className="modal-field">
                <label>Date</label>
                <input
                  type="date"
                  required
                  value={blockDate}
                  onChange={(e) => setBlockDate(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-row-3">
              <div className="modal-field">
                <label>Start Time</label>
                <input
                  type="time"
                  required
                  value={blockTime}
                  onChange={(e) => handleStartTimeChange(e.target.value)}
                />
              </div>

              <div className="modal-field">
                <label>End Time</label>
                <input
                  type="time"
                  required
                  value={blockEndTime}
                  onChange={(e) => handleEndTimeChange(e.target.value)}
                />
              </div>

              <div className="modal-field">
                <label>Duration (mins)</label>
                <input
                  type="number"
                  min="5"
                  max="720"
                  required
                  value={blockDuration}
                  onChange={(e) => handleDurationChange(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-row-2">
              <div className="modal-field">
                <label>Activity</label>
                <select
                  value={blockActivity}
                  onChange={(e) => handleActivityChange(e.target.value)}
                >
                  <option value="review">Review</option>
                  <option value="practice">Practice</option>
                  <option value="quiz">Quiz</option>
                  <option value="exam">Exam</option>
                </select>
              </div>

              <div className="modal-field">
                <label>Priority Type</label>
                <select
                  value={blockType}
                  onChange={(e) => setBlockType(e.target.value)}
                >
                  <option value="study-block-card">Study block</option>
                  <option value="high-priority-card">High priority</option>
                </select>
              </div>
            </div>

            {editingBlockId && sessionPromptTopic && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'rgba(79, 61, 245, 0.08)',
                  border: '1px solid rgba(79, 61, 245, 0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                  marginBottom: '12px',
                }}
              >
                <strong style={{ fontSize: '0.86rem' }}>
                  Finished studying {sessionPromptTopic.topicName}?
                </strong>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="modal-save-btn"
                    style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                    onClick={handleMarkSessionTopicCompleted}
                    disabled={markingSessionTopic}
                  >
                    {markingSessionTopic ? 'Saving...' : 'Mark Topic as Completed'}
                  </button>
                  <button
                    type="button"
                    className="modal-cancel-btn"
                    style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                    onClick={() => setSessionPromptTopic(null)}
                    disabled={markingSessionTopic}
                  >
                    Keep In Progress
                  </button>
                </div>
              </div>
            )}

            <div className="modal-actions" style={{ flexWrap: 'wrap' }}>
              {editingBlockId && resolveModalLinkedMaterial() && (
                <button
                  type="button"
                  className="modal-cancel-btn"
                  style={{ borderColor: '#4f3df5', color: '#4f3df5' }}
                  onClick={handleOpenCalendarMaterial}
                >
                  View Material
                </button>
              )}
              {editingBlockId && !sessionPromptTopic && (
                <button
                  type="button"
                  className="modal-cancel-btn"
                  style={{ marginRight: 'auto', borderColor: '#10b981', color: '#059669' }}
                  onClick={handleOpenSessionCompletePrompt}
                >
                  Complete Session
                </button>
              )}
              <button
                type="button"
                className="modal-cancel-btn"
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingBlockId(null);
                  setSessionPromptTopic(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="modal-save-btn"
              >
                {editingBlockId ? 'Update block' : 'Save block'}
              </button>
            </div>
          </form>
        </div>
      )}

      <MaterialPreviewModal
        isOpen={Boolean(calendarPreview)}
        title={calendarPreview?.fileName}
        subtitle={calendarPreview ? (calendarPreview.fileType || 'FILE').toUpperCase() : ''}
        courseCode={blockCode}
        fileType={calendarPreview?.fileType}
        fileUrl={calendarPreview?.fileUrl || ''}
        loading={calendarPreviewState.loading}
        error={calendarPreviewState.error}
        blobUrl={calendarPreviewState.blobUrl}
        contentType={calendarPreviewState.contentType}
        textContent={calendarPreviewState.textContent}
        onClose={handleCloseCalendarPreview}
      />
    </div>
  );
}