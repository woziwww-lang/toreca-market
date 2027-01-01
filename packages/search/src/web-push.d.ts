// web-push 4 没有自带类型，只声明用到的部分
declare module 'web-push' {
  interface PushTarget {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }
  interface Options {
    TTL?: number;
    timeout?: number;
    urgency?: 'very-low' | 'low' | 'normal' | 'high';
    topic?: string;
    vapidDetails: { subject: string; publicKey: string; privateKey: string };
  }
  const webpush: {
    sendNotification(target: PushTarget, payload: string, options: Options): Promise<{ statusCode: number }>;
  };
  export default webpush;
}
