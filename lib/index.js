// dsh-pocket 插件入口（单包单插件：手机扫码访问 DSH，全在这一个包里）
//
// 设置一级入口「手机访问」：
//   - 局域网二维码：自动显示（代理随插件启动）
//   - 公网二维码：点「开启公网」→ cloudflared 隧道 → 扫码即用，人在外面也能访问
//   - 更新提示：有新版本时显示一键更新按钮（dsh plugin update --latest）
// 手机看到的界面 = 电脑上的 dsh web，实时同步（WebSocket 透传）。
//
// 注：Web Push 已移除——浏览器推送依赖 Google FCM（Chrome）等境外服务，
// 国内直连被墙，普通用户用不了，且排障成本高。专注扫码同屏这一件事。

import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile, readFile, mkdir, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { randomBytes } from 'node:crypto';

import { createPocketService } from './service.mjs';
import { installPocketRpc } from './web-rpc.js';
import { restartHost } from './restart.js';
import { desktopEnvPatchScript, advancedNoticeScript, DEFAULT_INJECT } from './proxy.mjs';
import { lanAuthEnabled, setLanAuthEnabled, pinCustom, setPinCustom } from './settings.mjs';
import { generatePin, readOrCreatePin, writePin } from './auth.mjs';
import { logT, resolveLocale, setLogLocaleProvider, translator } from './locale.mjs';
import { createBotBridge } from './bot-bridge.mjs';
import { createBotChannel } from './bot.mjs';

const name = 'dsh-pocket';
const inject = ['connection', 'webServer'];

const pkgPath = fileURLToPath(new URL('../package.json', import.meta.url));

/**
 * 本插件磁盘上的已安装版本。注意：**不能用 require 缓存**（进程内永远不变），
 * 必须实时读文件——一键更新会改写 package.json，「已更新未重启」靠它识别。
 */
function currentVersion() {
  try {
    return JSON.parse(readFileSync(pkgPath, 'utf8')).version;
  } catch {
    return '0.0.0';
  }
}

/** 进程启动时加载的版本（模块加载瞬间固化；用于识别「磁盘已更新但进程还是旧代码」）。 */
const loadedVersion = currentVersion();

/**
 * 本插件是不是**从一份本地工作副本**跑起来的（profile 里 `link:` 过去的 git checkout），
 * 而不是 npm 装进 node_modules 的发布包。
 *
 * 为什么要知道：设置页会拿 npm 上的最新版和本地版本比，比出新版本就给一个「更新」按钮，
 * 而那个按钮执行 `dsh plugin update --latest`——对 link 过来的工作副本来说，它会把
 * node_modules 里的软链**替换成 npm 发布包**，本地改动就此人间蒸发（本仓库 2026-08-19
 * 真实踩过：三次会话的改动全部「没生效」，实为软链被顶掉）。link 安装下按钮要降级成提示。
 *
 * 判据（都不依赖 cwd；Node 会把 import.meta.url 解析成 realpath，所以对软链本身 lstat 没用）：
 *   1. 包根目录**不在** node_modules 里 → 不是装出来的；
 *   2. 包根目录有 .git → 是个 checkout。
 * 两条任一命中即视为工作副本；发布包两条都不满足（pnpm 的 .pnpm/ 目录同样含 node_modules）。
 */
function isLinkedCheckout(root = dirname(pkgPath)) {
  try {
    if (!/[\\/]node_modules[\\/]/.test(root)) return true;
    return existsSync(join(root, '.git'));
  } catch {
    return false;
  }
}

// ---------- 访问密码（issue #13；v1.8 起） ----------
// 8 位数字，存本机 $DSH_HOME/dsh-pocket/token。生成用 crypto.randomInt（CSPRNG），
// 不再用 Math.random（其状态可被推算）。每次开启公网时轮换（旧链接作废）。
// v1.8 起非 loopback 来源**一律**要密码（局域网也要），模型见 lib/auth.mjs。
const tokenRel = join('dsh-pocket', 'token');
function tokenPath() {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), tokenRel);
}
/** 读取或生成**公网**访问密码（文件 0600；已存在的文件也强制收紧权限）。 */
export function getAccessToken() {
  return readOrCreatePin(tokenPath());
}
/** 轮换公网密码（开启公网时调用，旧密码/链接立即作废）。用户自定义后不再轮换（issue #33）。 */
export function rotateAccessToken() {
  if (pinCustom('public')) return getAccessToken();
  return writePin(tokenPath(), generatePin());
}

// --- 局域网密码（issue #18，cherry-pick 自上游，改用 CSPRNG 生成） ---
// 与公网**分开**的理由：公网密码每次开隧道都轮换，如果两者共用，手机上刚记住的
// 局域网密码会被一次「开启公网」冲掉。局域网密码因此常驻，只在用户点「刷新」时才换。
const lanTokenRel = join('dsh-pocket', 'token-lan');
function lanTokenPath() {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), lanTokenRel);
}
/** 读取或生成局域网访问密码。 */
function getLanToken() {
  return readOrCreatePin(lanTokenPath());
}
/** 刷新局域网密码（设置页按钮触发，旧密码立即作废）；换新后清除自定义标记。 */
function refreshLanToken() {
  setPinCustom('lan', false);
  return writePin(lanTokenPath(), generatePin());
}
/**
 * 按 Host 选用哪个密码：公网隧道用公网密码，其余（局域网/VPN/容器）用局域网密码。
 *
 * 注意这里**只决定校验哪把钥匙，不决定要不要校验**——「要不要」由代理的闸门按
 * TCP 源地址判定（非 loopback 一律要），Host 头是客户端可控的，不能用来决定豁免。
 * 两把钥匙开的是同一扇门（同一台 DSH），所以按 Host 选择不构成降级：它换来的是
 * 「公网密码轮换不影响局域网」这一条使用体验。
 */
function tokenForHost(host) {
  return /(^|\.)trycloudflare\.com$/i.test(String(host ?? '').toLowerCase().split(':')[0])
    ? getAccessToken()
    : getLanToken();
}
/**
 * 用户自定义访问密码（issue #33）：公网/局域网各自设一个固定的 8 位数字。
 * 自定义后公网开启时不再自动轮换（rotateAccessToken 见上）。
 * 非法输入（非 8 位数字）抛错，由 RPC 层转成错误响应。
 */
export function setCustomPin(which, value) {
  const v = String(value ?? '').trim();
  if (!/^\d{8}$/.test(v)) throw new Error('密码必须是 8 位数字 | PIN must be exactly 8 digits');
  if (which === 'public') {
    writePin(tokenPath(), v);
    setPinCustom('public', true);
    return v;
  }
  if (which === 'lan') {
    writePin(lanTokenPath(), v);
    setPinCustom('lan', true);
    return v;
  }
  throw new Error('未知密码类型 | unknown PIN kind');
}

const restartNoticeRel = join('dsh-pocket', 'restarted.json');
function restartNoticePath() {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), restartNoticeRel);
}
async function readRestartNotice() {
  try {
    const raw = JSON.parse(await readFile(restartNoticePath(), 'utf8'));
    if (!raw?.at) return null;
    if (Date.now() - raw.at > 30 * 60 * 1000) return null; // 30 分钟后过期
    return raw;
  } catch { return null; }
}
function writeRestartNotice() {
  return mkdir(dirname(restartNoticePath()), { recursive: true })
    .then(() => writeFile(restartNoticePath(), JSON.stringify({ at: Date.now(), pid: process.pid }), 'utf8'));
}
/**
 * 读重启标记并**删除**（一次性消费）：重启后首次打开设置页显示一次「已重启」横幅，
 * 之后不再出现——否则残留文件会让「已重启」一直显示（用户没点重启也误报）。
 */
async function consumeRestartNotice() {
  const notice = await readRestartNotice();
  if (notice) {
    await rm(restartNoticePath(), { force: true }).catch(() => {});
  }
  return notice;
}
/**
 * 自重启。
 * 顺序很重要：先拉起 helper（失败就如实返回，不写标记、不停隧道）→ 停公网隧道
 * （否则孤儿 cloudflared 让旧公网 URL 永活，与「重启即换 URL 作废」的宣传矛盾）→
 * 写重启标记（新进程据此显示一次「已重启」横幅）。
 */
function pocketRestart(service) {
  const result = restartHost();
  if (!result || result.helperPid == null) return result; // helper 都没 spawn 出来 → 失败
  try { service?.stopTunnel(); } catch { /* 忽略 */ }
  writeRestartNotice().catch(() => {});
  return result;
}

/** 执行更新：dsh plugin --profile <p> update dsh-pocket --latest -w（超时保护）。 */
function performUpdate(profile, { timeoutMs = 180_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn('dsh', ['plugin', '--profile', profile, 'update', 'dsh-pocket', '--latest', '-w'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const onData = (c) => { out += String(c); if (out.length > 4000) out = out.slice(-4000); };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, code, output: out.slice(-800) });
    });
    child.once('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, error: err.message });
    });
  });
}

/**
 * DSH 的**全局语言选择**（设置 → 语言）。
 *
 * 客户端那半边走 ctx.locale，天生跟随；Host 侧生成的文案（手机上的访问密码页、
 * 设置页签里的 RPC 报错）够不着它，只能读同一份持久化偏好：locale 插件把它存在
 * settings 命名空间 `locale` 的 preference 字段（见 @deepseek-ai/dsh-client-locale）。
 * 用户没显式选过时该字段缺失 —— DSH 此时「跟浏览器」，我们也跟（见 lib/locale.mjs）。
 *
 * 用 `ctx.get('settings')` 而不是 `ctx.settings`：后者对没写进 inject 的服务会抛
 * 「cannot get property "settings" without inject」；而把 settings 写进 inject 会让它
 * 变成**硬依赖**——没装 settings provider 的组合里本插件就整个起不来了。语言偏好
 * 只是锦上添花，读不到就按兜底走（与上面 desktopProfiles 的探测同一手法）。
 */
function dshLocalePreference(ctx) {
  try {
    const section = ctx?.get?.('settings')?.get?.('locale');
    const pref = section && typeof section === 'object' ? section.preference : null;
    return typeof pref === 'string' ? pref : null;
  } catch {
    return null; // 没有 settings 服务 / 命名空间未注册
  }
}

export { dshLocalePreference };

/** auth.onRotate 注册的会话作废回调（隧道就绪轮换 PIN 时同步作废旧会话）。 */
let rotateListener = null;

export { isLinkedCheckout };

export function apply(ctx, config = {}, internals = {}) {
  const logger = ctx.logger?.(name) ?? console;
  // 终端日志也跟随 DSH 的语言选择（拿不到就落到系统 locale，见 lib/locale.mjs）
  setLogLocaleProvider(() => dshLocalePreference(ctx));
  const dshPort = internals.dshPort ?? ctx.webServer?.port;
  if (!dshPort) {
    logger.error(logT()('logNoWebPort'));
    return () => {};
  }

  // 桌面端环境识别（官方兼容模式，见 desktop 的 plugin-development.md）：
  // desktopProfiles / desktopPnpm 只在 DSH Desktop（Electron）里存在。
  // 桌面端有自己的更新/进程管理，我们这两项功能在此环境**关闭**（不删除），
  // 避免与 desktopPnpm / Electron 进程模型冲突；扫码同屏等正常功能照常。
  const isDesktop = internals.isDesktop !== undefined
    ? internals.isDesktop === true
    : ctx.get?.('desktopProfiles') !== undefined || ctx.get?.('desktopPnpm') !== undefined;
  if (isDesktop) {
    logger.info(logT()('logDesktopDetected'));
  }

  // 桌面端 advanced 模式检测（issue #19）：dsh-plugin-desktop 的 mode 配置存在
  // $DSH_HOME/settings.yaml 的 dsh-plugin-desktop 命名空间下。advanced 组合禁用网页版
  // ui-layout、手机页面又拿不到桌面 layout → 手机访问白屏，这里注入覆盖层提示用户切回。
  const desktopAdvanced = isDesktop && (() => {
    try {
      const raw = readFileSync(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'settings.yaml'), 'utf8');
      return /dsh-plugin-desktop\s*:\s*[\s\S]{0,300}?mode\s*:\s*advanced/i.test(raw);
    } catch { return false; }
  })();
  if (desktopAdvanced) {
    logger.warn(logT()('logDesktopAdvanced'));
  }

  // $DSH_HOME 在这里解析一次，代理与 Telegram bot 共用（bot.json 与 token/配对码同根）
  const pocketHome = internals.home ?? process.env.DSH_HOME ?? join(homedir(), '.dsh');

  const service = internals.service ?? createPocketService({    dshPort,
    port: internals.port ?? config.port ?? 3081,
    // $DSH_HOME 必须在这里兜底：internals 只是测试注入口，生产的 apply(ctx, config)
    // 调用不带它。为空会让 service 里 tunnelPidPath / autoStatePath 双双退化成 null
    // —— PID 文件不写、restoreTunnelIfNeeded 首行就 return，issue #11 的孤儿 cloudflared
    // 清理变成死代码，每次重开公网都会多留一条隧道（旧 URL 还活着，与「重启即作废」矛盾）。
    home: pocketHome,
    internals,
    // 桌面端：手机扫码访问的页面缺 dsh-desktop-mode/platform 参数会让 dsh-plugin-desktop
    // client 崩溃（issue #3/#4）。给代理注入「桌面参数补丁」（history.replaceState 补齐参数，
    // 无跳转；compatibility 模式不套桌面布局，避免移动端按钮叠加）。保留默认 polyfill。
    // advanced 模式再加警告覆盖层（issue #19）
    injectHtml: isDesktop
      ? DEFAULT_INJECT + desktopEnvPatchScript(process.platform)
        + (desktopAdvanced ? advancedNoticeScript(translator(resolveLocale({ preference: dshLocalePreference(ctx) }))) : '')
      : undefined,
    // 访问密码（issue #13）：v1.8 起非 loopback 来源一律要密码（局域网也要）。
    // 旧模型按 Host 头判断「要不要密码」，而 Host 由攻击者控制，等于没有认证。
    // Host 侧页面（手机上的访问密码页/拦截页）跟随 DSH 的全局语言选择
    getLocale: () => dshLocalePreference(ctx),
    auth: {
      // sessionKey：进程级随机密钥——登录 cookie 绑定它（会话保持，issue #33）：
      // dsh web 重启/更新后 sessionKey 变化 → 手机需重新输入
      sessionKey: randomBytes(16).toString('hex'),
      getToken: (host) => tokenForHost(host),
      // 局域网密码开关（issue #24）：默认开启，用户可在设置页关掉（公网不受影响，永远要密码）。
      // 传函数而不是布尔——开关是持久化的运行时状态，改完必须立刻生效，不能等重启。
      lanRequiresPin: () => lanAuthEnabled(),
      // PIN 轮换 → 代理作废所有旧会话（旧链接立即失效的语义靠它兑现）
      onRotate: (fn) => { rotateListener = fn; },
    },
    // 每次公网隧道就绪 → 轮换 8 位密码（旧密码/旧链接立即作废），
    // 并作废所有已登录会话（旧 cookie 跟着失效）
    onTunnelReady: () => {
      const fresh = rotateAccessToken();
      try { rotateListener?.(); } catch { /* 忽略 */ }
      logger.info(logT()('logPinRotated'));
      return fresh;
    },
  });

  const disposers = [];

  // ── Telegram 机器人通道（v1.10）──
  // 桥（一条文本 → 一轮回复）+ 通道（配对/长轮询/命令）。两者都惰性依赖 DSH 的
  // subagents 服务：没有该服务的组合里插件照常起，机器人如实回「派不了活」。
  const botBridge = internals.botBridge ?? createBotBridge({ ctx, log: logger });
  const bot = internals.bot ?? createBotChannel({
    home: pocketHome,
    bridge: botBridge,
    log: logger,
  });
  disposers.push(() => bot.dispose());

  const disposeRpc = installPocketRpc(ctx, {
    service,
    desktop: isDesktop,
    bot,
    getToken: () => getAccessToken(),
    getLanToken: () => getLanToken(),    // 刷新局域网密码时把已登录会话一并作废：旧密码「立即失效」才名副其实
    refreshLanToken: () => { const fresh = refreshLanToken(); try { rotateListener?.(); } catch { /* 忽略 */ } return fresh; },
    getLanAuthEnabled: () => lanAuthEnabled(),
    // 关掉密码时把已登录会话一并作废：开关的语义是「换一套访问规则」，旧 cookie 不该跨过去
    setLanAuthEnabled: (on) => {
      const v = setLanAuthEnabled(on);
      try { rotateListener?.(); } catch { /* 忽略 */ }
      logger.info(logT()(v ? 'logLanAuthOn' : 'logLanAuthOff'));
      return v;
    },
    getLocale: () => dshLocalePreference(ctx),
    getPinCustom: (which) => pinCustom(which),      // issue #33：设置页显示「自定义中」
    setCustomPin: (which, value) => setCustomPin(which, value),
    runUpdate: internals.runUpdate ?? { currentVersion, perform: performUpdate, loadedVersion: () => loadedVersion },
    // 工作副本（profile 里 link: 过来的 checkout）：一键更新会顶掉软链，改为只提示
    linked: internals.linked ?? isLinkedCheckout(),
    restart: internals.restart ?? (() => pocketRestart(service)),
    restartNotice: internals.restartNotice ?? consumeRestartNotice,
    log: logger,
  });
  disposers.push(disposeRpc);

  // 代理随插件自动启动（局域网二维码开箱即用，零配置）
  void service.startProxy().then((proxy) => {
    logger.info(logT()('logProxyReady', { port: proxy.port }));
    // 自动恢复上次开启的公网隧道（DSH 重启后 cloudflared 子进程被杀，issue #11）
    void service.restoreTunnelIfNeeded?.().catch(() => {});
  }).catch((err) => {
    logger.error(logT()('logProxyFailed', { error: err?.message ?? err }));
  });

  // 配置过 token 的机器人随插件自动恢复长轮询（与隧道同一「重启即回」语义）；
  // 没配置过则安静待命，设置页里贴上 BotFather token 才开始。
  if (bot.status().configured) {
    try {
      const s = bot.start();
      logger.info(logT()('logBotResumed', { username: s.username ?? '?' }));
    } catch (err) {
      logger.error(logT()('logBotResumeFailed', { error: err?.message ?? err }));
    }
  }
  ctx.effect(() => async () => {
    for (const d of disposers.reverse()) { try { d(); } catch { /* 忽略 */ } }
    await service.dispose();
  }, 'dsh-pocket: stop proxy and tunnel');
}

export { name, inject, readRestartNotice, consumeRestartNotice };
