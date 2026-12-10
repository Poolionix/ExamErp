import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';
import MaterialPreviewModal from './MaterialPreviewModal';
import {
  getMaterials,
  getTopics,
  createTopic,
  getStudySchedules,
  deleteMaterialApi,
  getExamProfiles,
  uploadMaterialFile,
  fetchMaterialPreview,
  getMaterialViewUrl,
} from '../services/api';
import {
  getItemConfidence,
  subscribeConfidenceUpdates,
} from '../utils/confidenceStore';
import {
  filterItemsByCurrentUser,
  readUserJson,
  writeUserJson,
} from '../utils/userStorage';
import './MaterialsView.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const TOPIC_CATEGORIES_STORAGE_KEY = 'examerp_topic_categories_v1';
const CUSTOM_CATEGORY_LIST_KEY = 'examerp_custom_categories_v1';
const TOPIC_PRIORITIES_STORAGE_KEY = 'examerp_topic_priorities_v1';

function readSavedCategoriesMap() {
  const parsed = readUserJson(TOPIC_CATEGORIES_STORAGE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function writeSavedCategoriesMap(mapObj) {
  writeUserJson(TOPIC_CATEGORIES_STORAGE_KEY, mapObj);
}

function readCustomCategories() {
  const parsed = readUserJson(CUSTOM_CATEGORY_LIST_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

function writeCustomCategories(list) {
  writeUserJson(CUSTOM_CATEGORY_LIST_KEY, list);
}

function readSavedPrioritiesMap() {
  const parsed = readUserJson(TOPIC_PRIORITIES_STORAGE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function writeSavedPrioritiesMap(mapObj) {
  writeUserJson(TOPIC_PRIORITIES_STORAGE_KEY, mapObj);
}

function cleanExtractedText(text) {
  if (!text) return '';
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/[\uE000-\uF8FF\uFFFD]/g, ' ')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const maxChars = 80000;
  if (normalized.length <= maxChars) return normalized;

  const partSize = Math.floor(maxChars / 3);
  const start = normalized.slice(0, partSize);
  const midStart = Math.floor((normalized.length - partSize) / 2);
  const middle = normalized.slice(midStart, midStart + partSize);
  const end = normalized.slice(normalized.length - partSize);
  return `${start}\n\n${middle}\n\n${end}`;
}

async function extractTextFromPdf(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pageChunks = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    let pageText = '';
    for (const item of textContent.items) {
      const piece = item.str || '';
      pageText += piece + (item.hasEOL ? '\n' : ' ');
    }
    const trimmed = pageText.trim();
    if (trimmed) {
      pageChunks.push(trimmed);
    }
  }

  return cleanExtractedText(pageChunks.join('\n\n'));
}

async function extractTextFromDocx(file) {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return cleanExtractedText(result.value || '');
}

async function inflateZipEntry(compressedBytes, compressionMethod) {
  if (compressionMethod === 0) {
    return new TextDecoder('utf-8').decode(compressedBytes);
  }
  if (compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([compressedBytes])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).text();
  }
  return '';
}

function extractXmlSlideParagraphs(xmlText) {
  if (!xmlText || typeof DOMParser === 'undefined') return '';
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return '';
  }

  const paragraphs = Array.from(doc.getElementsByTagNameNS('*', 'p'));
  const lines = [];

  for (const p of paragraphs) {
    const textNodes = Array.from(p.getElementsByTagNameNS('*', 't'));
    const line = textNodes
      .map((node) => node.textContent || '')
      .join('')
      .trim();
    if (line) {
      lines.push(line);
    }
  }

  if (lines.length > 0) {
    return lines.join('\n');
  }

  const fallbackNodes = Array.from(doc.getElementsByTagNameNS('*', 't'));
  return fallbackNodes
    .map((node) => (node.textContent || '').trim())
    .filter(Boolean)
    .join(' ');
}

function parseZipCentralDirectory(bytes, view) {
  const minEocdOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let pos = bytes.length - 22; pos >= minEocdOffset; pos--) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset === -1) return [];

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset >= bytes.length) return [];

  const decoder = new TextDecoder('utf-8');
  const entries = [];
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries && ptr + 46 <= bytes.length; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) {
      break;
    }
    const compressionMethod = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const fileNameLength = view.getUint16(ptr + 28, true);
    const extraLength = view.getUint16(ptr + 30, true);
    const commentLength = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const nameEnd = ptr + 46 + fileNameLength;
    if (nameEnd > bytes.length) break;

    const name = decoder.decode(bytes.subarray(ptr + 46, nameEnd));
    entries.push({
      name,
      compressionMethod,
      compressedSize,
      localHeaderOffset,
    });

    ptr = nameEnd + extraLength + commentLength;
  }

  return entries;
}

function getPptxEntrySortOrder(name) {
  const slideMatch = name.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
  if (slideMatch) {
    return { group: 1, index: Number(slideMatch[1]), label: `Slide ${slideMatch[1]}` };
  }
  const diagramMatch = name.match(/^ppt\/diagrams\/data(\d+)\.xml$/i);
  if (diagramMatch) {
    return { group: 2, index: Number(diagramMatch[1]), label: `Diagram ${diagramMatch[1]}` };
  }
  const notesMatch = name.match(/^ppt\/notesSlides\/notesSlide(\d+)\.xml$/i);
  if (notesMatch) {
    return { group: 3, index: Number(notesMatch[1]), label: `Notes ${notesMatch[1]}` };
  }
  return null;
}

async function extractTextFromPptx(file) {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  const entries = parseZipCentralDirectory(bytes, view)
    .map((entry) => {
      const order = getPptxEntrySortOrder(entry.name);
      return order ? { ...entry, ...order } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.group - b.group) || (a.index - b.index));

  const chunks = [];
  for (const entry of entries) {
    const lhOffset = entry.localHeaderOffset;
    if (lhOffset + 30 > bytes.length || view.getUint32(lhOffset, true) !== 0x04034b50) {
      continue;
    }
    const lfNameLen = view.getUint16(lhOffset + 26, true);
    const lfExtraLen = view.getUint16(lhOffset + 28, true);
    const dataStart = lhOffset + 30 + lfNameLen + lfExtraLen;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataStart > bytes.length || dataEnd > bytes.length || entry.compressedSize === 0) {
      continue;
    }

    try {
      const xmlText = await inflateZipEntry(
        bytes.subarray(dataStart, dataEnd),
        entry.compressionMethod
      );
      const slideText = extractXmlSlideParagraphs(xmlText);
      if (slideText) {
        chunks.push(`${entry.label}:\n${slideText}`);
      }
    } catch (err) {
      void err;
    }
  }

  return cleanExtractedText(chunks.join('\n\n'));
}

async function extractReadableTextFromFile(file) {
  if (!file) return '';

  const ext = (file.name.split('.').pop() || '').toLowerCase();

  try {
    if (ext === 'txt' || file.type.startsWith('text/')) {
      const plain = await file.text();
      return cleanExtractedText(plain);
    }

    if (ext === 'pdf' || file.type === 'application/pdf') {
      return await extractTextFromPdf(file);
    }

    if (
      ext === 'docx' ||
      file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      return await extractTextFromDocx(file);
    }

    if (
      ext === 'pptx' ||
      file.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) {
      return await extractTextFromPptx(file);
    }

    if (ext === 'ppt' || ext === 'doc') {
      return '';
    }

    const fallbackText = await file.text();
    const printableOnly = fallbackText.replace(/[^\x20-\x7E\r\n\t]+/g, ' ');
    return cleanExtractedText(printableOnly);
  } catch (err) {
    console.warn('Could not extract readable text from file:', err);
    return '';
  }
}

function resolveMaterialConfidence(item) {
  const recorded = getItemConfidence('material', item.id, null);
  if (typeof recorded === 'number') {
    return recorded;
  }
  if (typeof item.quizScore === 'number' && typeof item.totalQuestions === 'number' && item.totalQuestions > 0) {
    return Math.max(0, Math.min(100, Math.round((item.quizScore / item.totalQuestions) * 100)));
  }
  return 0;
}

function normalizePriorityLabel(val, confidence = 0) {
  if (val === 'High' || val === 'Medium' || val === 'Low') return val;
  if (confidence < 50) return 'High';
  if (confidence < 85) return 'Medium';
  return 'Low';
}

function getPriorityMeta(label) {
  if (label === 'High') return { label: 'High', tone: 'high' };
  if (label === 'Medium') return { label: 'Medium', tone: 'medium' };
  return { label: 'Low', tone: 'low' };
}

const PRIORITY_TABS = [
  'All courses',
  'High priority',
  'Medium priority',
  'Low priority',
];

export default function MaterialsView({ onAddMaterial, onDeleteMaterial }) {
  const [activeTab, setActiveTab] = useState('All courses');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [materials, setMaterials] = useState([]);
  const [categoryMap, setCategoryMap] = useState(() => readSavedCategoriesMap());
  const [customCategories, setCustomCategories] = useState(() => readCustomCategories());
  const [priorityMap, setPriorityMap] = useState(() => readSavedPrioritiesMap());
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [, setConfidenceTick] = useState(0);

  const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  const [isUploadCategoryModalOpen, setIsUploadCategoryModalOpen] = useState(false);
  const [draftUploadCategory, setDraftUploadCategory] = useState('');
  const [draftUploadPriority, setDraftUploadPriority] = useState('Medium');
  const [previewMaterial, setPreviewMaterial] = useState(null);
  const [previewState, setPreviewState] = useState({
    loading: false,
    error: '',
    blobUrl: '',
    contentType: '',
    textContent: '',
  });
  const pendingCategoryRef = useRef('');
  const previewBlobUrlRef = useRef('');
  const pendingPriorityRef = useRef('Medium');
  const fileInputRef = useRef(null);

  const resolveCategoryCode = useCallback(
    (id, apiCourseCode) => {
      const saved = categoryMap?.[id] || categoryMap?.[String(id)];
      if (saved) return String(saved).trim().toUpperCase();
      if (apiCourseCode && String(apiCourseCode).trim().toUpperCase() !== 'FILE') {
        return String(apiCourseCode).trim().toUpperCase();
      }
      return '';
    },
    [categoryMap]
  );

  const resolvePriorityLabel = useCallback(
    (id, confidence, explicitPriority) => {
      if (confidence > 0) {
        return confidence <= 35 ? 'High' : confidence < 75 ? 'Medium' : 'Low';
      }
      const saved = priorityMap?.[id] || priorityMap?.[String(id)];
      if (saved === 'High' || saved === 'Medium' || saved === 'Low') {
        return saved;
      }
      return normalizePriorityLabel(explicitPriority, confidence);
    },
    [priorityMap]
  );

  const isItemScheduledInCalendar = useCallback((item, schedules = []) => {
    if (!Array.isArray(schedules) || schedules.length === 0) return false;
    const matId = Number(item?.materialId ?? item?.id);
    const tid = Number(item?.topicId);

    return schedules.some((s) => {
      if (tid > 0 && Number(s?.topicId) === tid) return true;
      if (matId > 0 && Number(s?.materialId) === matId) return true;
      const src = String(s?.sourcesJson || '');
      if (tid > 0 && src.includes(`"topic:${tid}"`)) return true;
      if (matId > 0 && src.includes(`"material:${matId}"`)) return true;
      return false;
    });
  }, []);

  const mapMaterialItem = useCallback(
    (item, fallbackId = Date.now(), topicMap = new Map(), schedules = []) => {
      const id = item.materialId ?? item.id ?? fallbackId;
      const confidence = resolveMaterialConfidence({ ...item, id });
      const code = resolveCategoryCode(id, item.courseCode);
      const priority = resolvePriorityLabel(id, confidence, item.priority);
      const matchedTopic = item.topicId != null ? topicMap.get(Number(item.topicId)) : null;
      const completed = Boolean(item.completed ?? matchedTopic?.completed);
      const scheduledInCalendar = isItemScheduledInCalendar(item, schedules);
      const rawType = String(item.fileType || '').toLowerCase();
      return {
        id,
        topicId: item.topicId ?? matchedTopic?.topicId ?? null,
        completed,
        scheduledInCalendar,
        code,
        priority,
        name: item.fileName || item.title || 'Untitled Material',
        fileType: rawType,
        fileUrl: item.fileUrl || (id ? getMaterialViewUrl(id) : ''),
        extractedText: item.extractedText || '',
        date: item.uploadedAt
          ? item.uploadedAt.substring(0, 10)
          : new Date().toISOString().substring(0, 10),
        material: `${(item.fileType || 'file').toUpperCase()} • ${item.fileSize ? Math.round(item.fileSize / 1024) + ' KB' : 'File'
          }`,
        confidence,
        status: completed ? 'Completed' : (scheduledInCalendar ? 'Scheduled' : 'In Progress'),
        statusClass: completed ? 'status-completed' : (scheduledInCalendar ? 'status-scheduled' : 'status-in-progress'),
      };
    },
    [resolveCategoryCode, resolvePriorityLabel, isItemScheduledInCalendar]
  );

  useEffect(() => {
    Promise.all([
      getMaterials(),
      getTopics().catch(() => []),
      getStudySchedules().catch(() => []),
    ])
      .then(([data, topicList, schedules]) => {
        const list = filterItemsByCurrentUser(Array.isArray(data) ? data : []);
        const topics = filterItemsByCurrentUser(Array.isArray(topicList) ? topicList : []);
        const schedList = Array.isArray(schedules) ? schedules : [];
        const topicMap = new Map();
        topics.forEach((t) => {
          const tid = Number(t?.topicId ?? t?.id);
          if (tid > 0) topicMap.set(tid, t);
        });
        const formattedMaterials = list.map((item, idx) =>
          mapMaterialItem(item, `mat-${idx}`, topicMap, schedList)
        );
        setMaterials(formattedMaterials);
        setLoading(false);
      })
      .catch((error) => {
        console.error('Error fetching materials:', error);
        setLoading(false);
      });
  }, [mapMaterialItem]);

  useEffect(() => {
    const syncTopicState = () => {
      Promise.all([getTopics().catch(() => []), getStudySchedules().catch(() => [])])
        .then(([topicList, schedules]) => {
          const topics = filterItemsByCurrentUser(Array.isArray(topicList) ? topicList : []);
          const schedList = Array.isArray(schedules) ? schedules : [];
          const topicMap = new Map();
          topics.forEach((t) => {
            const tid = Number(t?.topicId ?? t?.id);
            if (tid > 0) topicMap.set(tid, t);
          });
          setMaterials((prev) =>
            prev.map((mat) => {
              const t = mat.topicId != null ? topicMap.get(Number(mat.topicId)) : null;
              const completed = t ? Boolean(t.completed) : Boolean(mat.completed);
              const scheduledInCalendar = isItemScheduledInCalendar(mat, schedList);
              return {
                ...mat,
                completed,
                scheduledInCalendar,
                status: completed ? 'Completed' : (scheduledInCalendar ? 'Scheduled' : 'In Progress'),
                statusClass: completed ? 'status-completed' : (scheduledInCalendar ? 'status-scheduled' : 'status-in-progress'),
              };
            })
          );
        })
        .catch(() => {});
    };

    const syncPrioritiesFromEvent = () => {
      const latestMap = readSavedPrioritiesMap();
      setPriorityMap(latestMap);
      setMaterials((prev) =>
        prev.map((mat) => {
          const nextPrio = latestMap?.[mat.id] ?? latestMap?.[String(mat.id)];
          return nextPrio ? { ...mat, priority: nextPrio } : mat;
        })
      );
    };

    const unsubscribe = subscribeConfidenceUpdates(() => {
      setConfidenceTick((t) => t + 1);
      const latestMap = readSavedPrioritiesMap();
      setPriorityMap(latestMap);
      setMaterials((prev) =>
        prev.map((mat) => {
          const updatedConf = resolveMaterialConfidence(mat);
          const nextPrio =
            updatedConf > 0
              ? updatedConf <= 35
                ? 'High'
                : updatedConf < 75
                  ? 'Medium'
                  : 'Low'
              : latestMap?.[mat.id] ?? latestMap?.[String(mat.id)] ?? mat.priority;
          return {
            ...mat,
            confidence: updatedConf,
            priority: nextPrio,
          };
        })
      );
    });
    window.addEventListener('examerp:priorities-updated', syncPrioritiesFromEvent);
    window.addEventListener('examerp:topic-completion-updated', syncTopicState);
    window.addEventListener('examerp:study-blocks-updated', syncTopicState);
    window.addEventListener('focus', syncTopicState);
    return () => {
      unsubscribe();
      window.removeEventListener('examerp:priorities-updated', syncPrioritiesFromEvent);
      window.removeEventListener('examerp:topic-completion-updated', syncTopicState);
      window.removeEventListener('examerp:study-blocks-updated', syncTopicState);
      window.removeEventListener('focus', syncTopicState);
    };
  }, [isItemScheduledInCalendar]);

  const availableCategories = useMemo(() => {
    const set = new Set();
    customCategories.forEach((c) => {
      const clean = String(c || '').trim().toUpperCase();
      if (clean) set.add(clean);
    });
    Object.values(categoryMap || {}).forEach((val) => {
      const clean = String(val || '').trim().toUpperCase();
      if (clean) set.add(clean);
    });
    materials.forEach((m) => {
      const clean = String(m.code || '').trim().toUpperCase();
      if (clean && clean !== 'FILE' && clean !== 'GENERAL') set.add(clean);
    });
    return Array.from(set);
  }, [customCategories, categoryMap, materials]);

  const handleCreateCategory = (e) => {
    e.preventDefault();
    const clean = newCategoryName.trim().toUpperCase();
    if (!clean) return;
    if (!customCategories.includes(clean)) {
      const updated = [...customCategories, clean];
      setCustomCategories(updated);
      writeCustomCategories(updated);
    }
    setSelectedCategory(clean);
    setNewCategoryName('');
    setIsAddCategoryOpen(false);
  };

  const handleOpenAddTopicModal = () => {
    if (uploading) return;
    const initialCat =
      selectedCategory !== 'ALL'
        ? selectedCategory
        : availableCategories[0] || '';
    setDraftUploadCategory(initialCat);
    setDraftUploadPriority('Medium');
    setIsUploadCategoryModalOpen(true);
  };

  const handleConfirmUploadCategoryAndPickFile = (e) => {
    e.preventDefault();
    const chosenCat = draftUploadCategory.trim().toUpperCase();
    if (chosenCat && !customCategories.includes(chosenCat)) {
      const updated = [...customCategories, chosenCat];
      setCustomCategories(updated);
      writeCustomCategories(updated);
    }
    pendingCategoryRef.current = chosenCat;
    pendingPriorityRef.current = normalizePriorityLabel(draftUploadPriority, 60);
    setIsUploadCategoryModalOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleAssignItemCategory = (itemId, nextCode) => {
    const cleanCode = String(nextCode || '').trim().toUpperCase();
    const updatedMap = { ...categoryMap, [String(itemId)]: cleanCode };
    setCategoryMap(updatedMap);
    writeSavedCategoriesMap(updatedMap);
    window.dispatchEvent(
      new CustomEvent('examerp:categories-updated', { detail: updatedMap })
    );
    setMaterials((prev) =>
      prev.map((m) => (m.id === itemId ? { ...m, code: cleanCode } : m))
    );
  };

  const handleAssignItemPriority = (itemId, nextPriority) => {
    const cleanPriority = normalizePriorityLabel(nextPriority, 60);
    const updatedMap = { ...priorityMap, [String(itemId)]: cleanPriority };
    setPriorityMap(updatedMap);
    writeSavedPrioritiesMap(updatedMap);
    window.dispatchEvent(
      new CustomEvent('examerp:priorities-updated', { detail: updatedMap })
    );
    setMaterials((prev) =>
      prev.map((m) => (m.id === itemId ? { ...m, priority: cleanPriority } : m))
    );
  };

  const handleDeleteMaterial = async (item) => {
    const ok = window.confirm(`Delete "${item.name}" from your study topics?`);
    if (!ok) return;

    try {
      await deleteMaterialApi(item.id);
    } catch (err) {
      console.error('Error deleting material from backend:', err);
      alert('Failed to delete material from the backend. Restart backend if DELETE /api/materials/{id} is not added yet.');
      return;
    }

    setMaterials((prev) => prev.filter((m) => m.id !== item.id));

    const nextCats = { ...categoryMap };
    delete nextCats[String(item.id)];
    setCategoryMap(nextCats);
    writeSavedCategoriesMap(nextCats);
    window.dispatchEvent(
      new CustomEvent('examerp:categories-updated', { detail: nextCats })
    );

    const nextPrios = { ...priorityMap };
    delete nextPrios[String(item.id)];
    setPriorityMap(nextPrios);
    writeSavedPrioritiesMap(nextPrios);
    window.dispatchEvent(
      new CustomEvent('examerp:priorities-updated', { detail: nextPrios })
    );
    window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));

    if (typeof onDeleteMaterial === 'function') {
      onDeleteMaterial(item.id);
    }
  };

  const revokePreviewBlob = useCallback(() => {
    if (previewBlobUrlRef.current) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
      previewBlobUrlRef.current = '';
    }
  }, []);

  useEffect(() => {
    return () => {
      revokePreviewBlob();
    };
  }, [revokePreviewBlob]);

  const handleClosePreview = () => {
    revokePreviewBlob();
    setPreviewMaterial(null);
    setPreviewState({ loading: false, error: '', blobUrl: '', contentType: '', textContent: '' });
  };

  const handleOpenPreview = async (item) => {
    if (!item?.id) return;
    revokePreviewBlob();
    setPreviewMaterial(item);
    setPreviewState({ loading: true, error: '', blobUrl: '', contentType: '', textContent: '' });
    try {
      const { blob, blobUrl, contentType } = await fetchMaterialPreview(item.id);
      previewBlobUrlRef.current = blobUrl;
      let textContent = '';
      if (String(contentType || '').toLowerCase().startsWith('text/')) {
        textContent = await blob.text().catch(() => '');
      }
      setPreviewState({ loading: false, error: '', blobUrl, contentType, textContent });
    } catch (err) {
      setPreviewState({
        loading: false,
        error: err?.message || 'Unable to load material preview.',
        blobUrl: '',
        contentType: '',
        textContent: '',
      });
    }
  };

  const handleFileSelected = async (e) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const uploadedFile = files[0];
      const fileName = uploadedFile.name;
      const fileExtension = uploadedFile.name.split('.').pop() || 'file';
      const fileSize = uploadedFile.size;
      const chosenCategory = (pendingCategoryRef.current || '').trim().toUpperCase();
      const chosenPriority = normalizePriorityLabel(pendingPriorityRef.current, 60);

      setUploading(true);
      try {
        const extractedText = await extractReadableTextFromFile(uploadedFile);

        let createdTopicId = null;
        const cleanTopicTitle = fileName.replace(/\.[^/.]+$/, '').trim() || fileName;
        let matchedProfileId = null;
        if (chosenCategory) {
          try {
            const backendProfiles = filterItemsByCurrentUser(
              await getExamProfiles().catch(() => [])
            );
            if (Array.isArray(backendProfiles) && backendProfiles.length > 0) {
              const foundBackend = backendProfiles.find((p) => {
                const rawName = String(p?.examName || '').trim().toUpperCase();
                return rawName === chosenCategory || rawName.startsWith(`${chosenCategory} `);
              });
              if (foundBackend && Number(foundBackend.profileId) > 0) {
                matchedProfileId = Number(foundBackend.profileId);
              }
            }
          } catch (err) {
            void err;
          }
        }

        const baseTopicPayload = {
          topicName: cleanTopicTitle,
          description: chosenCategory
            ? `${chosenCategory} study topic`
            : 'Uploaded study topic',
        };

        try {
          const savedTopic = await createTopic(
            matchedProfileId
              ? { ...baseTopicPayload, examProfile: { profileId: matchedProfileId } }
              : baseTopicPayload
          );
          createdTopicId = savedTopic?.topicId ?? savedTopic?.id ?? null;
        } catch (err) {
          void err;
          if (matchedProfileId) {
            try {
              const savedTopic = await createTopic(baseTopicPayload);
              createdTopicId = savedTopic?.topicId ?? savedTopic?.id ?? null;
            } catch (retryErr) {
              void retryErr;
            }
          }
        }

        const savedMaterial = await uploadMaterialFile(uploadedFile, {
          topicId: createdTopicId,
          courseCode: chosenCategory || 'FILE',
          extractedText,
        });
        const resolvedId = savedMaterial?.materialId ?? savedMaterial?.id ?? Date.now();

        if (chosenCategory) {
          const updatedCatMap = { ...categoryMap, [String(resolvedId)]: chosenCategory };
          setCategoryMap(updatedCatMap);
          writeSavedCategoriesMap(updatedCatMap);
          window.dispatchEvent(
            new CustomEvent('examerp:categories-updated', { detail: updatedCatMap })
          );
        }

        const updatedPrioMap = { ...priorityMap, [String(resolvedId)]: chosenPriority };
        setPriorityMap(updatedPrioMap);
        writeSavedPrioritiesMap(updatedPrioMap);
        window.dispatchEvent(
          new CustomEvent('examerp:priorities-updated', { detail: updatedPrioMap })
        );

        const newMaterialItem = mapMaterialItem(
          {
            ...savedMaterial,
            materialId: resolvedId,
            courseCode: chosenCategory || savedMaterial.courseCode || '',
            priority: chosenPriority,
            fileName: savedMaterial.fileName || fileName,
            fileType: savedMaterial.fileType || fileExtension,
            fileSize: savedMaterial.fileSize ?? fileSize,
            extractedText: savedMaterial.extractedText || extractedText,
          },
          resolvedId
        );

        const finalItem = {
          ...newMaterialItem,
          topicId: savedMaterial?.topicId ?? createdTopicId ?? null,
          code: chosenCategory,
          priority: chosenPriority,
          rawFile: uploadedFile,
        };
        setMaterials((prev) => {
          const exists = prev.some((m) => m.id === finalItem.id);
          return exists ? prev.map((m) => (m.id === finalItem.id ? finalItem : m)) : [finalItem, ...prev];
        });
        window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));

        if (onAddMaterial) {
          onAddMaterial(finalItem);
        }
      } catch (error) {
        console.error('Error saving material:', error);
        alert('Failed to save file to database.');
      } finally {
        setUploading(false);
        e.target.value = '';
      }
    }
  };

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((item) => {
      if (selectedCategory !== 'ALL' && String(item.code || '').toUpperCase() !== selectedCategory) {
        return false;
      }

      const priorityLabel = item.priority || 'Medium';
      if (activeTab === 'High priority' && priorityLabel !== 'High') return false;
      if (activeTab === 'Medium priority' && priorityLabel !== 'Medium') return false;
      if (activeTab === 'Low priority' && priorityLabel !== 'Low') return false;

      if (!q) return true;
      return (
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.code || '').toLowerCase().includes(q) ||
        String(item.material || '').toLowerCase().includes(q)
      );
    });
  }, [materials, searchQuery, activeTab, selectedCategory]);

  return (
    <div className="materials-view-wrapper">
      <input
        type="file"
        ref={fileInputRef}
        style={{ display: 'none' }}
        onChange={handleFileSelected}
        accept=".pdf,.doc,.docx,.txt,.md,.ppt,.pptx,.png,.jpg,.jpeg,.webp"
      />

      <div className="materials-container">
        <div className="materials-header">
          <div>
            <span className="materials-kicker">STUDY TOPICS &bull; KNOWLEDGE BASE</span>
            <h1 className="materials-title">Study topics</h1>
            <p className="materials-subtitle">Organize your learning, priorities, and study materials.</p>
          </div>
          <button
            className="add-material-btn"
            onClick={handleOpenAddTopicModal}
            disabled={uploading}
            type="button"
          >
            {uploading ? 'Uploading...' : '+ Add topic'}
          </button>
        </div>

        <div className="materials-search-bar-wrap">
          <input
            type="text"
            className="materials-search-input"
            placeholder="Search topics or subjects..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="materials-card">
          <div className="materials-filter-row">
            <div>
              <h2 className="materials-section-heading">Your study topics</h2>
              <p className="materials-section-sub">A little progress, every day.</p>
            </div>
            <div className="filter-pills-group">
              {PRIORITY_TABS.map((tab) => (
                <button
                  key={tab}
                  className={`filter-pill ${activeTab === tab ? 'active' : ''}`}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                >
                  {tab}
                </button>
              ))}
              <span className="topics-count-text">
                {loading ? 'Loading...' : `${filteredMaterials.length} topics`}
              </span>
            </div>
          </div>

          <div className="category-strip-row">
            <span className="category-strip-label">Categories:</span>
            <button
              type="button"
              className={`category-pill ${selectedCategory === 'ALL' ? 'active' : ''}`}
              onClick={() => setSelectedCategory('ALL')}
            >
              All subjects
            </button>
            {availableCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`category-pill ${selectedCategory === cat ? 'active' : ''}`}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
            <button
              type="button"
              className="category-add-pill"
              onClick={() => {
                setNewCategoryName('');
                setIsAddCategoryOpen(true);
              }}
            >
              + Add category
            </button>
          </div>

          <div className="materials-table-wrapper">
            <div className="materials-table-head">
              <div className="col-topic">TOPIC NAME</div>
              <div className="col-priority">PRIORITY</div>
              <div className="col-confidence">PROGRESS</div>
              <div className="col-status">ACTIONS</div>
            </div>

            <div className="materials-table-body">
              {loading ? (
                <p style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>Loading data from database...</p>
              ) : filteredMaterials.length === 0 ? (
                <p style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                  {searchQuery.trim() || activeTab !== 'All courses' || selectedCategory !== 'ALL'
                    ? 'No matching topics or materials found.'
                    : 'No materials found in the database.'}
                </p>
              ) : (
                filteredMaterials.map((item) => {
                  const priorityMeta = getPriorityMeta(item.priority);
                  return (
                    <div key={item.id} className="materials-table-row">
                      <div className="col-topic">
                        <select
                          className="course-code-select"
                          aria-label={`Category for ${item.name}`}
                          value={item.code}
                          onChange={(e) => handleAssignItemCategory(item.id, e.target.value)}
                        >
                          <option value="">No category</option>
                          {availableCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="topic-link-btn topic-meta-stack"
                          onClick={() => handleOpenPreview(item)}
                          title={`View ${item.name}`}
                        >
                          <span className="topic-name">{item.name}</span>
                          <span className="material-text">{item.material}</span>
                        </button>
                      </div>

                      <div className="col-priority">
                        <select
                          className={`priority-select ${priorityMeta.tone}`}
                          aria-label={`Priority for ${item.name}`}
                          value={priorityMeta.label}
                          onChange={(e) => handleAssignItemPriority(item.id, e.target.value)}
                        >
                          <option value="High">• High</option>
                          <option value="Medium">• Medium</option>
                          <option value="Low">• Low</option>
                        </select>
                      </div>

                      <div className="col-confidence">
                        <div className="confidence-bar-wrapper">
                          <div
                            className="confidence-fill"
                            style={{ width: `${item.confidence}%` }}
                          ></div>
                          <div
                            className="confidence-thumb"
                            style={{ left: `${item.confidence}%` }}
                          ></div>
                        </div>
                        <span className="confidence-percentage">{item.confidence}%</span>
                      </div>

                      <div className="col-status" style={{ gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="mat-view-btn"
                          onClick={() => handleOpenPreview(item)}
                          title={`Preview ${item.name}`}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="mat-delete-btn"
                          onClick={() => handleDeleteMaterial(item)}
                          title={`Delete ${item.name}`}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {isAddCategoryOpen && (
        <div
          className="mat-cat-modal-backdrop"
          onClick={() => setIsAddCategoryOpen(false)}
        >
          <form
            className="mat-cat-modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateCategory}
          >
            <h3 style={{ margin: 0 }}>Add Category</h3>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Isulat ang subject o category code nga gusto nimo i-add.
            </p>

            <div className="mat-cat-field">
              <label>Category Name / Subject Code</label>
              <input
                type="text"
                required
                placeholder="e.g., IT317"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
              />
            </div>

            <div className="mat-cat-actions">
              <button
                type="button"
                className="filter-pill"
                onClick={() => setIsAddCategoryOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="add-material-btn">
                Add
              </button>
            </div>
          </form>
        </div>
      )}

      {isUploadCategoryModalOpen && (
        <div
          className="mat-cat-modal-backdrop"
          onClick={() => setIsUploadCategoryModalOpen(false)}
        >
          <form
            className="mat-cat-modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmUploadCategoryAndPickFile}
          >
            <h3 style={{ margin: 0 }}>Select Category &amp; Priority</h3>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Pilia daan ang priority ug category (optional) para sa bag-ong topic.
            </p>

            <div className="mat-cat-field">
              <label>Priority</label>
              <select
                value={draftUploadPriority}
                onChange={(e) => setDraftUploadPriority(e.target.value)}
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>

            <div className="mat-cat-field">
              <label>Category (optional)</label>
              <input
                type="text"
                placeholder="Type category or pick below"
                value={draftUploadCategory}
                onChange={(e) => setDraftUploadCategory(e.target.value)}
              />
            </div>

            {availableCategories.length > 0 && (
              <div className="mat-cat-quick-chips">
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className="mat-cat-chip"
                    onClick={() => setDraftUploadCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            <div className="mat-cat-actions">
              <button
                type="button"
                className="filter-pill"
                onClick={() => setIsUploadCategoryModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="add-material-btn">
                Choose File &rarr;
              </button>
            </div>
          </form>
        </div>
      )}

      <MaterialPreviewModal
        isOpen={Boolean(previewMaterial)}
        title={previewMaterial?.name}
        subtitle={previewMaterial?.material}
        courseCode={previewMaterial?.code}
        fileType={previewMaterial?.fileType}
        fileUrl={previewMaterial ? (previewMaterial.fileUrl || getMaterialViewUrl(previewMaterial.id)) : ''}
        loading={previewState.loading}
        error={previewState.error}
        blobUrl={previewState.blobUrl}
        contentType={previewState.contentType}
        textContent={previewState.textContent}
        extractedText={previewMaterial?.extractedText}
        onClose={handleClosePreview}
      />
    </div>
  );
}
