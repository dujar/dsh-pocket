// cloudflared 快速隧道：把本机代理暴露成公网 https URL
//
// 手机在任何网络都能访问；URL 由 cloudflared 随机分配（每次重启会变）。
// 公网访问由代理的 8 位 PIN 保护（见 lib/auth.mjs）。
//
// ⚠️ 下载完整性（安全要点）：本模块会把下载到的文件 chmod +x 后 spawn 执行，
// 所以**必须**校验它。国内加速源（ghproxy 等）是第三方转发，任何一家被攻破或
// 作恶都能塞给你一个任意可执行文件。策略：
//   1. 先从**权威来源**取该资产的 SHA-256——GitHub Releases API 为每个 asset
//      提供 `digest` 字段；Homebrew bottle 则用 formulae.brew.sh 的 formula API。
//      两者都是 TLS 直连的知名域名，不经过任何加速代理。
//   2. 再从**任意镜像**下载字节（速度归速度），下载完按第 1 步的摘要校验。
//      镜像因此降级为「不受信任的 CDN」——它给什么无所谓，改一个字节就会被拒。
//   3. 权威来源不可达（正是加速源存在的理由）时，回退到本文件内置的、
//      钉在某个版本上的摘要表。
//   4. 连内置表都没有对应条目时，**只允许官方 github.com**（TLS 直连真源），
//      第三方加速源一律跳过；确需放行请显式设 DSH_POCKET_ALLOW_UNVERIFIED_MIRRORS=1。

import { spawn, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, access, chmod, rm, stat, rename, cp, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createReadStream, createWriteStream, readFileSync } from 'node:fs';

import { logT } from './locale.mjs';

// 快速隧道 URL：https://<随机子域>.trycloudflare.com
// (?!api\.) 负向前瞻排除保留子域 api（issue #32）：某些 cloudflared 版本/网络环境下
// 进程输出会先出现 https://api.trycloudflare.com（Cloudflare API 注册地址），原正则
// [a-z0-9-]+ 会把它误当隧道 URL → 设置页/二维码给出 api 地址 → 扫码打开返回
// {"code":10005,"message":"Method Not Allowed"}。api.trycloudflare.com 访问 GET 实测
// 正是该错误体，与 issue 完全一致。
export const QUICK_TUNNEL_URL_RE = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i;

/**
 * 本平台要下载的发布资产名。
 * 注意：cloudflared 的 Linux 资产是**裸二进制**（`cloudflared-linux-amd64`），
 * 没有 .tgz——旧代码对 Linux 也拼 `.tgz`，那个 URL 恒 404，Linux 下载从来没成功过。
 */
function platformBinary() {
  const archMap = { x64: 'amd64', arm64: 'arm64', ia32: '386', arm: 'arm' };
  const a = archMap[process.arch] ?? process.arch;
  const os = process.platform === 'darwin' ? 'darwin' : process.platform === 'win32' ? 'windows' : 'linux';
  const ext = os === 'windows' ? '.exe' : '';
  // darwin: tgz（需解压）；windows: exe；linux: 裸二进制（无需解压）
  const asset = os === 'windows'
    ? `cloudflared-windows-${a}.exe`
    : os === 'darwin'
      ? `cloudflared-darwin-${a}.tgz`
      : `cloudflared-linux-${a}`;
  return { os, a, ext, asset, isArchive: os === 'darwin' };
}

/** 权威摘要来源（TLS 直连，绝不经过任何加速代理）。 */
const GITHUB_RELEASE_API = 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest';
const BREW_FORMULA_API = 'https://formulae.brew.sh/api/formula/cloudflared.json';

/**
 * 内置摘要表（权威来源不可达时的兜底）。钉在 cloudflared 2026.8.2。
 * 更新方式见 docs/：取 GitHub Releases API 的 assets[].digest 字段。
 */
const PINNED_VERSION = '2026.8.2';
const PINNED_DIGESTS = Object.freeze({
  'cloudflared-darwin-amd64.tgz': 'f1727723c586500e2092368ae21871b3df7ddfd2cb097f22d81bee4a9c458bb4',
  'cloudflared-darwin-arm64.tgz': '9042c2c5d8b2de78e60f313d5fb31b6c5c1cebde787a3caf1f2c9588084ac442',
  'cloudflared-linux-386': '39845d980a4b74b9c84530a28d8fea1fe6c476de26460275602162b349f1cbef',
  'cloudflared-linux-amd64': 'fcfb02b575a52ca1af2e3267af4e1517bcdeb30ac48c834c69abaed3c0576ad2',
  'cloudflared-linux-arm': '19809425f60a6261241dfa66a42b4115bab07c295396a3c4d5d7c247fc4e1412',
  'cloudflared-linux-arm64': '7747d94570fb390cf47dcb4f9555c193c6355cda9793f0d878d9049e5d6a7790',
  'cloudflared-windows-386.exe': '6acb072357618fa16c53c43e05438ed728aacd47119f1c6c3aa1a668c3299b43',
  'cloudflared-windows-amd64.exe': 'c29eee2b121f5436a642eed69fd9767da7e7b8c510fa50aaa130337f931357b5',
});

/**
 * cloudflared 下载源。
 *
 * `trusted: true` = TLS 直连真正的发布源（github.com），内容由 GitHub 自己背书。
 * `trusted: false` = 第三方转发（国内加速），**只有在拿到权威 SHA-256 时才会启用**；
 * 拿不到摘要就跳过，除非用户显式设 DSH_POCKET_ALLOW_UNVERIFIED_MIRRORS=1。
 *
 * 注意资产 URL 用 PINNED_VERSION 而不是 `latest`：摘要必须和字节对应得上，
 * 而 `latest` 会在新版本发布的瞬间变成另一个文件，让内置摘要表必然失配。
 * 权威摘要可用时（fetchOfficialDigest 成功）会改用它返回的实际版本。
 */
function mirrorsFor(asset, version) {
  const path = `cloudflare/cloudflared/releases/download/${version}/${asset}`;
  return [
    { url: `https://github.com/${path}`, trusted: true },
    { url: `https://ghproxy.net/https://github.com/${path}`, trusted: false },
    { url: `https://gh.ddlc.top/https://github.com/${path}`, trusted: false },
    { url: `https://gh-proxy.com/https://github.com/${path}`, trusted: false },
  ];
}

const TUNA_BOTTLES = 'https://mirrors.tuna.tsinghua.edu.cn/homebrew-bottles/';

/** 是否允许使用**无法校验**的第三方镜像（默认否；这等于信任任意第三方给你可执行文件）。 */
function allowUnverifiedMirrors(env = process.env) {
  return String(env.DSH_POCKET_ALLOW_UNVERIFIED_MIRRORS ?? '') === '1';
}

/** 计算文件的 SHA-256（十六进制小写）。 */
export async function sha256File(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/**
 * 从 GitHub Releases API 取该资产的权威 SHA-256。
 * 返回 { version, digest } 或 null（网络不通 / 无该资产）。
 */
export async function fetchOfficialDigest(asset, { signal, fetchImpl = fetch } = {}) {
  try {
    const res = await fetchImpl(GITHUB_RELEASE_API, {
      signal: signal ?? AbortSignal.timeout(15_000),
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'dsh-pocket' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const hit = (data?.assets ?? []).find((x) => x?.name === asset);
    const digest = String(hit?.digest ?? '');
    if (!digest.startsWith('sha256:')) return null;
    return { version: String(data.tag_name ?? PINNED_VERSION), digest: digest.slice('sha256:'.length) };
  } catch {
    return null;
  }
}

/** Homebrew formula API：bottle 各平台 tag 的权威 SHA-256。 */
export async function fetchBrewBottleDigests({ signal, fetchImpl = fetch } = {}) {
  try {
    const res = await fetchImpl(BREW_FORMULA_API, { signal: signal ?? AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const data = await res.json();
    const files = data?.bottle?.stable?.files ?? {};
    const out = {};
    for (const [tag, meta] of Object.entries(files)) {
      if (meta?.sha256) out[tag] = String(meta.sha256);
    }
    return { version: String(data?.versions?.stable ?? ''), tags: out };
  } catch {
    return null;
  }
}

/** 多线程分块下载的并发段数（Windows 官方源单线程 ~200KB/s，8 并发 ≈ 1.6MB/s）。 */
const PARALLEL_SEGMENTS = 8;
/** 小于该字节数的文件不值得分块（直接用单线程）。 */
const MIN_PARALLEL_SIZE = 8 * 1024 * 1024;
/** 探针大小：单线程先下这么多测速。 */
const PROBE_SIZE = 2 * 1024 * 1024;
/** 探针测速阈值（bytes/ms）：低于它认为慢网络，切多线程。300KB/s = 0.3。 */
const SLOW_SPEED_THRESHOLD = 0.3;

function hostOf(url) {
  try { return new URL(url).host; } catch { return url; }
}

/** 合并多个分段文件为一个目标文件（顺序拼接后统一结束）。 */
async function mergeParts(partFiles, dest) {
  const { createReadStream } = await import('node:fs');
  const out = createWriteStream(dest);
  try {
    for (const f of partFiles) {
      await new Promise((resolve, reject) => {
        const rs = createReadStream(f);
        rs.on('error', reject);
        rs.pipe(out, { end: false });
        rs.on('end', resolve);
      });
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
}

/**
 * 下载文件到 dest（自适应）：
 * 1. 服务器不支持 Range 或文件小 → 单线程；
 * 2. 单线程下载探针（PROBE_SIZE）测速——速度够快 → 继续单线程（多线程在部分网络/
 *    服务器上反而更慢，如 GitHub CDN 并发限速）；
 * 3. 探针速度低于阈值（典型慢网络，如 Windows 用户官方源 ~200KB/s）→ 丢弃探针，
 *    改 8 段并发分块（可把 200KB/s 拉到 1.6MB/s）。
 * 返回实际下载字节数。
 */
export async function downloadFile(url, dest, { signal, segments = PARALLEL_SEGMENTS } = {}) {
  // HEAD 探测：Content-Length + Accept-Ranges
  let head = null;
  try { head = await fetch(url, { method: 'HEAD', signal }); } catch { head = null; }
  const len = head ? Number(head.headers.get('content-length') || 0) : 0;
  const acceptsRanges = head ? String(head.headers.get('accept-ranges') || '').toLowerCase() === 'bytes' : false;

  if (!head || !acceptsRanges || len < MIN_PARALLEL_SIZE) {
    // 单线程
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
    return len || 0;
  }

  // 探针测速：单线程下载前 PROBE_SIZE，计时
  const probeBytes = Math.min(PROBE_SIZE, len);
  const probeStart = Date.now();
  try {
    const probeRes = await fetch(url, { signal, headers: { Range: `bytes=0-${probeBytes - 1}` } });
    if (!probeRes.ok) throw new Error(`HTTP ${probeRes.status} (probe)`);
    const probeBody = await probeRes.arrayBuffer();
    const probeMs = Date.now() - probeStart;
    const probeSpeed = probeMs > 0 ? probeBytes / probeMs : Infinity; // bytes/ms
    if (probeMs < 500 || probeSpeed >= SLOW_SPEED_THRESHOLD) {
      // 够快 → 单线程下完剩余部分（探针字节已拿到，写入 dest）
      const { createWriteStream, createReadStream } = await import('node:fs');
      const w = createWriteStream(dest);
      await new Promise((resolve, reject) => {
        w.on('error', reject);
        w.write(Buffer.from(probeBody));
        w.end(resolve);
      });
      const restRes = await fetch(url, { signal, headers: { Range: `bytes=${probeBytes}-${len - 1}` } });
      if (!restRes.ok) throw new Error(`HTTP ${restRes.status} (rest)`);
      await pipeline(Readable.fromWeb(restRes.body), createWriteStream(dest, { flags: 'a' }));
      return len;
    }
    // 慢 → 丢弃探针，转分块并发（从 0 开始全量分块）
    await rm(dest, { force: true }).catch(() => {});
  } catch (err) {
    await rm(dest, { force: true }).catch(() => {});
    if (!/HTTP|fetch/i.test(String(err?.message ?? ''))) throw err; // 探针网络异常 → 抛给上层换源
    // 探针 HTTP 错误（部分服务器 HEAD 与 GET 行为不一致）→ 直接分块
  }

  // 分块并发
  const parts = [];
  const chunk = Math.ceil(len / segments);
  for (let i = 0; i < segments; i++) {
    const start = i * chunk;
    const end = i === segments - 1 ? len - 1 : Math.min(start + chunk - 1, len - 1);
    if (start > end) break;
    parts.push({ start, end, file: `${dest}.part${i}` });
  }
  try {
    await Promise.all(parts.map(async (p) => {
      const res = await fetch(url, { signal, headers: { Range: `bytes=${p.start}-${p.end}` } });
      if (!res.ok) throw new Error(`HTTP ${res.status} (range ${p.start}-${p.end})`);
      await pipeline(Readable.fromWeb(res.body), createWriteStream(p.file));
    }));
    await mergeParts(parts.map((p) => p.file), dest);
  } finally {
    await Promise.all(parts.map((p) => rm(p.file, { force: true }).catch(() => {})));
  }
  return len;
}

/**
 * 清华 TUNA 镜像的 cloudflared Homebrew bottle（国内 CDN，实测 ~3MB/s）。
 * 只覆盖 macOS/Linux（Windows 无 Homebrew bottle）。
 *
 * 与旧实现的区别：不再「抓目录列表拿到什么就下什么」。先问 Homebrew 的 formula API
 * 要**权威版本号与各平台 bottle 的 SHA-256**，再据此拼出清华的 URL——清华因此
 * 只是个字节搬运工，内容对不上摘要就会被拒。formula API 不通则返回 null
 * （不降级成「无校验下载」）。
 *
 * @returns {Promise<{url:string, digest:string, host:string}|null>}
 */
export async function tsinghuaBottleUrl({ os, a }, { fetchImpl = fetch, signal } = {}) {
  // ⚠️ Linux 的 Homebrew bottle **不能这么用**：bottle 里的 ELF 解释器是占位符
  //    `@@HOMEBREW_PREFIX@@/lib/ld.so`，由 `brew` 在安装时重写成真实路径（relocation）。
  //    我们只是把 tarball 解开、没有那一步，于是拿到一个解释器不存在的可执行文件——
  //    execve 对「解释器缺失」正是报 ENOENT，于是 spawn 抛
  //    「spawn …/bin/cloudflared ENOENT」，而文件明明躺在那里（issue：用户实测）。
  //    这在任何 Linux 上都必然失败（装没装 linuxbrew 都一样），所以 Linux 直接不走 bottle：
  //    GitHub 的 cloudflared-linux-<arch> 本来就是静态链接的裸二进制，没有这个问题。
  //    macOS 的 bottle 不受影响：Go 二进制只依赖系统绝对路径的 /usr/lib/dyld。
  if (os !== 'darwin') return null;
  const brew = await fetchBrewBottleDigests({ fetchImpl, signal });
  if (!brew?.version || !brew.tags) return null;

  // 选一个与本机匹配的 bottle tag。macOS 代号未知，按新→旧试；
  // Homebrew 的部署目标向后兼容，较新的 bottle 在稍旧的系统上也能跑。
  const candidates = a === 'arm64'
    ? ['arm64_tahoe', 'arm64_sequoia', 'arm64_sonoma', 'arm64_ventura', 'arm64_monterey']
    : ['tahoe', 'sequoia', 'sonoma', 'ventura', 'monterey'];

  for (const tag of candidates) {
    const digest = brew.tags[tag];
    if (!digest) continue;
    return {
      url: `${TUNA_BOTTLES}cloudflared-${brew.version}.${tag}.bottle.tar.gz`,
      digest,
      host: 'mirrors.tuna.tsinghua.edu.cn',
    };
  }
  return null;
}

/**
 * tar 归档条目安全检查：拒绝绝对路径与 `..`，防解压时写到 extractDir 之外
 * （path traversal / zip-slip）。不同平台的 tar 行为不一致，不能指望它自己拦。
 */
export function isSafeArchiveEntry(entry) {
  const name = String(entry ?? '').trim();
  if (!name) return false;
  if (name.startsWith('/') || /^[a-z]:[\\/]/i.test(name)) return false; // 绝对路径
  if (name.includes('\0')) return false;
  return !name.split(/[\\/]+/).includes('..');
}

/** 列出 tgz 的条目名（用于解压前的安全检查）。 */
function listArchiveEntries(file) {
  return new Promise((resolve, reject) => {
    const child = spawn('tar', ['-tzf', file], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (c) => { out += String(c); });
    child.once('error', reject);
    child.once('exit', (code) => code === 0
      ? resolve(out.split('\n').map((l) => l.trim()).filter(Boolean))
      : reject(new Error(`无法读取归档内容（tar -tzf code=${code}）`)));
  });
}

async function downloadCloudflared(binPath, signal) {
  const { os, a, ext, asset, isArchive } = platformBinary();
  const dir = dirname(binPath);
  const tmpFile = join(dir, `cloudflared.download`);
  const isWindows = os === 'windows';
  const fetchSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(120_000)])
    : AbortSignal.timeout(120_000);

  // 1) 先拿权威摘要（TLS 直连 api.github.com；不通则用内置钉死的表）
  const official = await fetchOfficialDigest(asset, { signal: fetchSignal });
  const version = official?.version ?? PINNED_VERSION;
  const expected = official?.digest ?? PINNED_DIGESTS[asset] ?? null;
  if (official) {
    console.log(logT()('logDigestOfficial', { version }));
  } else if (expected) {
    console.log(logT()('logDigestPinned', { version: PINNED_VERSION }));
  } else {
    console.warn(logT()('logDigestNone'));
  }

  // 2) 组装源列表。拿不到摘要时，第三方加速源一律不用（它们能塞任意可执行文件）
  const unverifiedOk = allowUnverifiedMirrors();
  const sources = [];
  if (!isWindows) {
    const bottle = await tsinghuaBottleUrl({ os, a }, { signal: fetchSignal }).catch(() => null);
    // bottle 自带来自 formulae.brew.sh 的权威摘要，可以放心走清华
    if (bottle) sources.push({ url: bottle.url, host: bottle.host, digest: bottle.digest, archive: true });
  }
  for (const m of mirrorsFor(asset, version)) {
    if (!m.trusted && !expected && !unverifiedOk) continue; // 无法校验的第三方源 → 跳过
    sources.push({ url: m.url, host: hostOf(m.url), digest: expected, archive: isArchive });
  }
  if (!sources.length) throw new Error('没有可用且可校验的 cloudflared 下载源');

  // 每个源都要自己走完「下载 → 摘要 → 落地 → 真跑一次」，全过才被接受；
  // 任何一步不过就换下一个源——只校验字节是不够的，字节对了照样可能跑不起来
  // （Homebrew Linux bottle 就是这样：摘要完全正确，解释器却是占位符）。
  let lastErr = null;
  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    console.log(logT()('logDownloading', { index: i + 1, total: sources.length, host: src.host }));
    try {
      await downloadFile(src.url, tmpFile, { signal: fetchSignal });
      const st = await stat(tmpFile);
      if (st.size < 1024 * 1024) throw new Error(`文件异常小（${st.size} 字节），疑似镜像错误页`);
      if (src.digest) {
        const actual = await sha256File(tmpFile);
        if (actual !== src.digest) {
          throw new Error(`SHA-256 不匹配（期望 ${src.digest.slice(0, 16)}… 实得 ${actual.slice(0, 16)}…）——该源内容不可信，已丢弃`);
        }
        console.log(logT()('logDigestOk'));
      } else {
        console.warn(logT()('logDigestSkipped'));
      }
      const bin = await materializeCloudflared(tmpFile, src, dir, ext, isWindows);
      console.log(logT()('logExecOk'));
      return bin;
    } catch (err) {
      lastErr = err;
      await rm(tmpFile, { force: true }).catch(() => {});
      console.warn(logT()('logSourceFailed', { index: i + 1, error: err?.message ?? err }));
    }
  }
  throw new Error(
    `cloudflared 下载失败：所有源都不通、校验不过或产物跑不起来（最后错误：${lastErr?.message ?? lastErr}）。`
    + (isWindows
      ? `Windows 可手动安装后重试：winget install cloudflared；或下载 ${asset} 放到 ${dir} 目录 | download failed — try: winget install cloudflared, or put the exe into ${dir}`
      : `可手动安装后重试：npm i -g cloudflared（装好命令行 cloudflared 即可，无需下载）；或开启代理/换网络后重试 | all mirrors failed — install cloudflared manually: npm i -g cloudflared, then retry`),
  );
}

/** PATH 里是否已有**能跑**的 cloudflared（直接 `--version`，而不是 which 找得到就算）。 */
function cloudflaredOnPath() {
  try {
    execSync('cloudflared --version', { stdio: 'ignore', timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * 这个二进制**真的能跑吗**——真跑一次 `--version`，而不是只看文件在不在。
 *
 * 为什么必须实测：文件存在、权限 755、大小也对，仍然可能一执行就 ENOENT——
 * Linux 的 execve 把「ELF 解释器缺失」也报成 ENOENT，而 Homebrew bottle 里的解释器
 * 是没被 brew 重写过的占位符 `@@HOMEBREW_PREFIX@@/lib/ld.so`（见 tsinghuaBottleUrl）。
 * 只有真执行一次，才分得清「能用」和「看起来能用」。
 */
export function canExecute(bin, { timeoutMs = 10_000 } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok) => { if (!done) { done = true; resolve(ok); } };
    try {
      const child = spawn(bin, ['--version'], { stdio: 'ignore', timeout: timeoutMs });
      child.once('error', () => finish(false)); // ENOENT / EACCES / ENOEXEC
      child.once('exit', (code) => finish(code === 0));
    } catch {
      finish(false);
    }
  });
}

/**
 * 把下载到的临时文件变成可执行的 cloudflared（裸二进制直接搬；tgz 先审查再解压），
 * 并**实测能否执行**——验不过就当这个源失败，换下一个（见 downloadCloudflared 的循环）。
 */
async function materializeCloudflared(tmpFile, { archive }, dir, ext, isWindows) {
  const extracted = join(dir, `cloudflared${ext}`);
  if (!archive) {
    // Windows exe 与 Linux 裸二进制：下载即成品，无需解压
    await rename(tmpFile, extracted).catch(async () => {
      await cp(tmpFile, extracted);
    });
  } else {
    // 解压到独立临时子目录（bottle 解压产物会占用 cacheDir/cloudflared 这个名字，
    // 直接解压到 dir 会让目标路径变成目录，rename 失败）
    const extractDir = join(dir, `.extract-${process.pid}-${Date.now()}`);
    await mkdir(extractDir, { recursive: true });
    try {
      // 解压前先审查条目：拒绝绝对路径 / `..`，否则恶意归档能写到 extractDir 之外
      const entries = await listArchiveEntries(tmpFile);
      const bad = entries.find((e) => !isSafeArchiveEntry(e));
      if (bad) throw new Error(`归档含不安全路径，已拒绝解压：${bad}`);
      await new Promise((resolve, reject) => {
        const child = spawn('tar', ['-xzf', tmpFile, '-C', extractDir, '--no-same-owner', '--no-same-permissions'], { stdio: 'ignore' });
        child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`cloudflared 解压失败（code=${code}）`)));
        child.once('error', reject);
      });
      // 找真实的二进制**文件**（排除目录）：
      // - GitHub tgz：extractDir/cloudflared
      // - Homebrew bottle（清华）：extractDir/cloudflared/<版本>/bin/cloudflared
      const { readdir } = await import('node:fs/promises');
      let found = null;
      const direct = join(extractDir, `cloudflared${ext}`);
      try { if ((await stat(direct)).isFile()) found = direct; } catch { /* 不存在 */ }
      if (!found) {
        const verDir = join(extractDir, 'cloudflared');
        try {
          const vers = await readdir(verDir);
          for (const v of vers) {
            const bin = join(verDir, v, 'bin', `cloudflared${ext}`);
            try { if ((await stat(bin)).isFile()) { found = bin; break; } } catch { /* 继续 */ }
          }
        } catch { /* 无此目录 */ }
      }
      if (!found) throw new Error('cloudflared 解压成功但未找到二进制 | binary not found after extract');
      if (found !== extracted) {
        await rename(found, extracted).catch(async () => { await cp(found, extracted); });
      }
    } finally {
      await rm(extractDir, { recursive: true, force: true }).catch(() => {});
    }
  }
  if (!isWindows) await chmod(extracted, 0o755);
  // 最后一关：真跑一次。跑不起来的产物绝不留在缓存里骗下一次启动
  if (!(await canExecute(extracted))) {
    await rm(extracted, { force: true }).catch(() => {});
    throw new Error('下载到的 cloudflared 无法执行（解释器缺失/架构不符），已丢弃 | downloaded binary is not runnable');
  }
  // 解压/搬移完成就删掉临时下载文件，避免长期占用缓存目录
  await rm(tmpFile, { force: true }).catch(() => {});
  return extracted;
}

/** in-flight 下载（单飞）：并发调用复用同一次，防止交错写入损坏 tgz。 */
let downloading = null;

/**
 * 拿一个可用的 cloudflared 路径。
 * 优先：PATH 已有 → 直接用；否则用持久缓存（$DSH_HOME/dsh-pocket/cloudflared），
 * 只有缓存缺失才下载——避免每次开启公网都重新下 20MB。
 */

export async function resolveCloudflared({ home, onPhase = () => {}, signal, download = downloadCloudflared } = {}) {
  if (cloudflaredOnPath()) return 'cloudflared';
  const dshHome = home ?? process.env.DSH_HOME ?? join(homedir(), '.dsh');
  const cacheDir = join(dshHome, 'dsh-pocket', 'bin');
  const { os, a, ext } = platformBinary();
  // 缓存命中，兼容两种文件名（issue #15）：
  // 1) 本插件下载时写入的 bin 名：cloudflared.exe
  // 2) 手动放置的**发布资产名**：cloudflared-windows-amd64.exe（与下载失败的错误提示一致）
  const candidates = [
    join(cacheDir, `cloudflared${ext}`),
    join(cacheDir, `cloudflared-${os}-${a}${ext}`),
  ];
  for (const bin of candidates) {
    try {
      await access(bin);
    } catch { continue; } // 没这个文件 → 看下一个候选
    // 「文件在」不等于「能跑」：老版本可能在这里留下过一个解释器缺失的 Homebrew bottle
    // 产物（见 tsinghuaBottleUrl）。坏缓存要**自己清掉重下**，不能要求用户手动 rm ——
    // 否则每次开启公网都会拿同一个坏文件去 spawn，永远 ENOENT。
    if (await canExecute(bin)) return bin; // 缓存命中，秒开
    console.warn(logT()('logBadCache', { bin }));
    await rm(bin, { force: true }).catch(() => {});
  }
  onPhase('downloading');
  await mkdir(cacheDir, { recursive: true });
  if (!downloading) {
    downloading = download(join(cacheDir, `cloudflared${ext}`), signal).finally(() => { downloading = null; });
  }
  return downloading;
}

/**
 * 判断一个进程是否还活着（kill(pid, 0) 探测，不发任何信号）。
 * 不依赖任何网络（旧实现探测 ifconfig.me，网络不通时永远视为 false，
 * 而且是对第三方服务的隐式遥测）。
 */
export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM'; // 没权限探测 = 进程存在
  }
}

/**
 * 该 PID 是否**确实**是一个 cloudflared 进程。
 *
 * 为什么不能只看 isProcessAlive：PID 会被系统回收再分配，宿主重启后同一个号码
 * 很可能属于别人的进程。孤儿清理要发真信号，认错人就是杀掉用户的无关进程——
 * 因此必须核对命令行，核对不了就当作「不是」（宁可留下孤儿，也不误杀）。
 */
export function isCloudflaredProcess(pid) {
  if (!isProcessAlive(pid)) return false;
  try {
    if (process.platform === 'linux') {
      return readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('cloudflared');
    }
    if (process.platform === 'darwin') {
      const out = execSync(`ps -p ${pid} -o command=`, { encoding: 'utf8', timeout: 5_000, stdio: ['ignore', 'pipe', 'ignore'] });
      return out.includes('cloudflared');
    }
    if (process.platform === 'win32') {
      const out = execSync(`tasklist /FI "PID eq ${pid}" /NH /FO CSV`, { encoding: 'utf8', timeout: 5_000, stdio: ['ignore', 'pipe', 'ignore'] });
      return /cloudflared/i.test(out);
    }
  } catch { /* 查不到 → 按「不是」处理 */ }
  return false;
}

/**
 * 启动 cloudflared 快速隧道，返回公网 URL。
 * @param {object} opts
 * @param {number} opts.port  本机代理端口
 * @param {string} [opts.home] $DSH_HOME（cloudflared 持久缓存）
 * @param {AbortSignal} [opts.signal]
 * @param {(phase:string)=>void} [opts.onPhase] 进度回调：downloading→starting→registering→ready
 * @returns {Promise<{url:string, kill:()=>void, pid:number}>}
 */
export async function startQuickTunnel({ port, home, signal, onPhase = () => {} }) {
  const bin = await resolveCloudflared({ home, onPhase, signal });
  onPhase('starting');
  // 强制 HTTP/2（TCP 443）而不是默认的 QUIC（UDP 7844）：
  // 国内网络/部分企业网常屏蔽 UDP 7844，导致 tunnel 报 error 1033（Tunnel error）；
  // HTTP/2 走 443 更稳。若平台未来恢复 QUIC 可达，可去掉 --protocol http2。
  const child = spawn(bin, ['tunnel', '--url', `http://127.0.0.1:${port}`, '--protocol', 'http2', '--no-autoupdate'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // 记录 PID 供「重启后上次的 cloudflared 是不是还在」的探测（见 isCloudflaredProcess）
  if (child.pid && home) {
    const pidFile = join(home, 'dsh-pocket', 'tunnel.pid');
    mkdir(dirname(pidFile), { recursive: true })
      .then(() => writeFile(pidFile, String(child.pid), 'utf8'))
      .catch(() => { /* 忽略：PID 文件只是孤儿清理的线索，写不成也不影响隧道 */ });
  }
  // H1：spawn 失败（缓存二进制损坏等）必须接住，否则 uncaughtException 崩宿主
  child.on('error', (err) => {
    cleanup?.();
    onPhase?.('error');
    rejectErr?.(new Error(`cloudflared 启动失败：${err?.message ?? err}（可删除 $DSH_HOME/dsh-pocket/bin 缓存后重试）`));
  });
  onPhase('registering');

  let cleanup = null;
  let rejectErr = null;
  const url = await new Promise((resolve, reject) => {
    let buf = '';
    const onData = (chunk) => {
      buf += String(chunk);
      const m = buf.match(QUICK_TUNNEL_URL_RE);
      if (m) {
        cleanup();
        onPhase('ready');
        resolve(m[0]);
      }
    };
    const onExit = (code) => {
      cleanup();
      reject(new Error(`cloudflared 退出（code=${code}）`));
    };
    cleanup = () => {
      child.stdout.off('data', onData);
      child.stderr.off('data', onData);
      child.off('exit', onExit);
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      // M4：摘掉监听后管道不再消费 → 64KB 缓冲填满会阻塞 cloudflared → 继续吞掉输出
      child.stdout.resume();
      child.stderr.resume();
    };
    const onAbort = () => {
      cleanup();
      child.kill();
      reject(new Error('已取消 | cancelled'));
    };
    const timer = setTimeout(() => {
      cleanup();
      child.kill();
      reject(new Error(
        'cloudflared 启动超时（30s）——请检查是否开着代理/VPN（Clash 等 TUN 模式会掐断隧道连接），退出代理后重试 | '
        + 'timeout — if you run a proxy/VPN (Clash etc., TUN mode), it can block the tunnel; quit it and retry',
      ));
    }, 30_000);

    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', onExit);
    signal?.addEventListener('abort', onAbort, { once: true });
    rejectErr = reject;
  });

  // M1：隧道进程运行中死亡（崩溃/被杀）→ 通知监听方（service 据此把状态从 ready 打回）
  const exitListeners = new Set();
  child.on('exit', (code) => {
    for (const cb of exitListeners) cb(code);
  });

  return {
    url,
    pid: child.pid ?? null,
    kill: () => {
      try { child.kill(); } catch { /* 忽略 */ }
    },
    /** 注册「进程已退出」回调，返回取消函数。 */
    onExit: (cb) => {
      exitListeners.add(cb);
      return () => exitListeners.delete(cb);
    },
  };
}
