import {request} from './client';

export interface LocalFile {
  uri: string;
  fileCopyUri?: string | null;
  name?: string | null;
  type?: string | null;
}

export interface ConvertOptions {
  /** 第一周周一日期（前端设置项，如 2026.9.7）；仅 ICS 映射使用 */
  semesterStartDate?: string;
  /** 节次开始时间，逗号分隔，如 08:30,09:25,... */
  sectionStartTimes?: string;
  /** 单节课时长（分钟） */
  classDuration?: number;
}

export interface ConvertData {
  code: number;
  text?: string;
  message?: string;
  sourceType?: string;
  warnings?: string[];
  needsReview?: boolean;
  needsLlm?: boolean;
  needsVlm?: boolean;
}

/**
 * RN FormData 会同时生成 filename 和 filename*=utf-8''...，但内部用
 * encodeURI 而不是 encodeURIComponent；文件名含括号（如 课表(2026-2027).pdf）
 * 时 filename* 不符合 RFC 5987，Spring 会直接抛 MultipartException。
 * 后端按文件内容识别类型，因此上传时统一使用安全的 ASCII 文件名即可。
 */
export function safeUploadFilename(originalName?: string | null): string {
  const match = /\.(xlsx|xls|ics|pdf|png|jpe?g)$/i.exec(originalName ?? '');
  return match ? `timetable${match[0].toLowerCase()}` : 'timetable.bin';
}

function convertFile(file: LocalFile, options: ConvertOptions = {}) {
  const form = new FormData();

  // RN 的 FormData 支持 {uri, name, type} 形态上传本地文件
  form.append('file', {
    uri: file.fileCopyUri ?? file.uri,
    name: safeUploadFilename(file.name),
    // 不一定准确（例如 ICS）；后端按文件内容识别，MIME 仅作提示
    type: file.type ?? 'application/octet-stream',
  } as any);

  if (options.semesterStartDate && options.semesterStartDate.trim()) {
    form.append('semesterStartDate', options.semesterStartDate.trim());
  }
  if (options.sectionStartTimes && options.sectionStartTimes.trim()) {
    form.append('sectionStartTimes', options.sectionStartTimes.trim());
  }
  if (
    typeof options.classDuration === 'number' &&
    Number.isFinite(options.classDuration) &&
    options.classDuration > 0
  ) {
    form.append('classDuration', String(options.classDuration));
  }

  return request<ConvertData>('/timetable/convert', {
    method: 'POST',
    body: form,
    timeoutMs: 120000, // PDF / VLM 可能较慢
  });
}

export const timetableApi = {
  convertFile,
  /** 旧调用保持兼容 */
  convertXlsx(file: LocalFile) {
    return convertFile(file);
  },
};
