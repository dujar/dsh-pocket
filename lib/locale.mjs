// 服务端文案的语言：跟随 DSH 的**全局语言选择**（设置 → 通用 → 语言）。
//
// 客户端（设置页签、移动端抽屉）走 ctx.locale，天然跟随全局选择；但有几处文案是
// **Host 侧生成**的，浏览器里的 ctx.locale 管不到：
//   - 手机扫码后看到的访问密码页 / Host 未授权页（由代理直接吐 HTML，此时页面上
//     还没有任何 DSH 客户端代码）；
//   - 设置页签里显示的 RPC 报错与提示（文案在 Host 拼好再回给客户端）。
// 本模块就是这些文案的语言来源，规则与 DSH 自己一致：
//   1. 用户在 DSH 里**显式选过**语言 → 用它（persist 在 settings 命名空间 `locale`
//      的 preference 字段，见 @deepseek-ai/dsh-client-locale）；
//   2. 没显式选过 → DSH 客户端「跟浏览器」，我们同样跟浏览器：
//      设置页 RPC 由客户端把**当前生效语言**带上来（hint），登录页则读
//      请求的 Accept-Language；
//   3. 都没有 → zh（与 DSH 的 FALLBACK_LOCALE 一致）。

/** DSH 客户端出货的语言 id（与 dsh-client-locale 的 LOCALE_IDS 一致）。 */
export const LOCALES = ['zh', 'en'];
/** 兜底语言（与 DSH 的 FALLBACK_LOCALE 一致）。 */
export const DEFAULT_LOCALE = 'zh';

/** 把任意输入收敛成受支持的语言 id；不认识则返回 null。 */
export function normalizeLocale(id) {
  const raw = String(id ?? '').trim().toLowerCase();
  if (!raw) return null;
  const base = raw.split(/[-_]/)[0];
  return LOCALES.includes(base) ? base : null;
}

/**
 * 从 Accept-Language 头挑一个受支持的语言（按 q 值降序）。
 * 手机扫码时页面上还没有 DSH 客户端，浏览器语言是此时唯一能问的「用户偏好」。
 */
export function localeFromAcceptLanguage(header) {
  const entries = String(header ?? '')
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map((p) => /^\s*q=([\d.]+)/i.exec(p)?.[1]).find(Boolean);
      return { tag: tag.trim(), q: q === undefined ? 1 : Number(q) };
    })
    .filter((e) => e.tag && Number.isFinite(e.q) && e.q > 0)
    .sort((a, b) => b.q - a.q);
  for (const e of entries) {
    const hit = normalizeLocale(e.tag);
    if (hit) return hit;
  }
  return null;
}

/**
 * 解析一次请求/调用该用什么语言显示。
 * @param {object} opts
 * @param {string|null} [opts.preference]     DSH 里显式选择的语言（settings `locale`.preference）
 * @param {string|null} [opts.hint]           调用方报上来的当前生效语言（RPC payload.locale）
 * @param {string|null} [opts.acceptLanguage] 请求的 Accept-Language 头
 */
export function resolveLocale({ preference = null, hint = null, acceptLanguage = null } = {}) {
  return normalizeLocale(preference)
    ?? normalizeLocale(hint)
    ?? localeFromAcceptLanguage(acceptLanguage)
    ?? DEFAULT_LOCALE;
}

/** Host 侧文案词典（zh 为 key 集合的事实来源，en 与之逐键对齐）。 */
export const TEXT = {
  zh: {
    loginTitle: 'DSH Pocket · 访问验证',
    loginHint: '此地址受访问密码保护，请输入 8 位数字密码',
    loginSubmit: '进入',
    loginError: '密码错误，请重试',
    loginLocked: '尝试过多，请等待 {seconds} 秒后重试',
    hostTitle: '🚫 主机名未授权',
    hostBody: '请求里的 <code>Host: {host}</code> 不在允许列表中，已拒绝（防 DNS rebinding）。'
      + '请直接用本机 IP、<code>localhost</code> 或公网隧道地址访问；'
      + '若确需自定义域名，设置环境变量 <code>DSH_POCKET_ALLOWED_HOSTS</code>。',
    upstreamDown: 'dsh-pocket：无法连接上游 dsh web（{host}:{port}）——请先启动 dsh web。{message}',
    updateDesktop: '桌面版更新由 DSH Desktop 管理，已在此环境停用',
    updateUnavailable: '更新不可用',
    restartDesktop: '桌面版重启由 DSH Desktop 管理，已在此环境停用',
    restartUnavailable: '重启不可用',
    restartFailed: '重启失败：{error}',
    restartUnknownError: '未知错误',
    restartHint: '重启后进程在后台运行',
    unknownEndpoint: '未知端点：{endpoint}',
    desktopAdvanced: 'DSH 桌面端处于 advanced 模式，手机访问暂不支持。请在桌面端设置里切回 compatibility 模式后重启。',
  },
  en: {
    loginTitle: 'DSH Pocket · Sign in',
    loginHint: 'This address is protected — enter the 8-digit PIN',
    loginSubmit: 'Enter',
    loginError: 'Wrong PIN — try again',
    loginLocked: 'Too many attempts — wait {seconds}s and retry',
    hostTitle: '🚫 Host not allowed',
    hostBody: 'The request\'s <code>Host: {host}</code> is not on the allow-list and was refused '
      + '(DNS-rebinding protection). Use this machine\'s IP, <code>localhost</code>, or the public '
      + 'tunnel address; for a custom domain, set <code>DSH_POCKET_ALLOWED_HOSTS</code>.',
    upstreamDown: 'dsh-pocket: cannot reach upstream dsh web ({host}:{port}) — start dsh web first. {message}',
    updateDesktop: 'Updates are managed by DSH Desktop in this environment',
    updateUnavailable: 'Update unavailable',
    restartDesktop: 'Restart is managed by DSH Desktop in this environment',
    restartUnavailable: 'Restart unavailable',
    restartFailed: 'Restart failed: {error}',
    restartUnknownError: 'unknown error',
    restartHint: 'The process runs in the background after restart',
    unknownEndpoint: 'Unknown endpoint: {endpoint}',
    desktopAdvanced: 'DSH Desktop is in advanced mode — phone access is not supported yet. Switch back to compatibility in the desktop app and restart.',
  },
};

/**
 * 取一个绑定到某语言的翻译函数：`t('loginLocked', { seconds: 30 })`。
 * 缺键时返回 key 本身（缺文案在界面上「响亮地」暴露，而不是变成空白）。
 */
export function translator(locale) {
  const lang = normalizeLocale(locale) ?? DEFAULT_LOCALE;
  const dict = TEXT[lang] ?? TEXT[DEFAULT_LOCALE];
  const t = (key, vars = {}) => {
    const template = dict[key] ?? TEXT[DEFAULT_LOCALE][key] ?? key;
    return template.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
  };
  t.locale = lang;
  return t;
}
