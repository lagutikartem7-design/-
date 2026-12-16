export type StreakState = { streakDays: number; lastStudyDate: string };
export function recordStudyDay<T extends StreakState>(progress: T, now?: Date): T;
