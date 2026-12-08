import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';
import {
  getMaterials,
  getTopics,
  createTopic,
  deleteMaterialApi,
  getExamProfiles,
  uploadMaterialFile,
  fetchMaterialPreview,
  getMaterialViewUrl,
  updateTopicCompletion,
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
  const [togglingTopicId, setTogglingTopicId] = useState(null);
  const [completionNotice, setCompletionNotice] = useState({ type: '', message: '' });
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
      const saved = priorityMap?.[id] || priorityMap?.[String(id)];
      if (saved === 'High' || saved === 'Medium' || saved === 'Low') {
        return saved;
      }
      return normalizePriorityLabel(explicitPriority, confidence);
    },
    [priorityMap]
  );

  const mapMaterialItem = useCallback(
    (item, fallbackId = Date.now(), topicMap = new Map()) => {
      const id = item.materialId ?? item.id ?? fallbackId;
      const confidence = resolveMaterialConfidence({ ...item, id });
      const code = resolveCategoryCode(id, item.courseCode);
      const priority = resolvePriorityLabel(id, confidence, item.priority);
      const matchedTopic = item.topicId != null ? topicMap.get(Number(item.topicId)) : null;
      const completed = Boolean(item.completed ?? matchedTopic?.completed);
      const rawType = String(item.fileType || '').toLowerCase();
      return {
        id,
        topicId: item.topicId ?? matchedTopic?.topicId ?? null,
        completed,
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
        status: completed ? 'Completed' : (confidence > 0 ? 'Assessed' : 'In progress'),
        statusClass: completed ? 'status-completed' : 'status-in-progress',
      };
    },
    [resolveCategoryCode, resolvePriorityLabel]
  );

  useEffect(() => {
    Promise.all([getMaterials(), getTopics().catch(() => [])])
      .then(([data, topicList]) => {
        const list = filterItemsByCurrentUser(Array.isArray(data) ? data : []);
        const topics = filterItemsByCurrentUser(Array.isArray(topicList) ? topicList : []);
        const topicMap = new Map();
        topics.forEach((t) => {
          const tid = Number(t?.topicId ?? t?.id);
          if (tid > 0) topicMap.set(tid, t);
        });
        const formattedMaterials = list.map((item, idx) =>
          mapMaterialItem(item, `mat-${idx}`, topicMap)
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
      getTopics()
        .then((topicList) => {
          const topics = filterItemsByCurrentUser(Array.isArray(topicList) ? topicList : []);
          const topicMap = new Map();
          topics.forEach((t) => {
            const tid = Number(t?.topicId ?? t?.id);
            if (tid > 0) topicMap.set(tid, t);
          });
          setMaterials((prev) =>
            prev.map((mat) => {
              const t = mat.topicId != null ? topicMap.get(Number(mat.topicId)) : null;
              if (!t) return mat;
              const completed = Boolean(t.completed);
              return {
                ...mat,
                completed,
                status: completed ? 'Completed' : (mat.confidence > 0 ? 'Assessed' : 'In progress'),
                statusClass: completed ? 'status-completed' : 'status-in-progress',
              };
            })
          );
        })
        .catch(() => {});
    };

    const unsubscribe = subscribeConfidenceUpdates(() => {
      setConfidenceTick((t) => t + 1);
      setMaterials((prev) =>
        prev.map((mat) => {
          const updatedConf = resolveMaterialConfidence(mat);
          return {
            ...mat,
            confidence: updatedConf,
            status: mat.completed ? 'Completed' : (updatedConf > 0 ? 'Assessed' : 'In progress'),
          };
        })
      );
    });
    window.addEventListener('examerp:topic-completion-updated', syncTopicState);
    return () => {
      unsubscribe();
      window.removeEventListener('examerp:topic-completion-updated', syncTopicState);
    };
  }, []);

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

    if (typeof onDeleteMaterial === 'function') {
      onDeleteMaterial(item.id);
    }
  };

  const handleToggleTopicCompleted = async (item) => {
    if (!item || togglingTopicId) return;
    const nextCompleted = !item.completed;
    let topicId = item.topicId;

    setTogglingTopicId(item.id);
    setCompletionNotice({ type: '', message: '' });
    try {
      if (!topicId) {
        const cleanTitle = String(item.name || 'Study Topic').replace(/\.[^/.]+$/, '').trim();
        const existingTopics = filterItemsByCurrentUser(await getTopics().catch(() => []));
        const matchedExisting = existingTopics.find(
          (t) => String(t?.topicName || '').trim().toLowerCase() === cleanTitle.toLowerCase()
        );
        if (matchedExisting) {
          topicId = matchedExisting.topicId ?? matchedExisting.id ?? null;
        } else {
          const created = await createTopic({
            topicName: cleanTitle,
            description: item.code ? `${item.code} study topic` : 'Study topic',
            materialId: item.id,
            completed: false,
          });
          topicId = created?.topicId ?? created?.id ?? null;
        }
      }

      if (topicId) {
        await updateTopicCompletion(topicId, nextCompleted);
      }

      setMaterials((prev) =>
        prev.map((m) =>
          m.id === item.id
            ? {
                ...m,
                topicId: topicId ?? m.topicId,
                completed: nextCompleted,
                status: nextCompleted ? 'Completed' : (m.confidence > 0 ? 'Assessed' : 'In progress'),
                statusClass: nextCompleted ? 'status-completed' : 'status-in-progress',
              }
            : m
        )
      );
      window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));
    } catch (err) {
      setCompletionNotice({
        type: 'error',
        message: err?.message || 'Schedule this topic in the Study Calendar first before marking it as completed.',
      });
      if (topicId && !item.topicId) {
        setMaterials((prev) =>
          prev.map((m) => (m.id === item.id ? { ...m, topicId } : m))
        );
      }
    } finally {
      setTogglingTopicId(null);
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

  const isInlinePreviewable = (fileType = '', fileName = '', contentType = '') => {
    const ct = String(contentType || '').toLowerCase();
    if (ct.includes('pdf') || ct.startsWith('image/') || ct.startsWith('text/')) {
      return true;
    }
    const ext = String(fileType || fileName.split('.').pop() || '').toLowerCase();
    return ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'txt', 'md'].includes(ext);
  };

  const isImageType = (fileType = '', fileName = '', contentType = '') => {
    const ct = String(contentType || '').toLowerCase();
    if (ct.startsWith('image/')) {
      return true;
    }
    const ext = String(fileType || fileName.split('.').pop() || '').toLowerCase();
    return ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext);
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
          code: chosenCategory,
          priority: chosenPriority,
          rawFile: uploadedFile,
        };
        setMaterials((prev) => [finalItem, ...prev]);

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
      <style>{`
        .materials-view-wrapper { width: 100%; max-width: 100%; box-sizing: border-box; display: flex; flex-direction: column; }
        .materials-container { width: 100% !important; max-width: 100% !important; margin: 0 !important; padding: 0; box-sizing: border-box; }
        .materials-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; width: 100%; gap: 12px; flex-wrap: wrap; }
        .materials-kicker { font-size: 0.75rem; font-weight: 700; color: #4f46e5; letter-spacing: 0.05em; text-transform: uppercase; }
        .materials-title { font-size: 2rem; font-weight: 700; color: #0f172a; margin: 0.2rem 0; letter-spacing: -0.015em; }
        .materials-subtitle { font-size: 0.925rem; color: #64748b; margin: 0; font-weight: 400; }
        .add-material-btn { background-color: #4f46e5; color: #ffffff; border: none; padding: 0.75rem 1.35rem; border-radius: 10px; font-weight: 600; font-size: 0.9rem; cursor: pointer; white-space: nowrap; }
        .add-material-btn:disabled { opacity: 0.65; cursor: not-allowed; }

        .materials-search-bar-wrap { margin-bottom: 1.25rem; width: 100%; }
        .materials-search-input {
          width: 100%;
          box-sizing: border-box;
          padding: 0.75rem 1rem;
          border-radius: 12px;
          border: 1px solid #e2e8f0;
          background-color: #ffffff;
          color: #0f172a;
          font-size: 0.9rem;
          outline: none;
        }
        .materials-search-input:focus { border-color: #4f46e5; }
        .materials-search-input::placeholder { color: #94a3b8; }

        .materials-card { background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 1.75rem 2.25rem; width: 100% !important; max-width: 100% !important; box-sizing: border-box; }
        .materials-filter-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.25rem; width: 100%; gap: 12px; flex-wrap: wrap; }
        .materials-section-heading { font-size: 1.05rem; font-weight: 700; color: #0f172a; margin: 0; }
        .materials-section-sub { font-size: 0.8rem; color: #64748b; margin: 2px 0 0; }
        .filter-pills-group { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
        .filter-pill { background-color: #f8fafc; color: #64748b; border: 1px solid #e2e8f0; padding: 0.42rem 1rem; border-radius: 8px; font-size: 0.82rem; font-weight: 600; cursor: pointer; }
        .filter-pill.active { background-color: #eef2ff; color: #4f46e5; border-color: #c7d2fe; }

        .category-strip-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid #f1f5f9; }
        .category-strip-label { font-size: 0.75rem; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; margin-right: 4px; }
        .category-pill { background-color: transparent; color: #475569; border: 1px solid #cbd5e1; padding: 0.32rem 0.8rem; border-radius: 999px; font-size: 0.78rem; font-weight: 700; cursor: pointer; }
        .category-pill.active { background-color: #4f46e5; color: #ffffff; border-color: #4f46e5; }
        .category-add-pill { background-color: transparent; color: #4f46e5; border: 1px dashed #6366f1; padding: 0.32rem 0.8rem; border-radius: 999px; font-size: 0.78rem; font-weight: 700; cursor: pointer; }

        .topics-count-text { font-size: 0.85rem; color: #64748b; font-weight: 500; white-space: nowrap; }
        .materials-table-wrapper { width: 100%; display: flex; flex-direction: column; }
        .materials-table-head { display: grid; grid-template-columns: 2.2fr 1fr 1.8fr 1.3fr; padding-bottom: 1rem; border-bottom: 1px solid #f1f5f9; font-size: 0.75rem; font-weight: 700; color: #64748b; letter-spacing: 0.05em; text-transform: uppercase; }
        .materials-table-row { display: grid; grid-template-columns: 2.2fr 1fr 1.8fr 1.3fr; align-items: center; padding: 1.2rem 0; border-bottom: 1px solid #f8fafc; gap: 12px; }
        .materials-table-row:last-child { border-bottom: none; }
        .col-topic { display: flex; align-items: center; gap: 12px; min-width: 0; }
        .course-code-select { font-size: 0.75rem; font-weight: 700; color: #4f46e5; background-color: #eef2ff; border: 1px solid #c7d2fe; padding: 4px 8px; border-radius: 6px; flex-shrink: 0; cursor: pointer; }
        .topic-meta-stack { display: flex; flex-direction: column; min-width: 0; }
        .topic-name { font-size: 0.95rem; font-weight: 700; color: #0f172a; }
        .material-text { font-size: 0.8rem; color: #64748b; font-weight: 500; margin-top: 2px; }

        .priority-select {
          font-size: 0.76rem;
          font-weight: 700;
          padding: 4px 10px;
          border-radius: 999px;
          border: 1px solid transparent;
          cursor: pointer;
          outline: none;
        }
        .priority-select.high { background-color: rgba(245, 158, 11, 0.16); color: #d97706; border-color: rgba(245, 158, 11, 0.35); }
        .priority-select.medium { background-color: #eef2ff; color: #4f46e5; border-color: #c7d2fe; }
        .priority-select.low { background-color: rgba(16, 185, 129, 0.16); color: #059669; border-color: rgba(16, 185, 129, 0.35); }
        .course-code-select option,
        .priority-select option,
        .mat-cat-field select option {
          background-color: #ffffff;
          color: #0f172a;
        }

        .col-confidence { display: flex; align-items: center; gap: 14px; padding-right: 1.5rem; }
        .confidence-bar-wrapper { flex: 1; height: 6px; background-color: #e2e8f0; border-radius: 3px; position: relative; display: flex; align-items: center; }
        .confidence-fill { height: 100%; background-color: #4f46e5; border-radius: 3px; }
        .confidence-thumb { position: absolute; width: 14px; height: 14px; background-color: #4f46e5; border-radius: 50%; transform: translateX(-50%); box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.15); }
        .confidence-percentage { font-size: 0.85rem; font-weight: 700; color: #0f172a; min-width: 35px; }
        .col-status { display: flex; align-items: center; justify-content: flex-start; gap: 8px; flex-wrap: wrap; }
        .status-badge { font-size: 0.75rem; font-weight: 600; padding: 6px 12px; border-radius: 6px; text-align: center; box-sizing: border-box; white-space: nowrap; }
        .status-in-progress { background-color: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }
        .mat-delete-btn { background: transparent; border: 1px solid rgba(239, 68, 68, 0.35); color: #ef4444; font-size: 0.74rem; font-weight: 700; padding: 5px 10px; border-radius: 6px; cursor: pointer; white-space: nowrap; }
        .mat-delete-btn:hover { background: rgba(239, 68, 68, 0.1); }

        .mat-cat-modal-backdrop { position: fixed; inset: 0; background: rgba(2, 6, 23, 0.65); display: flex; align-items: center; justify-content: center; z-index: 1200; padding: 16px; }
        .mat-cat-modal-card { width: 100%; max-width: 420px; background: #ffffff; color: #0f172a; border-radius: 16px; padding: 20px; box-shadow: 0 20px 40px rgba(0, 0, 0, 0.28); display: flex; flex-direction: column; gap: 14px; }
        .mat-cat-field { display: flex; flex-direction: column; gap: 6px; }
        .mat-cat-field label { font-size: 0.8rem; font-weight: 600; }
        .mat-cat-field input, .mat-cat-field select { padding: 9px 11px; border-radius: 9px; border: 1px solid #cbd5e1; font-size: 0.88rem; }
        .mat-cat-quick-chips { display: flex; gap: 6px; flex-wrap: wrap; }
        .mat-cat-chip { padding: 4px 10px; border-radius: 999px; border: 1px solid #cbd5e1; background: transparent; color: inherit; font-size: 0.75rem; font-weight: 700; cursor: pointer; }
        .mat-cat-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }

        .app-container.dark .materials-title,
        .app-container.dark .materials-section-heading,
        body.dark-mode .materials-title,
        body.dark-mode .materials-section-heading,
        [data-theme="dark"] .materials-title,
        [data-theme="dark"] .materials-section-heading {
          color: #f8fafc;
        }
        .app-container.dark .materials-subtitle,
        .app-container.dark .materials-section-sub,
        .app-container.dark .category-strip-label,
        body.dark-mode .materials-subtitle,
        body.dark-mode .materials-section-sub,
        [data-theme="dark"] .materials-subtitle,
        [data-theme="dark"] .materials-section-sub,
        .app-container.dark .topics-count-text,
        body.dark-mode .topics-count-text,
        [data-theme="dark"] .topics-count-text,
        .app-container.dark .materials-table-head,
        body.dark-mode .materials-table-head,
        [data-theme="dark"] .materials-table-head {
          color: #cbd5e1;
        }
        .app-container.dark .materials-search-input,
        body.dark-mode .materials-search-input,
        [data-theme="dark"] .materials-search-input {
          background-color: #0f172a;
          color: #f8fafc;
          border-color: #1e293b;
        }
        .app-container.dark .materials-card,
        .app-container.dark .mat-cat-modal-card,
        body.dark-mode .materials-card,
        [data-theme="dark"] .materials-card {
          background-color: #0f172a;
          color: #f8fafc;
          border-color: #1e293b;
        }
        .app-container.dark .mat-cat-field input,
        .app-container.dark .mat-cat-field select {
          background-color: #0b1020;
          color: #f8fafc;
          border-color: #334155;
        }
        .app-container.dark .category-strip-row,
        .app-container.dark .materials-table-head,
        body.dark-mode .materials-table-head,
        [data-theme="dark"] .materials-table-head,
        .app-container.dark .materials-table-row,
        body.dark-mode .materials-table-row,
        [data-theme="dark"] .materials-table-row {
          border-color: #1e293b;
        }
        .app-container.dark .filter-pill,
        body.dark-mode .filter-pill,
        [data-theme="dark"] .filter-pill {
          background-color: #1e293b;
          color: #e2e8f0;
          border-color: #334155;
        }
        .app-container.dark .filter-pill.active,
        body.dark-mode .filter-pill.active,
        [data-theme="dark"] .filter-pill.active {
          background-color: rgba(99, 102, 241, 0.24);
          color: #e0e7ff;
          border-color: rgba(129, 140, 248, 0.5);
        }
        .app-container.dark .category-pill,
        .app-container.dark .mat-cat-chip {
          color: #cbd5e1;
          border-color: #334155;
        }
        .app-container.dark .category-pill.active {
          background-color: #4f46e5;
          color: #ffffff;
          border-color: #4f46e5;
        }
        .app-container.dark .category-add-pill {
          color: #c7d2fe;
          border-color: rgba(129, 140, 248, 0.55);
        }
        .app-container.dark .course-code-select,
        body.dark-mode .course-code-select,
        [data-theme="dark"] .course-code-select {
          background-color: rgba(99, 102, 241, 0.22);
          color: #c7d2fe;
          border-color: rgba(129, 140, 248, 0.45);
          color-scheme: dark;
        }
        .app-container.dark .priority-select,
        body.dark-mode .priority-select,
        [data-theme="dark"] .priority-select,
        .app-container.dark .mat-cat-field select,
        body.dark-mode .mat-cat-field select,
        [data-theme="dark"] .mat-cat-field select {
          color-scheme: dark;
        }
        .app-container.dark .priority-select.high,
        body.dark-mode .priority-select.high,
        [data-theme="dark"] .priority-select.high {
          color: #fbbf24;
        }
        .app-container.dark .priority-select.medium,
        body.dark-mode .priority-select.medium,
        [data-theme="dark"] .priority-select.medium {
          background-color: rgba(99, 102, 241, 0.22);
          color: #c7d2fe;
          border-color: rgba(129, 140, 248, 0.45);
        }
        .app-container.dark .priority-select.low,
        body.dark-mode .priority-select.low,
        [data-theme="dark"] .priority-select.low {
          color: #34d399;
        }
        .app-container.dark .course-code-select option,
        body.dark-mode .course-code-select option,
        [data-theme="dark"] .course-code-select option,
        .app-container.dark .priority-select option,
        body.dark-mode .priority-select option,
        [data-theme="dark"] .priority-select option,
        .app-container.dark .mat-cat-field select option,
        body.dark-mode .mat-cat-field select option,
        [data-theme="dark"] .mat-cat-field select option {
          background-color: #0f172a;
          color: #f8fafc;
        }
        .app-container.dark .topic-name,
        body.dark-mode .topic-name,
        [data-theme="dark"] .topic-name,
        .app-container.dark .confidence-percentage,
        body.dark-mode .confidence-percentage,
        [data-theme="dark"] .confidence-percentage {
          color: #f8fafc;
        }
        .app-container.dark .material-text,
        body.dark-mode .material-text,
        [data-theme="dark"] .material-text {
          color: #94a3b8;
        }
        .app-container.dark .confidence-bar-wrapper,
        body.dark-mode .confidence-bar-wrapper,
        [data-theme="dark"] .confidence-bar-wrapper {
          background-color: #334155;
        }
        .app-container.dark .status-badge,
        .app-container.dark .status-in-progress,
        body.dark-mode .status-badge,
        body.dark-mode .status-in-progress,
        [data-theme="dark"] .status-badge,
        [data-theme="dark"] .status-in-progress {
          background-color: #1e293b;
          color: #f1f5f9;
          border-color: #475569;
        }

        .status-badge.status-completed {
          background-color: rgba(16, 185, 129, 0.14);
          color: #059669;
          border-color: rgba(16, 185, 129, 0.35);
        }
        .mat-complete-toggle {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: 999px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #334155;
          font-size: 0.72rem;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .mat-complete-toggle:hover {
          border-color: #4f46e5;
          color: #4f46e5;
        }
        .mat-complete-toggle.is-done {
          background: rgba(16, 185, 129, 0.14);
          border-color: rgba(16, 185, 129, 0.45);
          color: #059669;
        }
        .mat-view-btn {
          padding: 4px 10px;
          border-radius: 8px;
          border: 1px solid rgba(79, 61, 245, 0.3);
          background: rgba(79, 61, 245, 0.08);
          color: #4f3df5;
          font-size: 0.74rem;
          font-weight: 700;
          cursor: pointer;
        }
        .mat-view-btn:hover {
          background: rgba(79, 61, 245, 0.16);
        }
        .topic-link-btn {
          background: none;
          border: none;
          padding: 0;
          margin: 0;
          text-align: left;
          cursor: pointer;
          color: inherit;
          font: inherit;
        }
        .topic-link-btn:hover .topic-name {
          color: #4f3df5;
          text-decoration: underline;
        }
        .mat-preview-modal {
          width: min(920px, 94vw);
          height: min(86vh, 780px);
          background: #ffffff;
          color: #1e293b;
          border-radius: 16px;
          border: 1px solid #e2e8f0;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28);
        }
        .mat-preview-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 14px 18px;
          background: #ffffff;
          color: #0f172a;
          border-bottom: 1px solid #e2e8f0;
        }
        .mat-preview-body {
          flex: 1;
          min-height: 0;
          background: #f8fafc;
          color: #1e293b;
          display: flex;
          align-items: stretch;
          justify-content: center;
          padding: 12px;
          overflow: auto;
        }
        .mat-preview-frame {
          width: 100%;
          height: 100%;
          border: none;
          border-radius: 8px;
          background: #ffffff;
          color-scheme: light;
        }
        .mat-preview-text {
          width: 100%;
          margin: 0;
          padding: 18px 22px;
          background: #ffffff;
          color: #1e293b;
          border-radius: 8px;
          border: 1px solid #e2e8f0;
          white-space: pre-wrap;
          font-family: inherit;
          font-size: 0.9rem;
          line-height: 1.6;
          overflow: auto;
        }
        .mat-preview-img {
          max-width: 100%;
          max-height: 100%;
          margin: auto;
          object-fit: contain;
          border-radius: 8px;
        }
        @media (max-width: 768px) {
          .materials-header { flex-direction: column; align-items: stretch; gap: 14px; margin-bottom: 1.25rem; }
          .materials-title { font-size: 1.5rem; }
          .add-material-btn { width: 100%; text-align: center; }
          .materials-card { padding: 1.25rem 1rem; border-radius: 12px; }
          .materials-filter-row { flex-wrap: wrap; gap: 10px; margin-bottom: 1.25rem; }
          .materials-table-head { display: none; }
          .materials-table-row { grid-template-columns: 1fr; gap: 10px; padding: 1rem 0; border-bottom: 1px solid #e2e8f0; }
          .app-container.dark .materials-table-row,
          body.dark-mode .materials-table-row,
          [data-theme="dark"] .materials-table-row { border-bottom-color: #1e293b; }
          .col-topic { flex-wrap: wrap; gap: 8px; }
          .col-confidence { padding-right: 0; gap: 12px; }
          .col-status { justify-content: flex-start; }
          .status-badge { max-width: fit-content; }
        }
      `}</style>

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
            {completionNotice.message && (
              <div
                style={{
                  margin: '0 0 1rem',
                  padding: '0.75rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: '#dc2626',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <span>{completionNotice.message}</span>
                <button
                  type="button"
                  onClick={() => setCompletionNotice({ type: '', message: '' })}
                  style={{ background: 'none', border: 'none', color: '#dc2626', fontWeight: 700, cursor: 'pointer' }}
                >
                  Dismiss
                </button>
              </div>
            )}
            <div className="materials-table-head">
              <div className="col-topic">TOPIC NAME</div>
              <div className="col-priority">PRIORITY</div>
              <div className="col-confidence">PROGRESS</div>
              <div className="col-status">STATUS</div>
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
                          className={`mat-complete-toggle ${item.completed ? 'is-done' : ''}`}
                          onClick={() => handleToggleTopicCompleted(item)}
                          disabled={togglingTopicId === item.id}
                          title={item.completed ? 'Click to mark in progress' : 'Mark topic as completed'}
                        >
                          <span>{item.completed ? '✓ Completed' : '○ Mark Completed'}</span>
                        </button>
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

      {previewMaterial && (
        <div
          className="mat-modal-backdrop"
          onClick={handleClosePreview}
          role="dialog"
          aria-modal="true"
        >
          <div className="mat-preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mat-preview-head">
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {previewMaterial.name}
                </strong>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  {previewMaterial.material}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <a
                  href={previewState.blobUrl || previewMaterial.fileUrl || getMaterialViewUrl(previewMaterial.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mat-view-btn"
                  style={{ textDecoration: 'none' }}
                >
                  Open in new tab
                </a>
                <button
                  type="button"
                  className="mat-btn-cancel"
                  onClick={handleClosePreview}
                >
                  Close
                </button>
              </div>
            </div>
            <div className="mat-preview-body">
              {previewState.loading ? (
                <p style={{ margin: 'auto', color: '#475569', fontWeight: 600 }}>Loading material preview...</p>
              ) : previewState.error ? (
                <div style={{ margin: 'auto', textAlign: 'center', padding: '2rem', maxWidth: '460px' }}>
                  <p style={{ margin: '0 0 1rem', color: '#dc2626', fontWeight: 600 }}>
                    {previewState.error}
                  </p>
                  <a
                    href={previewMaterial.fileUrl || getMaterialViewUrl(previewMaterial.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mat-view-btn"
                    style={{ textDecoration: 'none' }}
                  >
                    Try opening directly
                  </a>
                </div>
              ) : isImageType(previewMaterial.fileType, previewMaterial.name, previewState.contentType) ? (
                <img
                  src={previewState.blobUrl}
                  alt={previewMaterial.name}
                  className="mat-preview-img"
                />
              ) : String(previewState.contentType || '').toLowerCase().startsWith('text/') ? (
                <pre className="mat-preview-text">{previewState.textContent}</pre>
              ) : isInlinePreviewable(previewMaterial.fileType, previewMaterial.name, previewState.contentType) ? (
                <iframe
                  title={previewMaterial.name}
                  src={previewState.blobUrl}
                  className="mat-preview-frame"
                />
              ) : (
                <div style={{ margin: 'auto', textAlign: 'center', padding: '2rem', maxWidth: '420px' }}>
                  <p style={{ margin: '0 0 1rem', color: '#1e293b', fontWeight: 600 }}>
                    Inline browser preview is not supported for .{previewMaterial.fileType || 'this'} files.
                  </p>
                  <a
                    href={previewState.blobUrl || getMaterialViewUrl(previewMaterial.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={previewMaterial.name}
                    className="mat-btn-confirm"
                    style={{ display: 'inline-block', textDecoration: 'none' }}
                  >
                    Download / Open File
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}