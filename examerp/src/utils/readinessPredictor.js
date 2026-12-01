export function predictExamReadiness({
  topicProgressList = [],
  weeklyStudyHours = 0,
  daysUntilExam = null,
  hasActiveExam = false,
}) {
  const list = Array.isArray(topicProgressList) ? topicProgressList : [];
  const count = list.length;

  if (count === 0) {
    return {
      currentReadiness: 0,
      projectedReadiness: 0,
      projectedGain: 0,
      riskLevel: 'No data',
      tone: 'muted',
      summaryNote: 'Add topics and take a diagnostic quiz to project exam-day readiness.',
    };
  }

  const total = list.reduce((sum, val) => sum + Math.max(0, Math.min(100, Number(val) || 0)), 0);
  const currentReadiness = Math.round(total / count);

  const safeHours = Math.max(0, Number(weeklyStudyHours) || 0);
  const studyPaceRatio = Math.min(1.25, safeHours / 24);

  const horizonFactor =
    hasActiveExam && typeof daysUntilExam === 'number' && !Number.isNaN(daysUntilExam)
      ? Math.min(1, Math.max(0.2, daysUntilExam / 14))
      : 0.65;

  const headroom = Math.max(0, 100 - currentReadiness);
  const rawGain = headroom * (0.14 + 0.36 * studyPaceRatio) * horizonFactor;
  const projectedGain = Math.min(headroom, Math.round(rawGain));
  const projectedReadiness = Math.min(100, currentReadiness + projectedGain);

  let riskLevel = 'On track';
  let tone = 'good';
  if (projectedReadiness < 50) {
    riskLevel = 'At risk';
    tone = 'risk';
  } else if (projectedReadiness < 75) {
    riskLevel = 'Needs focus';
    tone = 'warn';
  }

  const summaryNote =
    projectedGain > 0
      ? `+${projectedGain}% projected at ${safeHours}h/wk pace`
      : currentReadiness >= 95
      ? 'Peak readiness maintained'
      : 'Add study blocks to raise your projection';

  return {
    currentReadiness,
    projectedReadiness,
    projectedGain,
    riskLevel,
    tone,
    summaryNote,
  };
}
