// dsh-pocket 核心：Host/Origin/Referer 改写反向代理
//
// 为什么需要它：DSH 的 /api 浏览器信任栅栏只认 loopback（127.0.0.1）或
// `--trusted-host` 白名单（且官方禁了 0.0.0.0 绑定，防止把远程执行代码暴露给网络）。
// 本代理把入站请求的 Host / Origin / Referer 统一改写成 loopback 权威（127.0.0.1:3080），
// 转发给本机 dsh web——栅栏永远看到 loopback，于是：
//   - 局域网：手机直接访问 http://<电脑IP>:端口
//   - 公网：cloudflared 隧道指到本代理，任意域名都能进
// 都不需要改 dsh 的任何配置。
//
// ⚠️ 这意味着 DSH 的**同源/loopback 防护对经过本代理的请求全部失效**。
// 代理必须自己把这层防护补回来，否则任意网页都能拿本机当靶子（DNS rebinding）。
// 因此本文件实现两道独立的闸门，缺一不可：
//   1. Host 白名单（isAllowedHost）：挡 DNS rebinding。攻击者域名解析到本机 IP 时
//      Host 是攻击者域名 → 拒绝。这道闸门与密码无关，任何模式都强制。
//   2. PIN 认证：非 loopback 来源一律要密码（局域网也要，见 lib/auth.mjs 的说明）。
//
// 同步保证：普通请求与 WebSocket upgrade（/api/events.host 流式推送）都原样透传，
// 手机看到的界面与电脑完全一致、实时。

import { createServer } from 'node:http';
import { request as httpRequest } from 'node:http';
import { createGzip, createBrotliCompress, constants as zlibConstants } from 'node:zlib';
import { resolveLocale, translator } from './locale.mjs';
import {
  createRateLimiter,
  createSessionStore,
  extraAllowedHostsFromEnv,
  isAllowedHost,
  isLoopbackRequest,
  safeEqual,
} from './auth.mjs';

const DEFAULT_UPSTREAM = { host: '127.0.0.1', port: 3080 };

/**
 * 非安全上下文（http://<LAN-IP>:端口）里浏览器没有 crypto.randomUUID，
 * 前端（DSH 连接层 mint RPC id 用）会直接抛 "crypto.randomUUID is not a function"。
 * 通过代理给 HTML 文档注入 polyfill（只在缺少时生效，用 getRandomValues 实现 v4）。
 * 带 data-dsh-pocket-polyfill 标记：注入判重用它，而不是搜索 "crypto.randomUUID"
 * 字样（dsh 页面源码里可能恰好出现该字符串，导致误判为已注入而跳过）。
 */
const RANDOM_UUID_POLYFILL = `<script data-dsh-pocket-polyfill="1">!function(){try{if(self.crypto&&!self.crypto.randomUUID){self.crypto.randomUUID=function(){var b=new Uint8Array(16);self.crypto.getRandomValues(b);b[6]=b[6]&15|64;b[8]=b[8]&63|128;var h="";for(var i=0;i<16;i++){var x=b[i].toString(16);h+=(x.length<2?"0":"")+x;if(i===3||i===5||i===7||i===9)h+="-";}return h;}}}catch(e){}}();</script>`;

const INJECT_MARK = 'data-dsh-pocket-polyfill="1"';

/**
 * DSH Desktop（桌面版）渲染进程兼容补丁。
 *
 * 桌面版 profile 里的 dsh-plugin-desktop client 会在页面加载时从 URL query 读
 * `dsh-desktop-mode` 与 `dsh-desktop-platform`，缺失即抛
 * "invalid or missing dsh-desktop-mode null" → 页面崩（手机扫码访问桌面版时正是如此，
 * 见 issue #3/#4）。本脚本在页面加载前用 history.replaceState 把这两个参数补上
 * （无跳转、不重载），取最轻的 `compatibility` 模式——不激活桌面布局，避免与
 * 移动端适配叠加。
 * 仅宿主在桌面版（isDesktop）时由 lib/index.js 追加进 injectHtml。
 */
export function desktopEnvPatchScript(platform) {
  const p = ['darwin', 'win32', 'linux'].includes(platform) ? platform : 'linux';
  return `<script data-dsh-pocket-desktop-patch="1">!function(){try{var s=new URLSearchParams(location.search);if(!s.has('dsh-desktop-mode')||!s.has('dsh-desktop-platform')){s.set('dsh-desktop-mode','compatibility');s.set('dsh-desktop-platform','${p}');var u=new URL(location.href);u.search=s.toString();history.replaceState(null,'',u);}}catch(e){}}();</script>`;
}

/** 上游响应是否压缩过（压缩流不能做文本注入，会损坏页面）。 */
function isCompressed(headers) {
  return /(^|,\s*)(gzip|br|deflate)(\s*,|$)/i.test(String(headers['content-encoding'] ?? ''));
}

/** 默认注入到经代理的 HTML 文档里：crypto.randomUUID polyfill（非安全上下文必需）。 */
export const DEFAULT_INJECT = RANDOM_UUID_POLYFILL;

/**
 * DSH Desktop advanced 模式不支持的提示覆盖层（issue #19，cherry-pick 自上游）。
 * advanced 组合会禁用网页版 ui-layout，而桌面 layout 只在 advanced client 提供——
 * 手机页面被注入 compatibility 后无任何 layout 服务 → 启动白屏（Failed to load plugins）。
 * 该脚本在页面上叠加一个固定警告层，让用户明确知道原因（而不是无解白屏）。
 *
 * 文案跟随语言：injectHtml 在插件启动时拼一次，所以这里取的是**启动那一刻**的
 * 语言选择——事后切语言要重启 dsh web 才会变（登录页是每请求解析的，不受此限）。
 */
export function advancedNoticeScript(t = translator(null)) {
  const text = String(t('desktopAdvanced')).replace(/'/g, "\\'");
  return `<script data-dsh-pocket-advanced-notice="1">!function(){try{var d=document.createElement('div');d.style.cssText='position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);color:#fff;font:15px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:center;padding:24px';d.textContent='${text}';document.documentElement.appendChild(d);}catch(e){}}();</script>`;
}

// ---------- 访问认证（issue #13；v1.8 重写） ----------
// 会话 cookie 存的是**随机会话 id**，不是 PIN 本身：
//   - PIN 不会随每个请求转发给上游 DSH；
//   - cookie 泄露只赔上一个会话，不赔上长期密码。
const SESSION_COOKIE = 'dsh_pocket_sid';
/** 转发给上游前要摘掉的 cookie（属于代理，不属于 DSH）。 */
const OWN_COOKIES = new Set([SESSION_COOKIE, 'dsh_pocket_token']);

export function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return out;
}

/** 去掉本代理自己的 cookie，其余原样透传给上游。 */
export function stripOwnCookies(header) {
  const kept = String(header ?? '')
    .split(';')
    .filter((part) => {
      const eq = part.indexOf('=');
      const name = (eq > 0 ? part.slice(0, eq) : part).trim();
      return !OWN_COOKIES.has(name);
    })
    .map((s) => s.trim())
    .filter(Boolean);
  return kept.length ? kept.join('; ') : null;
}

function loginPageHtml({ error = false, lockedSeconds = 0, t = translator(null), isPublic = false } = {}) {
  const message = lockedSeconds > 0
    ? t('loginLocked', { seconds: lockedSeconds })
    : (error ? t('loginError') : '');
  return `<!doctype html><html lang="${t.locale}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${t('loginTitle')}</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
.card{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:28px 24px;max-width:320px;width:calc(100% - 48px);text-align:center}
h1{font-size:16px;margin:0 0 4px;color:#111827}
p{font-size:13px;color:#6b7280;margin:0 0 16px}
input{width:100%;box-sizing:border-box;padding:10px 12px;font-size:18px;letter-spacing:6px;text-align:center;border:1px solid #d1d5db;border-radius:8px;outline:none;margin-bottom:12px}
input:focus{border-color:#4f6ef7}
button{width:100%;padding:10px;font-size:15px;background:#4f6ef7;color:#fff;border:none;border-radius:8px;cursor:pointer}
button[disabled]{background:#9ca3af;cursor:not-allowed}
.err{color:#dc2626;font-size:12px;margin-bottom:10px;min-height:16px}
</style></head><body><div class="card">
<h1>\u{1F510} DSH Pocket</h1>
<p>${t(isPublic ? 'loginHintPublic' : 'loginHintLan')}</p>
<div class="err">${message}</div>
<form method="post" action="/pocket-login">
<input name="token" type="password" inputmode="numeric" maxlength="8" autocomplete="one-time-code" ${lockedSeconds > 0 ? '' : 'autofocus'} required>
<button type="submit"${lockedSeconds > 0 ? ' disabled' : ''}>${t('loginSubmit')}</button>
</form>
</div></body></html>`;
}

/** 被 DNS rebinding 之类拦下时的说明页（不透露任何内部信息）。 */
function forbiddenHostHtml(host, t = translator(null)) {
  return `<!doctype html><html lang="${t.locale}"><meta charset="utf-8"><title>DSH Pocket</title>
<body style="font-family:-apple-system,sans-serif;padding:32px;max-width:520px;margin:auto;color:#111827">
<h2>${t('hostTitle')}</h2>
<p style="color:#6b7280;font-size:14px;line-height:1.7">
${t('hostBody', { host: String(host ?? '').replace(/[<>&"]/g, '') })}
</p></body></html>`;
}

/**
 * 这次访问是从公网隧道进来的吗——**只用来决定登录页说哪句话**（「此公网地址」/
 * 「此局域网地址」）。Host 由客户端控制，因此绝不能拿它做鉴权判断（见 gate）。
 */
function isPublicHost(req) {
  return /(^|\.)trycloudflare\.com$/i.test(String(req?.headers?.host ?? '').toLowerCase().split(':')[0]);
}

/** 请求是否期望 HTML（浏览器导航 → 返回登录页；API/WS → 401）。 */
function isHtmlRequest(req) {
  const accept = String(req.headers.accept ?? '');
  if (accept.includes('text/html')) return true;
  const path = String(req.url ?? '/').split('?')[0];
  return path === '/' || /\.html?$/i.test(path);
}

/** 取来源 IP（只信 TCP 源地址，绝不信 X-Forwarded-For——那是客户端可控的）。 */
function clientIp(req) {
  return String(req?.socket?.remoteAddress ?? 'unknown');
}

/**
 * 把 Referer 的权威改写成 loopback，路径/查询原样保留（拿不下来就摘掉整个头）。
 * Referer 必须和 Host/Origin 一起改：DSH 插件的同源栅栏是拿 Referer 的 host 跟
 * Host 头比对的（比如 dsh-job-cv 的 isTrustedRequest），只改 Origin 会留下
 * `Referer: https://xxx.trycloudflare.com/` 对 `Host: 127.0.0.1:3080` 的错配 →
 * 手机上每个插件路由都 403 untrusted request。
 */
function loopbackReferer(value, authority) {
  try {
    const url = new URL(String(value));
    return `http://${authority}${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null; // 解析不了的 Referer 留着必然与改写后的 Host 不同源
  }
}

/** 把浏览器可见的权威改写成 loopback 权威（Host、Origin、Referer 都改）。 */
function loopbackAuthority(headers, upstream) {
  const authority = `${upstream.host}:${upstream.port}`;
  headers.Host = authority;
  if (headers.origin) headers.origin = `http://${authority}`;
  if (headers.Origin) headers.Origin = `http://${authority}`;
  for (const key of ['referer', 'Referer']) {
    if (!headers[key]) continue;
    const rewritten = loopbackReferer(headers[key], authority);
    if (rewritten) headers[key] = rewritten;
    else delete headers[key];
  }
  // 代理自己的会话 cookie 不该泄露给上游 DSH
  const cookie = stripOwnCookies(headers.cookie ?? headers.Cookie);
  if (headers.cookie !== undefined) { if (cookie) headers.cookie = cookie; else delete headers.cookie; }
  if (headers.Cookie !== undefined) { if (cookie) headers.Cookie = cookie; else delete headers.Cookie; }
  return headers;
}

/** 请求是否走 TLS 到达（隧道段是 https；据此给 cookie 加 Secure）。 */
function isSecureRequest(req) {
  return String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase() === 'https';
}

function sessionCookieHeader(sid, { ttlMs, secure }) {
  return `${SESSION_COOKIE}=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(ttlMs / 1000)}${secure ? '; Secure' : ''}`;
}

// ---------- WebSocket 心跳注入（PR #41，issue #29） ----------
// DSH 客户端与宿主的 WebSocket downlink 都不发 ping/pong（客户端只读流、
// 宿主只推帧），空闲连接会被路由器 NAT 空闲超时或手机系统省电机制**静默**
// 丢弃：没有 FIN/RST，浏览器收不到 close 事件，dsh-client-connection 也就
// 永远不会重连——手机页面看起来还开着，实则实时通道已死（消息不同步、
// 点击会话卡在加载）。
//
// 代理在每个透传的 WS 连接上定期向浏览器侧发送协议层 Ping（0x89 0x00，
// server→client 不掩码）：
//   - 浏览器网络栈按 RFC 6455 自动回 Pong（不经过任何 JS），一来一回让
//     双向都有流量，NAT/防火墙空闲超时不再触发；
//   - 连续 missLimit 个周期没有任何入站字节（浏览器已死或链路被静默丢弃）
//     → 主动 destroy 连接：浏览器拿到 close 后 dsh-client-connection 会
//     按指数退避自动重连，实时通道随即恢复。
// 只 Ping 浏览器侧：上游是本机 loopback，不会过期；浏览器回的 Pong 原样
// 透传给上游 ws 服务（未请求的 Pong 对 ws 库无害，只触发无害的 pong 事件）。
const WS_PING_FRAME = Buffer.from([0x89, 0x00]); // FIN + opcode 9、长度 0、不掩码

/**
 * 在透传的浏览器侧 socket 上挂载心跳：定期 Ping 保活 + 静默断链检测。
 * 任一路由方向只要有字节流动（Pong 响应）就把静默计数归零；连续 missLimit
 * 个周期零入站流量则判定链路已死，销毁 socket 触发浏览器端重连。
 * @param {import('node:net').Socket} socket 浏览器侧的透传 socket
 * @param {{intervalMs?:number, missLimit?:number}} [opts] 心跳周期与容忍的静默周期数
 */
function attachWebSocketHeartbeat(socket, { intervalMs = 30_000, missLimit = 2 } = {}) {
  let misses = 0;
  let stopped = false;
  const onInbound = () => { misses = 0; };
  const timer = setInterval(() => {
    if (stopped) return;
    misses += 1;
    if (misses >= missLimit) {
      // 连续多个周期没有任何入站流量（连 Pong 都没有）→ 静默断链，断开让客户端重连
      socket.destroy();
      return;
    }
    // write 到已销毁的 socket 会抛错（destroy 竞态），写前检查并兜底
    if (!socket.destroyed) {
      try { socket.write(WS_PING_FRAME); } catch { /* 忽略 */ }
    }
  }, intervalMs);
  timer.unref?.();
  socket.on('data', onInbound);
  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    socket.off('data', onInbound);
    socket.off('close', cleanup);
    socket.off('error', cleanup);
  };
  socket.on('close', cleanup);
  socket.on('error', cleanup);
}

/**
 * 启动 dsh-pocket 代理。
 * @param {object} opts
 * @param {number} [opts.port]      监听端口（默认 3081；dsh web 保持 3080）
 * @param {string} [opts.host]      监听地址（默认 0.0.0.0：LAN 与隧道都能到）
 * @param {{host:string,port:number}} [opts.upstream] 上游 dsh web（默认 127.0.0.1:3080）
 * @param {string} [opts.injectHtml] 注入 HTML 的内容（默认 polyfill + 移动端适配；传 '' 关闭）
 * @param {object} [opts.auth]       访问认证：
 *   - `getToken()` 返回当前 8 位 PIN（返回 null/空 = 未配置密码）
 *   - `lanRequiresPin` 局域网是否也要密码（默认 true；设 false 恢复 v1.7 的免密码行为）。
 *     可传函数：每次请求现读，用户在设置页开关后立刻生效，不用重启（issue #24）
 *   - `allowedHosts` 额外允许的 Host（防 DNS rebinding 白名单之外的自定义域名）
 *   - `sessions` / `limiter` 可注入（测试用）
 * @returns {Promise<{server:import('node:http').Server, close:()=>Promise<void>}>}
 */
export function createPocketProxy({
  port = 3081,
  host = '0.0.0.0',
  upstream = DEFAULT_UPSTREAM,
  log = null,
  injectHtml = DEFAULT_INJECT,
  auth = null,
  getLocale = null,
  heartbeat = {}, // WebSocket 心跳（PR #41）：{ intervalMs, missLimit }；false 关闭
} = {}) {
  const sessions = auth?.sessions ?? createSessionStore();
  const limiter = auth?.limiter ?? createRateLimiter();
  // 传函数就每次请求现读（设置页的开关要立刻生效）；传布尔/不传则维持原语义
  const lanPinOpt = auth?.lanRequiresPin;
  const lanRequiresPin = typeof lanPinOpt === 'function'
    ? () => lanPinOpt() !== false
    : () => lanPinOpt !== false;
  const extraHosts = auth?.allowedHosts ?? extraAllowedHostsFromEnv();
  // PIN 轮换时作废所有旧会话（「重开公网 → 旧链接立即作废」的语义靠它兑现）
  auth?.onRotate?.(() => sessions.clear());

  /**
   * 本次请求用什么语言显示（登录页/拦截页/502 页都是 Host 侧生成的 HTML）。
   * DSH 里显式选过语言就用它；没选过（DSH 此时「跟浏览器」）就跟这台设备的浏览器走。
   */
  function localeFor(req) {
    return translator(resolveLocale({
      preference: getLocale?.() ?? null,
      acceptLanguage: req?.headers?.['accept-language'] ?? null,
    }));
  }

  /**
   * 请求闸门。返回 null = 放行；返回 {status, headers, body} = 直接回这个响应。
   * 两道独立检查：Host 白名单（防 rebinding，任何模式强制）+ PIN（非 loopback 强制）。
   */
  function gate(req) {
    // 闸门 1：Host 白名单。与是否配置密码无关——它挡的是 DNS rebinding，
    // 而 rebinding 的攻击者可能已经知道密码（比如用户把 PIN 贴到了别处）。
    if (!isAllowedHost(req.headers.host, { extra: extraHosts })) {
      return {
        status: 403,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
        body: forbiddenHostHtml(req.headers.host, localeFor(req)),
      };
    }
    if (!auth) return null;

    // 闸门 2：PIN。本机 loopback 浏览器免密码；其余（局域网 / 隧道 / VPN / 容器网桥）
    // 一律要——旧实现按 Host 判断「是不是公网」，而 Host 由攻击者控制，等于没有认证。
    const fromLoopback = isLoopbackRequest(req);
    if (fromLoopback) return null;
    if (!lanRequiresPin() && !/(^|\.)trycloudflare\.com$/i.test(String(req.headers.host ?? '').toLowerCase().split(':')[0])) {
      return null; // 显式选择了「局域网免密码」
    }
    // 传 Host 只是为了**选哪把钥匙**（公网/局域网各一把，见 lib/index.js 的 tokenForHost）；
    // 「要不要钥匙」上面已经按 TCP 源地址判完了，绝不受 Host 影响
    const token = auth.getToken?.(req.headers.host) ?? null;
    if (!token) return null; // 未配置密码 → 无从校验（CLI --no-pin 等）

    const sid = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (sessions.verify(sid)) return null;

    return { unauthorized: true };
  }

  const server = createServer((req, res) => {
    const verdict = gate(req);

    // 登录提交：限流 → 恒定时间校验 → 种会话 cookie → 回首页
    if (verdict?.unauthorized && req.method === 'POST' && String(req.url ?? '').split('?')[0] === '/pocket-login') {
      const ip = clientIp(req);
      const lockedMs = limiter.lockedFor(ip);
      if (lockedMs > 0) {
        res.writeHead(429, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'retry-after': String(Math.ceil(lockedMs / 1000)),
        });
        res.end(loginPageHtml({ lockedSeconds: Math.ceil(lockedMs / 1000), t: localeFor(req), isPublic: isPublicHost(req) }));
        return;
      }
      let body = '';
      let tooLong = false;
      req.on('data', (c) => {
        body += c;
        if (body.length > 1024 && !tooLong) { tooLong = true; req.destroy(); }
      });
      req.on('end', () => {
        if (tooLong) return;
        const token = auth?.getToken?.(req.headers.host) ?? null;
        const submitted = String(new URLSearchParams(body).get('token') ?? '');
        if (token && safeEqual(submitted, token)) {
          limiter.succeed(ip);
          const { id, ttlMs } = sessions.issue();
          res.writeHead(302, {
            location: '/',
            'set-cookie': sessionCookieHeader(id, { ttlMs, secure: isSecureRequest(req) }),
            'cache-control': 'no-store',
            'referrer-policy': 'no-referrer',
          });
          res.end();
          return;
        }
        // 失败：计数 + 指数退避（暴力破解 8 位数字从「秒级 2500 次」降到不可行）
        const delay = limiter.delayFor(ip);
        limiter.fail(ip);
        setTimeout(() => {
          if (res.writableEnded) return;
          res.writeHead(401, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(loginPageHtml({ error: true, t: localeFor(req), isPublic: isPublicHost(req) }));
        }, delay);
      });
      return;
    }

    if (verdict && !verdict.unauthorized) {
      res.writeHead(verdict.status, verdict.headers);
      res.end(verdict.body);
      return;
    }
    if (verdict?.unauthorized) {
      if (isHtmlRequest(req)) {
        res.writeHead(401, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
        res.end(loginPageHtml({ t: localeFor(req), isPublic: isPublicHost(req) }));
      } else {
        res.writeHead(401, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end('{"error":"unauthorized"}');
      }
      return;
    }

    const headers = loopbackAuthority({ ...req.headers }, upstream);
    const proxyReq = httpRequest(
      { host: upstream.host, port: upstream.port, method: req.method, path: req.url, headers, agent: false },
      (proxyRes) => {
        log?.(`${req.method} ${req.url} -> ${proxyRes.statusCode}`);
        const contentType = String(proxyRes.headers['content-type'] ?? '');
        // 只给**未压缩**的 HTML 文档注入（SSE/WS/JS/CSS 原样透传；压缩流注入会损坏页面）；
        // 注入后修正 Content-Length
        if (injectHtml && contentType.includes('text/html') && !isCompressed(proxyRes.headers)) {
          const chunks = [];
          proxyRes.on('data', (c) => chunks.push(c));
          proxyRes.on('end', () => {
            let html = Buffer.concat(chunks).toString('utf8');
            if (!html.includes(INJECT_MARK)) {
              html = html.replace(/<head[^>]*>/i, (m) => `${m}${injectHtml}`);
            }
            const out = Buffer.from(html, 'utf8');
            const outHeaders = { ...proxyRes.headers };
            delete outHeaders['content-length'];
            delete outHeaders['transfer-encoding'];
            outHeaders['content-length'] = String(out.length);
            res.writeHead(proxyRes.statusCode ?? 200, outHeaders);
            res.end(out);
          });
          proxyRes.on('error', () => res.destroy());
          return;
        }
        // 大 JSON/text 响应**流式压缩**（issue #12）：长会话历史一次返回 17MB+，
        // 局域网直连与隧道段都吃满带宽；压缩到 ~1MB。跳过已压缩、SSE 流
        // （/api/events.* 原样透传）、HTML（走上面的注入分支）。
        // brotli 质量选 6（issue #25）：zlib 默认 q11 压 17MB 要 40s+，手机直接超时；
        // q6 实测 128ms（比 gzip 的 88ms 略慢但同档）且输出更小（1.00MB vs 1.20MB）。
        const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
        const canGzip = /\bgzip\b/.test(acceptEncoding);
        const canBr = /\bbr\b/.test(acceptEncoding);
        const isEventStream = contentType.includes('text/event-stream');
        const knownLen = Number(proxyRes.headers['content-length'] || 0);
        const shouldCompress = (canGzip || canBr)
          && !isCompressed(proxyRes.headers)
          && !isEventStream
          && (contentType.includes('application/json') || contentType.startsWith('text/'))
          && (knownLen === 0 || knownLen >= 1024);
        if (shouldCompress) {
          const enc = canBr ? 'br' : 'gzip';
          const outHeaders = { ...proxyRes.headers };
          delete outHeaders['content-length'];
          delete outHeaders['transfer-encoding'];
          outHeaders['content-encoding'] = enc;
          res.writeHead(proxyRes.statusCode ?? 200, outHeaders);
          const z = enc === 'br'
            ? createBrotliCompress({ params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 6 } })
            : createGzip();
          proxyRes.pipe(z).pipe(res);
          // 任一端断开都要清理（含压缩流）。注意：不能用 proxyRes 的 'close'
          // 来掐 res——正常结束后 close 也会触发，此时压缩流可能还没写完，
          // 会误杀连接；异常中止用 'aborted'。
          res.on('close', () => { proxyRes.destroy(); z.destroy(); });
          proxyRes.on('error', () => { z.destroy(); res.destroy(); });
          proxyRes.on('aborted', () => { z.destroy(); res.destroy(); });
          z.on('error', () => res.destroy());
          return;
        }
        res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
        proxyRes.pipe(res);
        // 任一端断开都要清理另一端：客户端断连销毁上游流（不留僵尸），
        // 上游流中途断开也要掐断客户端（否则响应头已发、体没发完 → 悬挂）
        res.on('close', () => proxyRes.destroy());
        proxyRes.on('error', () => res.destroy());
        proxyRes.on('close', () => { if (!res.writableEnded) res.destroy(); });
      },
    );
    proxyReq.on('error', (err) => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(localeFor(req)('upstreamDown', { host: upstream.host, port: upstream.port, message: err.message }));
    });
    req.pipe(proxyReq);
  });

  // WebSocket upgrade（DSH 的 /api/events.mux + events.host 流式通道）原样透传
  server.on('upgrade', (req, socket, head) => {
    // WebSocket 走同一套闸门（防止绕过 HTTP 认证从 WS 进入）
    const verdict = gate(req);
    if (verdict) {
      const status = verdict.unauthorized ? '401 Unauthorized' : '403 Forbidden';
      socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
      return;
    }
    const headers = loopbackAuthority({ ...req.headers }, upstream);
    const proxyReq = httpRequest({
      host: upstream.host, port: upstream.port, method: req.method, path: req.url, headers, agent: false,
    });
    proxyReq.on('upgrade', (proxyRes, proxySocket, proxyHead) => {
      socket.write('HTTP/1.1 101 Switching Protocols\r\n');
      // 原样回传上游的 upgrade 头（Sec-WebSocket-Accept 等）
      const raw = [];
      for (const [k, v] of Object.entries(proxyRes.headers)) {
        raw.push(`${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
      }
      socket.write(`${raw.join('\r\n')}\r\n\r\n`);
      if (proxyHead?.length) socket.write(proxyHead);
      proxySocket.pipe(socket);
      socket.pipe(proxySocket);
      // 心跳注入（PR #41）：保活 + 静默断链检测（见 attachWebSocketHeartbeat）
      if (heartbeat !== false) attachWebSocketHeartbeat(socket, heartbeat ?? {});
      // 任一端断开都要清理另一端（避免上游残留僵尸连接占用 dsh 连接槽）
      const teardown = () => { try { proxySocket.destroy(); } catch {} try { socket.destroy(); } catch {} };
      proxySocket.on('close', teardown);
      socket.on('close', teardown);
    });
    // 上游返回普通 HTTP 响应（非 101）：把状态码/头回写后断开，别让客户端永久挂起
    proxyReq.on('response', (proxyRes) => {
      if (proxyRes.statusCode === 101) return; // 理论上 101 走 upgrade 事件
      try {
        const raw = [`HTTP/1.1 ${proxyRes.statusCode} ${proxyRes.statusMessage ?? ''}`.trim()];
        for (const [k, v] of Object.entries(proxyRes.headers)) {
          raw.push(`${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
        }
        // end 会 flush 响应头再 FIN——不要紧跟 destroy()，否则排队的头会被丢弃
        socket.end(raw.join('\r\n') + '\r\n\r\n');
        proxyRes.resume(); // 消费掉上游响应体，释放连接
      } catch { socket.destroy(); }
    });
    proxyReq.on('error', () => socket.destroy());
    // 关键：浏览器在握手请求后可能立即发出首帧（如 mux 流的初始 RPC），
    // node 把它放在 upgrade 事件的 head 里。必须先于 end() 写入 proxyReq，
    // 让上游在 upgrade 事件里就拿到它（与直连行为一致）；等 101 之后再写
    // 会变成迟到的 socket 数据，DSH 的 mux 协议可能错过这个窗口。
    if (head?.length) proxyReq.write(head);
    proxyReq.end();
    socket.on('error', () => socket.destroy());
  });

  // 跟踪所有 TCP 连接（含 WebSocket upgrade 后的 socket——Node 的
  // closeAllConnections 不包含它们，不手动销毁 close() 会永远等）
  const clientSockets = new Set();
  server.on('connection', (sock) => {
    clientSockets.add(sock);
    sock.on('close', () => clientSockets.delete(sock));
    sock.on('error', () => {}); // 防未处理 error 崩进程
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const actualPort = server.address().port;
      resolve({
        server,
        port: actualPort,
        /** PIN 轮换时作废所有会话（service 在重开隧道时调用）。 */
        clearSessions: () => sessions.clear(),
        close: () => new Promise((r) => {
          for (const s of clientSockets) { try { s.destroy(); } catch { /* 忽略 */ } }
          server.close(() => r());
        }),
      });
    });
  });
}
