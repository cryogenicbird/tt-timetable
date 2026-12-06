import type {AgentAction} from '../../api/agent';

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

/** 把结构化动作渲染成一行简明 diff（提案卡片与聊天历史共用） */
export const describeAction = (act: AgentAction) => {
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
