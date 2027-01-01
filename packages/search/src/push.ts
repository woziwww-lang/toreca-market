// Web Push：保存这台设备的订阅、发通知。

import { z } from 'zod';
import type { ServiceContext } from './context.ts';
import { ServiceError } from './errors.ts';

// 推送地址只能是浏览器厂商的服务器。不限制的话，别人可以让我们的服务器去请求任意网址。
const PUSH_HOSTS = [
  'web.push.apple.com',
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'notify.windows.com',
];

export function isPushEndpoint(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && u.port === '' && PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

const base64url = z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/).max(200);

export const SubscriptionInput = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint, 'not a push service'),
  keys: z.object({ p256dh: base64url, auth: base64url }),
  locale: z.enum(['ja', 'zh', 'en']),
  device: z.string().trim().max(40).optional(),
});
export type SubscriptionInput = z.infer<typeof SubscriptionInput>;

export const EndpointInput = z.object({ endpoint: z.string().max(1000) });

export interface PushMessage {
  title: string;
  body: string;
  url: string; // 站内路径
  tag?: string; // 同一个 tag 的通知会互相替换
}

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  locale: 'ja' | 'zh' | 'en';
}

// 真正发送的函数由外面传进来，测试里换成假的
export type PushSender = (target: PushTarget, payload: string) => Promise<void>;

export async function saveSubscription(ctx: ServiceContext, input: SubscriptionInput): Promise<void> {
  await ctx.db.query(
    `insert into push_subscription (endpoint, p256dh, auth, locale, device) values ($1, $2, $3, $4, $5)
     on conflict (endpoint) do update set
       p256dh = excluded.p256dh, auth = excluded.auth, locale = excluded.locale, device = excluded.device, failures = 0`,
    [input.endpoint, input.keys.p256dh, input.keys.auth, input.locale, input.device ?? null],
  );
}

export async function deleteSubscription(ctx: ServiceContext, endpoint: string): Promise<void> {
  await ctx.db.query('delete from push_subscription where endpoint = $1', [endpoint]);
}

// 发给指定设备（不传就发给全部）。设备已经取消订阅（404、410）就删掉，别的失败只计数。
export async function sendPush(
  ctx: ServiceContext,
  send: PushSender,
  message: (locale: PushTarget['locale']) => PushMessage,
  endpoint?: string,
): Promise<{ sent: number; removed: number; failed: number }> {
  const { rows } = await ctx.db.query<{ endpoint: string; p256dh: string; auth: string; locale: PushTarget['locale'] }>(
    `select endpoint, p256dh, auth, locale from push_subscription where $1::text is null or endpoint = $1`,
    [endpoint ?? null],
  );
  if (endpoint !== undefined && rows.length === 0) throw new ServiceError('not_found', 'subscription not found');

  const result = { sent: 0, removed: 0, failed: 0 };
  for (const r of rows) {
    const target: PushTarget = { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth }, locale: r.locale };
    try {
      await send(target, JSON.stringify(message(r.locale)));
      await ctx.db.query('update push_subscription set last_ok_at = $2, failures = 0 where endpoint = $1', [r.endpoint, ctx.now()]);
      result.sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await deleteSubscription(ctx, r.endpoint);
        result.removed++;
      } else {
        await ctx.db.query('update push_subscription set failures = failures + 1 where endpoint = $1', [r.endpoint]);
        result.failed++;
      }
    }
  }
  return result;
}

export interface VapidConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

export function readVapid(env: Record<string, string | undefined>): VapidConfig | null {
  const publicKey = env['VAPID_PUBLIC_KEY'];
  const privateKey = env['VAPID_PRIVATE_KEY'];
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: env['VAPID_SUBJECT'] || 'https://toreca-search.vercel.app' };
}

export async function createWebPushSender(vapid: VapidConfig): Promise<PushSender> {
  const { default: webpush } = await import('web-push');
  return async (target, payload) => {
    await webpush.sendNotification({ endpoint: target.endpoint, keys: target.keys }, payload, {
      TTL: 24 * 3600,
      timeout: 8_000,
      vapidDetails: vapid,
    });
  };
}
