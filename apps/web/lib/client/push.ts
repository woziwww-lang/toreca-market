import { api } from './api.ts';

export type PushState = 'install' | 'unsupported' | 'denied' | 'off' | 'on';

function isIos(): boolean {
  // iPadOS 会自称 Macintosh，用触摸点数区分
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function deviceName(ua = navigator.userAgent): string {
  for (const [re, name] of [
    [/iPhone/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Android/, 'Android'],
    [/Macintosh/, 'Mac'],
    [/Windows/, 'Windows'],
  ] as const) {
    if (re.test(ua)) return name;
  }
  return 'Browser';
}

export async function getPushState(): Promise<PushState> {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  // iPhone 只有从主屏幕打开时才提供推送
  if (!supported) return isIos() && !window.matchMedia('(display-mode: standalone)').matches ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await currentSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) ?? null;
}

// 必须在用户点击时调用，否则 iPhone 不弹权限框
export async function enablePush(locale: string): Promise<PushState> {
  if ((await Notification.requestPermission()) !== 'granted') return Notification.permission === 'denied' ? 'denied' : 'off';
  const { publicKey } = await api<{ publicKey: string }>('/api/v1/push/config');
  await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }));
  const { endpoint, keys } = sub.toJSON();
  await api('/api/v1/push/subscriptions', { method: 'POST', body: { endpoint, keys, locale, device: deviceName() } });
  return 'on';
}

export async function sendTestPush(): Promise<void> {
  const sub = await currentSubscription();
  await api('/api/v1/push/test', { method: 'POST', body: { endpoint: sub?.endpoint ?? '' } });
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await api('/api/v1/push/subscriptions', { method: 'DELETE', body: { endpoint: sub.endpoint } });
  await sub.unsubscribe();
}
