import {request} from './client';

export interface AgentMessage {
  role: string;
  content: string;
}

export interface AgentChatParams {
  timetableText: string;
  currentWeek: number;
  messages: AgentMessage[];
}

export interface AgentAction {
  type: string;
  [key: string]: unknown;
}

export interface AgentConflict {
  week: number;
  day: number;
  startSection: number;
  endSection: number;
  occupiedBy: string;
}

export interface AgentChatData {
  code: number;
  reply?: string;
  actions?: AgentAction[];
  changed?: boolean;
  warnings?: string[];
  conflicts?: AgentConflict[];
  newTimetableText?: string;
  /** 本次请求所用课表文本的版本（Java String.hashCode），用于确认时校验提案是否过期 */
  baseVersion?: number;
  mode?: 'loop';
  steps?: string[];
}

export const agentApi = {
  chat(params: AgentChatParams) {
    return request<AgentChatData>('/agent/chat', {
      method: 'POST',
      body: JSON.stringify(params),
      timeoutMs: 60000, // LLM 推理慢，单独放宽到 60s
    });
  },
};
