import { getUserStorageKey, readUserJson, writeUserJson } from './userStorage';

const CONFIDENCE_STORAGE_KEY = 'examerp_confidence_by_item_v1';
const CONFIDENCE_EVENT_NAME = 'examerp:confidence-updated';

export function makeItemKey(kind = 'material', id) {
    return `${kind}:${String(id ?? '')}`;
}

export function readConfidenceMap() {
    const parsed = readUserJson(CONFIDENCE_STORAGE_KEY, {});
    return parsed && typeof parsed === 'object' ? parsed : {};
}

export function writeConfidenceMap(nextMap) {
    writeUserJson(CONFIDENCE_STORAGE_KEY, nextMap);
    try {
        window.dispatchEvent(
            new CustomEvent(CONFIDENCE_EVENT_NAME, { detail: nextMap })
        );
    } catch (err) {
        void err;
    }
}

export function getItemConfidence(kind, id, fallbackValue = null) {
    const map = readConfidenceMap();
    const key = makeItemKey(kind, id);
    const entry = map[key];

    if (entry && typeof entry.confidence === 'number') {
        return Math.max(0, Math.min(100, Math.round(entry.confidence)));
    }

    if (typeof fallbackValue === 'number' && !Number.isNaN(fallbackValue)) {
        return Math.max(0, Math.min(100, Math.round(fallbackValue)));
    }

    return null;
}

export function recordQuizConfidence({
    kind = 'material',
    id,
    score,
    totalQuestions,
    directConfidence = null,
}) {
    let computed;

    if (typeof directConfidence === 'number' && !Number.isNaN(directConfidence)) {
        computed = directConfidence;
    } else {
        const safeTotal = Number(totalQuestions) || 0;
        const safeScore = Number(score) || 0;
        computed = safeTotal > 0 ? (safeScore / safeTotal) * 100 : 0;
    }

    const rounded = Math.max(0, Math.min(100, Math.round(computed)));
    const map = readConfidenceMap();
    const key = makeItemKey(kind, id);

    const nextMap = {
        ...map,
        [key]: {
            confidence: rounded,
            score: Number(score) || 0,
            totalQuestions: Number(totalQuestions) || 0,
            updatedAt: new Date().toISOString(),
        },
    };

    writeConfidenceMap(nextMap);
    return rounded;
}

export function subscribeConfidenceUpdates(onChange) {
    const handleCustom = (e) => {
        onChange(e.detail || readConfidenceMap());
    };
    const handleStorage = (e) => {
        if (e.key === getUserStorageKey(CONFIDENCE_STORAGE_KEY)) {
            onChange(readConfidenceMap());
        }
    };

    window.addEventListener(CONFIDENCE_EVENT_NAME, handleCustom);
    window.addEventListener('storage', handleStorage);

    return () => {
        window.removeEventListener(CONFIDENCE_EVENT_NAME, handleCustom);
        window.removeEventListener('storage', handleStorage);
    };
}