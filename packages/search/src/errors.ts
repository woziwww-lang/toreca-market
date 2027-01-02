// 服务层抛出的错误。message 给日志看；给用户看的文字由页面按 code 翻译，不把内部细节带出去。

export type ErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'unauthorized' // 没登录或登录过期
  | 'forbidden'
  | 'not_configured' // 缺环境变量
  | 'quota_exhausted'
  | 'unavailable'; // 数据库或外部接口暂时不可用

const STATUS: Readonly<Record<ErrorCode, number>> = {
  invalid_input: 400,
  not_found: 404,
  unauthorized: 401,
  forbidden: 403,
  not_configured: 503,
  quota_exhausted: 429,
  unavailable: 503,
};

export class ServiceError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ServiceError';
    this.code = code;
    this.status = STATUS[code];
  }
}
