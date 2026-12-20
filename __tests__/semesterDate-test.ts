import {describe, expect, it} from '@jest/globals';
import {
  formatSemesterStartForApi,
  getCurrentWeek,
  getFirstMonday,
} from '../src/utils/semesterDate';

const ymd = (date: Date) =>
  `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}`;

describe('semester date semantics', () => {
  it('uses the Monday of the week containing the input date', () => {
    expect(ymd(getFirstMonday('2026.9.1'))).toBe('2026.8.31');
    expect(ymd(getFirstMonday('2026.9.6'))).toBe('2026.8.31');
    expect(ymd(getFirstMonday('2026.9.7'))).toBe('2026.9.7');
    expect(ymd(getFirstMonday('2026.9.8'))).toBe('2026.9.7');
  });

  it('counts 2026.9.8 as week 2 when semester starts 2026.9.1', () => {
    expect(getCurrentWeek('2026.9.1', new Date(2026, 7, 31))).toBe(1);
    expect(getCurrentWeek('2026.9.1', new Date(2026, 8, 8))).toBe(2);
  });

  it('sends the first Monday to the backend for ICS mapping', () => {
    expect(formatSemesterStartForApi('2026.9.1')).toBe('2026.8.31');
    expect(formatSemesterStartForApi('')).toBeUndefined();
  });
});
