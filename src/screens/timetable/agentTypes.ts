/** agent 聊天气泡里的一条消息：text 是普通对话，proposal 是带确认按钮的调课提案 */
export type AgentMsg = {
  id: string;
  role: 'user' | 'assistant';
  kind: 'text' | 'proposal';
  content: string;
  warnings?: string[];
  newTimetableText?: string;
  status?: 'pending' | 'confirmed' | 'superseded';
};
