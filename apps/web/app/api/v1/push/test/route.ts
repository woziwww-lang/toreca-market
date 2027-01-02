import { createTranslator } from 'next-intl';
import { createWebPushSender, EndpointInput, readVapid, sendPush, ServiceError } from '@toreca/search';
import { readJson, route } from '@/lib/server/http.ts';
import en from '@/messages/en.json';
import ja from '@/messages/ja.json';
import zh from '@/messages/zh.json';

export const dynamic = 'force-dynamic';

const MESSAGES = { ja, zh, en };

// 只发给当前这台设备
export const POST = route(async (request, ctx) => {
  const { endpoint } = await readJson(request, EndpointInput);
  const send = await createWebPushSender(readVapid(process.env));
  const { reasons, ...result } = await sendPush(
    ctx,
    send,
    (locale) => {
      const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: 'push' });
      return { title: t('testTitle'), body: t('testBody'), url: `/${locale}/settings`, tag: 'test' };
    },
    endpoint,
  );
  if (result.sent === 0) throw new ServiceError('unavailable', `push not delivered: ${JSON.stringify(result)} ${reasons.join('; ')}`);
  return result;
});
