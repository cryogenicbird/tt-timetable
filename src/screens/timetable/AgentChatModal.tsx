import {useRef} from 'react';
import {
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import BaseModal from '../../component/BaseModal';
import {styles} from '../styles';
import type {AgentAction} from '../../api/agent';
import type {AgentMsg} from './agentTypes';

const DAY_NAMES = ['', '一', '二', '三', '四', '五', '六', '日'];

const dayLabel = (d: unknown) =>
  typeof d === 'number' && d >= 1 && d <= 7 ? `周${DAY_NAMES[d]}` : '';

const sectionLabel = (s: unknown, e: unknown) => {
  if (typeof s !== 'number') {
    return '';
  }
  if (typeof e !== 'number' || e === s) {
    return `${s}节`;
  }
  return `${s}-${e}节`;
};

const weeksLabel = (w: unknown) =>
  Array.isArray(w) && w.length ? `（第${w.join('、')}周）` : '';

/** 把结构化动作渲染成一行简明 diff */
const describeAction = (act: AgentAction) => {
  const type = String(act.type ?? '');
  const name = String(act.courseName ?? '');
  if (type === 'move_course') {
    const from = `${dayLabel(act.fromDay)} ${sectionLabel(
      act.fromStartSection,
      act.fromEndSection,
    )}`.trim();
    const to = `${dayLabel(act.toDay)} ${sectionLabel(
      act.toStartSection,
      act.toEndSection,
    )}`.trim();
    return `移动《${name}》：${from} → ${to}${weeksLabel(act.weeks)}`;
  }
  if (type === 'delete_course') {
    return `删除《${name}》：${dayLabel(act.day)} ${sectionLabel(
      act.startSection,
      act.endSection,
    )}${weeksLabel(act.weeks)}`;
  }
  if (type === 'add_course') {
    return `新增《${name}》：${dayLabel(act.day)} ${sectionLabel(
      act.startSection,
      act.endSection,
    )}${weeksLabel(act.weeks)}`;
  }
  return type;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  messages: AgentMsg[];
  input: string;
  sending: boolean;
  onChangeInput: (v: string) => void;
  onSend: () => void;
  onConfirm: (msg: AgentMsg) => void;
  onClearHistory: () => void;
  memoryCount: number;
};

/** 课表助手聊天框：消息流 + 提案（右下角"确认 √"）+ 输入栏 */
export default function AgentChatModal({
  visible,
  onClose,
  messages,
  input,
  sending,
  onChangeInput,
  onSend,
  onConfirm,
  onClearHistory,
  memoryCount,
}: Props) {
  const scrollRef = useRef<ScrollView>(null);
  return (
    <BaseModal visible={visible} title="课表助手" onClose={onClose}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginBottom: 4,
        }}>
        <Text style={{fontSize: 12, color: '#999'}}>
          长期记忆 {memoryCount} 条
        </Text>
        <TouchableOpacity onPress={onClearHistory}>
          <Text style={{fontSize: 12, color: '#999'}}>清空对话与记忆</Text>
        </TouchableOpacity>
      </View>
      <ScrollView
        ref={scrollRef}
        style={{maxHeight: 320}}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({animated: true})}>
        {messages.length === 0 && (
          <Text style={{color: '#666', fontSize: 13, marginBottom: 8}}>
            例如：把这周三的形势与政策放到下周一早八
          </Text>
        )}
        {messages.map(m => (
          <View
            key={m.id}
            style={{
              alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: '92%',
              marginBottom: 8,
            }}>
            <View
              style={{
                backgroundColor: m.role === 'user' ? '#DCF8C6' : '#F2F2F2',
                borderRadius: 10,
                padding: 8,
              }}>
              <Text style={{fontSize: 13, color: '#222'}}>{m.content}</Text>
              {m.kind === 'proposal' && (
                <View style={{marginTop: 6}}>
                  {(m.actions ?? []).map((a, i) => (
                    <Text
                      key={`act-${i}`}
                      style={{fontSize: 12, color: '#333', marginTop: 2}}>
                      · {describeAction(a)}
                    </Text>
                  ))}
                  {(m.warnings ?? []).map((w, i) => (
                    <Text key={i} style={{fontSize: 11, color: '#B26A00'}}>
                      ⚠ {w}
                    </Text>
                  ))}
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'flex-end',
                      marginTop: 6,
                    }}>
                    {m.status === 'pending' ? (
                      <TouchableOpacity
                        onPress={() => onConfirm(m)}
                        style={{
                          backgroundColor: '#007AFF',
                          borderRadius: 6,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                        }}>
                        <Text style={{color: '#fff', fontSize: 12}}>
                          确认 √
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <Text
                        style={{
                          fontSize: 11,
                          color: m.status === 'confirmed' ? '#2E7D32' : '#999',
                        }}>
                        {m.status === 'confirmed' ? '已应用' : '已过期'}
                      </Text>
                    )}
                  </View>
                </View>
              )}
            </View>
          </View>
        ))}
        {sending && (
          <Text style={{fontSize: 12, color: '#999'}}>助手思考中…</Text>
        )}
      </ScrollView>

      <View
        style={{flexDirection: 'row', marginTop: 8, alignItems: 'center'}}>
        <TextInput
          style={[styles.textInput, {height: 40, flex: 1, marginBottom: 0}]}
          value={input}
          onChangeText={onChangeInput}
          placeholder="告诉我怎么调课…"
        />
        <TouchableOpacity
          onPress={onSend}
          disabled={sending}
          style={{
            marginLeft: 8,
            backgroundColor: sending ? '#9CC7F5' : '#007AFF',
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: 8,
          }}>
          <Text style={{color: '#fff', fontSize: 13}}>发送</Text>
        </TouchableOpacity>
      </View>
    </BaseModal>
  );
}
