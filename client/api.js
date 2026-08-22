// dsh-pocket 设置页签 RPC 契约（client 与 host 共享）
export const POCKET_RPC_CHANNEL = '/dsh-pocket';

export const POCKET_ENDPOINTS = Object.freeze({
  status: 'pocket.status',
  tunnelStart: 'tunnel.start',
  tunnelStop: 'tunnel.stop',
  version: 'pocket.version',
  lanTokenRefresh: 'token.lanRefresh',
  lanAuthSetEnabled: 'lanAuth.setEnabled',
  update: 'pocket.update',
  restart: 'pocket.restart',
  // Telegram bot 通道（v1.10）：设置页 ⇄ Host 的机器人配置面
  botStatus: 'bot.status',
  botSetToken: 'bot.setToken',
  botStart: 'bot.start',
  botStop: 'bot.stop',
  botPairRefresh: 'bot.pairRefresh',
  botUnlink: 'bot.unlink',
  // 自定义访问密码（issue #33）
  pinSetCustom: 'pin.setCustom',
});

/** 语义化版本比较：a > b 返回正数，相等 0，a < b 负数（数字段 + 预发布后缀）。 */
export function compareVersions(a, b) {
  const pa = String(a).replace(/^[vV]/, '').split('.');
  const pb = String(b).replace(/^[vV]/, '').split('.');
  for (let i = 0; i < 3; i++) {
    const x = parseInt(pa[i], 10) || 0;
    const y = parseInt(pb[i], 10) || 0;
    if (x !== y) return x - y;
  }
  // 数字段相等：无预发布后缀的更新；都有后缀时按段比较（alpha < beta < rc…，
  // 数字段按数值：rc.9 < rc.10）
  const aPre = String(a).replace(/^[vV]/, '').match(/-.*$/)?.[0] ?? '';
  const bPre = String(b).replace(/^[vV]/, '').match(/-.*$/)?.[0] ?? '';
  if (!aPre && !bPre) return 0;
  if (!aPre) return 1;
  if (!bPre) return -1;
  // 逐段比较：数字段按数值、文本段按字典序
  const aParts = aPre.slice(1).split('.');
  const bParts = bPre.slice(1).split('.');
  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    const ax = aParts[i] ?? '';
    const bx = bParts[i] ?? '';
    if (ax === bx) continue;
    const aNum = /^\d+$/.test(ax);
    const bNum = /^\d+$/.test(bx);
    if (aNum && bNum) return Number(ax) - Number(bx); // 数值比较
    if (aNum) return 1; // 数字段 > 文本段
    if (bNum) return -1;
    return ax < bx ? -1 : 1; // 字典序
  }
  return 0;
}

/** 浏览器可见的状态字段（无敏感信息；含二维码 data URL）。 */
export function redactStatus(s) {
  return {
    proxyRunning: s?.proxyRunning === true,
    proxyPort: s?.proxyPort ?? null,
    lanUrl: s?.lanUrl ?? null,
    lanQr: s?.lanQr ?? null,
    tunnelRunning: s?.tunnelRunning === true,
    tunnelUrl: s?.tunnelUrl ?? null,
    tunnelQr: s?.tunnelQr ?? null,
    tunnelState: s?.tunnelState ?? { phase: 'idle' },
    dshPort: s?.dshPort ?? null,
  };
}

/**
 * 浏览器可见的 Telegram 机器人字段。token **永不出主机**——这里只回
 * 配置态、运行态、机器人用户名、配对码与已配对聊天列表。
 */
export function redactBot(b) {
  return {
    configured: b?.configured === true,
    running: b?.running === true,
    phase: b?.phase ?? 'stopped',
    error: b?.error ?? null,
    username: b?.username ?? null,
    chats: Array.isArray(b?.chats) ? b.chats : [],
    pairCode: typeof b?.pairCode === 'string' ? b.pairCode : null,
    pairExpiresAt: Number.isFinite(b?.pairExpiresAt) ? b.pairExpiresAt : null,
  };
}
