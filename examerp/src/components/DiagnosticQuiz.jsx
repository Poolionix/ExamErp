import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  completeStudyScheduleApi,
  createTopic,
  generateQuizFromFile,
  generateQuizFromMaterial,
  getStudentQuizHistory,
  getStudySchedules,
  getTopics,
  updateTopicCompletion,
} from '../services/api';
import {
  getItemConfidence,
  recordQuizConfidence,
  subscribeConfidenceUpdates,
} from '../utils/confidenceStore';
import { getStoredUserId, readUserJson } from '../utils/userStorage';
import './DiagnosticQuiz.css';

const TOPIC_CATEGORIES_STORAGE_KEY = 'examerp_topic_categories_v1';

function formatAttemptDateTime(isoValue) {
  if (!isoValue) return 'Just now';
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) return String(isoValue);
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function resolveScoreTone(pct) {
  if (pct >= 80) return 'high';
  if (pct >= 50) return 'mid';
  return 'low';
}

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];

const FALLBACK_QUESTIONS = [
  {
    id: 1,
    question: "Which algorithm guarantees the shortest path in an unweighted graph?",
    options: [
      { key: 'A', text: 'Breadth-first search' },
      { key: 'B', text: 'Depth-first search' },
      { key: 'C', text: "Dijkstra's algorithm" },
      { key: 'D', text: "Kruskal's algorithm" }
    ],
    answer: 'A',
    explanation: ''
  },
  {
    id: 2,
    question: "What is the time complexity of binary search in a sorted array?",
    options: [
      { key: 'A', text: 'O(n)' },
      { key: 'B', text: 'O(log n)' },
      { key: 'C', text: 'O(n^2)' },
      { key: 'D', text: 'O(1)' }
    ],
    answer: 'B',
    explanation: ''
  }
];

function normalizeGeneratedQuestions(apiData) {
  const rawList =
    apiData?.quiz?.questions ||
    apiData?.questions ||
    (Array.isArray(apiData?.quiz) ? apiData.quiz : null) ||
    (Array.isArray(apiData) ? apiData : []);

  if (!Array.isArray(rawList) || rawList.length === 0) {
    return [];
  }

  return rawList.map((item, idx) => {
    const rawOptions = Array.isArray(item.options) ? item.options : [];
    const formattedOptions = rawOptions.map((opt, optIdx) => {
      if (typeof opt === 'object' && opt !== null) {
        return {
          key: opt.key || OPTION_KEYS[optIdx] || String(optIdx + 1),
          text: opt.text || opt.label || opt.value || String(opt)
        };
      }
      return {
        key: OPTION_KEYS[optIdx] || String(optIdx + 1),
        text: String(opt)
      };
    });

    let normalizedAnswer = item.answer || '';
    const matchedByText = formattedOptions.find(
      (o) => o.text.trim().toLowerCase() === String(normalizedAnswer).trim().toLowerCase()
    );
    if (matchedByText) {
      normalizedAnswer = matchedByText.key;
    } else if (typeof normalizedAnswer === 'string' && normalizedAnswer.length > 1) {
      const letterMatch = normalizedAnswer.trim().match(/\b([A-F])\b/i);
      if (letterMatch) {
        normalizedAnswer = letterMatch[1].toUpperCase();
      }
    }

    return {
      id: item.id ?? idx + 1,
      question: item.question || `Question ${idx + 1}`,
      options: formattedOptions,
      answer: normalizedAnswer,
      explanation: item.explanation || '',
      sourceQuote: item.sourceQuote || ''
    };
  });
}

function isAnswerCorrect(pickedKey, correctKey) {
  if (!pickedKey || !correctKey) return false;
  return String(pickedKey).trim().toUpperCase() === String(correctKey).trim().toUpperCase();
}

function getMaterialId(item) {
  return item?.materialId ?? item?.id ?? '';
}

function resolveQuizConfidence(item) {
  const id = getMaterialId(item);
  const stored = getItemConfidence('material', id, null);
  if (typeof stored === 'number') {
    return stored;
  }
  return 0;
}

function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Number(totalSeconds) || 0);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function DiagnosticQuizView({ exams, onCompleteQuiz }) {
  const safeExams = Array.isArray(exams) ? exams : [];

  const [viewState, setViewState] = useState('list');
  const [selectedTopic, setSelectedTopic] = useState(null);
  const [, setConfidenceRevision] = useState(0);

  const [numItems, setNumItems] = useState(5);
  const [difficulty, setDifficulty] = useState('Medium');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(10);

  const [questions, setQuestions] = useState(FALLBACK_QUESTIONS);
  const [quizSource, setQuizSource] = useState('LOCAL_FALLBACK');
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [quizError, setQuizError] = useState('');

  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);
  const [userAnswers, setUserAnswers] = useState({});
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [timedOut, setTimedOut] = useState(false);
  const [linkedTopic, setLinkedTopic] = useState(null);
  const [isScheduledInCalendar, setIsScheduledInCalendar] = useState(false);
  const [matchingScheduleIds, setMatchingScheduleIds] = useState([]);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [markingTopicComplete, setMarkingTopicComplete] = useState(false);
  const [topicMarkedNotice, setTopicMarkedNotice] = useState('');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [quizHistory, setQuizHistory] = useState([]);
  const [quizHistoryLoading, setQuizHistoryLoading] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('');

  const userAnswersRef = useRef({});
  const finishQuizRef = useRef(null);

  useEffect(() => {
    const unsubscribe = subscribeConfidenceUpdates(() => {
      setConfidenceRevision((r) => r + 1);
    });
    return unsubscribe;
  }, []);

  const loadQuizHistory = useCallback(() => {
    const uid = getStoredUserId();
    if (!uid) {
      setQuizHistory([]);
      setQuizHistoryLoading(false);
      return;
    }
    setQuizHistoryLoading(true);
    getStudentQuizHistory({}, uid)
      .then((rows) => {
        setQuizHistory(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        setQuizHistory([]);
      })
      .finally(() => {
        setQuizHistoryLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!isHistoryOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setIsHistoryOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('examerp:quiz-history-updated', loadQuizHistory);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('examerp:quiz-history-updated', loadQuizHistory);
    };
  }, [isHistoryOpen, loadQuizHistory]);

  const filteredQuizHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return quizHistory;
    const categoryMap = readUserJson(TOPIC_CATEGORIES_STORAGE_KEY, {});
    return quizHistory.filter((item) => {
      const matKey = item?.materialId != null ? String(item.materialId) : '';
      const mappedCat = matKey && Object.prototype.hasOwnProperty.call(categoryMap, matKey)
        ? String(categoryMap[matKey] || '')
        : String(item?.examProfileLabel || '');
      const topicText = String(item?.topicTitle || '').toLowerCase();
      return mappedCat.toLowerCase().includes(q) || topicText.includes(q);
    });
  }, [quizHistory, historyFilter]);

  const quizHistorySummary = useMemo(() => {
    const totalAttempts = quizHistory.length;
    if (totalAttempts === 0) {
      return { totalAttempts: 0, averagePct: 0, latestText: '—' };
    }
    const pctSum = quizHistory.reduce((acc, item) => acc + (Number(item?.percentage) || 0), 0);
    const averagePct = Math.round(pctSum / totalAttempts);
    const latest = quizHistory[0];
    return {
      totalAttempts,
      averagePct,
      latestText: `${latest.score} / ${latest.totalQuestions} (${latest.percentage}%)`,
    };
  }, [quizHistory]);

  const finishQuiz = useCallback((answersMap, wasTimedOut = false) => {
    const finalScore = questions.reduce((acc, q) => {
      return acc + (isAnswerCorrect(answersMap[q.id], q.answer) ? 1 : 0);
    }, 0);
    const itemId = getMaterialId(selectedTopic);
    const updatedConfidence = recordQuizConfidence({
      kind: 'material',
      id: itemId,
      score: finalScore,
      totalQuestions: questions.length,
    });

    if (typeof onCompleteQuiz === 'function') {
      try {
        onCompleteQuiz({
          topic: selectedTopic,
          difficulty,
          timeLimitMinutes,
          score: finalScore,
          total: questions.length,
          confidence: updatedConfidence,
          source: quizSource,
          answers: answersMap
        });
      } catch (err) {
        console.error('onCompleteQuiz error:', err);
      }
    }
    setTimedOut(wasTimedOut);
    setViewState('summary');
  }, [questions, selectedTopic, onCompleteQuiz, difficulty, timeLimitMinutes, quizSource]);

  useEffect(() => {
    finishQuizRef.current = finishQuiz;
  }, [finishQuiz]);

  useEffect(() => {
    userAnswersRef.current = userAnswers;
  }, [userAnswers]);

  useEffect(() => {
    if (viewState !== 'active' || timeLimitMinutes <= 0) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(timer);
          setTimeout(() => {
            if (finishQuizRef.current) {
              finishQuizRef.current(userAnswersRef.current, true);
            }
          }, 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [viewState, timeLimitMinutes]);

  const resetSessionStates = () => {
    setCurrentQuestionIndex(0);
    setSelectedOption(null);
    setUserAnswers({});
    setQuizError('');
    setTimedOut(false);
    setSecondsLeft(null);
    setPromptDismissed(false);
    setTopicMarkedNotice('');
  };

  const activateQuizSession = (nextQuestions, sourceValue = 'LOCAL_FALLBACK') => {
    setQuestions(nextQuestions);
    setQuizSource(sourceValue);
    setTimedOut(false);
    setSecondsLeft(timeLimitMinutes > 0 ? timeLimitMinutes * 60 : null);
    setViewState('active');
  };

  const handleSelectTopic = (exam) => {
    setSelectedTopic(exam);
    setLinkedTopic(null);
    setIsScheduledInCalendar(false);
    setMatchingScheduleIds([]);
    resetSessionStates();
    setViewState('config');
  };

  const handleStartQuiz = async (e) => {
    e.preventDefault();
    resetSessionStates();

    const materialId = selectedTopic?.materialId || selectedTopic?.id;

    if (!selectedTopic?.rawFile && !materialId) {
      setQuizError('No local file or saved material attached. Showing sample questions instead.');
      activateQuizSession(FALLBACK_QUESTIONS, 'LOCAL_FALLBACK');
      return;
    }

    setLoadingQuiz(true);
    try {
      const topicName = String(selectedTopic?.rawFile?.name || selectedTopic?.name || selectedTopic?.fileName || '').toLowerCase();
      const topicExt = String(selectedTopic?.fileType || '').toLowerCase();
      const isPptFile =
        topicExt === 'pptx' ||
        topicExt === 'ppt' ||
        topicName.endsWith('.pptx') ||
        topicName.endsWith('.ppt');

      const savedText = String(selectedTopic?.extractedText || '');
      const hasCorruptedZipText =
        isPptFile &&
        /ppt\/slides\/slide\d+\.xml/i.test(savedText) &&
        /(docProps\/app\.xml|\[Content_Types\]\.xml|ppt\/theme\/theme\d+\.xml)/i.test(savedText);

      if (hasCorruptedZipText) {
        setQuizError(
          'This PowerPoint was uploaded before slide text extraction was fixed, so only internal XML file paths were saved. Please delete it in Materials & Topics and re-upload the .pptx file.'
        );
        setLoadingQuiz(false);
        return;
      }

      if (isPptFile && selectedTopic?.rawFile && !savedText.trim()) {
        setQuizError(
          'No readable slide text was found in this PowerPoint file (it may contain only images or use legacy .ppt format). Please export it as PDF or a text-based .pptx file.'
        );
        setLoadingQuiz(false);
        return;
      }

      let response;
      if (selectedTopic?.rawFile && !isPptFile) {
        response = await generateQuizFromFile(selectedTopic.rawFile, numItems, difficulty);
      } else if (isPptFile && materialId && savedText.trim()) {
        response = await generateQuizFromMaterial(materialId, numItems, difficulty);
      } else if (isPptFile && savedText.trim()) {
        const textFile = new File([savedText], `${selectedTopic?.name || 'slides'}.txt`, {
          type: 'text/plain',
        });
        response = await generateQuizFromFile(textFile, numItems, difficulty);
      } else if (materialId) {
        response = await generateQuizFromMaterial(materialId, numItems, difficulty);
      } else {
        response = await generateQuizFromFile(selectedTopic.rawFile, numItems, difficulty);
      }

      console.log('Quiz API response:', response);

      const parsed = normalizeGeneratedQuestions(response);

      if (parsed.length > 0) {
        const isFallback = response?.source === 'LOCAL_FALLBACK' || response?.source === 'fallback';
        if (isFallback) {
          setQuizError('AI quiz service was temporarily unavailable — showing local fallback questions instead.');
        }
        activateQuizSession(parsed, isFallback ? 'LOCAL_FALLBACK' : 'GEMINI');
      } else {
        setQuizError('Backend returned no questions for this material. Showing sample questions instead.');
        activateQuizSession(FALLBACK_QUESTIONS, 'LOCAL_FALLBACK');
      }
    } catch (error) {
      console.error('Error generating quiz:', error);
      setQuizError(`${error.message || 'Failed to generate quiz'}. Showing sample questions instead.`);
      activateQuizSession(FALLBACK_QUESTIONS, 'LOCAL_FALLBACK');
    } finally {
      setLoadingQuiz(false);
    }
  };

  useEffect(() => {
    if (viewState !== 'summary' || !selectedTopic) return undefined;
    let cancelled = false;
    Promise.all([
      getTopics().catch(() => []),
      getStudySchedules(getStoredUserId()).catch(() => []),
    ])
      .then(([list, schedules]) => {
        if (cancelled) return;
        const topics = Array.isArray(list) ? list : [];
        const schedList = Array.isArray(schedules) ? schedules : [];
        const targetMatId = Number(selectedTopic?.materialId ?? selectedTopic?.id);
        const targetTopicId = Number(selectedTopic?.topicId);
        const cleanTitle = String(selectedTopic?.name || selectedTopic?.fileName || '')
          .replace(/\.[^/.]+$/, '')
          .trim()
          .toLowerCase();

        const matched =
          topics.find((t) => targetTopicId > 0 && Number(t.topicId) === targetTopicId) ||
          topics.find((t) => targetMatId > 0 && Number(t.materialId) === targetMatId) ||
          topics.find((t) => cleanTitle && String(t.topicName || '').trim().toLowerCase() === cleanTitle) ||
          null;
        setLinkedTopic(matched);

        const resolvedTid = Number(matched?.topicId ?? targetTopicId);
        const matchedSchedules = schedList.filter((s) => {
          if (resolvedTid > 0 && Number(s?.topicId) === resolvedTid) return true;
          if (targetMatId > 0 && Number(s?.materialId) === targetMatId) return true;
          const src = String(s?.sourcesJson || '');
          if (resolvedTid > 0 && src.includes(`"topic:${resolvedTid}"`)) return true;
          if (targetMatId > 0 && src.includes(`"material:${targetMatId}"`)) return true;
          return false;
        });
        const matchedIds = matchedSchedules
          .map((s) => Number(s?.scheduleId ?? s?.id))
          .filter((id) => Number.isFinite(id) && id > 0);
        setMatchingScheduleIds(matchedIds);
        setIsScheduledInCalendar(matchedSchedules.length > 0);
      })
      .catch(() => {
        if (!cancelled) {
          setLinkedTopic(null);
          setMatchingScheduleIds([]);
          setIsScheduledInCalendar(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [viewState, selectedTopic]);

  const handleMarkTopicCompletedFromQuiz = async () => {
    if (markingTopicComplete) return;
    setMarkingTopicComplete(true);
    try {
      let targetTopicId = linkedTopic?.topicId ?? selectedTopic?.topicId ?? null;
      const topicTitle = String(
        linkedTopic?.topicName || selectedTopic?.name || selectedTopic?.fileName || 'Study Topic'
      ).replace(/\.[^/.]+$/, '');

      if (!targetTopicId) {
        const created = await createTopic({
          topicName: topicTitle,
          description: selectedTopic?.code ? `${selectedTopic.code} study topic` : 'Study topic',
          completed: false,
        });
        targetTopicId = created?.topicId ?? created?.id ?? null;
      }

      if (targetTopicId) {
        const updated = await updateTopicCompletion(targetTopicId, true);
        setLinkedTopic(updated);
      }

      if (matchingScheduleIds.length > 0) {
        await Promise.all(
          matchingScheduleIds.map((sid) => completeStudyScheduleApi(sid, true).catch(() => null))
        );
      }

      setTopicMarkedNotice(`Marked "${topicTitle}" as completed.`);
      window.dispatchEvent(new CustomEvent('examerp:study-blocks-updated'));
      window.dispatchEvent(new CustomEvent('examerp:topic-completion-updated'));
    } catch (err) {
      setPromptDismissed(true);
      setQuizError(err?.message || 'Schedule this topic in the Study Calendar first before marking it as completed.');
    } finally {
      setMarkingTopicComplete(false);
    }
  };

  const calculateScore = (answersMap) => {
    return questions.reduce((acc, q) => {
      return acc + (isAnswerCorrect(answersMap[q.id], q.answer) ? 1 : 0);
    }, 0);
  };

  const handleSelectOption = (optionKey) => {
    const activeQ = questions[currentQuestionIndex];
    if (!activeQ || selectedOption || userAnswers[activeQ.id]) {
      return;
    }
    setSelectedOption(optionKey);
    setUserAnswers((prev) => ({
      ...prev,
      [activeQ.id]: optionKey
    }));
  };

  const handleNext = () => {
    const activeQ = questions[currentQuestionIndex];
    if (!activeQ || !selectedOption) return;

    const updatedAnswers = {
      ...userAnswers,
      [activeQ.id]: selectedOption
    };
    setUserAnswers(updatedAnswers);

    if (currentQuestionIndex < questions.length - 1) {
      const nextIdx = currentQuestionIndex + 1;
      const nextQ = questions[nextIdx];
      setCurrentQuestionIndex(nextIdx);
      setSelectedOption(updatedAnswers[nextQ?.id] || null);
    } else {
      finishQuiz(updatedAnswers, false);
    }
  };

  if (viewState === 'list') {
    return (
      <div className="quiz-list-container">
        <div className="quiz-list-header quiz-list-header-row">
          <div>
            <span className="quiz-top-subtitle">DIAGNOSTIC ASSESSMENT</span>
            <h1 className="quiz-title">Find your knowledge gaps</h1>
            <p className="quiz-subtitle">Scroll through your materials and topics below, then select one to configure your diagnostic quiz.</p>
          </div>
          <button
            type="button"
            className="quiz-history-btn"
            onClick={() => {
              setHistoryFilter('');
              setIsHistoryOpen(true);
              loadQuizHistory();
            }}
          >
            History
          </button>
        </div>

        <div className="topics-scroll-list">
          {safeExams.length === 0 ? (
            <p className="quiz-empty-state">No study materials found. Please add a material first.</p>
          ) : (
            safeExams.map((ex, index) => {
              const currentConfidence = resolveQuizConfidence(ex);
              return (
                <div
                  key={ex?.id || ex?.materialId || index}
                  className="topic-card-item"
                  onClick={() => handleSelectTopic(ex)}
                >
                  <div className="topic-card-info">
                    <span className="topic-code-badge">{ex?.code || ex?.courseCode || 'FILE'}</span>
                    <h3 className="topic-name">{ex?.name || ex?.fileName || 'Untitled Material'}</h3>
                    <span className="topic-material-meta">
                      {ex?.material ? `${ex.material} • ` : ''}Confidence: {currentConfidence}%
                    </span>
                  </div>
                  <div className="topic-card-action">
                    <button className="select-topic-btn" type="button">Take quiz &rarr;</button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {isHistoryOpen && (
          <div
            className="quiz-history-backdrop"
            onClick={() => setIsHistoryOpen(false)}
          >
            <div
              className="quiz-history-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="quiz-history-modal-head">
                <div>
                  <h2 className="quiz-history-modal-title">Quiz History</h2>
                  <p className="quiz-history-modal-sub">
                    Review your completed diagnostic quizzes, scores, and AI sources.
                  </p>
                </div>
                <button
                  type="button"
                  className="quiz-history-close-btn"
                  onClick={() => setIsHistoryOpen(false)}
                >
                  Close
                </button>
              </div>

              <div className="quiz-history-summary">
                <div className="quiz-history-stat">
                  <span className="quiz-history-stat-label">Total attempts</span>
                  <span className="quiz-history-stat-value">{quizHistorySummary.totalAttempts}</span>
                </div>
                <div className="quiz-history-stat">
                  <span className="quiz-history-stat-label">Average score</span>
                  <span className="quiz-history-stat-value">{quizHistorySummary.averagePct}%</span>
                </div>
                <div className="quiz-history-stat">
                  <span className="quiz-history-stat-label">Latest score</span>
                  <span className="quiz-history-stat-value">{quizHistorySummary.latestText}</span>
                </div>
              </div>

              <input
                type="text"
                className="quiz-history-search"
                placeholder="Filter by category or topic..."
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
              />

              <div className="quiz-history-list">
                {quizHistoryLoading ? (
                  <p className="quiz-history-empty">Loading quiz history...</p>
                ) : filteredQuizHistory.length === 0 ? (
                  <p className="quiz-history-empty">
                    {quizHistory.length === 0
                      ? 'No quiz attempts recorded yet. Complete a diagnostic quiz to track your scores.'
                      : 'No quiz attempts match that filter.'}
                  </p>
                ) : (
                  filteredQuizHistory.map((item) => {
                    const isGemini = item.source === 'GEMINI';
                    const tone = resolveScoreTone(Number(item.percentage) || 0);
                    const categoryMap = readUserJson(TOPIC_CATEGORIES_STORAGE_KEY, {});
                    const matKey = item.materialId != null ? String(item.materialId) : '';
                    const hasMappedCategory = matKey && Object.prototype.hasOwnProperty.call(categoryMap, matKey);
                    const rawLabel = String(item.examProfileLabel || '').trim();
                    const cleanedLabel = rawLabel
                      .replace(/\s*[—-]\s*FINAL[\s-]*EXAM\b/gi, '')
                      .split(/\s*[—-]\s*/)[0]
                      .trim();
                    const resolvedCategory = hasMappedCategory
                      ? String(categoryMap[matKey] || '').trim().toUpperCase()
                      : cleanedLabel;
                    const displayTitle = resolvedCategory
                      ? `${resolvedCategory} — ${item.topicTitle}`
                      : item.topicTitle;

                    return (
                      <div key={item.attemptId} className="quiz-history-row">
                        <div className="quiz-history-main">
                          <div className="quiz-history-row-title">{displayTitle}</div>
                          <div className="quiz-history-row-meta">
                            {item.difficulty || 'Medium'} &bull; {formatAttemptDateTime(item.completedAt)}
                          </div>
                        </div>
                        <div className="quiz-history-badges">
                          <span className={`quiz-score-pill ${tone}`}>
                            {item.score} / {item.totalQuestions} ({item.percentage}%)
                          </span>
                          <span className={`quiz-source-badge ${isGemini ? 'gemini' : 'fallback'}`}>
                            {isGemini ? 'Gemini AI' : 'Local Backup'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (viewState === 'config') {
    return (
      <div className="quiz-setup-container">
        {loadingQuiz && (
          <div className="quiz-loading-overlay" role="status" aria-live="polite" aria-busy="true">
            <div className="quiz-loading-card">
              <div className="quiz-loading-spinner" aria-hidden="true" />
              <span className="quiz-loading-badge">
                {selectedTopic?.code || selectedTopic?.courseCode || 'STUDY MATERIAL'}
              </span>
              <h2 className="quiz-loading-title">Generating quiz...</h2>
              <p className="quiz-loading-desc">
                Creating {numItems} {difficulty.toLowerCase()} questions from{' '}
                <strong>{selectedTopic?.name || selectedTopic?.fileName}</strong>. Please wait.
              </p>
            </div>
          </div>
        )}
        <div className="quiz-setup-card">
          <div className="quiz-setup-header">
            <span className="quiz-top-subtitle">CONFIGURE QUIZ</span>
            <h1 className="quiz-title">{selectedTopic?.name || selectedTopic?.fileName}</h1>
            <p className="quiz-subtitle">Set your preferred item count and difficulty level for {selectedTopic?.code || selectedTopic?.courseCode || 'this material'}.</p>
          </div>

          {quizError && (
            <div className="quiz-warning-banner">
              {quizError}
            </div>
          )}

          <form className="quiz-setup-form" onSubmit={handleStartQuiz}>
            <div className="quiz-input-box">
              <label className="quiz-input-label">Number of Items</label>
              <select
                className="quiz-select"
                value={numItems}
                onChange={(e) => setNumItems(Number(e.target.value))}
                disabled={loadingQuiz}
              >
                <option value={5}>5 Items (Quick check)</option>
                <option value={10}>10 Items (Standard)</option>
                <option value={15}>15 Items (Comprehensive)</option>
              </select>
            </div>

            <div className="quiz-input-box">
              <label className="quiz-input-label">Difficulty Level</label>
              <div className="difficulty-btn-group">
                {['Easy', 'Medium', 'Hard'].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`difficulty-btn ${difficulty === lvl ? 'active' : ''}`}
                    onClick={() => setDifficulty(lvl)}
                    disabled={loadingQuiz}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="quiz-input-box">
              <label className="quiz-input-label">Time Limit</label>
              <select
                className="quiz-select"
                value={timeLimitMinutes}
                onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                disabled={loadingQuiz}
              >
                <option value={5}>5 Minutes (Sprint)</option>
                <option value={10}>10 Minutes (Standard)</option>
                <option value={15}>15 Minutes (Extended)</option>
                <option value={0}>No Time Limit</option>
              </select>
            </div>

            <div className="config-actions">
              <button
                type="button"
                className="config-back-btn"
                onClick={() => setViewState('list')}
                disabled={loadingQuiz}
              >
                &larr; Back to topics
              </button>
              <button type="submit" className="quiz-start-btn" disabled={loadingQuiz}>
                {loadingQuiz ? 'Generating quiz...' : 'Start quiz →'}
              </button>
            </div>
          </form>
        </div>

        {isHistoryOpen && (
          <div
            className="quiz-history-backdrop"
            onClick={() => setIsHistoryOpen(false)}
          >
            <div
              className="quiz-history-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="quiz-history-modal-head">
                <div>
                  <h2 className="quiz-history-modal-title">Quiz History</h2>
                  <p className="quiz-history-modal-sub">
                    Review your completed diagnostic quizzes, scores, and AI sources.
                  </p>
                </div>
                <button
                  type="button"
                  className="quiz-history-close-btn"
                  onClick={() => setIsHistoryOpen(false)}
                >
                  Close
                </button>
              </div>

              <div className="quiz-history-summary">
                <div className="quiz-history-stat">
                  <span className="quiz-history-stat-label">Total attempts</span>
                  <span className="quiz-history-stat-value">{quizHistorySummary.totalAttempts}</span>
                </div>
                <div className="quiz-history-stat">
                  <span className="quiz-history-stat-label">Average score</span>
                  <span className="quiz-history-stat-value">{quizHistorySummary.averagePct}%</span>
                </div>
                <div className="quiz-history-stat">
                  <span className="quiz-history-stat-label">Latest score</span>
                  <span className="quiz-history-stat-value">{quizHistorySummary.latestText}</span>
                </div>
              </div>

              <input
                type="text"
                className="quiz-history-search"
                placeholder="Filter by category or topic..."
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
              />

              <div className="quiz-history-list">
                {quizHistoryLoading ? (
                  <p className="quiz-history-empty">Loading quiz history...</p>
                ) : filteredQuizHistory.length === 0 ? (
                  <p className="quiz-history-empty">
                    {quizHistory.length === 0
                      ? 'No quiz attempts recorded yet. Complete a diagnostic quiz to track your scores.'
                      : 'No quiz attempts match that filter.'}
                  </p>
                ) : (
                  filteredQuizHistory.map((item) => {
                    const isGemini = item.source === 'GEMINI';
                    const tone = resolveScoreTone(Number(item.percentage) || 0);
                    const categoryMap = readUserJson(TOPIC_CATEGORIES_STORAGE_KEY, {});
                    const matKey = item.materialId != null ? String(item.materialId) : '';
                    const hasMappedCategory = matKey && Object.prototype.hasOwnProperty.call(categoryMap, matKey);
                    const rawLabel = String(item.examProfileLabel || '').trim();
                    const cleanedLabel = rawLabel
                      .replace(/\s*[—-]\s*FINAL[\s-]*EXAM\b/gi, '')
                      .split(/\s*[—-]\s*/)[0]
                      .trim();
                    const resolvedCategory = hasMappedCategory
                      ? String(categoryMap[matKey] || '').trim().toUpperCase()
                      : cleanedLabel;
                    const displayTitle = resolvedCategory
                      ? `${resolvedCategory} — ${item.topicTitle}`
                      : item.topicTitle;

                    return (
                      <div key={item.attemptId} className="quiz-history-row">
                        <div className="quiz-history-main">
                          <div className="quiz-history-row-title">{displayTitle}</div>
                          <div className="quiz-history-row-meta">
                            {item.difficulty || 'Medium'} &bull; {formatAttemptDateTime(item.completedAt)}
                          </div>
                        </div>
                        <div className="quiz-history-badges">
                          <span className={`quiz-score-pill ${tone}`}>
                            {item.score} / {item.totalQuestions} ({item.percentage}%)
                          </span>
                          <span className={`quiz-source-badge ${isGemini ? 'gemini' : 'fallback'}`}>
                            {isGemini ? 'Gemini AI' : 'Local Backup'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (viewState === 'summary') {
    const score = calculateScore(userAnswers);
    const percentage = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0;

    return (
      <div className="diagnostic-quiz-container">
        <div className="diagnostic-header-top">
          <div>
            <span className="diagnostic-badge">{selectedTopic?.code || selectedTopic?.courseCode || 'FILE'} RESULTS</span>
            <h1 className="diagnostic-main-title">{selectedTopic?.name || selectedTopic?.fileName}</h1>
            <p className="diagnostic-sub-title">
              {timedOut ? 'Time expired • ' : ''}Score: <strong>{score} / {questions.length}</strong> ({percentage}%) • Updated Confidence: <strong>{percentage}%</strong>
            </p>
          </div>
          <button className="active-session-pill" type="button" onClick={() => setViewState('list')}>
            Back to topics
          </button>
        </div>

        <div className="quiz-card-box quiz-summary-list">
          {quizError && (
            <div className="quiz-warning-banner" style={{ marginBottom: '1rem' }}>
              {quizError}
            </div>
          )}
          {isScheduledInCalendar && !promptDismissed && !linkedTopic?.completed && !topicMarkedNotice && (
            <div
              className="quiz-warning-banner"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
                background: 'rgba(79, 61, 245, 0.08)',
                borderColor: 'rgba(79, 61, 245, 0.28)',
                color: 'inherit',
                marginBottom: '1rem',
              }}
            >
              <div>
                <strong>
                  Finished studying{' '}
                  {String(
                    linkedTopic?.topicName || selectedTopic?.name || selectedTopic?.fileName || 'this topic'
                  ).replace(/\.[^/.]+$/, '')}
                  ?
                </strong>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="next-question-btn"
                  style={{ padding: '7px 14px', fontSize: '0.82rem' }}
                  onClick={handleMarkTopicCompletedFromQuiz}
                  disabled={markingTopicComplete}
                >
                  {markingTopicComplete ? 'Saving...' : 'Mark Topic as Completed'}
                </button>
                <button
                  type="button"
                  className="config-back-btn"
                  style={{ padding: '7px 14px', fontSize: '0.82rem' }}
                  onClick={() => setPromptDismissed(true)}
                  disabled={markingTopicComplete}
                >
                  Keep In Progress
                </button>
              </div>
            </div>
          )}

          {topicMarkedNotice && (
            <div
              className="quiz-feedback-banner is-correct"
              style={{ marginBottom: '1rem' }}
            >
              <strong>{topicMarkedNotice}</strong>
            </div>
          )}

          {questions.map((q, idx) => {
            const picked = userAnswers[q.id] || '';
            const correct = isAnswerCorrect(picked, q.answer);
            const pickedObj = q.options.find((o) => o.key === picked);
            const answerObj = q.options.find((o) => o.key === q.answer);

            return (
              <div
                key={q.id}
                className={`quiz-summary-item ${correct ? 'is-correct' : 'is-incorrect'}`}
              >
                <div className="quiz-summary-item-header">
                  <span className="quiz-summary-question">
                    {idx + 1}. {q.question}
                  </span>
                  <span className={`quiz-summary-verdict ${correct ? 'is-correct' : 'is-incorrect'}`}>
                    {correct ? 'Correct' : 'Incorrect'}
                  </span>
                </div>
                <div className="quiz-summary-detail">
                  Your answer: <strong>{picked ? `${picked}${pickedObj ? ` — ${pickedObj.text}` : ''}` : 'No answer'}</strong>
                </div>
                <div className="quiz-summary-detail">
                  Correct answer: <strong>{q.answer ? `${q.answer}${answerObj ? ` — ${answerObj.text}` : ''}` : 'N/A'}</strong>
                </div>
                {q.explanation && (
                  <div className="quiz-summary-explanation">
                    {q.explanation}
                  </div>
                )}
                {q.sourceQuote && (
                  <div className="quiz-summary-explanation">
                    Source from file: &ldquo;{q.sourceQuote}&rdquo;
                  </div>
                )}
              </div>
            );
          })}

          <div className="quiz-footer-actions">
            <button
              className="exit-quiz-link"
              type="button"
              onClick={() => setViewState('list')}
            >
              Back to topics
            </button>
            <button
              className="next-question-btn"
              type="button"
              onClick={() => {
                resetSessionStates();
                activateQuizSession(questions, quizSource);
              }}
            >
              Retake quiz →
            </button>
          </div>
        </div>

        {isHistoryOpen && (
          <div
            className="quiz-history-backdrop"
            onClick={() => setIsHistoryOpen(false)}
          >
            <div
              className="quiz-history-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="quiz-history-modal-head">
                <div>
                  <h2 className="quiz-history-modal-title">Quiz History</h2>
                  <p className="quiz-history-modal-sub">
                    Review your completed diagnostic quizzes, scores, and AI sources.
                  </p>
                </div>
                <button
                  type="button"
                  className="quiz-history-close-btn"
                  onClick={() => setIsHistoryOpen(false)}
                >
                  Close
                </button>
              </div>

              <div className="quiz-history-summary">
                <div className="quiz-history-stat">
                  <span className="quiz-history-stat-label">Total attempts</span>
                  <span className="quiz-history-stat-value">{quizHistorySummary.totalAttempts}</span>
                </div>
                <div className="quiz-history-stat">
                  <span className="quiz-history-stat-label">Average score</span>
                  <span className="quiz-history-stat-value">{quizHistorySummary.averagePct}%</span>
                </div>
                <div className="quiz-history-stat">
                  <span className="quiz-history-stat-label">Latest score</span>
                  <span className="quiz-history-stat-value">{quizHistorySummary.latestText}</span>
                </div>
              </div>

              <input
                type="text"
                className="quiz-history-search"
                placeholder="Filter by category or topic..."
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
              />

              <div className="quiz-history-list">
                {quizHistoryLoading ? (
                  <p className="quiz-history-empty">Loading quiz history...</p>
                ) : filteredQuizHistory.length === 0 ? (
                  <p className="quiz-history-empty">
                    {quizHistory.length === 0
                      ? 'No quiz attempts recorded yet. Complete a diagnostic quiz to track your scores.'
                      : 'No quiz attempts match that filter.'}
                  </p>
                ) : (
                  filteredQuizHistory.map((item) => {
                    const isGemini = item.source === 'GEMINI';
                    const tone = resolveScoreTone(Number(item.percentage) || 0);
                    const categoryMap = readUserJson(TOPIC_CATEGORIES_STORAGE_KEY, {});
                    const matKey = item.materialId != null ? String(item.materialId) : '';
                    const hasMappedCategory = matKey && Object.prototype.hasOwnProperty.call(categoryMap, matKey);
                    const rawLabel = String(item.examProfileLabel || '').trim();
                    const cleanedLabel = rawLabel
                      .replace(/\s*[—-]\s*FINAL[\s-]*EXAM\b/gi, '')
                      .split(/\s*[—-]\s*/)[0]
                      .trim();
                    const resolvedCategory = hasMappedCategory
                      ? String(categoryMap[matKey] || '').trim().toUpperCase()
                      : cleanedLabel;
                    const displayTitle = resolvedCategory
                      ? `${resolvedCategory} — ${item.topicTitle}`
                      : item.topicTitle;

                    return (
                      <div key={item.attemptId} className="quiz-history-row">
                        <div className="quiz-history-main">
                          <div className="quiz-history-row-title">{displayTitle}</div>
                          <div className="quiz-history-row-meta">
                            {item.difficulty || 'Medium'} &bull; {formatAttemptDateTime(item.completedAt)}
                          </div>
                        </div>
                        <div className="quiz-history-badges">
                          <span className={`quiz-score-pill ${tone}`}>
                            {item.score} / {item.totalQuestions} ({item.percentage}%)
                          </span>
                          <span className={`quiz-source-badge ${isGemini ? 'gemini' : 'fallback'}`}>
                            {isGemini ? 'Gemini AI' : 'Local Backup'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const currentQ = questions[currentQuestionIndex];
  if (!currentQ) {
    return null;
  }
  const currentCorrect = isAnswerCorrect(selectedOption, currentQ?.answer);

  return (
    <div className="diagnostic-quiz-container">
      <div className="diagnostic-header-top">
        <div>
          <span className="diagnostic-badge">{selectedTopic?.code || selectedTopic?.courseCode || 'FILE'} {difficulty.toUpperCase()} MODE</span>
          <h1 className="diagnostic-main-title">{selectedTopic?.name || selectedTopic?.fileName}</h1>
          <p className="diagnostic-sub-title">Question {currentQuestionIndex + 1} of {questions.length} • {questions.length} Items generated</p>
        </div>
        <div className="quiz-header-actions">
          {timeLimitMinutes > 0 && secondsLeft !== null && (
            <span className={`quiz-timer-pill ${secondsLeft <= 60 ? 'is-low' : ''}`}>
              Time left: {formatCountdown(secondsLeft)}
            </span>
          )}
          <button className="active-session-pill" type="button" onClick={() => setViewState('list')}>Exit session</button>
        </div>
      </div>

      {quizError && (
        <div className="quiz-warning-banner">
          {quizError}
        </div>
      )}

      <div className="quiz-card-box">
        <div className="quiz-progress-bar-container">
          <div
            className="quiz-progress-fill"
            style={{ width: `${((currentQuestionIndex + 1) / questions.length) * 100}%` }}
          ></div>
        </div>

        <div className="question-tag-box">
          <span className="question-number-badge">QUESTION {String(currentQuestionIndex + 1).padStart(2, '0')}</span>
        </div>

        <h3 className="question-text">{currentQ.question}</h3>

        <div className="options-group">
          {currentQ.options.map((opt) => {
            const isLocked = Boolean(selectedOption);
            const isPicked = selectedOption === opt.key;
            const isRightOption = isLocked && isAnswerCorrect(opt.key, currentQ.answer);
            const isWrongPicked = isLocked && isPicked && !currentCorrect;

            return (
              <div
                key={opt.key}
                aria-disabled={isLocked}
                className={`option-item ${isPicked ? 'selected' : ''} ${isLocked ? 'is-locked' : ''} ${isRightOption ? 'is-correct-choice' : ''} ${isWrongPicked ? 'is-wrong-choice' : ''}`}
                onClick={() => handleSelectOption(opt.key)}
              >
                <span className="option-key">{opt.key}</span>
                <span className="option-val">{opt.text}</span>
              </div>
            );
          })}
        </div>

        {selectedOption && currentQ.answer && (
          <div className={`quiz-feedback-banner ${currentCorrect ? 'is-correct' : 'is-incorrect'}`}>
            <strong>{currentCorrect ? 'Correct!' : `Incorrect — Correct answer: ${currentQ.answer}`}</strong>
            {currentQ.explanation ? ` • ${currentQ.explanation}` : ''}
          </div>
        )}

        <div className="quiz-footer-actions">
          <button className="exit-quiz-link" type="button" onClick={() => setViewState('list')}>
            Exit quiz
          </button>
          <button
            className="next-question-btn"
            type="button"
            onClick={handleNext}
            disabled={!selectedOption}
          >
            {currentQuestionIndex === questions.length - 1 ? 'Finish quiz →' : 'Next question →'}
          </button>
        </div>
      </div>
    </div>
  );
}