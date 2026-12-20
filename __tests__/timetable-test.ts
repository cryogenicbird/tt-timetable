import {describe, expect, it} from '@jest/globals';
import {safeUploadFilename} from '../src/api/timetable';

describe('safeUploadFilename', () => {
  it('replaces characters that break RFC 5987 filename* with a safe ASCII name', () => {
    expect(safeUploadFilename('段士俊(2026-2027-1)课表.pdf')).toBe('timetable.pdf');
  });

  it('keeps the supported extension', () => {
    expect(safeUploadFilename('孙瑞远.xlsx')).toBe('timetable.xlsx');
    expect(safeUploadFilename('课表.PDF')).toBe('timetable.pdf');
    expect(safeUploadFilename('课表.jpeg')).toBe('timetable.jpeg');
  });

  it('falls back to .bin when the extension is missing or unsupported', () => {
    expect(safeUploadFilename('课表')).toBe('timetable.bin');
    expect(safeUploadFilename(undefined)).toBe('timetable.bin');
    expect(safeUploadFilename('课表.docx')).toBe('timetable.bin');
  });
});
