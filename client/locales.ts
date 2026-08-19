/** `dshPocket` namespace dictionaries: the Pocket settings tab. */
export const NS = 'dshPocket'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  /** 设置面板左侧导航行的文案（品牌名，两种语言相同）。 */
  navLabel: 'Pocket',
  title: '手机访问',
  subtitle: '手机扫码打开的就是电脑上的这个界面，实时同步',
  developer: '开发者：程序员少北晨',
  starLine: '⭐ 顺手留颗 Star，作者能高兴一整天',
  starLink: '行，给你一颗 Star',
  restarted: '🔄 已重启',
  ok: '知道了',
  restartedHint: '进程在后台运行（不挂终端），无需保持窗口打开',
  updatedRestart: '✅ 已更新 v{version}，重启生效',
  updatedRestarting: '✅ 已更新 v{version}，正在自动重启…',
  updated: '✅ 已更新 v{version}',
  updateAvailable: '📦 新版本 v{version}',
  updating: '更新中…',
  updateTo: '更新到 v{version}',
  restarting: '正在重启生效…',
  restartNow: '🔄 重启 dsh web 生效',
  updatingDetail: '⏳ 更新中（通常 1-2 分钟）· 已等待 {seconds} 秒',
  restartingDetail: '⏳ 正在重启生效（通常 10-30 秒）· 已等待 {seconds} 秒',
  updatedAutoDetail: '✅ 已更新，正在自动重启生效，请稍候刷新',
  updatedManualDetail: '✅ 已更新，重启 dsh web 生效',
  updateFailed: '❌ 失败：{message}（手动更新：dsh plugin --profile web update dsh-pocket --latest -w）',
  currentToLatest: '当前 v{current} → 最新 v{latest}',
  pinLabel: '🔐 访问密码',
  pinScope: '手机打开链接时要输它（局域网、公网都要）；每次开启公网会自动换新',
  copy: '复制',
  copied: '已复制',
  lanTitle: '📶 局域网（同一 WiFi）',
  lanHint: '手机连同一 WiFi 后扫码打开，按提示输入上面的访问密码',
  proxyStarting: '代理未就绪…',
  publicTitle: '🌐 公网（人在外面）',
  publicIntro: '生成公网链接，人在外面也能访问；首次开启需下载 cloudflared（约 20-50MB）',
  tunnelAnywhere: '任何网络扫码即用（URL 每次重启自动换新）',
  stopTunnel: '关闭公网访问',
  startTunnel: '开启公网访问',
  starting: '开启中…',
  downloadingCloudflared: '⏳ 下载 cloudflared（首次约 20-50MB，通常 1-2 分钟；之后秒开）· 已等待 {seconds} 秒',
  connectingEdge: '⏳ 连接 Cloudflare 边缘（通常 5-30 秒）· 已等待 {seconds} 秒',
  slowHint: ' — 有点久？检查是否开着代理/VPN（Clash TUN 等）',
  tunnelFailed: '❌ 开启失败：{detail}（可重试；若是代理/VPN 问题见 README 排障）',
  unknownError: '未知错误',
  feedback: '有问题？欢迎到 GitHub Issues 反馈 🙏',
} as const

/** English dictionary, key-identical to the Chinese source of truth. */
export const en: Record<PocketKey, string> = {
  navLabel: 'Pocket',
  title: 'Phone access',
  subtitle: 'Your phone shows this exact screen, live',
  developer: 'Developer: 程序员少北晨',
  starLine: '⭐ A star would make the author’s day',
  starLink: 'Fine, take a star',
  restarted: '🔄 Restarted',
  ok: 'OK',
  restartedHint: 'The process runs in the background (detached) — no window to keep open',
  updatedRestart: '✅ Updated to v{version} — restart to apply',
  updatedRestarting: '✅ Updated to v{version}, restarting…',
  updated: '✅ Updated to v{version}',
  updateAvailable: '📦 Update available: v{version}',
  updating: 'Updating…',
  updateTo: 'Update to v{version}',
  restarting: 'Restarting…',
  restartNow: '🔄 Restart dsh web',
  updatingDetail: '⏳ Updating (usually 1-2 min) · {seconds}s elapsed',
  restartingDetail: '⏳ Restarting (usually 10-30s) · {seconds}s elapsed',
  updatedAutoDetail: '✅ Updated — restarting automatically, refresh shortly',
  updatedManualDetail: '✅ Updated — restart dsh web to apply',
  updateFailed: '❌ Failed: {message} (manual: dsh plugin --profile web update dsh-pocket --latest -w)',
  currentToLatest: 'Current v{current} → Latest v{latest}',
  pinLabel: '🔐 Access PIN',
  pinScope: 'Entered on the phone when it opens the link — LAN and public alike; rotates each time you start the tunnel',
  copy: 'Copy',
  copied: 'Copied',
  lanTitle: '📶 LAN (same Wi-Fi)',
  lanHint: 'Scan from a phone on the same Wi-Fi, then enter the PIN above',
  proxyStarting: 'Proxy starting…',
  publicTitle: '🌐 Anywhere (public)',
  publicIntro: 'Creates a public link you can use from any network; the first run downloads cloudflared (~20-50MB)',
  tunnelAnywhere: 'Works from any network (URL rotates each restart)',
  stopTunnel: 'Turn off',
  startTunnel: 'Enable public access',
  starting: 'Starting…',
  downloadingCloudflared: '⏳ Downloading cloudflared (first run ~20-50MB, usually 1-2 min; instant afterwards) · {seconds}s',
  connectingEdge: '⏳ Connecting to Cloudflare edge (usually 5-30s) · {seconds}s',
  slowHint: ' — taking long? Check for a proxy/VPN (e.g. Clash TUN)',
  tunnelFailed: '❌ Failed: {detail} (retry; see README if using a proxy/VPN)',
  unknownError: 'unknown error',
  feedback: 'Questions? Open an issue on GitHub 🙏',
}

/** Key domain of the `dshPocket` namespace (zh is the source of truth). */
export type PocketKey = keyof typeof zh

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** dsh-pocket settings-tab copy. */
    'dshPocket': PocketKey
  }
}
