// dsh-pocket 代理测试（假上游，验证 Host/Origin 改写 + WebSocket 透传）

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';

import { createPocketProxy } from '../lib/proxy.mjs';

/** 构造一个带掩码的 WS 文本帧（浏览器在握手后立即发的首帧，会进 upgrade 的 head）。 */
function maskedTextFrame(text) {
  const payload = Buffer.from(text);
  const mask = Buffer.from([1, 2, 3, 4]);
  const header = Buffer.alloc(2);
  header[0] = 0x81; // FIN + text
  header[1] = 0x80 | payload.length; // MASK + len
  const masked = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4];
  return Buffer.concat([header, mask, masked]);
}

/** 假上游：记录收到的 Host/Origin/Referer，回显请求路径。 */
async function fakeUpstream() {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push({ host: req.headers.host, origin: req.headers.origin, referer: req.headers.referer, path: req.url });
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`path=${req.url}`);
  });
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('message', (m) => ws.send(`echo:${m}`));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, seen, server };
}

test('HTTP：Host/Origin 被改写成 loopback 权威，响应原样返回', async () => {
  const up = await fakeUpstream();
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.port } });
  try {
    const res = await fetch(`http://127.0.0.1:${proxy.port}/api/hello`, {
      headers: { Host: 'my-lan-ip:3081', Origin: 'http://my-lan-ip:3081' },
    });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'path=/api/hello');
    assert.equal(up.seen[0].host, `127.0.0.1:${up.port}`, 'Host 已改写为 loopback 权威');
    assert.equal(up.seen[0].origin, `http://127.0.0.1:${up.port}`, 'Origin 已改写');
  } finally {
    await proxy.close();
    await new Promise((r) => up.server.close(r));
  }
});

test('HTTP：Referer 也被改写成 loopback 权威（保留路径）', async () => {
  // 插件的同源栅栏（如 dsh-job-cv 的 isTrustedRequest）拿 Referer 的 host 跟 Host 头比对；
  // 只改 Origin 会留下错配，手机上每个插件路由都 403 untrusted request。
  const up = await fakeUpstream();
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.port } });
  try {
    const res = await fetch(`http://127.0.0.1:${proxy.port}/jobcv/history?sessionId=x`, {
      headers: { Host: 'abc.trycloudflare.com', Referer: 'https://abc.trycloudflare.com/chat?tab=cv' },
    });
    assert.equal(res.status, 200);
    assert.equal(up.seen[0].referer, `http://127.0.0.1:${up.port}/chat?tab=cv`, 'Referer 权威已改写、路径保留');
  } finally {
    await proxy.close();
    await new Promise((r) => up.server.close(r));
  }
});

test('HTTP：解析不了的 Referer 被摘掉，而不是原样转发', async () => {
  const up = await fakeUpstream();
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.port } });
  try {
    await fetch(`http://127.0.0.1:${proxy.port}/api/hello`, { headers: { Referer: 'not-a-url' } });
    assert.equal(up.seen[0].referer, undefined, '坏 Referer 不转发给上游');
  } finally {
    await proxy.close();
    await new Promise((r) => up.server.close(r));
  }
});

test('WebSocket upgrade：原样透传（DSH 流式通道的前提）', async () => {
  const up = await fakeUpstream();
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.port } });
  try {
    const ws = new WebSocket(`ws://127.0.0.1:${proxy.port}/api/events.host`, [], {
      headers: { Origin: 'http://whatever.trycloudflare.com' },
    });
    const reply = await new Promise((resolve, reject) => {
      ws.on('message', (m) => resolve(String(m)));
      ws.on('error', reject);
      ws.on('open', () => ws.send('ping'));
      setTimeout(() => reject(new Error('ws timeout')), 3000);
    });
    assert.equal(reply, 'echo:ping');
    ws.close();
  } finally {
    await proxy.close();
    await new Promise((r) => up.server.close(r));
  }
});

test('WS 心跳（PR #41 / issue #29）：定期 Ping 保活；死链路（不回 Pong）missLimit 周期后被断开触发重连', async () => {
  const up = await fakeUpstream();
  const proxy = await createPocketProxy({
    port: 0, host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: up.port },
    heartbeat: { intervalMs: 100, missLimit: 3 },
  });
  try {
    // 1) 正常客户端（ws 库默认 autoPong 自动回 Pong）：持续收到协议层 Ping，连接保持可用
    const ws = new WebSocket(`ws://127.0.0.1:${proxy.port}/api/events.host`, [], { headers: { Origin: 'http://x' } });
    const pings = await new Promise((resolve, reject) => {
      let count = 0;
      ws.on('ping', () => count++);
      ws.on('open', () => setTimeout(() => resolve(count), 400)); // 等 4 个心跳周期
      ws.on('error', reject);
    });
    assert.ok(pings >= 2, `正常连接收到 Ping 帧（${pings}）`);
    // 心跳不影响透传：echo 仍正常
    const reply = await new Promise((resolve, reject) => {
      ws.on('message', (m) => resolve(String(m)));
      ws.on('error', reject);
      ws.send('hello');
      setTimeout(() => reject(new Error('echo timeout')), 2000);
    });
    assert.equal(reply, 'echo:hello', '心跳不影响透传');
    ws.close();

    // 2) 死链路（autoPong: false 不回 Pong、不发任何数据）→ missLimit 周期后被代理主动断开
    const dead = new WebSocket(`ws://127.0.0.1:${proxy.port}/api/events.host`, [], { headers: { Origin: 'http://x' }, autoPong: false });
    const closed = await new Promise((resolve) => {
      dead.on('close', (code) => resolve(code));
      setTimeout(() => resolve('timeout'), 2000);
    });
    assert.notEqual(closed, 'timeout', '死链路被代理断开（触发浏览器端重连）');
    assert.equal(closed, 1006, 'close code 1006（异常关闭 → dsh-client-connection 重连）');
  } finally {
    await proxy.close();
    await new Promise((r) => up.server.close(r));
  }
});

test('上游未启动：返回 502 且给出提示', async () => {
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: 1 } });
  try {
    const res = await fetch(`http://127.0.0.1:${proxy.port}/`);
    assert.equal(res.status, 502);
    assert.match(await res.text(), /无法连接上游 dsh web/);
  } finally {
    await proxy.close();
  }
});

test('WS 首帧（握手后立即发出，进 upgrade head）必须送达上游——回归：connection lost 根因', async () => {
  const up = await fakeUpstream();
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.port } });
  try {
    const received = await new Promise((resolve, reject) => {
      const sock = connect(proxy.port, '127.0.0.1', () => {
        sock.write(
          `GET /api/events.host HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${proxy.port}\r\n` +
          `Upgrade: websocket\r\n` +
          `Connection: Upgrade\r\n` +
          `Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n` + // 规范 16 字节 key
          `Sec-WebSocket-Version: 13\r\n\r\n`,
        );
        // 不等 101，立即发出首帧（浏览器就是这么干的）
        sock.write(maskedTextFrame('hello-head'));
      });
      let buf = '';
      const timer = setTimeout(() => reject(new Error('timeout waiting for echo')), 4000);
      sock.on('data', (chunk) => {
        buf += chunk.toString('latin1');
        // 上游把帧回显成 echo:hello-head（文本帧 payload 直接可读）
        if (buf.includes('hello-head')) {
          clearTimeout(timer);
          sock.destroy();
          resolve(true);
        }
      });
      sock.on('error', reject);
    });
    assert.equal(received, true, '上游必须收到握手后立即发出的首帧');
  } finally {
    await proxy.close();
    await new Promise((r) => up.server.close(r));
  }
});

test('HTML 注入：非安全上下文 polyfill 只注入 HTML 文档，不碰 JS/CSS', async () => {
  // 假上游：HTML 文档 + JS 资源
  const up = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><head><title>x</title></head><body>app</body>');
    } else {
      res.writeHead(200, { 'content-type': 'application/javascript' });
      res.end('console.log("asset");');
    }
  });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.address().port } });
  try {
    const html = await (await fetch(`http://127.0.0.1:${proxy.port}/`)).text();
    assert.ok(html.includes('randomUUID'), 'HTML 注入 polyfill');
    assert.ok(html.indexOf('randomUUID') < html.indexOf('</head>'), '注入在 head 内、app 脚本之前');
    const js = await (await fetch(`http://127.0.0.1:${proxy.port}/app.js`)).text();
    assert.ok(!js.includes('randomUUID'), 'JS 资源不注入');
  } finally {
    await proxy.close();
    await new Promise((r) => up.close(r));
  }
});

test('压缩 HTML（gzip）不注入 polyfill——防止损坏压缩流', async () => {
  const zlib = await import('node:zlib');
  const http = await import('node:http');
  const up = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' });
    res.end(zlib.gzipSync('<!doctype html><head></head><body>compressed-page</body>'));
  });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.address().port } });
  try {
    // 用原始 http.request（不带 accept-encoding，避免 undici 自动解压）拿真实字节
    const raw = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: proxy.port, path: '/', headers: { accept: 'text/html' } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(raw.headers['content-encoding'], 'gzip', '压缩头原样透传');
    assert.ok(raw.body[0] === 0x1f && raw.body[1] === 0x8b, '原始字节仍是 gzip（未做文本注入）');
    assert.ok(!raw.body.toString('utf8').includes('randomUUID'), '压缩流未被注入破坏');
    assert.ok(zlib.gunzipSync(raw.body).toString('utf8').includes('compressed-page'), '解压后内容完整');
  } finally {
    await proxy.close();
    await new Promise((r) => up.close(r));
  }
});

test('活动 WS 连接存在时 close 不挂起（closeAllConnections）', async () => {
  const up = await fakeUpstream();
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.port } });
  const ws = new WebSocket(`ws://127.0.0.1:${proxy.port}/api/events.host`);
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  try {
    // 保持 WS 连接打开直接 close 代理——必须在 3s 内完成（server.close 本身会等连接，会挂）
    await Promise.race([
      proxy.close(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('proxy.close hung on active WS')), 3000)),
    ]);
  } finally {
    ws.close();
    await new Promise((r) => up.server.close(r));
  }
});

test('WS upgrade 遇非 101 响应：客户端拿到状态行，不悬挂', async () => {
  const up = createServer((req, res) => {
    res.writeHead(403, { 'content-type': 'text/plain' });
    res.end('forbidden');
  });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.address().port } });
  try {
    const got403 = await new Promise((resolve, reject) => {
      const sock = connect(proxy.port, '127.0.0.1', () => {
        sock.write(
          `GET /api/events.host HTTP/1.1\r\nHost: 127.0.0.1:${proxy.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
          `Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`,
        );
      });
      let buf = '';
      const timer = setTimeout(() => { sock.destroy(); reject(new Error('hang: upgrade 客户端没收到任何字节')); }, 3000);
      sock.on('data', (c) => {
        buf += c.toString('latin1');
        if (buf.includes('403')) {
          clearTimeout(timer);
          sock.destroy();
          resolve(true);
        }
      });
      sock.on('error', reject);
    });
    assert.equal(got403, true, '客户端收到 403 状态行而不是永久挂起');
  } finally {
    await proxy.close();
    await new Promise((r) => up.close(r));
  }
});

test('desktopEnvPatchScript：注入 dsh-desktop-mode/platform 参数补丁（issue #3/#4）', async () => {
  const { desktopEnvPatchScript, DEFAULT_INJECT } = await import('../lib/proxy.mjs');
  const patch = desktopEnvPatchScript('darwin');
  assert.ok(patch.includes("dsh-desktop-mode"), '补 mode 参数');
  assert.ok(patch.includes("'compatibility'"), '用最轻的 compatibility 模式（不套桌面布局）');
  assert.ok(patch.includes("dsh-desktop-platform"), '补 platform 参数');
  assert.ok(patch.includes("'darwin'"), '平台来自宿主');
  assert.ok(patch.includes('history.replaceState'), '无跳转 replaceState');
  assert.ok(DEFAULT_INJECT.includes('randomUUID'), '默认 polyfill 保留');
  // 非法平台回退 linux
  const fallback = desktopEnvPatchScript('weirdos');
  assert.ok(fallback.includes("'linux'"), '非法平台回退 linux');
});

test('压缩：大 JSON 响应流式 gzip（客户端解压内容一致）；SSE 与已压缩不重复压', async () => {
  const zlib = await import('node:zlib');
  const big = JSON.stringify({ items: Array.from({ length: 20000 }, (_, i) => ({ id: i, text: 'x'.repeat(50) })) });
  const up = createServer((req, res) => {
    if (req.url === '/api/session.history') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(big);
    } else if (req.url === '/api/events.host') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end('data: hello\n\n');
    } else if (req.url === '/precompressed') {
      res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' });
      res.end(zlib.gzipSync(big));
    } else {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('plain');
    }
  });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const proxy = await createPocketProxy({ port: 0, host: '127.0.0.1', upstream: { host: '127.0.0.1', port: up.address().port } });
  try {
    // 1) 大 JSON + Accept-Encoding: gzip → 被压缩且内容一致（用原始 http 请求，
    //    避免 undici 自动解压干扰对 gzip 字节的断言）
    const http = await import('node:http');
    const raw1 = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: proxy.port, path: '/api/session.history', headers: { 'Accept-Encoding': 'gzip' } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(raw1.headers['content-encoding'], 'gzip', '响应被 gzip');
    assert.ok(raw1.body[0] === 0x1f && raw1.body[1] === 0x8b, 'gzip 魔数');
    assert.equal(zlib.gunzipSync(raw1.body).toString('utf8'), big, '解压后内容一致');

    // 2) SSE 不压缩
    const r2 = await fetch(`http://127.0.0.1:${proxy.port}/api/events.host`, { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(r2.headers.get('content-encoding'), null, 'SSE 原样透传');
    assert.ok((await r2.text()).includes('data: hello'), 'SSE 内容完整');

    // 3) 上游已压缩 → 不重复压（原始请求避免 undici 自动解压）
    const raw3 = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: proxy.port, path: '/precompressed', headers: { 'Accept-Encoding': 'gzip' } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(raw3.headers['content-encoding'], 'gzip', '已压缩不重复压');
    assert.equal(zlib.gunzipSync(raw3.body).toString('utf8'), big, '上游 gzip 内容一致');

    // 4) 无 Accept-Encoding → 不压缩（原始请求，undici fetch 会自动加 gzip）
    const raw4 = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: proxy.port, path: '/api/session.history' }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(raw4.headers['content-encoding'], undefined, '无 Accept-Encoding 不压缩');
    assert.equal(raw4.body.toString('utf8'), big, '明文透传');

    // 5) Accept-Encoding: gzip, br → 优先 brotli（quality 6），可解压且内容一致
    const raw5 = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: proxy.port, path: '/api/session.history', headers: { 'Accept-Encoding': 'gzip, br' } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(raw5.headers['content-encoding'], 'br', 'br 优先于 gzip');
    assert.ok(!(raw5.body[0] === 0x1f && raw5.body[1] === 0x8b), '不是 gzip 字节');
    assert.equal(zlib.brotliDecompressSync(raw5.body).toString('utf8'), big, 'brotli 解压后内容一致');
  } finally {
    await proxy.close();
    await new Promise((r) => up.close(r));
  }
});

test('访问认证（v1.8）：非 loopback 来源一律要 PIN；会话 cookie 不含 PIN；Host 白名单挡 rebinding', async () => {
  // fetch 不能设置 Host 头（forbidden header）→ 全部用原始 http.request
  const http = await import('node:http');
  const TOKEN = '12345678';
  const up = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html><body>dsh</body></html>');
  });
  // 上游要处理 WS upgrade（步骤 8 带会话的握手会被转发到这里）
  const wss = new WebSocketServer({ noServer: true });
  up.on('upgrade', (req, socket, head) => {
    wss.handleUpgrade(req, socket, head, (ws) => { ws.on('message', (m) => ws.send(m)); });
  });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const proxy = await createPocketProxy({
    port: 0, host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: { getToken: () => TOKEN },
  });
  const raw = (headers, method = 'GET', body, path = '/') => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: proxy.port, path, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
  // 来自 127.0.0.1 的请求带着隧道 Host = cloudflared 转进来的公网流量 → 要 PIN
  const publicH = { Host: 'abc.trycloudflare.com', Accept: 'text/html' };

  // 1) 公网无会话 → 登录页（HTML 导航也 401，不再假装 200）
  try {
  const r1 = await raw(publicH);
  assert.equal(r1.status, 401, '未认证返回 401');
  assert.ok(r1.body.includes('访问密码'), '返回登录页');

  // 2) 公网 API 无会话 → 401（非 HTML 路径）
  const r2 = await raw({ ...publicH, Accept: 'application/json' }, 'GET', undefined, '/api/hello');
  assert.equal(r2.status, 401, 'API 未认证 401');

  // 3) 错误密码 → 401 + 错误提示
  const r3 = await raw({ ...publicH, 'Content-Type': 'application/x-www-form-urlencoded' }, 'POST', 'token=00000000', '/pocket-login');
  assert.equal(r3.status, 401, '错误密码 401');
  assert.ok(r3.body.includes('密码错误'), '错误密码提示');

  // 4) 正确密码 → Set-Cookie + 302；cookie 是随机会话 id，**绝不包含 PIN 本身**
  const r4 = await raw({ ...publicH, 'Content-Type': 'application/x-www-form-urlencoded' }, 'POST', 'token=' + TOKEN, '/pocket-login');
  assert.equal(r4.status, 302, '正确密码重定向');
  const sc = (r4.headers['set-cookie'] || []).join(';');
  assert.ok(sc.includes('dsh_pocket_sid='), '种会话 cookie');
  assert.ok(!sc.includes(TOKEN), 'cookie 不含 PIN');
  assert.ok(sc.includes('HttpOnly'), 'HttpOnly');
  assert.ok(sc.includes('SameSite=Strict'), 'SameSite=Strict');
  const sid = /dsh_pocket_sid=([0-9a-f]+)/.exec(sc)?.[1];
  assert.ok(sid && sid.length === 64, '64 位随机会话 id');

  // 5) 带会话 cookie → 放行
  const r5 = await raw({ Host: 'abc.trycloudflare.com', Accept: 'application/json', Cookie: 'dsh_pocket_sid=' + sid });
  assert.equal(r5.status, 200, '带会话放行');
  assert.ok(r5.body.includes('dsh'), '内容正常');

  // 6) 伪造 Host（rebinding 风格）→ 403，与是否带会话无关
  const r6 = await raw({ Host: 'evil.example.com', Accept: 'text/html', Cookie: 'dsh_pocket_sid=' + sid });
  assert.equal(r6.status, 403, '非白名单 Host 被拒');
  assert.ok(r6.body.includes('主机名未授权'), '提示 Host 未授权');

  // 7) 无 Host 头 → 403（HTTP/1.1 非法；旧实现在这里放行）。node http 客户端
  //    会自动补默认 Host，必须用裸 socket 才能发出「没有 Host」的请求
  const r7 = await new Promise((resolve) => {
    const sock = connect(proxy.port, '127.0.0.1', () => {
      sock.write('GET / HTTP/1.1\r\nAccept: text/html\r\n\r\n');
    });
    let buf = '';
    const timer = setTimeout(() => { sock.destroy(); resolve('timeout'); }, 2000);
    sock.on('data', (c) => { buf += c.toString('latin1'); if (buf.includes('\r\n\r\n')) { clearTimeout(timer); sock.destroy(); resolve(buf.split('\r\n')[0]); } });
    sock.on('error', () => { clearTimeout(timer); resolve('error'); });
  });
  // Node 的 http server 在到达我们闸门之前就会用 400 拒绝无 Host 的 HTTP/1.1 请求；
  // 无论如何该请求都到不了上游——两种状态码都视为「拒绝」
  assert.ok(/^HTTP\/1\.1 (400|403)/.test(String(r7)), '无 Host 头被拒绝（实得: ' + r7);

  // 8) WS：未认证 → 拒绝；带会话 → 放行
  const wsTry = (cookie) => new Promise((resolve) => {
    const sock = connect(proxy.port, '127.0.0.1', () => {
      const lines = [
        'GET /api/events.host HTTP/1.1',
        'Host: abc.trycloudflare.com',
        'Upgrade: websocket',
        'Connection: Upgrade',
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version: 13',
      ];
      if (cookie) lines.push('Cookie: dsh_pocket_sid=' + cookie);
      sock.write(lines.join('\r\n') + '\r\n\r\n');
    });
    let buf = '';
    const timer = setTimeout(() => { sock.destroy(); resolve('timeout'); }, 2000);
    sock.on('data', (c) => {
      buf += c.toString('latin1');
      if (buf.includes('101') || buf.includes('401') || buf.includes('403')) { clearTimeout(timer); sock.destroy(); resolve(buf.includes('101') ? 'ok' : 'denied'); }
    });
    sock.on('error', () => { clearTimeout(timer); resolve('denied'); });
  });
  assert.equal(await wsTry(null), 'denied', 'WS 未认证被拒');
  assert.equal(await wsTry(sid), 'ok', 'WS 带会话放行');
  } finally {
  await proxy.close();
  await new Promise((r) => up.close(r));
  }
});

test('会话保持（issue #33）：登录 cookie 绑定进程 sessionKey，持久 30 天；重启后旧 cookie 失效需重新输入', async () => {
test('会话保持（issue #33）：登录 cookie 绑定进程 sessionKey，持久 30 天；重启后旧 cookie 失效需重新输入', async () => {
  const http = await import('node:http');
  const { createHash } = await import('node:crypto');
  const TOKEN = '12345678';
  const SK1 = 'session-key-one';
  const SK2 = 'session-key-two';
  const cookieOf = (pin, sk) => createHash('sha256').update(`${pin}:${sk}`).digest('hex');
  const up = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html><body>dsh</body></html>');
  });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const proxy = await createPocketProxy({
    port: 0, host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: { getToken: () => TOKEN, isProtected: () => true, sessionKey: SK1 },
  });
  const makeRaw = (p) => (headers, method = 'GET', body, path = '/') => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: p, path, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
  try {
    const raw = makeRaw(proxy.port);
    // 1) 登录 → cookie 派生绑定 sessionKey，且带 Max-Age（持久 30 天）
    const r1 = await raw({ Host: 'abc.trycloudflare.com', 'Content-Type': 'application/x-www-form-urlencoded' }, 'POST', 'token=' + TOKEN, '/pocket-login');
    assert.equal(r1.status, 302, '登录成功');
    const sc = (r1.headers['set-cookie'] || []).join(';');
    assert.ok(sc.includes('dsh_pocket_token=' + cookieOf(TOKEN, SK1)), 'cookie 绑定 sessionKey 派生');
    assert.ok(sc.includes('Max-Age=2592000'), '持久 cookie（30 天）');
    assert.ok(sc.includes('HttpOnly'), 'HttpOnly');

    // 2) 带派生 cookie → 放行
    const r2 = await raw({ Host: 'abc.trycloudflare.com', Accept: 'application/json', Cookie: 'dsh_pocket_token=' + cookieOf(TOKEN, SK1) }, 'GET', undefined, '/api/hello');
    assert.equal(r2.status, 200, '正确 cookie 放行');

    // 3) 旧格式 cookie（= PIN 本身）不再放行（升级后旧登录失效，需重新输入）
    const r3 = await raw({ Host: 'abc.trycloudflare.com', Accept: 'application/json', Cookie: 'dsh_pocket_token=' + TOKEN }, 'GET', undefined, '/api/hello');
    assert.equal(r3.status, 401, '裸 PIN cookie 已失效');

    // 4) 模拟 dsh web 重启（新 sessionKey）→ 旧 cookie 失效，需重新登录；新会话 cookie 放行
    await proxy.close();
    const proxy2 = await createPocketProxy({
      port: 0, host: '127.0.0.1',
      upstream: { host: '127.0.0.1', port: up.address().port },
      auth: { getToken: () => TOKEN, isProtected: () => true, sessionKey: SK2 },
    });
    try {
      const raw2 = makeRaw(proxy2.port);
      const r4 = await raw2({ Host: 'abc.trycloudflare.com', Accept: 'application/json', Cookie: 'dsh_pocket_token=' + cookieOf(TOKEN, SK1) }, 'GET', undefined, '/api/hello');
      assert.equal(r4.status, 401, '重启后旧 cookie 失效（需重新输入）');
      const r5 = await raw2({ Host: 'abc.trycloudflare.com', Accept: 'application/json', Cookie: 'dsh_pocket_token=' + cookieOf(TOKEN, SK2) }, 'GET', undefined, '/api/hello');
      assert.equal(r5.status, 200, '新会话 cookie 放行');
    } finally {
      await proxy2.close();
    }
  } finally {
    await proxy.close().catch(() => {});
    await new Promise((r) => up.close(r));
  }
});

test('访问认证（v1.8）：局域网来源也要 PIN；lanRequiresPin:false 可恢复旧行为', async (t) => {
  const http = await import('node:http');
  const os = await import('node:os');
  const TOKEN = '12345678';
  // 找一个本机非 loopback IPv4，用「连自己的局域网 IP」模拟手机来源（remoteAddress 是 LAN IP）
  const lanIp = Object.values(os.networkInterfaces()).flat()
    .find((i) => i?.family === 'IPv4' && !i.internal && !i.address.startsWith('127.') && !i.address.startsWith('169.254.'))?.address;
  if (!lanIp) { t.skip('本机无可用局域网 IP，跳过来源 IP 测试'); return; }
  const up = createServer((req, res) => { res.writeHead(200); res.end('ok'); });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  // 绑定 0.0.0.0 才能从「自己的 LAN IP」连进来
  const proxy = await createPocketProxy({
    port: 0, host: '0.0.0.0',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: { getToken: () => TOKEN },
  });
  const raw = (headers, path = '/') => new Promise((resolve, reject) => {
    const req = http.request({ host: lanIp, port: proxy.port, path, headers }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode, remote: req.socket.remoteAddress }));
    });
    // 部分环境（防火墙/异网段）连自己 LAN IP 会静默丢包——设短超时，失败就跳过
    req.setTimeout(4000, () => req.destroy(new Error('connect timeout')));
    req.on('error', reject);
    req.end();
  });
  const lanH = { Host: lanIp + ':' + proxy.port, Accept: 'application/json' };

  // 1) 来源是 LAN IP（不是 loopback）→ 要 PIN
  let r1;
  try { r1 = await raw(lanH, '/api/hello'); } catch {
    t.skip('连不上本机 LAN IP，跳过（环境无此通路）');
    await proxy.close();
    await new Promise((r) => up.close(r));
    return;
  }
  assert.equal(r1.status, 401, '局域网未认证 401');

  // 2) 输对 PIN → 302 + 会话
  const r2 = await new Promise((resolve, reject) => {
    const req = http.request({ host: lanIp, port: proxy.port, path: '/pocket-login', method: 'POST', headers: { ...lanH, 'Content-Type': 'application/x-www-form-urlencoded' } }, (res) => {
      res.resume(); res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.write('token=' + TOKEN);
    req.end();
  });
  assert.equal(r2, 302, 'LAN 输对 PIN 登录成功');
  await proxy.close();

  // 3) lanRequiresPin:false → 局域网免密码（公网隧道仍要）
  const proxy2 = await createPocketProxy({
    port: 0, host: '0.0.0.0',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: { getToken: () => TOKEN, lanRequiresPin: false },
  });
  const r3 = await new Promise((resolve, reject) => {
    const req = http.request({ host: lanIp, port: proxy2.port, path: '/api/hello', headers: { Host: lanIp + ':' + proxy2.port, Accept: 'application/json' } }, (res) => {
      res.resume(); res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(r3, 200, 'lanRequiresPin:false 局域网免密码');
  await proxy2.close();

  // 4) lanRequiresPin 传函数（issue #24 的设置页开关）：每次请求现读，改完立刻生效。
  //    上游把这个开关做成了 auth.isProtected(host)——按 Host 头决定要不要密码。
  //    我们不能那样做：Host 由请求方控制，「要不要钥匙」只能看 TCP 来源。
  let lanPin = true;
  const proxy3 = await createPocketProxy({
    port: 0, host: '0.0.0.0',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: { getToken: () => TOKEN, lanRequiresPin: () => lanPin },
  });
  const hit = (hostHeader) => new Promise((resolve, reject) => {
    const req = http.request({ host: lanIp, port: proxy3.port, path: '/api/hello', headers: { Host: hostHeader, Accept: 'application/json' } }, (res) => {
      res.resume(); res.on('end', () => resolve(res.statusCode));
    });
    req.setTimeout(4000, () => req.destroy(new Error('connect timeout')));
    req.on('error', reject);
    req.end();
  });
  assert.equal(await hit(lanIp + ':' + proxy3.port), 401, '开关开着：局域网仍要 PIN');
  lanPin = false; // 用户在设置页点了「关闭」——代理没有重启
  assert.equal(await hit(lanIp + ':' + proxy3.port), 200, '开关关掉立刻生效，不用重启代理');
  // 5) 关掉的只是局域网：伪造公网 Host 不会顺带免密（Host 永远不能放宽门槛）
  assert.equal(await hit('abc.trycloudflare.com'), 401, '公网 Host 不受局域网开关影响，仍要 PIN');
  await proxy3.close();
  await new Promise((r) => up.close(r));
});

test('访问认证（v1.8）：失败限流——指数退避 + 锁定', async () => {
  const http = await import('node:http');
  const { createRateLimiter } = await import('../lib/auth.mjs');
  const TOKEN = '12345678';
  const up = createServer((req, res) => { res.writeHead(200); res.end('ok'); });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const proxy = await createPocketProxy({
    port: 0, host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: {
      getToken: () => TOKEN,
      limiter: createRateLimiter({ softLimit: 1, hardLimit: 3, lockoutMs: 60_000, maxDelayMs: 200 }),
    },
  });
  const post = (token) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: proxy.port, path: '/pocket-login', method: 'POST', headers: { Host: 'abc.trycloudflare.com', 'Content-Type': 'application/x-www-form-urlencoded' } }, (res) => {
      res.resume(); res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.write('token=' + token);
    req.end();
  });
  assert.equal(await post('00000000'), 401, '第 1 次失败 401');
  assert.equal(await post('00000000'), 401, '第 2 次失败 401');
  assert.equal(await post('00000000'), 401, '第 3 次失败 401');
  assert.equal(await post('00000000'), 429, '超过阈值 → 429 锁定');
  assert.equal(await post(TOKEN), 429, '锁定期间即使密码正确也 429');

  // 正确密码在未锁定时可登录并清零计数
  const proxy2 = await createPocketProxy({
    port: 0, host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: { getToken: () => TOKEN, limiter: createRateLimiter({ softLimit: 1, hardLimit: 10 }) },
  });
  const post2 = (token) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: proxy2.port, path: '/pocket-login', method: 'POST', headers: { Host: 'abc.trycloudflare.com', 'Content-Type': 'application/x-www-form-urlencoded' } }, (res) => {
      res.resume(); res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.write('token=' + token);
    req.end();
  });
  assert.equal(await post2('00000000'), 401);
  assert.equal(await post2(TOKEN), 302, '密码正确 → 302');
  await proxy.close();
  await proxy2.close();
  await new Promise((r) => up.close(r));
});

test('代理自己的 cookie 不会透传给上游 DSH', async () => {
  const http = await import('node:http');
  let upstreamCookies = null;
  const up = createServer((req, res) => {
    upstreamCookies = req.headers.cookie ?? null;
    res.writeHead(200); res.end('ok');
  });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const proxy = await createPocketProxy({
    port: 0, host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: { getToken: () => '12345678' },
  });
  const res = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: proxy.port, path: '/', headers: {
      Host: 'abc.trycloudflare.com',
      Cookie: 'dsh_pocket_sid=aa11; dsh_pocket_token=secret; other=keep-me',
    } }, (r) => { r.resume(); r.on('end', () => resolve(r.statusCode)); });
    req.on('error', reject);
    req.end();
  });
  assert.equal(res, 401, '带无效会话被拦');
  assert.equal(upstreamCookies, null, '被拦请求不触达上游');

  // 有效会话 + 混合 cookie → 上游只看到自己的 cookie
  const login = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: proxy.port, path: '/pocket-login', method: 'POST', headers: { Host: 'abc.trycloudflare.com', 'Content-Type': 'application/x-www-form-urlencoded' } }, (r) => {
      resolve((r.headers['set-cookie'] || []).join(';'));
      r.resume();
    });
    req.on('error', reject);
    req.write('token=12345678');
    req.end();
  });
  const sid = /dsh_pocket_sid=([0-9a-f]+)/.exec(login)?.[1];
  assert.ok(sid, '拿到会话');
  const res2 = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: proxy.port, path: '/', headers: {
      Host: 'abc.trycloudflare.com',
      Cookie: `dsh_pocket_sid=${sid}; other=keep-me`,
    } }, (r) => { r.resume(); r.on('end', () => resolve(r.statusCode)); });
    req.on('error', reject);
    req.end();
  });
  assert.equal(res2, 200, '有效会话放行');
  assert.equal(upstreamCookies, 'other=keep-me', '代理 cookie 被摘除，其余透传');
  await proxy.close();
  await new Promise((r) => up.close(r));
});
test('登录页语言跟随 DSH 全局语言选择（未显式选择时跟浏览器）', async () => {
  const http = await import('node:http');
  const up = createServer((req, res) => { res.writeHead(200); res.end('ok'); });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  let preference = null; // DSH 设置里的显式语言选择（未选 = null）
  const proxy = await createPocketProxy({
    port: 0, host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: { getToken: () => '12345678' },
    getLocale: () => preference,
  });
  // 手机来的请求：Host 是隧道名（非 loopback 流量）→ 未认证时返回登录页
  const get = (headers) => new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: proxy.port, path: '/',
      headers: { Host: 'abc.trycloudflare.com', Accept: 'text/html', ...headers },
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });

  try {
    // 1) 没有任何语言信息 → zh 兜底
    const zh = await get({});
    assert.equal(zh.status, 401);
    assert.ok(zh.body.includes('请输入 8 位数字密码'), '默认中文登录页');
    assert.ok(zh.body.includes('此公网地址'), '隧道来源 → 文案说「公网地址」（port 自上游 e31f022）');
    assert.ok(zh.body.includes('<html lang="zh"'), 'html lang=zh');

    // 2) DSH 里没显式选语言 → 跟手机浏览器（Accept-Language）
    const byBrowser = await get({ 'Accept-Language': 'en-GB,en;q=0.9' });
    assert.ok(byBrowser.body.includes('enter the 8-digit PIN'), '跟随浏览器语言 → 英文登录页');
    assert.ok(byBrowser.body.includes('<html lang="en"'), 'html lang=en');
    assert.ok(!/[一-龥]/.test(byBrowser.body), '英文页面里没有残留中文');

    // 3) DSH 里显式选了 en → 即便手机浏览器是中文也用英文
    preference = 'en';
    const byPreference = await get({ 'Accept-Language': 'zh-CN,zh;q=0.9' });
    assert.ok(byPreference.body.includes('enter the 8-digit PIN'), '全局语言选择压过浏览器语言');

    // 4) Host 未授权页同样跟随
    const forbidden = await get({ Host: 'evil.example.com' });
    assert.equal(forbidden.status, 403);
    assert.ok(forbidden.body.includes('Host not allowed'), '拦截页也跟随语言');
  } finally {
    await proxy.close();
    await new Promise((r) => up.close(r));
  }
});

test('advancedNoticeScript：注入 advanced 模式提示覆盖层（issue #19）', async () => {
  const { advancedNoticeScript } = await import('../lib/proxy.mjs');
  const { translator } = await import('../lib/locale.mjs');
  const s = advancedNoticeScript();
  assert.ok(s.includes('dsh-pocket-advanced-notice'), '有标记');
  assert.ok(s.includes('advanced'), '提示 advanced');
  assert.ok(s.includes('compatibility'), '提示切回 compatibility');
  assert.ok(s.includes('position:fixed'), '固定覆盖层（白屏也能看到）');
  // 文案跟随语言（上游版本是写死的双语串）
  assert.ok(advancedNoticeScript(translator('en')).includes('phone access is not supported'), '英文文案');
  assert.ok(advancedNoticeScript(translator('zh')).includes('手机访问暂不支持'), '中文文案');
  // 单引号必须转义，否则注入的 JS 字符串会被文案里的引号截断
  assert.ok(!/textContent='[^']*'[^;]*'/.test(advancedNoticeScript(translator('en'))), '文案里的引号不会破坏脚本');
});

test('两把密码：按 Host 选钥匙，但「要不要钥匙」只看来源（伪造 Host 不能免密）', async () => {
  const http = await import('node:http');
  const up = createServer((req, res) => { res.writeHead(200); res.end('ok'); });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const LAN_PIN = '11112222';
  const PUB_PIN = '33334444';
  const askedFor = [];
  const proxy = await createPocketProxy({
    port: 0, host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: {
      getToken: (host) => {
        askedFor.push(host);
        return /trycloudflare\.com$/i.test(String(host ?? '').split(':')[0]) ? PUB_PIN : LAN_PIN;
      },
    },
  });
  const login = (host, pin) => new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: proxy.port, path: '/pocket-login', method: 'POST',
      headers: { Host: host, 'Content-Type': 'application/x-www-form-urlencoded' },
    }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.write('token=' + pin);
    req.end();
  });
  try {
    // 隧道 Host 认公网密码，局域网 Host 认局域网密码
    assert.equal(await login('abc.trycloudflare.com', PUB_PIN), 302, '公网 Host + 公网密码 → 通过');
    // 拿错那把钥匙一样进不去
    assert.equal(await login('abc.trycloudflare.com', LAN_PIN), 401, '公网 Host + 局域网密码 → 拒绝');
    // 选钥匙确实是按 Host 来的：代理把请求的 Host 原样交给 getToken
    assert.ok(askedFor.includes('abc.trycloudflare.com'), 'getToken 收到的是请求的 Host');
    // 注：无法在 loopback 上模拟「局域网来源」——本机来源本来就免密（闸门按 TCP
    // 源地址判定），真实局域网来源的路径由 service.test.js 里那条走本机 LAN IP 的用例覆盖
    // 关键不变量：Host 只决定「校验哪把」，绝不决定「要不要校验」——
    // 随便伪造一个白名单内的 Host 也拿不到免密通行
    const noPin = await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1', port: proxy.port, path: '/api/x',
        headers: { Host: 'abc.trycloudflare.com', Accept: 'application/json' },
      }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
      req.on('error', reject);
      req.end();
    });
    assert.equal(noPin, 401, '伪造 Host 不能免密');
  } finally {
    await proxy.close();
    await new Promise((r) => up.close(r));
  }
});

test('登录页文案区分局域网/公网来源（port 自上游 e31f022）', async () => {
  const http = await import('node:http');
  const up = createServer((req, res) => { res.writeHead(200); res.end('ok'); });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const proxy = await createPocketProxy({
    port: 0, host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: up.address().port },
    auth: { getToken: () => '12345678' },
    getLocale: () => 'en',
  });
  const get = (host) => new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: proxy.port, path: '/',
      headers: { Host: host, Accept: 'text/html' },
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve(body));
    });
    req.on('error', reject);
    req.end();
  });
  try {
    assert.match(await get('abc.trycloudflare.com'), /This public address/, '隧道来源 → public');
    // 局域网那一支拿不到 HTTP 断言：从 loopback 发起的请求本来就免密，
    // 真正的局域网来源要走本机 LAN IP（service.test.js 里那条用例）。这里改为
    // 直接钉住两种语言下两句文案确实不同，避免哪天被合并成一句。
    const { TEXT } = await import('../lib/locale.mjs');
    for (const lang of ['zh', 'en']) {
      assert.notEqual(TEXT[lang].loginHintLan, TEXT[lang].loginHintPublic, `${lang}: 局域网/公网文案不同`);
      assert.ok(TEXT[lang].loginHintLan && TEXT[lang].loginHintPublic, `${lang}: 两句都有`);
    }
  } finally {
    await proxy.close();
    await new Promise((r) => up.close(r));
  }
});
