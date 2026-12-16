function localDayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Update a daily study streak once per local calendar day. */
export function recordStudyDay(progress, now = new Date()) {
  const today = localDayKey(now);
  if (progress.lastStudyDate === today) return progress;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const streakDays = progress.lastStudyDate === localDayKey(yesterday)
    ? progress.streakDays + 1
    : 1;

  return { ...progress, streakDays, lastStudyDate: today };
}
