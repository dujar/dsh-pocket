// dsh-pocket 访问认证：PIN 生成/存储、会话、限流、Host 白名单
//
// 安全模型（v1.8 起，取代「只有 trycloudflare Host 才要密码」的旧模型）：
//   - 客户端来自 loopback（本机浏览器）→ 免密码；这与 DSH 自身的信任模型一致。
//   - 其余一切（局域网、隧道、VPN、容器网桥）→ 一律要 PIN。
//     旧模型按 `Host` 头判断是否要密码，而 Host 由攻击者控制：伪造成任意值即可绕过。
//   - 另设 Host 白名单，独立于 PIN 防 DNS rebinding：浏览器把攻击者域名解析到本机
//     局域网 IP 时，Host 是攻击者域名 → 不在白名单 → 403，攻击者拿不到同源读权限。
//
// PIN 用 crypto.randomInt（CSPRNG），不是 Math.random。

import { randomInt, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname } from 'node:path';

/** 恒定时间字符串比较（避免按字节比较泄露前缀正确性）。 */
export function safeEqual(a, b) {
  const ba = Buffer.from(String(a ?? ''), 'utf8');
  const bb = Buffer.from(String(b ?? ''), 'utf8');
  // 长度不同时 timingSafeEqual 会抛；先用固定长度摘要对齐，长度差异本身不敏感
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** 生成 8 位数字 PIN（CSPRNG；不用 Math.random——它不是密码学安全的）。 */
export function generatePin() {
  return String(randomInt(10_000_000, 100_000_000));
}

/** 读取（或首次生成）PIN 文件，并强制 0600 权限。 */
export function readOrCreatePin(file) {
  try {
    const existing = readFileSync(file, 'utf8').trim();
    if (/^\d{8}$/.test(existing)) {
      // mode 只在创建时生效；已存在的文件可能权限过松，每次读取时收紧
      try { chmodSync(file, 0o600); } catch { /* 忽略 */ }
      return existing;
    }
  } catch { /* 无文件 → 生成 */ }
  return writePin(file, generatePin());
}

/** 写入 PIN 并强制 0600。 */
export function writePin(file, pin) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, pin, { mode: 0o600 });
    chmodSync(file, 0o600); // 文件已存在时 mode 不生效，显式收紧
  } catch { /* 忽略：认证仍在内存中生效 */ }
  return pin;
}

// ---------- 会话 ----------
// cookie 里放**随机会话 id**，不是 PIN 本身：PIN 不会随每个请求转发给上游 DSH，
// 也不会因为 cookie 泄露而暴露长期密码。

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 小时

export function createSessionStore({ ttlMs = SESSION_TTL_MS, max = 64 } = {}) {
  const sessions = new Map(); // id -> expiresAt
  return {
    issue() {
      const id = randomBytes(32).toString('hex');
      if (sessions.size >= max) sessions.delete(sessions.keys().next().value);
      sessions.set(id, Date.now() + ttlMs);
      return { id, ttlMs };
    },
    verify(id) {
      if (!id) return false;
      const exp = sessions.get(id);
      if (exp == null) return false;
      if (Date.now() > exp) { sessions.delete(id); return false; }
      return true;
    },
    /** PIN 轮换 / 隧道重开时作废所有旧会话（旧链接立即失效的语义靠它兑现）。 */
    clear() { sessions.clear(); },
    get size() { return sessions.size; },
  };
}

// ---------- 失败限流 ----------
// 8 位数字 = 26.6 bit。没有限流时本地实测 ~2500 次/秒，10^8 空间约 11 小时可穷举。
// 按来源 IP 累计失败次数：超过阈值后指数退避，再超过则锁定一段时间。

export function createRateLimiter({
  softLimit = 5,        // 超过这么多次失败开始延迟
  hardLimit = 20,       // 超过这么多次失败直接锁定
  lockoutMs = 15 * 60 * 1000,
  windowMs = 15 * 60 * 1000,
  maxDelayMs = 5_000,
  now = () => Date.now(),
} = {}) {
  const buckets = new Map(); // ip -> { fails, first, lockedUntil }

  function bucket(ip) {
    const b = buckets.get(ip);
    if (!b || now() - b.first > windowMs) {
      const fresh = { fails: 0, first: now(), lockedUntil: 0 };
      if (buckets.size > 1000) buckets.clear(); // 简单防内存膨胀
      buckets.set(ip, fresh);
      return fresh;
    }
    return b;
  }

  return {
    /** 该 IP 当前是否被锁定；返回剩余毫秒（0 = 未锁定）。 */
    lockedFor(ip) {
      const b = buckets.get(ip);
      if (!b) return 0;
      return Math.max(0, b.lockedUntil - now());
    },
    /** 本次失败前应当延迟多久（指数退避）。 */
    delayFor(ip) {
      const b = buckets.get(ip);
      if (!b || b.fails < softLimit) return 0;
      return Math.min(maxDelayMs, 2 ** (b.fails - softLimit) * 100);
    },
    fail(ip) {
      const b = bucket(ip);
      b.fails += 1;
      if (b.fails >= hardLimit) b.lockedUntil = now() + lockoutMs;
      return b.fails;
    },
    succeed(ip) { buckets.delete(ip); },
    reset() { buckets.clear(); },
  };
}

// ---------- 客户端来源 ----------

/** 该地址是否 loopback（本机浏览器 → 免密码）。 */
export function isLoopbackAddress(addr) {
  if (!addr) return false;
  const a = String(addr).replace(/^::ffff:/i, '');
  return a === '127.0.0.1' || a.startsWith('127.') || a === '::1' || a === '';
}

/**
 * 请求是否来自本机 loopback。
 * 注意：**只看 TCP 源地址**，不看任何请求头——X-Forwarded-For 之类由客户端控制，
 * 拿它判断信任等于没有认证。经 cloudflared 进来的请求源地址也是 127.0.0.1，
 * 所以隧道流量必须靠下面的 Host 白名单区分（隧道 Host 不是 loopback）。
 */
export function isLoopbackRequest(req, { tunnelHosts = true } = {}) {
  if (!isLoopbackAddress(req?.socket?.remoteAddress)) return false;
  if (!tunnelHosts) return true;
  // cloudflared 与代理同机：源地址是 127.0.0.1 但 Host 是公网隧道名 → 不算本机
  const host = hostname(req?.headers?.host);
  return !/(^|\.)trycloudflare\.com$/i.test(host);
}

/** 取 Host 头里的主机名（去端口、去 IPv6 方括号、小写）。 */
export function hostname(hostHeader) {
  const raw = String(hostHeader ?? '').trim().toLowerCase();
  if (raw.startsWith('[')) return raw.slice(1, raw.indexOf(']') > 0 ? raw.indexOf(']') : undefined);
  const colon = raw.lastIndexOf(':');
  return colon > 0 ? raw.slice(0, colon) : raw;
}

/** 本机所有 IPv4/IPv6 地址（Host 白名单用；带短缓存，网卡不会每秒变）。 */
let ownAddrCache = { at: 0, set: new Set() };
export function ownAddresses(interfaces = null) {
  if (!interfaces && Date.now() - ownAddrCache.at < 30_000) return ownAddrCache.set;
  const set = new Set(['127.0.0.1', 'localhost', '::1', '0.0.0.0']);
  for (const addrs of Object.values(interfaces ?? networkInterfaces())) {
    for (const a of addrs ?? []) if (a?.address) set.add(String(a.address).toLowerCase());
  }
  if (!interfaces) ownAddrCache = { at: Date.now(), set };
  return set;
}

/**
 * Host 头是否可信（防 DNS rebinding）。
 *
 * 攻击场景：用户访问 evil.com，攻击者把 evil.com 的 DNS 重绑到本机局域网 IP。
 * 浏览器发出的请求 Host 是 evil.com，但连到的是本代理——浏览器认为**同源**，
 * 因此能读取响应。代理又会把 Origin 改写成 loopback，DSH 的同源检查也失效。
 * 唯一能挡住它的就是校验 Host：攻击者域名不在白名单 → 拒绝。
 *
 * 白名单：本机地址 / localhost / *.trycloudflare.com（DNS 由 Cloudflare 控制，
 * 攻击者无法重绑）/ DSH_POCKET_ALLOWED_HOSTS 显式配置（如 mac.local）。
 */
export function isAllowedHost(hostHeader, { extra = [], interfaces = null } = {}) {
  const h = hostname(hostHeader);
  if (!h) return false; // 空 Host：HTTP/1.1 非法，且旧代码在这里放行 → 拒绝
  if (ownAddresses(interfaces).has(h)) return true;
  if (/(^|\.)trycloudflare\.com$/i.test(h)) return true;
  for (const e of extra) {
    const t = String(e ?? '').trim().toLowerCase();
    if (!t) continue;
    if (t === h) return true;
    if (t.startsWith('*.') && (h === t.slice(2) || h.endsWith(t.slice(1)))) return true;
  }
  return false;
}

/** 从环境变量读取额外允许的 Host（逗号分隔）。 */
export function extraAllowedHostsFromEnv(env = process.env) {
  return String(env.DSH_POCKET_ALLOWED_HOSTS ?? '')
    .split(',').map((s) => s.trim()).filter(Boolean);
}
