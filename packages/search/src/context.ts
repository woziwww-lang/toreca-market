// 每次调用服务都带上「谁在调用、给谁看」。
// audience = 'model' 时，服务要自动去掉不能给模型的数据（浏览器扩展采集的、eBay 的），以后的 agent 靠这个字段。

import type { Db } from './db.ts';

export interface ServiceContext {
  db: Db;
  actor: 'owner' | 'worker' | 'agent';
  audience: 'human' | 'model';
  requestId: string;
  now: () => Date;
}
