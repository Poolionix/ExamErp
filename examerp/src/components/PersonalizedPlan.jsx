import { useMemo, useState, useEffect } from 'react';
import {
  getItemConfidence,
  subscribeConfidenceUpdates,
} from '../utils/confidenceStore';
import { readUserJson } from '../utils/userStorage';
import './PersonalizedPlan.css';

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
  if (confidence <= 35) return 'High';
  if (confidence > 0) {
    return confidence < 75 ? 'Medium' : 'Low';
  }
  const id = item?.materialId ?? item?.id;
  const saved = priorityMap?.[id] || priorityMap?.[String(id)];
  if (saved === 'High' || saved === 'Medium' || saved === 'Low') return saved;
  if (item?.priority === 'High' || item?.priority === 'Medium' || item?.priority === 'Low') {
    return item.priority;
  }
  return 'Medium';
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
