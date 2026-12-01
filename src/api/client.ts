import AsyncStorage from '@react-native-async-storage/async-storage';
import {API_BASE_URL} from './config';

const TOKEN_KEY = 'user_token';
const DEFAULT_TIMEOUT_MS = 15000;

export type RequestAuth = 'none' | 'optional';

export interface RequestOptions extends RequestInit {
  /** 是否自动带上登录 token，默认 optional */
  auth?: RequestAuth;
  /** 请求超时（毫秒），默认 15s；慢接口（如 agent）单独传更长 */
  timeoutMs?: number;
}

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  message?: string;
  code?: number;
}

// 401 的统一出口：request() 清 token 后通知上层（登出/提示由页面决定）
let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

export async function getToken(): Promise<string | null> {
  return AsyncStorage.getItem(TOKEN_KEY);
}

export async function saveToken(token: string): Promise<void> {
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  await AsyncStorage.removeItem(TOKEN_KEY);
}

export async function request<T>(
  path: string,
  {auth = 'optional', timeoutMs = DEFAULT_TIMEOUT_MS, ...init}: RequestOptions = {},
): Promise<ApiResult<T>> {
  const headers = new Headers(init.headers);

  if (auth !== 'none') {
    const token = await getToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  // FormData 由 RN 自动带 boundary，不能手动设 Content-Type
  if (typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    if ((err as {name?: string})?.name === 'AbortError') {
      throw new Error('请求超时，请稍后重试');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  // 统一 401：清本地 token + 通知上层（页面负责清状态/提示）
  if (res.status === 401) {
    await clearToken();
    unauthorizedHandler?.();
  }

  // 有些 401/500 不是 JSON，先读 text 再尝试解析
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  const message =
    data && typeof data === 'object' && typeof data.message === 'string'
      ? data.message
      : undefined;
  const code =
    data && typeof data === 'object' && typeof data.code === 'number'
      ? data.code
      : undefined;

  return {
    ok: res.ok,
    status: res.status,
    data: data as T | null,
    message,
    code,
  };
}
