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
 * 从系统环境变量推断语言（LC_ALL > LC_MESSAGES > LANG，如 `en_US.UTF-8` → en）。
 * 终端日志没有 Accept-Language 可问，系统 locale 就是这里最接近「用户偏好」的信号。
 */
export function localeFromEnv(env = process.env) {
  for (const key of ['LC_ALL', 'LC_MESSAGES', 'LANG']) {
    const raw = String(env?.[key] ?? '').trim();
    if (!raw || raw === 'C' || raw === 'POSIX') continue;
    const hit = normalizeLocale(raw.split('.')[0]);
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
export function resolveLocale({ preference = null, hint = null, acceptLanguage = null, env = null } = {}) {
  return normalizeLocale(preference)
    ?? normalizeLocale(hint)
    ?? localeFromAcceptLanguage(acceptLanguage)
    ?? (env ? localeFromEnv(env) : null)
    ?? DEFAULT_LOCALE;
}

// ---------- 终端日志的语言 ----------
// 日志打在跑 dsh web 的那个终端里：没有 Accept-Language，也没有客户端上报的语言。
// 所以顺序是「DSH 里显式选的语言 → 系统 locale → zh」。插件启动时用
// setLogLocaleProvider 把 DSH 的偏好接进来；CLI（bin/）不接，自动落到系统 locale。

let logLocaleProvider = () => null;

/** 接入 DSH 的语言偏好（lib/index.js 在 apply 时调用）。 */
export function setLogLocaleProvider(fn) {
  logLocaleProvider = typeof fn === 'function' ? fn : () => null;
}

/** 取当前日志语言的翻译函数：`logT()('logProxyReady', { port })`。 */
export function logT(env = process.env) {
  let preference = null;
  try { preference = logLocaleProvider(); } catch { preference = null; }
  return translator(resolveLocale({ preference, env }));
}

/** Host 侧文案词典（zh 为 key 集合的事实来源，en 与之逐键对齐）。 */
export const TEXT = {
  zh: {
    loginTitle: 'DSH Pocket · 访问验证',
    loginHintLan: '此局域网地址受访问密码保护，请输入 8 位数字密码',
    loginHintPublic: '此公网地址受访问密码保护，请输入 8 位数字密码',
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
    updateLinked: '本插件正从本地工作副本运行（profile 里 link: 过来的 checkout），一键更新会把软链替换成 npm 发布包、本地改动全部丢失，已拒绝。请到仓库里 git pull 后重启 dsh web。',
    restartDesktop: '桌面版重启由 DSH Desktop 管理，已在此环境停用',
    restartUnavailable: '重启不可用',
    restartFailed: '重启失败：{error}',
    restartUnknownError: '未知错误',
    restartHint: '重启后进程在后台运行',
    unknownEndpoint: '未知端点：{endpoint}',
    lanRefreshUnavailable: '局域网密码刷新不可用',
    lanAuthUnavailable: '局域网访问密码开关不可用',
    botUnavailable: 'Telegram 机器人通道不可用（插件未加载完整）',
    botUnlinkFailed: '解除配对失败：{error}',
    // 终端日志
    logNoWebPort: 'dsh-pocket：拿不到 dsh web 端口，无法启动代理',
    logDesktopDetected: 'dsh-pocket：检测到桌面端环境，更新/重启已关闭',
    logDesktopAdvanced: 'dsh-pocket：桌面端处于 advanced 模式，手机访问暂不支持，已注入提示覆盖层',
    logPinRotated: 'dsh-pocket：公网访问密码已更新（旧链接作废）',
    // 关掉局域网密码是降低门槛的操作，终端留一行痕迹（开回来也记一行，成对才读得懂）
    logLanAuthOff: 'dsh-pocket：局域网访问密码已关闭——同一网络内的设备扫码即可直连',
    logLanAuthOn: 'dsh-pocket：局域网访问密码已开启',
    logProxyReady: 'dsh-pocket：局域网代理已就绪，端口 {port}',
    logProxyFailed: 'dsh-pocket：代理启动失败：{error}',
    logPortBusy: 'dsh-pocket：端口 {port} 被占用，代理改用 {actual}',
    logOrphanCleaned: 'dsh-pocket：已清理上次残留的 cloudflared（pid={pid}）',
    logTunnelRestored: 'dsh-pocket：已自动恢复公网隧道',
    logTunnelRestoreFailed: 'dsh-pocket：自动恢复隧道失败：{error}',
    logBotLinked: 'dsh-pocket：Telegram 机器人 @{username} 已关联',
    logBotResumed: 'dsh-pocket：Telegram 机器人 @{username} 长轮询已恢复',
    logBotResumeFailed: 'dsh-pocket：Telegram 机器人启动失败：{error}',
    logDigestOfficial: '🔐 cloudflared {version}：已取得官方 SHA-256，镜像下载将逐字节校验',
    logDigestPinned: '🔐 cloudflared：GitHub API 不可达，改用内置摘要表（钉死 {version}）校验',
    logDigestNone: '⚠️  拿不到 cloudflared 的官方 SHA-256——只使用官方 github.com 源，跳过第三方加速源',
    logDownloading: '⬇️  下载 cloudflared（{index}/{total}：{host}）…',
    logDigestOk: '   ✅ SHA-256 校验通过',
    logDigestSkipped: '   ⚠️ 未校验（DSH_POCKET_ALLOW_UNVERIFIED_MIRRORS=1）',
    logExecOk: '   ✅ 可执行性自检通过',
    logSourceFailed: '  ⚠️ 源 {index} 失败：{error}，尝试下一个…',
    logBadCache: '⚠️  缓存里的 cloudflared 无法执行，已删除并重新下载：{bin}',
    // CLI（bin/dsh-pocket.mjs）：没有 DSH 设置可读，语言直接跟系统 locale
    cliHelp: `dsh-pocket — 手机访问电脑上的 DeepSeek Harness

用法：
  dsh-pocket              局域网模式（手机同一 WiFi，需访问密码）
  dsh-pocket --public     公网模式（cloudflared 隧道，人在外面）
  dsh-pocket --port 3081  自定义代理端口
  dsh-pocket --no-pin     关闭访问密码（⚠️ 仅限完全可信的网络）
  dsh-pocket --help       帮助

前提：dsh web 已在 127.0.0.1:3080 运行（npx @deepseek-ai/dsh web）。

安全提醒：dsh web 能执行代码。默认启用 8 位访问密码（本机浏览器免密码）；
用 --no-pin 关闭验证会把局域网/公网完全敞开，请只在可信网络这样做。`,
    cliStarting: '🚀 dsh-pocket 启动中…',
    cliPin: '🔐 访问密码：{pin}（本机浏览器免密码；手机/公网访问需输入）',
    cliNoPin: '⚠️  已用 --no-pin 关闭访问密码：任何能连到该端口的客户端都可无验证使用',
    cliLanLabel: '📶 局域网访问（手机连同一 WiFi）：',
    cliNoLan: '⚠️  未检测到局域网 IP，跳过局域网二维码',
    cliBye: '\n👋 dsh-pocket 已退出',
    cliTunnelStarting: '🌐 正在建立公网隧道（cloudflared）…',
    cliTunnelLabel: '🌐 公网访问（人在外面也能用）：',
    cliTunnelNote: '   隧道会持续运行；Ctrl+C 退出（下次启动会换新 URL）',
    cliTunnelFailed: '❌ 公网隧道失败：{error}（局域网二维码仍可用）',
    cliPublicHint: '   （加 --public 开启公网隧道）',
    cliReady: '✅ dsh-pocket 已就绪：手机扫上面的二维码，看到的界面与电脑完全一致、实时同步。\n   按 Ctrl+C 停止。',
    cliFatal: '❌ dsh-pocket：{error}',
    desktopAdvanced: 'DSH 桌面端处于 advanced 模式，手机访问暂不支持。请在桌面端设置里切回 compatibility 模式后重启。',
  },
  en: {
    loginTitle: 'DSH Pocket · Sign in',
    loginHintLan: 'This LAN address is protected — enter the 8-digit PIN',
    loginHintPublic: 'This public address is protected — enter the 8-digit PIN',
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
    updateLinked: 'This plugin runs from a local working copy (linked into the profile). A one-click update would replace that symlink with the published package and discard local work, so it was refused. Pull in the repo and restart dsh web instead.',
    restartDesktop: 'Restart is managed by DSH Desktop in this environment',
    restartUnavailable: 'Restart unavailable',
    restartFailed: 'Restart failed: {error}',
    restartUnknownError: 'unknown error',
    restartHint: 'The process runs in the background after restart',
    unknownEndpoint: 'Unknown endpoint: {endpoint}',
    lanRefreshUnavailable: 'LAN PIN refresh is unavailable',
    lanAuthUnavailable: 'The LAN access-PIN switch is unavailable',
    botUnavailable: 'The Telegram bot channel is unavailable (plugin not fully loaded)',
    botUnlinkFailed: 'Unpair failed: {error}',
    // terminal logs
    logNoWebPort: 'dsh-pocket: dsh web port unavailable — cannot start the proxy',
    logDesktopDetected: 'dsh-pocket: DSH Desktop detected — update/restart disabled here',
    logDesktopAdvanced: 'dsh-pocket: DSH Desktop is in advanced mode — phone access unsupported, notice overlay injected',
    logPinRotated: 'dsh-pocket: public access PIN rotated (old links are dead)',
    logLanAuthOff: 'dsh-pocket: LAN access PIN turned OFF — any device on this network can scan and connect',
    logLanAuthOn: 'dsh-pocket: LAN access PIN turned ON',
    logProxyReady: 'dsh-pocket: LAN proxy ready on port {port}',
    logProxyFailed: 'dsh-pocket: proxy failed to start: {error}',
    logPortBusy: 'dsh-pocket: port {port} is busy, proxy moved to {actual}',
    logOrphanCleaned: 'dsh-pocket: cleaned up the leftover cloudflared (pid={pid})',
    logTunnelRestored: 'dsh-pocket: public tunnel auto-restored',
    logTunnelRestoreFailed: 'dsh-pocket: tunnel auto-restore failed: {error}',
    logBotLinked: 'dsh-pocket: Telegram bot @{username} linked',
    logBotResumed: 'dsh-pocket: Telegram bot @{username} polling resumed',
    logBotResumeFailed: 'dsh-pocket: Telegram bot failed to start: {error}',
    logDigestOfficial: '🔐 cloudflared {version}: official SHA-256 obtained — mirror downloads will be verified byte for byte',
    logDigestPinned: '🔐 cloudflared: GitHub API unreachable, verifying against the built-in digest table (pinned {version})',
    logDigestNone: '⚠️  No official SHA-256 for cloudflared — using only github.com, skipping third-party mirrors',
    logDownloading: '⬇️  Downloading cloudflared ({index}/{total}: {host})…',
    logDigestOk: '   ✅ SHA-256 verified',
    logDigestSkipped: '   ⚠️ Unverified (DSH_POCKET_ALLOW_UNVERIFIED_MIRRORS=1)',
    logExecOk: '   ✅ Runs correctly',
    logSourceFailed: '  ⚠️ Source {index} failed: {error} — trying the next one…',
    logBadCache: '⚠️  The cached cloudflared cannot run; deleted it and re-downloading: {bin}',
    // CLI (bin/dsh-pocket.mjs): no DSH settings to read, so it follows the system locale
    cliHelp: `dsh-pocket — reach the DeepSeek Harness on your computer from your phone

Usage:
  dsh-pocket              LAN mode (phone on the same Wi-Fi, PIN required)
  dsh-pocket --public     public mode (cloudflared tunnel, from anywhere)
  dsh-pocket --port 3081  custom proxy port
  dsh-pocket --no-pin     disable the access PIN (⚠️ fully trusted networks only)
  dsh-pocket --help       this help

Requires: dsh web already running on 127.0.0.1:3080 (npx @deepseek-ai/dsh web).

Security: dsh web can execute code. An 8-digit PIN is on by default (the local
browser is exempt); --no-pin opens LAN and public access to anyone who can
reach the port — only do that on a network you trust.`,
    cliStarting: '🚀 Starting dsh-pocket…',
    cliPin: '🔐 Access PIN: {pin} (the local browser is exempt; phones and public access must enter it)',
    cliNoPin: '⚠️  --no-pin: the access PIN is off — anyone who can reach this port gets in unverified',
    cliLanLabel: '📶 LAN access (phone on the same Wi-Fi):',
    cliNoLan: '⚠️  No LAN IP detected, skipping the LAN QR code',
    cliBye: '\n👋 dsh-pocket stopped',
    cliTunnelStarting: '🌐 Bringing up the public tunnel (cloudflared)…',
    cliTunnelLabel: '🌐 Public access (works from anywhere):',
    cliTunnelNote: '   The tunnel keeps running; Ctrl+C to quit (the URL changes next start)',
    cliTunnelFailed: '❌ Public tunnel failed: {error} (the LAN QR still works)',
    cliPublicHint: '   (add --public for a public tunnel)',
    cliReady: '✅ dsh-pocket is ready: scan the QR above — the phone shows exactly what the computer shows, live.\n   Press Ctrl+C to stop.',
    cliFatal: '❌ dsh-pocket: {error}',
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
