import { useMemo, useState, useEffect } from 'react';
import {
  getItemConfidence,
  subscribeConfidenceUpdates,
} from '../utils/confidenceStore';
import { readUserJson } from '../utils/userStorage';

const TOPIC_PRIORITIES_STORAGE_KEY = 'examerp_topic_priorities_v1';
const TOPIC_CATEGORIES_STORAGE_KEY = 'examerp_topic_categories_v1';

function readSavedPrioritiesMap() {
  const parsed = readUserJson(TOPIC_PRIORITIES_STORAGE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function readSavedCategoriesMap() {
  const parsed = readUserJson(TOPIC_CATEGORIES_STORAGE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function resolveTopicConfidence(item) {
  const id = item?.materialId ?? item?.id;
  const recorded = getItemConfidence('material', id, null);
  if (typeof recorded === 'number') return recorded;
  return 0;
}

function resolveTopicPriority(item, confidence, priorityMap) {
  const id = item?.materialId ?? item?.id;
  const saved = priorityMap?.[id] || priorityMap?.[String(id)];
  if (confidence <= 35) return 'High';
  if (saved === 'High' || saved === 'Medium' || saved === 'Low') return saved;
  if (item?.priority === 'High' || item?.priority === 'Medium' || item?.priority === 'Low') {
    return item.priority;
  }
  if (confidence < 75) return 'Medium';
  return 'Low';
}

function getPriorityRank(label) {
  if (label === 'High') return 0;
  if (label === 'Medium') return 1;
  return 2;
}

export default function PersonalizedPlan({ exams = [], setCurrentView }) {
  const [planModel, setPlanModel] = useState('adaptive');
  const [, setTick] = useState(0);
  const [priorityMap, setPriorityMap] = useState(() => readSavedPrioritiesMap());
  const [categoryMap, setCategoryMap] = useState(() => readSavedCategoriesMap());

  useEffect(() => {
    const syncStorage = () => {
      setPriorityMap(readSavedPrioritiesMap());
      setCategoryMap(readSavedCategoriesMap());
      setTick((t) => t + 1);
    };
    const unsubscribe = subscribeConfidenceUpdates(syncStorage);
    window.addEventListener('examerp:priorities-updated', syncStorage);
    window.addEventListener('examerp:categories-updated', syncStorage);
    window.addEventListener('storage', syncStorage);
    window.addEventListener('focus', syncStorage);
    return () => {
      unsubscribe();
      window.removeEventListener('examerp:priorities-updated', syncStorage);
      window.removeEventListener('examerp:categories-updated', syncStorage);
      window.removeEventListener('storage', syncStorage);
      window.removeEventListener('focus', syncStorage);
    };
  }, []);

  const plannedSteps = useMemo(() => {
    const list = Array.isArray(exams) ? exams : [];
    const mapped = list.map((item, idx) => {
      const id = item.materialId ?? item.id ?? `topic-${idx}`;
      const confidence = resolveTopicConfidence(item);
      const priority = resolveTopicPriority(item, confidence, priorityMap);
      const savedCat = categoryMap?.[id] || categoryMap?.[String(id)];
      const category =
        savedCat ||
        (item.code && String(item.code).toUpperCase() !== 'FILE' ? item.code : '');

      const guidance =
        priority === 'High'
          ? `Build your foundation with focused concept review (${confidence}% confidence), then complete a diagnostic quiz.`
          : priority === 'Medium'
            ? `Strengthen your progress (${confidence}% confidence) with timed practice and a quick review of key concepts.`
            : `Maintain mastery (${confidence}% confidence) with a short recap and periodic quiz checks.`;

      return {
        id,
        title: item.name || item.fileName || `Topic ${idx + 1}`,
        category,
        priority,
        confidence,
        guidance,
      };
    });

    if (planModel === 'balanced') {
      return [...mapped].sort((a, b) =>
        String(a.title).localeCompare(String(b.title))
      );
    }

    return [...mapped].sort((a, b) => {
      const pDiff = getPriorityRank(a.priority) - getPriorityRank(b.priority);
      if (pDiff !== 0) return pDiff;
      const cDiff = a.confidence - b.confidence;
      if (cDiff !== 0) return cDiff;
      return String(a.title).localeCompare(String(b.title));
    });
  }, [exams, priorityMap, categoryMap, planModel]);

  return (
    <div className="pplan-wrapper">
      <style>{`
        .pplan-wrapper { width: 100%; max-width: 100%; box-sizing: border-box; display: flex; flex-direction: column; gap: 18px; }
        .pplan-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
        .pplan-title { margin: 0; font-size: 2rem; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
        .pplan-subtitle { margin: 4px 0 0; font-size: 0.925rem; color: #64748b; }
        .pplan-select {
          padding: 9px 14px;
          border-radius: 10px;
          border: 1px solid #cbd5e1;
          background-color: #ffffff;
          color: #0f172a;
          font-size: 0.86rem;
          font-weight: 600;
          cursor: pointer;
          outline: none;
        }
        .pplan-select:focus { border-color: #4f46e5; }

        .pplan-blueprint-banner {
          background-color: #eef2ff;
          border: 1px solid #c7d2fe;
          border-radius: 14px;
          padding: 16px 20px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .pplan-blueprint-title { font-size: 0.92rem; font-weight: 700; color: #3730a3; display: flex; align-items: center; gap: 8px; }
        .pplan-blueprint-copy { margin: 0; font-size: 0.84rem; color: #4338ca; line-height: 1.45; }

        .pplan-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 18px;
        }
        .pplan-card {
          background-color: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          padding: 22px 24px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 14px;
          box-sizing: border-box;
        }
        .pplan-card-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
        .pplan-step-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 0.75rem;
          font-weight: 700;
          padding: 4px 10px;
          border-radius: 8px;
        }
        .pplan-step-pill.high { background-color: rgba(245, 158, 11, 0.15); color: #d97706; }
        .pplan-step-pill.medium { background-color: #eef2ff; color: #4f46e5; } 
        .pplan-step-pill.low { background-color: rgba(16, 185, 129, 0.15); color: #059669; }

        .pplan-cat-tag {
          font-size: 0.72rem;
          font-weight: 700;
          padding: 3px 9px;
          border-radius: 6px;
          background-color: #f1f5f9;
          color: #475569;
        }
        .pplan-topic-title { margin: 0; font-size: 1.15rem; font-weight: 800; color: #0f172a; }
        .pplan-topic-desc { margin: 0; font-size: 0.86rem; color: #64748b; line-height: 1.5; }
        .pplan-actions-row { display: flex; align-items: center; gap: 16px; margin-top: 4px; flex-wrap: wrap; }
        .pplan-start-link {
          background: transparent;
          border: none;
          padding: 0;
          color: #4f46e5;
          font-size: 0.88rem;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .pplan-start-link:hover { text-decoration: underline; }
        .pplan-secondary-link {
          background: transparent;
          border: none;
          padding: 0;
          color: #64748b;
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
        }
        .pplan-secondary-link:hover { color: #0f172a; }

        .pplan-empty-card {
          background-color: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          padding: 32px 24px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }
        .pplan-primary-btn {
          background-color: #4f46e5;
          color: #ffffff;
          border: none;
          padding: 9px 16px;
          border-radius: 10px;
          font-size: 0.86rem;
          font-weight: 700;
          cursor: pointer;
        }

        .app-container.dark .pplan-title,
        .app-container.dark .pplan-topic-title,
        body.dark-mode .pplan-title,
        body.dark-mode .pplan-topic-title { color: #f8fafc; }
        .app-container.dark .pplan-subtitle,
        .app-container.dark .pplan-topic-desc,
        .app-container.dark .pplan-secondary-link,
        body.dark-mode .pplan-subtitle,
        body.dark-mode .pplan-topic-desc { color: #94a3b8; }
        .app-container.dark .pplan-secondary-link:hover { color: #f8fafc; }
        .app-container.dark .pplan-select {
          background-color: #111827;
          color: #f8fafc;
          border-color: #273249;
        }
        .app-container.dark .pplan-blueprint-banner {
          background-color: rgba(49, 46, 129, 0.34);
          border-color: rgba(129, 140, 248, 0.35);
        }
        .app-container.dark .pplan-blueprint-title { color: #e0e7ff; }
        .app-container.dark .pplan-blueprint-copy { color: #c7d2fe; }
        .app-container.dark .pplan-card,
        .app-container.dark .pplan-empty-card {
          background-color: #111827;
          border-color: #1e293b;
        }
        .app-container.dark .pplan-step-pill.medium {
          background-color: rgba(99, 102, 241, 0.22);
          color: #c7d2fe;
        }
        .app-container.dark .pplan-cat-tag {
          background-color: #1e293b;
          color: #cbd5e1;
        }
        .app-container.dark .pplan-start-link { color: #a5b4fc; }

        @media (max-width: 820px) {
          .pplan-grid { grid-template-columns: 1fr; }
          .pplan-title { font-size: 1.55rem; }
        }
      `}</style>

      <div className="pplan-header">
        <div>
          <h1 className="pplan-title">Your personalized plan</h1>
          <p className="pplan-subtitle">A clear path from where you are to where you want to be.</p>
        </div>

        <select
          className="pplan-select"
          aria-label="Study plan strategy"
          value={planModel}
          onChange={(e) => setPlanModel(e.target.value)}
        >
          <option value="adaptive">ExamErp Adaptive</option>
          <option value="balanced">Balanced Study Model</option>
        </select>
      </div>

      <div className="pplan-blueprint-banner">
        <div className="pplan-blueprint-title">
          <span>✦</span>
          <span>Your weekly learning blueprint</span>
        </div>
        <p className="pplan-blueprint-copy">
          {planModel === 'adaptive'
            ? 'Recommendations based on your topic priority and confidence score. Higher-priority and lower-confidence topics are ordered first.'
            : 'Balanced order across your added study topics so you can review each material steadily.'}
        </p>
      </div>

      {plannedSteps.length === 0 ? (
        <div className="pplan-empty-card">
          <h3 style={{ margin: 0 }}>No study topics yet</h3>
          <p className="pplan-topic-desc">
            Add materials or topics in Study Topics first so your personalized plan can order them.
          </p>
          <button
            type="button"
            className="pplan-primary-btn"
            onClick={() => setCurrentView && setCurrentView('materials')}
          >
            Go to Study Topics &rarr;
          </button>
        </div>
      ) : (
        <div className="pplan-grid">
          {plannedSteps.map((step, idx) => {
            const toneClass = step.priority.toLowerCase();
            return (
              <div key={step.id} className="pplan-card">
                <div>
                  <div className="pplan-card-top">
                    <span className={`pplan-step-pill ${toneClass}`}>
                      Step {idx + 1} &bull; {step.priority} priority
                    </span>
                    {step.category && (
                      <span className="pplan-cat-tag">{step.category}</span>
                    )}
                  </div>

                  <h2 className="pplan-topic-title" style={{ marginTop: '12px' }}>
                    {step.title}
                  </h2>
                  <p className="pplan-topic-desc" style={{ marginTop: '6px' }}>
                    {step.guidance}
                  </p>
                </div>

                <div className="pplan-actions-row">
                  <button
                    type="button"
                    className="pplan-start-link"
                    onClick={() => setCurrentView && setCurrentView('quiz')}
                  >
                    Start studying <span>&rarr;</span>
                  </button>
                  <button
                    type="button"
                    className="pplan-secondary-link"
                    onClick={() => setCurrentView && setCurrentView('materials')}
                  >
                    View topic
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}