/** 学期日期工具：用户输入“开学日期”，该日期所在周即第一周。 */

const DEFAULT_FIRST_MONDAY = new Date(2026, 8, 7); // 2026-09-07（周一）

function parseDate(dateStr: string): Date | null {
  if (!dateStr || !dateStr.trim()) {
    return null;
  }
  const parts = dateStr.split('.').map(Number);
  if (parts.length !== 3 || parts.some(value => !Number.isFinite(value))) {
    return null;
  }
  const [year, month, day] = parts;
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * 返回“输入日期所在周”的周一，而不是把输入日期直接当周一。
 * 例如 2026.9.1（周二）→ 2026.8.31（周一）。
 */
export function getFirstMonday(dateStr: string): Date {
  const input = parseDate(dateStr);
  if (!input) {
    return new Date(DEFAULT_FIRST_MONDAY);
  }
  const monday = new Date(input);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

/** 今天是第几周（按输入日期所在周的周一作为第一周开始）。 */
export function getCurrentWeek(dateStr: string, today = new Date()): number {
  const firstMonday = getFirstMonday(dateStr);
  const todayMonday = new Date(today);
  todayMonday.setHours(0, 0, 0, 0);
  todayMonday.setDate(todayMonday.getDate() - ((todayMonday.getDay() + 6) % 7));
  const diffDays = Math.round(
    (todayMonday.getTime() - firstMonday.getTime()) / (1000 * 60 * 60 * 24),
  );
  return Math.max(1, Math.floor(diffDays / 7) + 1);
}

/** 后端 ICS 映射需要“第一周周一”；把用户输入的开学日期换算成周一后再传。 */
export function formatSemesterStartForApi(dateStr: string): string | undefined {
  if (!dateStr || !dateStr.trim()) {
    return undefined;
  }
  const monday = getFirstMonday(dateStr);
  return `${monday.getFullYear()}.${monday.getMonth() + 1}.${monday.getDate()}`;
}
