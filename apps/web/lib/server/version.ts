// 部署的提交号前 7 位；本地开发时没有
export function appVersion(): string {
  return process.env['VERCEL_GIT_COMMIT_SHA']?.slice(0, 7) ?? 'dev';
}
