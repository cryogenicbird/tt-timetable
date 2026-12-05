import type {AgentAction} from '../../api/agent';

/** agent 聊天气泡里的一条消息：text 是普通对话，proposal 是带确认按钮的调课提案 */
export type AgentMsg = {
  id: string;
  role: 'user' | 'assistant';
  kind: 'text' | 'proposal';
  content: string;
  warnings?: string[];
  newTimetableText?: string;
  status?: 'pending' | 'confirmed' | 'superseded';
  /** 提案包含的结构化动作（用于渲染简明 diff） */
  actions?: AgentAction[];
  /** 生成提案时的课表版本；确认时与当前文本比对，过期则拒绝应用 */
  baseVersion?: number;
};
