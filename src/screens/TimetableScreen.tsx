import React, {useEffect, useRef, useState} from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Animated,
  PanResponder,
  TextInput,
  ImageBackground,
  NativeModules,
  useWindowDimensions,
  StatusBar,
  Switch,
  FlatList,
  PermissionsAndroid,
} from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import DocumentPicker from 'react-native-document-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {authApi} from '../api/auth';
import {
  clearToken,
  getToken,
  saveToken,
  setUnauthorizedHandler,
} from '../api/client';
import {agentApi} from '../api/agent';
import {timetableApi} from '../api/timetable';
import {weatherApi} from '../api/weather';
import parseTextTimetable, {Course} from '../utils/parseTextTimetable';
import {javaStringHash} from '../utils/javaHash';
import {loadFolderImages} from '../utils/loadFolderImages';
import {
  formatSemesterStartForApi,
  getCurrentWeek,
  getFirstMonday,
} from '../utils/semesterDate';
import BaseModal from '../component/BaseModal';
import SliderBase from '@react-native-community/slider';
import {styles} from './styles';
import {iconOf, toMinutes} from './timetable/weatherIcons';
import type {DayGroup, HourlyForecast} from '../types/weatherTypes';
import WeatherPage from './timetable/WeatherPage';
import AgentChatModal from './timetable/AgentChatModal';
import type {AgentMsg} from './timetable/agentTypes';

const Slider = SliderBase as unknown as React.ComponentType<any>;

// 默认坐标（重庆大学）：没有历史定位时的兜底
const DEFAULT_LAT = '29.36';
const DEFAULT_LON = '106.18';

/** 午休的空隙 */
const LUNCH_GAP = 2;

/** 每节课高度 */
const CLASS_HEIGHT = 57;

/** 星期显示 */
const weekdays = ['一', '二', '三', '四', '五', '六', '日'];

/** 0~1 的透明度 → 两位十六进制（FF=完全不透明） */
const alphaToHex = (alpha: number) =>
  Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();

/** 课程颜色 */
const courseColors = [
  '#8BC34A',
  '#03A9F4',
  '#FF9800',
  '#E91E63',
  '#9C27B0',
  '#607D8B',
  '#FF5722',
  '#4CAF50',
];

export default function TimetableScreen() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [currentWeek, setCurrentWeek] = useState(1);
  const [textContent, setTextContent] = useState('');
  const [semesterStartDate, setSemesterStartDate] = useState('');
  const [selectedBgUri, setSelectedBgUri] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<
    | 'settings'
    | 'import'
    | 'manualLoc'
    | 'date'
    | 'period'
    | 'appearance'
    | 'detail'
    | 'confirmDelete'
    | 'auth'
    | 'agent'
    | null
  >(null);
  const [Section_start_times, setSection_start_times] = useState([
    '08:30',
    '09:25',
    '10:30',
    '11:25',
    '13:30',
    '14:25',
    '15:20',
    '16:25',
    '17:20',
    '19:00',
    '19:55',
  ]);
  const [class_Duration, setClass_Duration] = useState(45);
  const [blockAlpha, setBlockAlpha] = useState(0.5);
  const [backdropAlpha, setBackdropAlpha] = useState(0.4);
  const [markerVisible, setMarkerVisible] = useState(true);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [weather, setWeather] = useState<{hours: HourlyForecast[]} | null>(
    null,
  );
  const [weatherFailed, setWeatherFailed] = useState(false);
  const [weatherPageH, setWeatherPageH] = useState(0);
  const [dayIndex, setDayIndex] = useState(0);
  const [myLat, setMyLat] = useState(DEFAULT_LAT);
  const [myLon, setMyLon] = useState(DEFAULT_LON);
  const [weatherMsg, setWeatherMsg] = useState('');
  // 天气数据成功拉取的时间戳（用于"X 分钟前更新"）
  const [weatherFetchedAt, setWeatherFetchedAt] = useState<number | null>(null);
  const [userToken, setUserToken] = useState<string | null>(null);
  const [authName, setAuthName] = useState('');
  const [authPwd, setAuthPwd] = useState('');
  // 正在等待后端把文件转成文本
  const [converting, setConverting] = useState(false);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [importNeedsReview, setImportNeedsReview] = useState(false);
  // 课表助手：消息流 / 输入框 / 发送中
  const [agentMsgs, setAgentMsgs] = useState<AgentMsg[]>([]);
  const [agentInput, setAgentInput] = useState('');
  const [agentSending, setAgentSending] = useState(false);
  // 用户长期记忆（本地持久，每次请求携带）
  const [agentMemory, setAgentMemory] = useState<string[]>([]);
  // 加载并随机选择背景图片
  const loadBackgroundImage = async () => {
    const images = await loadFolderImages('bg');
    if (images.length > 0) {
      const randomIndex = Math.floor(Math.random() * images.length);
      const bgUri = images[randomIndex];
      setSelectedBgUri(bgUri);
      console.log('背景URI:', bgUri);
      console.log(`从 ${images.length} 张图片中选择了第 ${randomIndex + 1} 张`);
    } else {
      setSelectedBgUri(null);
      console.log('未找到相册图片，使用默认背景');
    }
  };
  //计算top
  const get_top = (startSection: number) =>
    startSection <= 4
      ? (startSection - 1) * CLASS_HEIGHT
      : (startSection - 5) * CLASS_HEIGHT + LUNCH_GAP + 4 * CLASS_HEIGHT;
  //计算结束时间
  const get_end_time = (start_time: string, duration: number) => {
    const [h, m] = start_time.split(':').map(Number);
    const remainder = Math.floor((m + duration) / 60);
    const hour = (h + remainder) % 24;
    const minute = (m + duration) % 60;
    return `${hour.toString().padStart(2, '0')}:${minute
      .toString()
      .padStart(2, '0')}`;
  };

  useEffect(() => {
    (async () => {
      const saved = await AsyncStorage.getItem('parsedCourses');
      if (saved) {
        setCourses(JSON.parse(saved));
      }

      // 加载保存的学期开始日期
      const savedDate = await AsyncStorage.getItem('semesterStartDate');
      if (savedDate) {
        setSemesterStartDate(savedDate);
      }
      // 自动定位到今天所在周（未设置日期时用默认开学日）
      setCurrentWeek(getCurrentWeek(savedDate ?? ''));
      //加载保存的时段设置
      const savedSetionStartTimes = await AsyncStorage.getItem(
        'section_start_times',
      );
      if (savedSetionStartTimes) {
        setSection_start_times(JSON.parse(savedSetionStartTimes));
      }

      const savedClassDuration = await AsyncStorage.getItem('class_Duration');
      if (savedClassDuration) {
        setClass_Duration(JSON.parse(savedClassDuration));
      }
      // 加载格子透明度
      const savedAlpha = await AsyncStorage.getItem('block_alpha');
      if (savedAlpha) {
        setBlockAlpha(JSON.parse(savedAlpha));
      }
      // 加载天气页底衬透明度
      const savedBackdrop = await AsyncStorage.getItem('backdrop_alpha');
      if (savedBackdrop) {
        setBackdropAlpha(JSON.parse(savedBackdrop));
      }
      //加载时间标记可见性
      const savedMarkerVisible = await AsyncStorage.getItem('markerVisible');
      if (savedMarkerVisible) {
        setMarkerVisible(JSON.parse(savedMarkerVisible));
      }
      //加载登录 token
      const savedToken = await getToken();
      if (savedToken) {
        setUserToken(savedToken);
      }
      //加载上次编辑的课表文本（方便在文本框里持续修改）
      const savedImportText = await AsyncStorage.getItem('import_text');
      if (savedImportText) {
        setTextContent(savedImportText);
      }
      //加载助手聊天记录（本地保留最近 10 条）
      const savedAgentChat = await AsyncStorage.getItem('agent_chat');
      if (savedAgentChat) {
        try {
          setAgentMsgs(JSON.parse(savedAgentChat));
        } catch {
          // 忽略损坏的本地缓存
        }
      }
      // 加载用户长期记忆
      const savedAgentMemory = await AsyncStorage.getItem('agent_memory');
      if (savedAgentMemory) {
        try {
          setAgentMemory(JSON.parse(savedAgentMemory));
        } catch {
          // 忽略损坏的本地缓存
        }
      }
    })();
  }, []);

  // token 失效的统一处理：request() 清掉本地 token 后，这里清页面状态
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUserToken(null);
      setWeather(null);
      setWeatherMsg('登录已过期，请重新登录');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // 拉天气数据
  const fetchWeather = async (lat: string, lon: string) => {
    try {
      const result = await weatherApi.getHourly(lat, lon);
      if (!result.ok) {
        if (result.status === 401) {
          setWeather(null);
          setWeatherMsg('请先登录（设置 → 登录）');
          return;
        }
        setWeatherFailed(true);
        return;
      }
      setWeather(result.data);
      setWeatherFetchedAt(Date.now());
    } catch (err) {
      console.error('天气获取失败:', err);
      setWeatherFailed(true);
    }
  };

  /** 登录/注册：成功存 token + 立刻用新身份重拉天气 */
  const auth = async (mode: 'login' | 'register') => {
    try {
      const params = {username: authName, password: authPwd};

      if (mode === 'register') {
        const result = await authApi.register(params);
        if (result.ok && result.data?.code === 0) {
          // 注册接口不返回 token：注册成功后自动走一次登录拿 token
          Alert.alert('成功', '注册成功，正在自动登录');
          await auth('login');
        } else {
          Alert.alert('失败', result.message || '注册失败');
        }
        return;
      }

      const result = await authApi.login(params);
      // 登录：token 是成功标志
      const token = result.data?.token;
      if (result.ok && token) {
        await saveToken(token);
        setUserToken(token);
        setActiveModal(null);
        Alert.alert('成功', '登录成功');
        fetchWeather(myLat, myLon);
      } else {
        Alert.alert('失败', result.message || '登录失败');
      }
    } catch (err) {
      console.error('auth 失败:', err);
      Alert.alert('失败', err instanceof Error ? err.message : '网络错误');
    }
  };

  /** 选择课表文件（xlsx/xls/ics/pdf/图片）→ 上传后端按内容识别 → 结果进预览，不自动保存 */
  const pickTimetableFile = async () => {
    try {
      const picked = await DocumentPicker.pick({
        // ICS / PDF / 图片在不同平台没有统一 MIME；用 */* 交给后端按内容识别
        type: [DocumentPicker.types.allFiles],
        copyTo: 'cachesDirectory',
      });
      const file = picked[0];
      setConverting(true);
      setImportWarnings([]);
      setImportNeedsReview(false);

      const result = await timetableApi.convertFile(file, {
        // 后端 ICS 映射需要第一周周一；用户输入的是开学日期，先换算
        semesterStartDate: formatSemesterStartForApi(semesterStartDate),
        sectionStartTimes: Section_start_times.join(','),
        classDuration: class_Duration,
      });
      if (!result.ok) {
        if (result.status === 401) {
          Alert.alert('提示', '请先登录');
          return;
        }
        if (result.status === 415 || result.code === 4101) {
          Alert.alert(
            '不支持的文件',
            result.message || '仅支持 xlsx / xls / ics / pdf / png / jpg 文件',
          );
          return;
        }
        if (result.status === 413 || result.code === 4102) {
          Alert.alert('文件过大', result.message || '请上传较小的文件');
          return;
        }
        if (result.status === 422 || result.code === 4103) {
          Alert.alert('无法解析', result.message || '文件内容无法解析，请检查文件');
          return;
        }
        if (result.code === 4104) {
          Alert.alert(
            '暂不支持',
            result.message || '图片/扫描版识别服务未配置，暂不支持该文件',
          );
          return;
        }
        if (result.code === 4105) {
          Alert.alert(
            '识别失败',
            result.message || '图片/扫描版识别服务调用失败，请稍后重试',
          );
          return;
        }
        if (result.code === 4005) {
          Alert.alert(
            '今日额度已用完',
            '今日 AI 助手公共额度已用完，明天 0 点自动恢复，手动编辑不受影响',
          );
          return;
        }
        if (result.code === 4007 || result.status === 503) {
          Alert.alert('服务繁忙', '成本保护服务暂不可用，请稍后再试');
          return;
        }
        Alert.alert('转换失败', result.message || `服务返回 ${result.status}`);
        return;
      }

      const data = result.data;
      const warnings = Array.isArray(data?.warnings) ? data?.warnings ?? [] : [];
      setImportWarnings(warnings);
      setImportNeedsReview(!!data?.needsReview);
      if (data?.text) {
        setTextContent(data.text);
        AsyncStorage.setItem('import_text', data.text);
        Alert.alert(
          '转换完成',
          warnings.length > 0
            ? `请检查文本内容（${warnings.length} 条提示），确认无误后点击保存`
            : '请检查文本内容，确认无误后点击保存',
        );
      } else {
        Alert.alert(
          '转换完成',
          warnings.length > 0
            ? warnings.join('\n')
            : '文件已解析，但没有可导入的课表文本，请手动填写',
        );
      }
    } catch (err) {
      // 用户点了取消不算错误
      if (DocumentPicker.isCancel(err)) {
        return;
      }
      console.error('文件导入失败:', err);
      Alert.alert('失败', '选择文件或转换时出错');
    } finally {
      setConverting(false);
    }
  };

  /** 发送聊天消息：旧提案置为过期，请求 agent，有变更则返回可确认的提案 */
  const sendAgentMessage = async () => {
    const text = agentInput.trim();
    if (!text) {
      return;
    }
    if (!userToken) {
      Alert.alert('提示', '请先登录（设置 → 登录）');
      return;
    }
    const userMsg: AgentMsg = {
      id: `${Date.now()}-u`,
      role: 'user',
      kind: 'text',
      content: text,
    };
    const base = agentMsgs
      .map(m =>
        m.kind === 'proposal' && m.status === 'pending'
          ? {...m, status: 'superseded' as const}
          : m,
      )
      .slice(-7);
    const withUser = [...base, userMsg];
    setAgentMsgs(withUser);
    setAgentInput('');
    setAgentSending(true);
    try {
      // 近 4 轮原文（8 条消息）足够解析指代；更早的信息交给长期记忆
      const history = withUser.slice(-8).map(m => ({
        role: m.role,
        content:
          m.warnings && m.warnings.length
            ? `${m.content}\n（系统提示：${m.warnings.join('；')}）`
            : m.content,
      }));
      const result = await agentApi.chat({
        timetableText: textContent,
        currentWeek,
        messages: history,
        memory: agentMemory,
      });
      if (!result.ok) {
        if (result.status === 401) {
          Alert.alert('提示', '请先登录');
          return;
        }
        // 非登录失败：保留用户输入，避免额度/限流/熔断后还要重新打字
        setAgentInput(text);
        if (result.code === 4005) {
          Alert.alert(
            '今日额度已用完',
            '今日 AI 助手公共额度已用完，明天 0 点自动恢复，手动查看和编辑课表不受影响',
          );
        } else if (result.code === 4006) {
          Alert.alert(
            '今日次数已用完',
            '你今天的 AI 助手使用次数已达上限，明天 0 点恢复，手动编辑不受影响',
          );
        } else if (result.code === 4004) {
          Alert.alert('操作太频繁', '操作太频繁，请稍后再试');
        } else if (result.code === 4007 || result.status === 503) {
          Alert.alert('服务繁忙', '成本保护服务暂不可用，请稍后再试');
        } else {
          Alert.alert('失败', result.message || `助手服务返回 ${result.status}`);
        }
        return;
      }
      const data = result.data;
      // 合并模型给出的长期记忆（去重，最多 20 条）
      const updates = data?.memoryUpdates ?? [];
      if (updates.length > 0) {
        setAgentMemory(prev => {
          const merged = Array.from(new Set([...prev, ...updates])).slice(-20);
          AsyncStorage.setItem('agent_memory', JSON.stringify(merged));
          return merged;
        });
      }
      const changed = !!data?.changed && !!data?.newTimetableText;
      const assistantMsg: AgentMsg = {
        id: `${Date.now()}-a`,
        role: 'assistant',
        kind: changed ? 'proposal' : 'text',
        content: data?.reply || '（没有回复）',
        warnings: data?.warnings ?? [],
        newTimetableText: changed ? data?.newTimetableText : undefined,
        status: changed ? 'pending' : undefined,
        actions: changed ? data?.actions ?? [] : [],
        baseVersion: data?.baseVersion,
      };
      const next = [...withUser, assistantMsg].slice(-8);
      setAgentMsgs(next);
      AsyncStorage.setItem('agent_chat', JSON.stringify(next));
    } catch (err) {
      console.error('agent 请求失败:', err);
      Alert.alert('失败', err instanceof Error ? err.message : '网络错误');
    } finally {
      setAgentSending(false);
    }
  };

  /** 确认提案：写入课表文本 → 解析 → 保存；其余待定提案作废 */
  /** 真正落盘：解析文本 → 保存课表 → 更新提案状态 */
  const applyProposal = async (msg: AgentMsg) => {
    if (!msg.newTimetableText) {
      return;
    }
    try {
      const parsed = parseTextTimetable(msg.newTimetableText);
      await AsyncStorage.setItem('parsedCourses', JSON.stringify(parsed));
      await AsyncStorage.setItem('import_text', msg.newTimetableText);
      setCourses(parsed);
      setTextContent(msg.newTimetableText);
      const next = agentMsgs.map(m => {
        if (m.id === msg.id) {
          return {...m, status: 'confirmed' as const};
        }
        if (m.kind === 'proposal' && m.status === 'pending') {
          return {...m, status: 'superseded' as const};
        }
        return m;
      });
      setAgentMsgs(next);
      AsyncStorage.setItem('agent_chat', JSON.stringify(next));
      Alert.alert('已应用', '课表已更新');
    } catch (err) {
      Alert.alert('应用失败', err instanceof Error ? err.message : '文本解析失败');
    }
  };

  /** 确认提案：先校验 baseVersion（防止基于旧课表落盘），再二次确认后执行 */
  const confirmProposal = (msg: AgentMsg) => {
    if (!msg.newTimetableText) {
      return;
    }
    if (
      msg.baseVersion !== undefined &&
      javaStringHash(textContent) !== msg.baseVersion
    ) {
      const next = agentMsgs.map(m =>
        m.id === msg.id ? {...m, status: 'superseded' as const} : m,
      );
      setAgentMsgs(next);
      AsyncStorage.setItem('agent_chat', JSON.stringify(next));
      Alert.alert('提案已过期', '课表已发生变化，请重新生成提案');
      return;
    }
    const count = msg.actions?.length ?? 1;
    Alert.alert('确认应用', `将修改 ${count} 处课表，是否继续？`, [
      {text: '取消', style: 'cancel'},
      {
        text: '确认',
        onPress: () => {
          void applyProposal(msg);
        },
      },
    ]);
  };

  /** 清空对话：删除本地聊天记录与长期记忆（不可恢复） */
  const clearAgentHistory = () => {
    Alert.alert('清空对话', '将删除全部聊天记录和长期记忆，确认？', [
      {text: '取消', style: 'cancel'},
      {
        text: '清空',
        style: 'destructive',
        onPress: async () => {
          await AsyncStorage.removeItem('agent_chat');
          await AsyncStorage.removeItem('agent_memory');
          setAgentMsgs([]);
          setAgentMemory([]);
        },
      },
    ]);
  };

  // 每 60 秒 tick 一次：tick 本身不用读，它只负责触发重渲染，
  // 让天气页的"X 分钟前更新"重新计算（父组件重渲染会传导给 WeatherPage）
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 60000);
    return () => clearInterval(id); // 卸载时清理定时器，防内存泄漏
  }, []);

  // 进 App：权限 → 定位（失败回退上次坐标）→ 拉天气
  useEffect(() => {
    (async () => {
      try {
        const already = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        );
        const granted =
          already ||
          (await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          )) === PermissionsAndroid.RESULTS.GRANTED;
        if (!granted) {
          setWeatherMsg('请授予应用定位权限并打开定位以获得天气服务');
          return;
        }
        Geolocation.getCurrentPosition(
          pos => {
            const lat = pos.coords.latitude.toFixed(2);
            const lon = pos.coords.longitude.toFixed(2);
            setMyLat(lat);
            setMyLon(lon);
            AsyncStorage.setItem('last_lat', lat); // 每次成功定位都更新本地坐标
            AsyncStorage.setItem('last_lon', lon);
            fetchWeather(lat, lon);
          },
          async () => {
            // 同意过权限但定位失败（如 GPS 没开）→ 用上次的经纬度
            const lastLat = await AsyncStorage.getItem('last_lat');
            const lastLon = await AsyncStorage.getItem('last_lon');
            if (lastLat && lastLon) {
              setMyLat(lastLat);
              setMyLon(lastLon);
              fetchWeather(lastLat, lastLon);
            } else {
              setWeatherMsg('请授予应用定位权限并打开定位以获得天气服务');
            }
          },
          {enableHighAccuracy: false, timeout: 10000, maximumAge: 300000},
        );
      } catch (err) {
        console.error('定位流程异常:', err);
        setWeatherMsg('请授予应用定位权限并打开定位以获得天气服务');
      }

      await loadBackgroundImage();
    })();
  }, []);

  // 旋转屏幕时会自动触发重渲染，返回新尺寸
  const {width, height} = useWindowDimensions();
  /** 每日列宽度 */
  const dayWidth = width / 7;
  /** 横屏时课表超出屏幕高度，启用页面内滚动 */
  const isLandscape = width > height;

  // ---- 课表助手悬浮气泡：可拖动，点按打开聊天 ----
  const bubbleBase = useRef({x: -1, y: -1});
  if (bubbleBase.current.x < 0) {
    bubbleBase.current = {x: width - 64, y: height * 0.35};
  }
  const bubbleOffset = useRef(
    new Animated.ValueXY(bubbleBase.current),
  ).current;
  const bubbleMoved = useRef(false);
  const bubblePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        bubbleMoved.current = false;
      },
      onPanResponderMove: (_, g) => {
        if (Math.abs(g.dx) + Math.abs(g.dy) > 6) {
          bubbleMoved.current = true;
        }
        bubbleOffset.setValue({
          x: bubbleBase.current.x + g.dx,
          y: bubbleBase.current.y + g.dy,
        });
      },
      onPanResponderRelease: (_, g) => {
        if (!bubbleMoved.current) {
          bubbleOffset.setValue(bubbleBase.current);
          // 不能读闭包里的 userToken：PanResponder 由 useRef 仅在首次渲染创建，
          // 会把当时的 null 永远捕获住 —— 现读存储才是最新状态
          getToken().then(token => {
            if (!token) {
              Alert.alert('提示', '请先登录（设置 → 登录）');
            } else {
              setActiveModal('agent');
            }
          });
          return;
        }
        const x = Math.min(Math.max(6, bubbleBase.current.x + g.dx), width - 58);
        const y = Math.min(
          Math.max((StatusBar.currentHeight ?? 0) + 8, bubbleBase.current.y + g.dy),
          height - 140,
        );
        bubbleBase.current = {x, y};
        bubbleOffset.setValue({x, y});
      },
    }),
  ).current;

  /** 计算每周日期 */
  const getWeekDates = () => {
    const dates = [];
    const firstMonday = getFirstMonday(semesterStartDate);

    const currentMonday = new Date(firstMonday);
    currentMonday.setDate(firstMonday.getDate() + (currentWeek - 1) * 7);
    for (let i = 0; i < 7; i++) {
      const date = new Date(currentMonday);
      date.setDate(currentMonday.getDate() + i);
      dates.push(date);
    }
    return dates;
  };
  const weekDates = getWeekDates();

  /** 某门课的天气预警：null=无需提示；strong=true 用 !，false 用 ? */
  const getWeatherWarning = (
    c: Course,
  ): {icon: string; strong: boolean} | null => {
    if (!weather?.hours?.length) {
      return null;
    }
    // 按课程所在的具体日期匹配预报（预报只覆盖未来 10 天，翻到更远的周自然无提示）
    const courseDate = weekDates[c.day - 1];
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateKey = `${courseDate.getFullYear()}-${pad(
      courseDate.getMonth() + 1,
    )}-${pad(courseDate.getDate())}`;
    // 上课时间窗口：课前 20 分钟 ~ 课后 20 分钟
    const startTime = Section_start_times[c.startSection - 1];
    const endTime = Section_start_times[c.endSection - 1];
    if (!startTime || !endTime) {
      return null;
    } // 超出已定义时段（第12节之后）的课不提示
    const from = toMinutes(startTime) - 20;
    const to = toMinutes(get_end_time(endTime, class_Duration)) + 20;
    let best: {icon: string; prob: number} | null = null;
    for (const h of weather.hours) {
      if (!h.forecastTime.startsWith(dateKey)) {
        continue;
      }
      const d = new Date(h.forecastTime);
      const mins = d.getHours() * 60 + d.getMinutes();
      if (mins >= from && mins <= to) {
        const p = h.precipitation.probability;
        if (!best || p > best.prob) {
          best = {icon: iconOf(h), prob: p};
        } // 窗口内取最大概率
      }
    }
    if (!best) {
      return null;
    }
    if (best.prob > 0.6) {
      return {icon: best.icon, strong: true};
    }
    if (best.prob >= 0.3) {
      return {icon: best.icon, strong: false};
    }
    return null;
  };

  // 按天分组：每天一页温度曲线
  const dayGroups: DayGroup[] = [];
  for (const h of weather?.hours ?? []) {
    const key = h.forecastTime.slice(0, 10);
    const last = dayGroups[dayGroups.length - 1];
    if (last && last.key === key) {
      last.hours.push(h);
    } else {
      const d = new Date(h.forecastTime);
      dayGroups.push({
        key,
        label: `${d.getMonth() + 1}月${d.getDate()}日`,
        hours: [h],
      });
    }
  }

  const weekCourses = courses.filter(
    c => currentWeek >= c.startWeek && currentWeek <= c.endWeek,
  );

  // 本周有课的节次 → Set 去重 → 排序 → 时间线数据
  const timeMarkers = [...new Set(weekCourses.map(c => c.startSection))]
    .filter(s => s >= 1 && s <= Section_start_times.length)
    .sort((a, b) => a - b)
    .map(startSection => ({
      time: Section_start_times[startSection - 1],
      top: get_top(startSection),
    }));

  const formatDate = (date: Date) => {
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    return `${month}.${day}`;
  };

  // 横滑切周的跟手位移量（useRef：动画值必须跨渲染保持同一个对象）
  const translateX = useRef(new Animated.Value(0)).current;

  // 松手/被抢时弹回原位
  const springBack = () => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
    }).start();
  };

  /** 手势切周 */
  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, g) => {
      const {dx, dy} = g;

      //水平滑动判断
      const isHorizontal =
        Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3;

      return isHorizontal;
    },

    // 接管期间：课表实时跟手平移
    onPanResponderMove: (_, g) => {
      translateX.setValue(g.dx);
    },

    onPanResponderRelease: (_, g) => {
      const {dx} = g;

      if (courses.length !== 0) {
        if (dx < -25) {
          const newWeek = currentWeek + 1;
          setCurrentWeek(newWeek);
          NativeModules.VibrationModule.vibrate(100); // 切周成功：短震动反馈
        } else if (dx > 25 && currentWeek > 1) {
          const newWeek = currentWeek - 1;
          setCurrentWeek(newWeek);
          NativeModules.VibrationModule.vibrate(100);
        }
      }
      springBack();
    },

    // 手势被抢走时也弹回，避免课表卡在偏移位置
    onPanResponderTerminate: springBack,
  });

  /** 课程颜色 */
  const getCourseColor = (index: number) => {
    return courseColors[index % courseColors.length];
  };

  /** 格子内容（单格与并排格共用；small=true 时字号缩小） */
  const renderCellContent = (c: Course, height: number, small: boolean) => {
    const warning = getWeatherWarning(c);
    return (
      <>
        <View style={{flex: 1}}>
          <Text
            style={[styles.courseName, {fontSize: small ? 10 : 13}]}
            numberOfLines={
              small ? 2 : Math.max(1, Math.floor((height - 20) / 16 - 3))
            }>
            {c.courseName}
          </Text>
          {warning && (
            <Text
              style={[styles.courseWeatherIcon, small && {fontSize: 12}]}>
              {warning.icon}
              {warning.strong ? '!' : '?'}
            </Text>
          )}
        </View>
        {c.teacher ? (
          <Text
            style={[styles.courseTeacher, {fontSize: small ? 9 : 11}]}
            numberOfLines={1}>
            {c.teacher}
          </Text>
        ) : null}
        <Text
          style={[styles.courseLocation, {fontSize: small ? 9 : 12}]}
          numberOfLines={2}>
          {c.location}
        </Text>
      </>
    );
  };

  /**
   * 本周课程按"星期 + 节次重叠"聚类：
   * 同簇只有 1 门 = 普通格子；多门 = 撞课，横向并排显示（数据仍是多行课程，不改模型）
   */
  const courseClusters = (() => {
    type Item = {c: Course; idx: number};
    const out: {items: Item[]; top: number; height: number}[] = [];
    for (let day = 1; day <= 7; day++) {
      const list = weekCourses
        .map((c, idx) => ({c, idx}))
        .filter(x => x.c.day === day)
        .sort((a, b) => a.c.startSection - b.c.startSection);
      let current: Item[] = [];
      let maxEnd = 0;
      const flush = () => {
        if (current.length === 0) {
          return;
        }
        const top = get_top(current[0].c.startSection);
        const bottom = get_top(maxEnd) + CLASS_HEIGHT;
        out.push({items: current, top, height: bottom - top});
        current = [];
      };
      for (const item of list) {
        if (current.length === 0) {
          current = [item];
          maxEnd = item.c.endSection;
        } else if (item.c.startSection <= maxEnd) {
          current.push(item);
          maxEnd = Math.max(maxEnd, item.c.endSection);
        } else {
          flush();
          current = [item];
          maxEnd = item.c.endSection;
        }
      }
      flush();
    }
    return out;
  })();

  /** 清空课表 */
  const clearCourses = async () => {
    await AsyncStorage.removeItem('parsedCourses');
    setCourses([]);
    Alert.alert('已清空', '课表已删除');
  };

  /** 判断两段是否属于同一门课（同名+同天+同节次；分段导入会产生多个对象） */
  const isSameCourse = (a: Course, b: Course) =>
    a.courseName === b.courseName &&
    a.day === b.day &&
    a.startSection === b.startSection &&
    a.endSection === b.endSection;

  /** 删除课程：deleteAll=true 删整门课；false 只删当前周这一格（跨周课拆成前后两段） */
  const deleteCourse = (deleteAll: boolean) => {
    if (!selectedCourse) {
      return;
    }
    let next: Course[];
    if (deleteAll) {
      next = courses.filter(c => !isSameCourse(c, selectedCourse));
    } else {
      next = courses.flatMap(c => {
        if (c !== selectedCourse) {
          return [c];
        }
        const parts: Course[] = [];
        if (currentWeek > c.startWeek) {
          parts.push({...c, endWeek: currentWeek - 1});
        }
        if (currentWeek < c.endWeek) {
          parts.push({...c, startWeek: currentWeek + 1});
        }
        return parts; // 前后都不剩（单周课）= 整门消失
      });
    }
    setCourses(next);
    AsyncStorage.setItem('parsedCourses', JSON.stringify(next));
    setSelectedCourse(null);
    setActiveModal(null);
  };

  // 同一门课的所有分段（用于"整门课删除"的匹配和真实周数范围显示）
  const sameCourseSegments = selectedCourse
    ? courses.filter(c => isSameCourse(c, selectedCourse))
    : [];
  const courseWeekSpan = sameCourseSegments.length
    ? `${Math.min(...sameCourseSegments.map(s => s.startWeek))}-${Math.max(
        ...sameCourseSegments.map(s => s.endWeek),
      )}`
    : '';

  return (
    <View style={[styles.container, {backgroundColor: '#ECEFF1'}]}>
      {selectedBgUri ? (
        <ImageBackground
          source={{uri: selectedBgUri}}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : null}
      <StatusBar
        translucent={true}
        backgroundColor="transparent"
        barStyle="light-content"
      />
      {/* 顶部 */}
      <View style={styles.header}>
        <Text style={styles.weekText}>
          {courses.length === 0
            ? '目前还没导入课表呢 *-*'
            : `       第 ${currentWeek} 周`}
        </Text>

        <TouchableOpacity onPress={() => setActiveModal('settings')}>
          <Text style={styles.gear}>🔧</Text>
        </TouchableOpacity>
      </View>

      {/* 星期栏 */}
      <View style={styles.weekRow}>
        {weekdays.map((w, i) => (
          <View key={i} style={[styles.weekItem, {width: dayWidth}]}>
            <Text style={styles.weekName}>{w}</Text>
            <Text style={styles.dateText}>{formatDate(weekDates[i])}</Text>
          </View>
        ))}
      </View>

      {/* 课表页 + 天气曲线页：纵向翻页列表 */}
      <FlatList
        style={{flex: 1}}
        data={['weather']}
        keyExtractor={(_, i) => String(i)}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        onLayout={e => setWeatherPageH(e.nativeEvent.layout.height)}
        ListHeaderComponent={
          // paddingTop 4：顶部时间标记有 top-8 的偏移，留出空间避免被列表顶部裁掉一半
          <View
            style={[
              {paddingTop: 4},
              weatherPageH > 0 ? {height: weatherPageH} : null,
            ]}>
            {/* 横屏时课表比屏幕高：启用页面内竖向滚动；竖屏保持原行为（不滚） */}
            <ScrollView
              scrollEnabled={isLandscape}
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
              contentContainerStyle={
                isLandscape ? {paddingBottom: 16} : undefined
              }>
              {/* 手势在外层捕获*/}
              <Animated.View
              style={{transform: [{translateX}]}}
              {...panResponder.panHandlers}>
              {/* 课程格子的画布 */}
              <View
                style={[
                  styles.grid,
                  {
                    width: dayWidth * 7,
                    height: CLASS_HEIGHT * 13,
                  },
                ]}>
                {/* 时间虚线（渲染在课程格子下方） */}
                {markerVisible &&
                  timeMarkers.map(({time, top}) => (
                    <View
                      key={time}
                      style={[
                        styles.timeMarker,
                        {top: top - 8, width: dayWidth * 7},
                      ]}>
                      <View style={styles.timeDash} />
                      <Text style={styles.timeText}>{time}</Text>
                      <View style={styles.timeDash} />
                    </View>
                  ))}
                {courseClusters.map(cluster => {
                  if (cluster.items.length === 1) {
                    const {c, idx} = cluster.items[0];
                    return (
                      <TouchableOpacity
                        key={`c-${idx}`}
                        style={[
                          styles.courseBlock,
                          {
                            left: (c.day - 1) * dayWidth,
                            top: cluster.top,
                            width: dayWidth - 6,
                            height: cluster.height,
                            backgroundColor:
                              getCourseColor(idx) + alphaToHex(blockAlpha),
                          },
                        ]}
                        onPress={() => {
                          setSelectedCourse(c);
                          setActiveModal('detail');
                        }}>
                        {renderCellContent(c, cluster.height, false)}
                      </TouchableOpacity>
                    );
                  }
                  // 撞课：同一时段多门课横向并排；每门课按自己的节次占高度
                  // （7-8 节与 8-9 节并存时，各自只占自己的 2 节课，不被拉满整簇）
                  return (
                    <View
                      key={`g-${cluster.items[0].idx}`}
                      style={{
                        position: 'absolute',
                        left: (cluster.items[0].c.day - 1) * dayWidth,
                        top: cluster.top,
                        width: dayWidth - 6,
                        height: cluster.height,
                        flexDirection: 'row',
                        alignItems: 'flex-start',
                      }}>
                      {cluster.items.map(({c, idx}) => {
                        const ownTop = get_top(c.startSection);
                        const ownHeight =
                          get_top(c.endSection) + CLASS_HEIGHT - ownTop;
                        return (
                          <TouchableOpacity
                            key={`s-${idx}`}
                            onPress={() => {
                              setSelectedCourse(c);
                              setActiveModal('detail');
                            }}
                            style={{
                              flex: 1,
                              alignSelf: 'flex-start',
                              marginTop: ownTop - cluster.top,
                              height: ownHeight,
                              marginHorizontal: 1,
                              borderRadius: 6,
                              padding: 2,
                              justifyContent: 'space-between',
                              backgroundColor:
                                getCourseColor(idx) + alphaToHex(blockAlpha),
                            }}>
                            {renderCellContent(c, ownHeight, true)}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  );
                })}

                {courses.length === 0 && (
                  <View style={{padding: 20}}>
                    <Text
                      style={{
                        fontSize: 16,
                        textAlign: 'center',
                        color: '#666',
                      }}>
                      点击右上角设置图标导入课表
                    </Text>
                  </View>
                )}
              </View>
            </Animated.View>
            <Text style={{fontSize: 14, textAlign: 'center', color: '#666'}}>
              {weather?.hours?.length
                ? `${weather.hours[0].condition.text} ${Math.round(
                    weather.hours[0].temperature.value,
                  )}°C`
                : weatherFailed
                ? '天气加载失败'
                : '暂无天气信息'}
            </Text>
            </ScrollView>
          </View>
        }
        renderItem={() => (
          <View
            style={
              weatherPageH > 0 ? {height: weatherPageH, padding: 8} : undefined
            }>
            <View
              style={{
                flex: 1,
                borderRadius: 14,
                backgroundColor: '#FFFFFF' + alphaToHex(backdropAlpha),
              }}>
              {dayGroups.length > 0 ? (
                <WeatherPage
                  groups={dayGroups}
                  index={dayIndex}
                  onSelect={setDayIndex}
                  lat={myLat}
                  lon={myLon}
                  onOpenManualLoc={() => setActiveModal('manualLoc')}
                  updatedAt={weatherFetchedAt}
                />
              ) : (
                <Text
                  style={{
                    textAlign: 'center',
                    marginTop: 60,
                    color: '#666',
                    fontSize: 15,
                  }}>
                  {weatherMsg || '天气加载中…'}
                </Text>
              )}
            </View>
          </View>
        )}
      />

      {/* 课表助手悬浮气泡：可拖动，点按打开聊天（未登录先提示登录） */}
      <Animated.View
        {...bubblePan.panHandlers}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transform: bubbleOffset.getTranslateTransform(),
        }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: '#FFFFFFEE',
            alignItems: 'center',
            justifyContent: 'center',
            elevation: 6,
            shadowColor: '#000',
            shadowOpacity: 0.2,
            shadowRadius: 6,
          }}>
          <Text style={{fontSize: 24}}>💬</Text>
        </View>
      </Animated.View>

      {/* 课表助手聊天框 */}
      <AgentChatModal
        visible={activeModal === 'agent'}
        onClose={() => setActiveModal(null)}
        messages={agentMsgs}
        input={agentInput}
        sending={agentSending}
        onChangeInput={setAgentInput}
        onSend={sendAgentMessage}
        onConfirm={confirmProposal}
        onClearHistory={clearAgentHistory}
        memoryCount={agentMemory.length}
      />

      {/* 导入弹窗 */}
      <BaseModal
        visible={activeModal === 'import'}
        title="导入课表"
        onClose={() => setActiveModal(null)}>
        {/* 左上角：从文件导入（Excel / ICS / PDF / 图片，后端按内容识别） */}
        <View style={{flexDirection: 'row', marginBottom: 6}}>
          <TouchableOpacity onPress={pickTimetableFile} disabled={converting}>
            <Text
              style={{
                fontSize: 14,
                color: converting ? '#999' : '#007AFF',
              }}>
              {converting
                ? '正在转换…'
                : '📄 从文件导入（Excel / ICS / PDF / 图片）'}
            </Text>
          </TouchableOpacity>
        </View>

        {importWarnings.length > 0 && (
          <View style={{marginBottom: 6}}>
            {importNeedsReview && (
              <Text style={{fontSize: 12, color: '#B26A00', marginBottom: 2}}>
                需要人工核对后再保存
              </Text>
            )}
            {importWarnings.map((w, i) => (
              <Text
                key={`import-warn-${i}`}
                style={{fontSize: 12, color: '#B26A00'}}>
                · {w}
              </Text>
            ))}
          </View>
        )}

        <Text style={[styles.modalSubtitle, {fontSize: 14}]}>
          格式：周一 C语言程序设计 王老师 1-2节 D1211 3-7周
        </Text>

        <TextInput
          style={styles.textInput}
          value={textContent}
          onChangeText={setTextContent}
          onEndEditing={() => {
            AsyncStorage.setItem('import_text', textContent);
          }}
          multiline={true}
          placeholder="例如：周一 C语言程序设计 王老师 1-2节 D1211 3-7周"
          textAlignVertical="top"
        />

        <TouchableOpacity
          style={styles.importButton}
          onPress={async () => {
            try {
              if (!textContent.trim()) {
                Alert.alert('提示', '请输入课表内容');
                return;
              }
              const parsed = parseTextTimetable(textContent);
              if (parsed.length === 0) {
                Alert.alert('提示', '未解析到课程数据');
                return;
              }
              await AsyncStorage.setItem(
                'parsedCourses',
                JSON.stringify(parsed),
              );
              setCourses(parsed);
              await AsyncStorage.setItem('import_text', textContent);
              Alert.alert('成功', `共导入 ${parsed.length} 条记录`);
              setActiveModal(null);
              // 文本保留在文本框里，方便之后继续修改后再次保存
            } catch (err) {
              console.error(err);
              Alert.alert(
                '导入失败',
                err instanceof Error ? err.message : '解析失败',
              );
            }
          }}>
          <Text style={styles.importButtonText}>保存</Text>
        </TouchableOpacity>
      </BaseModal>

      {/* 设置弹窗 */}
      <BaseModal
        title="设置"
        visible={activeModal === 'settings'}
        onClose={() => setActiveModal(null)}>
        <Text style={{color: '#333', fontSize: 14, lineHeight: 20}}>
          自定义课表背景的方法{'\n'}
          前往相册，创建一个名为“bg”的相册，往里面放入图片即可（多张图片将随机选取），确保课表有读取相册权限
        </Text>
        <TouchableOpacity
          style={[styles.settingsButton, {marginTop: 20}]}
          onPress={() => setActiveModal('import')}>
          <Text style={styles.settingsButtonText}>导入课表</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.settingsButton}
          onPress={() => setActiveModal('date')}>
          <Text style={styles.settingsButtonText}>
            设置开学日期（所在周为第一周）
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.settingsButton}
          onPress={() => setActiveModal('period')}>
          <Text style={styles.settingsButtonText}>时段设置</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.settingsButton}
          onPress={() => setActiveModal('appearance')}>
          <Text style={styles.settingsButtonText}>外观设置</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.settingsButton}
          onPress={async () => {
            if (userToken) {
              await clearToken();
              setUserToken(null);
              setWeather(null);
              setWeatherFetchedAt(null);
              setWeatherMsg('已退出登录');
              Alert.alert('已退出登录');
            } else {
              setActiveModal('auth');
            }
          }}>
          <Text style={styles.settingsButtonText}>
            {userToken ? '退出登录' : '登录 / 注册'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.settingsButton, {backgroundColor: '#FF3B30'}]}
          onPress={() => {
            setActiveModal(null);
            Alert.alert('提示', '主人要清空课表吗o(=•ェ•=)m', [
              {text: '算了', style: 'cancel'},
              {text: '确定', onPress: clearCourses},
            ]);
          }}>
          <Text style={[styles.settingsButtonText, {color: '#fff'}]}>
            清空课表
          </Text>
        </TouchableOpacity>
      </BaseModal>

      {/* 日期弹窗 */}
      <BaseModal
        title="选择开学日期"
        visible={activeModal === 'date'}
        onClose={() => setActiveModal(null)}>
        <Text
          style={[
            styles.modalSubtitle,
            {fontSize: 14, marginTop: 20, marginBottom: 10},
          ]}>
          请输入开学日期（该日期所在周为第一周，如2026.9.1）：
        </Text>

        <TextInput
          style={[styles.textInput, {height: 50}]}
          value={semesterStartDate}
          onChangeText={setSemesterStartDate}
          placeholder={semesterStartDate || '2026.9.1'}
          placeholderTextColor="#999"
          keyboardType="numbers-and-punctuation"
        />

        <TouchableOpacity
          style={[styles.importButton, {marginTop: 30}]}
          onPress={async () => {
            try {
              if (!semesterStartDate.trim()) {
                Alert.alert('提示', '请输入日期');
                return;
              }

              // 保存开学日期（所在周作为第一周）
              await AsyncStorage.setItem(
                'semesterStartDate',
                semesterStartDate,
              );

              // 设置日期后重置为第1周
              setCurrentWeek(1);

              // 重新加载课程数据以更新日期显示
              const saved = await AsyncStorage.getItem('parsedCourses');
              if (saved) {
                setCourses(JSON.parse(saved));
              }

              Alert.alert('成功', '开学日期已设置，该日期所在周为第一周');
              setActiveModal(null);
            } catch (error) {
              console.error(error);
              Alert.alert('错误', '设置失败');
            }
          }}>
          <Text style={styles.importButtonText}>确定</Text>
        </TouchableOpacity>
      </BaseModal>

      {/* 时段设置弹窗 */}
      <BaseModal
        title="时段设置"
        visible={activeModal === 'period'}
        onClose={() => setActiveModal(null)}>
        <View style={[{flexDirection: 'row', alignItems: 'center'}]}>
          <Text style={styles.periodText}>每节课时长</Text>
          <TouchableOpacity
            style={styles.periodButtonBox}
            onPress={() => {
              setClass_Duration(Math.max(1, class_Duration - 1));
              AsyncStorage.setItem(
                'class_Duration',
                JSON.stringify(Math.max(1, class_Duration - 1)),
              );
            }}>
            <Text style={styles.periodButton}>-</Text>
          </TouchableOpacity>
          <Text style={styles.periodText}>{class_Duration} </Text>
          <TouchableOpacity
            style={styles.periodButtonBox}
            onPress={() => {
              setClass_Duration(class_Duration + 1);
              AsyncStorage.setItem(
                'class_Duration',
                JSON.stringify(class_Duration + 1),
              );
            }}>
            <Text style={styles.periodButton}>+</Text>
          </TouchableOpacity>
        </View>
        {Section_start_times.map((time, i) => (
          <View key={i} style={[{flexDirection: 'row', alignItems: 'center'}]}>
            <Text style={styles.periodLabel}>第{i + 1}节:</Text>
            <TextInput
              style={[
                styles.textInput,
                {
                  height: 40,
                  width: 70,
                  padding: 4,
                  fontSize: 13,
                  marginBottom: 0,
                },
              ]}
              value={Section_start_times[i]}
              onEndEditing={() => {
                AsyncStorage.setItem(
                  'section_start_times',
                  JSON.stringify(Section_start_times),
                );
              }}
              onChangeText={newTime => {
                setSection_start_times(prev =>
                  prev.map((t, index) => (i === index ? newTime : t)),
                );
              }}
            />
            <Text style={styles.periodLabel}>~</Text>

            <Text style={styles.periodLabel}>
              {get_end_time(Section_start_times[i], class_Duration)}
            </Text>
          </View>
        ))}
      </BaseModal>
      {/* 外观设置弹窗 */}
      <BaseModal
        visible={activeModal === 'appearance'}
        title="外观设置"
        onClose={() => setActiveModal(null)}>
        {/* 透明度滑块 */}
        <View style={{paddingHorizontal: 20}}>
          <Text style={styles.periodLabel}>
            课程格子透明度：{Math.round(blockAlpha * 100)}%
          </Text>
          <Slider
            style={{width: '100%', height: 40}}
            minimumValue={0}
            maximumValue={1}
            step={0.05}
            value={blockAlpha}
            onValueChange={setBlockAlpha}
            onSlidingComplete={(value: number) => {
              AsyncStorage.setItem('block_alpha', JSON.stringify(value));
            }}
          />
        </View>
        <View>
          <Text style={styles.periodLabel}>时间标记可见性：</Text>
          <Switch
            value={markerVisible}
            onValueChange={v => {
              setMarkerVisible(v);
              AsyncStorage.setItem('markerVisible', JSON.stringify(v));
            }}
          />
        </View>
        <View style={{paddingHorizontal: 20, marginTop: 12}}>
          <Text style={styles.periodLabel}>
            天气页面底衬透明度：{Math.round(backdropAlpha * 100)}%
          </Text>
          <Slider
            style={{width: '100%', height: 40}}
            minimumValue={0}
            maximumValue={1}
            step={0.05}
            value={backdropAlpha}
            onValueChange={setBackdropAlpha}
            onSlidingComplete={(value: number) => {
              AsyncStorage.setItem('backdrop_alpha', JSON.stringify(value));
            }}
          />
        </View>
      </BaseModal>
      <BaseModal
        visible={activeModal === 'detail'}
        title="课程详情"
        onClose={() => {
          setActiveModal(null);
          setSelectedCourse(null);
        }}>
        <View style={{flexDirection: 'row'}}>
          <Text style={styles.modalLabel}>课程：</Text>
          <TextInput
            defaultValue={selectedCourse?.courseName}
            onChangeText={newName => {
              const next = courses.map(c =>
                c === selectedCourse ? {...c, courseName: newName} : c,
              ); // 定位 + 替换
              setCourses(next); // 写回课表
              AsyncStorage.setItem('parsedCourses', JSON.stringify(next)); // 落盘
            }}
          />
        </View>
        <View style={{flexDirection: 'row'}}>
          <Text style={styles.modalLabel}>老师：</Text>
          <TextInput value={selectedCourse?.teacher} />
        </View>
        <View style={{flexDirection: 'row'}}>
          <Text style={styles.modalLabel}>地点：</Text>
          <TextInput value={selectedCourse?.location} />
        </View>
        <TouchableOpacity
          style={[
            styles.settingsButton,
            {backgroundColor: '#FF3B30', marginTop: 20},
          ]}
          onPress={() => setActiveModal('confirmDelete')}>
          <Text style={[styles.settingsButtonText, {color: '#fff'}]}>删除</Text>
        </TouchableOpacity>
      </BaseModal>

      {/* 删除确认弹窗 */}
      <BaseModal
        visible={activeModal === 'confirmDelete'}
        title="删除课程"
        onClose={() => setActiveModal('detail')}>
        <Text style={styles.modalSubtitle}>
          删除《{selectedCourse?.courseName}》？
        </Text>
        <TouchableOpacity
          style={styles.settingsButton}
          onPress={() => deleteCourse(false)}>
          <Text style={styles.settingsButtonText}>
            只删第 {currentWeek} 周这一节课
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.settingsButton, {backgroundColor: '#FF3B30'}]}
          onPress={() => deleteCourse(true)}>
          <Text style={[styles.settingsButtonText, {color: '#fff'}]}>
            整门课删除（{courseWeekSpan} 周全删）
          </Text>
        </TouchableOpacity>
      </BaseModal>
      <BaseModal
        visible={activeModal === 'manualLoc'}
        title="定位"
        onClose={() => setActiveModal(null)}>
        <TouchableOpacity>
          <Text style={styles.modalLabel}>历史记录（待完善）</Text>
        </TouchableOpacity>
        <TextInput
          style={[styles.textInput, {height: 40}]}
          placeholder={
            myLat && myLon
              ? `当前：${myLat},${myLon}`
              : '请输入经纬度，格式：纬度,经度'
          }
          onEndEditing={e => {
            const input = e.nativeEvent.text.split(',');
            if (
              input.length === 2 &&
              !isNaN(Number(input[0])) &&
              !isNaN(Number(input[1]))
            ) {
              setMyLat(input[0]);
              setMyLon(input[1]);
              AsyncStorage.setItem('last_lat', input[0]);
              AsyncStorage.setItem('last_lon', input[1]);
              fetchWeather(input[0], input[1]);
              setActiveModal(null);
            } else {
              Alert.alert('提示', '格式应为：纬度,经度（如 39.92,116.41）');
            }
          }}
        />
      </BaseModal>

      {/* 登录/注册弹窗 */}
      <BaseModal
        visible={activeModal === 'auth'}
        title="登录 / 注册"
        onClose={() => setActiveModal(null)}>
        <TextInput
          style={[styles.textInput, {height: 40}]}
          value={authName}
          onChangeText={setAuthName}
          placeholder="用户名"
        />
        <TextInput
          style={[styles.textInput, {height: 40}]}
          value={authPwd}
          onChangeText={setAuthPwd}
          placeholder="密码（至少 6 位）"
          secureTextEntry
        />
        <TouchableOpacity
          style={styles.settingsButton}
          onPress={() => auth('login')}>
          <Text style={styles.settingsButtonText}>登录</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.settingsButton}
          onPress={() => auth('register')}>
          <Text style={styles.settingsButtonText}>注册新账号</Text>
        </TouchableOpacity>
      </BaseModal>
    </View>
  );
}
