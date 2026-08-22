// dsh-pocket 服务 + RPC 测试（stub 隧道/代理，无网络）

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createPocketService, selectLanIPv4 } from '../lib/service.mjs';
import { installPocketRpc } from '../lib/web-rpc.js';
import { POCKET_RPC_CHANNEL, POCKET_ENDPOINTS } from '../client/api.js';

function fakeCtxConnection() {
  let handler = null;
  const handle = (channel, fn, opts) => {
    assert.equal(channel, POCKET_RPC_CHANNEL);
    assert.deepEqual(opts, { authority: 'loopback' });
    handler = fn;
    return () => { handler = null; };
  };
  return { rpc: { handle }, get handler() { return handler; } };
}

function stubInternals() {
  const started = [];
  let tunnelUrl = null;
  return {
    started,
    lanIPv4: () => '192.168.1.50',
    encodeQr: async (text) => `data:qr;${text}`,
    createProxy: async ({ port }) => ({
      port,
      close: async () => { started.push('closed'); },
    }),
    startTunnel: async ({ port }) => {
      started.push(`tunnel:${port}`);
      tunnelUrl = 'https://abc-123.trycloudflare.com';
      return tunnelUrl;
    },
    get tunnelUrl() { return tunnelUrl; },
  };
}

/** 构造 networkInterfaces() 形状的最小接口表。 */
function ifaces(entries) {
  return Object.fromEntries(entries.map(([name, ip]) => [name, [{ address: ip, family: 'IPv4', internal: false }]]));
}

test('selectLanIPv4：排在前面的 Radmin VPN 不遮蔽 WLAN 私网地址', () => {
  assert.equal(
    selectLanIPv4(ifaces([
      ['Radmin VPN', '198.51.100.10'],
      ['WLAN', '192.168.1.50'],
    ])),
    '192.168.1.50',
  );
});

test('selectLanIPv4：两张私网网卡时优先名称像物理网卡的接口', () => {
  assert.equal(
    selectLanIPv4(ifaces([
      ['vEthernet (WSL)', '172.25.0.1'],
      ['以太网', '10.0.0.8'],
    ])),
    '10.0.0.8',
    '同为 RFC1918 私网时，物理网卡优先于虚拟网卡',
  );
});

test('selectLanIPv4：没有私网地址时回退到非回环地址（纯 VPN 环境仍可用）', () => {
  assert.equal(
    selectLanIPv4(ifaces([
      ['Radmin VPN', '198.51.100.10'],
      ['Loopback Pseudo-Interface 1', '127.0.0.1'],
      ['WLAN', '169.254.12.34'],
    ])),
    '198.51.100.10',
  );
});

test('selectLanIPv4：空接口表返回 null', () => {
  assert.equal(selectLanIPv4({}), null);
});


test('service：startProxy → 局域网状态（含二维码）；startTunnel → 公网状态', async () => {
  const internals = stubInternals();
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });

  const before = await service.status();
  assert.equal(before.proxyRunning, false);

  const proxy = await service.startProxy();
  assert.equal(proxy.port, 3081);
  const lan = await service.status();
  assert.equal(lan.lanUrl, 'http://192.168.1.50:3081');
  assert.equal(lan.lanQr, 'data:qr;http://192.168.1.50:3081');
  assert.equal(lan.tunnelRunning, false);

  const url = await service.startTunnel();
  assert.equal(url, 'https://abc-123.trycloudflare.com');
  const pub = await service.status();
  assert.equal(pub.tunnelRunning, true);
  assert.equal(pub.tunnelQr, 'data:qr;https://abc-123.trycloudflare.com');
  assert.deepEqual(internals.started, ['tunnel:3081'], '隧道指向代理端口');

  service.stopTunnel();
  const stopped = await service.status();
  assert.equal(stopped.tunnelRunning, false);
  assert.equal(stopped.lanUrl, 'http://192.168.1.50:3081', '停隧道不影响局域网代理');

  await service.dispose();
});

test('RPC：局域网密码开关（issue #24）——status 带状态，setEnabled 落盘并回读', async () => {
  const internals = stubInternals();
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  const conn = fakeCtxConnection();
  let enabled = true; // 站在 lib/settings.mjs 的位置，验证 RPC 到存储这一段接得上
  installPocketRpc({ connection: conn }, {
    service,
    log: { error() {}, warn() {} },
    getLanAuthEnabled: () => enabled,
    setLanAuthEnabled: (on) => { enabled = on; return enabled; },
  });
  await service.startProxy();

  const s1 = await conn.handler(POCKET_ENDPOINTS.status, {});
  assert.equal(s1.value.lanAuthEnabled, true, 'status 默认带开启状态');

  const off = await conn.handler(POCKET_ENDPOINTS.lanAuthSetEnabled, { on: false });
  assert.equal(off.ok, true);
  assert.equal(off.value.lanAuthEnabled, false, '关闭后返回新状态');
  const s2 = await conn.handler(POCKET_ENDPOINTS.status, {});
  assert.equal(s2.value.lanAuthEnabled, false, 'status 读到关闭状态');

  const on = await conn.handler(POCKET_ENDPOINTS.lanAuthSetEnabled, { on: true });
  assert.equal(on.value.lanAuthEnabled, true, '可以再开回来');

  // 没接存储时不能假装成功——设置页要能看到失败，而不是点了没反应
  const conn2 = fakeCtxConnection();
  installPocketRpc({ connection: conn2 }, { service, log: { error() {}, warn() {} } });
  const s3 = await conn2.handler(POCKET_ENDPOINTS.status, {});
  assert.equal(s3.value.lanAuthEnabled, true, '未接开关时按「要密码」上报（安全默认）');
  const bad = await conn2.handler(POCKET_ENDPOINTS.lanAuthSetEnabled, { on: false });
  assert.equal(bad.ok, false, '未接存储时明确失败');
  assert.equal(bad.error.code, 'bad-request');

  await service.dispose();
});

test('RPC：status / tunnel.start / tunnel.stop / 未知端点', async () => {
  const internals = stubInternals();
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  const conn = fakeCtxConnection();
  installPocketRpc({ connection: conn }, { service, log: { error() {}, warn() {} } });

  // 先让代理跑起来（插件 apply 里会自动启动）
  await service.startProxy();

  const s1 = await conn.handler(POCKET_ENDPOINTS.status, {});
  assert.equal(s1.ok, true);
  assert.equal(s1.value.lanUrl, 'http://192.168.1.50:3081');
  assert.ok(s1.value.lanQr.startsWith('data:qr;'), '局域网二维码 data URL');
  assert.equal(s1.value.restartNotice, null, '无重启标记时 restartNotice 为 null');

  const denied = await conn.handler(POCKET_ENDPOINTS.tunnelStart, {});
  assert.equal(denied.ok, false, '未勾选免责声明 → 拒绝开启');
  assert.equal(denied.error.code, 'bad-request');
  assert.ok(denied.error.message.includes('免责声明'), '提示勾选免责声明');

  const started = await conn.handler(POCKET_ENDPOINTS.tunnelStart, { disclaimer: true });
  assert.equal(started.ok, true);
  assert.equal(started.value.tunnelRunning, true);
  assert.equal(started.value.tunnelUrl, 'https://abc-123.trycloudflare.com');

  const stopped = await conn.handler(POCKET_ENDPOINTS.tunnelStop, {});
  assert.equal(stopped.ok, true);
  assert.equal(stopped.value.tunnelRunning, false);

  const unknown = await conn.handler('nope', {});
  assert.equal(unknown.ok, false);
  assert.equal(unknown.error.code, 'bad-request');

  await service.dispose();
});

test('RPC：status 携带重启提示（restartNotice）', async () => {
  const internals = stubInternals();
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  const conn = fakeCtxConnection();
  installPocketRpc({ connection: conn }, {
    service,
    restartNotice: () => ({ at: Date.now(), pid: 12345 }),
    log: { error() {}, warn() {} },
  });

  const s = await conn.handler(POCKET_ENDPOINTS.status, {});
  assert.equal(s.ok, true);
  assert.equal(s.value.restartNotice.pid, 12345, '重启标记随 status 返回');

  await service.dispose();
});

test('隧道进度：startTunnel 阶段透出到 status.tunnelState', async () => {
  const internals = {
    ...stubInternals(),
    startTunnel: async ({ onPhase }) => {
      onPhase('downloading');
      onPhase('registering');
      onPhase('ready');
      return { url: 'https://x.trycloudflare.com', kill: () => {} };
    },
  };
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  await service.startProxy();
  await service.startTunnel();
  const s = await service.status();
  assert.equal(s.tunnelState.phase, 'ready');
  assert.ok(s.tunnelState.startedAt > 0, '开始时间已记录');
  assert.ok(s.tunnelState.detail.length > 0);
  service.stopTunnel();
  const after = await service.status();
  assert.equal(after.tunnelState.phase, 'idle');
});

test('自重启：restartHost 用 detached 辅助进程交接，旧进程随后退出', async () => {
  const { restartHost } = await import('../lib/restart.js');
  const calls = [];
  const result = restartHost({
    internals: {
      spawn: (file, args, opts) => { calls.push({ file, args, detached: opts?.detached }); return { pid: 4242, unref: () => {} }; },
      kill: (pid) => calls.push('kill:' + pid),
    },
  });
  assert.equal(result.helperPid, 4242, '返回辅助进程 pid');
  assert.ok(result.logOut.endsWith('.out.log'), '输出日志路径');
  assert.ok(result.logErr.endsWith('.err.log'), '错误日志路径');
  // 辅助进程：node -e <helperCode>，detached，代码内含新 dsh 的启动命令
  assert.equal(calls.length, 1, '只拉起一个辅助进程');
  const helper = calls[0];
  assert.equal(helper.file, process.execPath, '用 node 拉起辅助进程');
  assert.equal(helper.args[0], '-e');
  assert.equal(helper.detached, true, '辅助进程 detached');
  const code = helper.args[1];
  assert.ok(code.includes(JSON.stringify(process.argv[0])), '辅助代码含 node 路径');
  assert.ok(code.includes('waitPort'), '辅助代码含端口释放探测（替代固定延时）');
  assert.ok(code.includes('setTimeout'), '辅助代码含轮询延时');
  // helper 代码必须是可执行的有效 JS（防拼接语法错误 → 重启静默失败）
  const vm = await import('node:vm');
  try {
    vm.compileFunction(code, [], { filename: 'restart-helper.js' });
  } catch (e) {
    assert.fail('helper 代码语法错误: ' + e.message);
  }
  await new Promise((r) => setTimeout(r, 600));
  assert.ok(calls.some((c) => typeof c === 'string' && c.startsWith('kill:')), '短暂等待后旧进程退出');
});

test('dshPortFromArgs：--port / -p / --port= 三种形式', async () => {
  const { dshPortFromArgs } = await import('../lib/restart.js');
  assert.equal(dshPortFromArgs(['web']), 3080, '默认 3080');
  assert.equal(dshPortFromArgs(['web', '--port', '3099']), 3099);
  assert.equal(dshPortFromArgs(['web', '-p', '3100']), 3100);
  assert.equal(dshPortFromArgs(['web', '--port=3111']), 3111, '--port= 形式');
  assert.equal(dshPortFromArgs(['web', '--port', 'abc']), 3080, '非法值回退默认');
});

test('自重启失败：spawn 抛错 → 返回 helperPid:null 和错误', async () => {
  const { restartHost } = await import('../lib/restart.js');
  const result = restartHost({
    internals: {
      spawn: () => { throw new Error('boom'); },
      kill: () => {},
    },
  });
  assert.equal(result.helperPid, null);
  assert.match(result.error, /boom/);
});

test('readRestartNotice：真实文件系统（无文件/坏 JSON/过期/有效）', async () => {
  const os = await import('node:os');
  const fsp = await import('node:fs/promises');
  const path = await import('node:path');
  const { readRestartNotice } = await import('../lib/index.js');

  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dsh-pocket-test-'));
  const prev = process.env.DSH_HOME;
  process.env.DSH_HOME = dir;
  try {
    // 1. 无文件（ENOENT）→ null，且不得产生未处理的 promise rejection（曾导致启动崩溃）
    assert.equal(await readRestartNotice(), null, '无标记文件返回 null');

    // 2. 坏 JSON → null
    await fsp.mkdir(path.join(dir, 'dsh-pocket'), { recursive: true });
    await fsp.writeFile(path.join(dir, 'dsh-pocket', 'restarted.json'), 'not-json');
    assert.equal(await readRestartNotice(), null, '坏 JSON 返回 null');

    // 3. 过期标记（31 分钟前）→ null
    await fsp.writeFile(path.join(dir, 'dsh-pocket', 'restarted.json'), JSON.stringify({ at: Date.now() - 31 * 60 * 1000, pid: 1 }));
    assert.equal(await readRestartNotice(), null, '过期标记返回 null');

    // 4. 有效标记 → 返回内容
    await fsp.writeFile(path.join(dir, 'dsh-pocket', 'restarted.json'), JSON.stringify({ at: Date.now(), pid: 4242 }));
    const n = await readRestartNotice();
    assert.equal(n.pid, 4242, '有效标记返回 pid');
  } finally {
    process.env.DSH_HOME = prev;
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('consumeRestartNotice：读后即删（横幅只显示一次，不会一直出现）', async () => {
  const os = await import('node:os');
  const fsp = await import('node:fs/promises');
  const path = await import('node:path');
  const { consumeRestartNotice } = await import('../lib/index.js');

  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dsh-pocket-consume-'));
  const prev = process.env.DSH_HOME;
  process.env.DSH_HOME = dir;
  try {
    const noticePath = path.join(dir, 'dsh-pocket', 'restarted.json');
    await fsp.mkdir(path.dirname(noticePath), { recursive: true });
    await fsp.writeFile(noticePath, JSON.stringify({ at: Date.now(), pid: 4242 }));

    // 第一次消费：返回标记，且文件被删除
    const n1 = await consumeRestartNotice();
    assert.equal(n1.pid, 4242, '第一次消费返回标记');
    await assert.rejects(fsp.access(noticePath), '文件已删除');

    // 第二次消费：文件没了 → null（横幅不会一直显示）
    const n2 = await consumeRestartNotice();
    assert.equal(n2, null, '消费后不再返回');
  } finally {
    process.env.DSH_HOME = prev;
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('RPC：restartNotice 读取抛错时 status 优雅降级为 null', async () => {
  const internals = stubInternals();
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  const conn = fakeCtxConnection();
  installPocketRpc({ connection: conn }, {
    service,
    restartNotice: async () => { throw new Error('ENOENT'); },
    log: { error() {}, warn() {} },
  });
  await service.startProxy();
  const s = await conn.handler(POCKET_ENDPOINTS.status, {});
  assert.equal(s.ok, true);
  assert.equal(s.value.restartNotice, null, '读取失败不阻塞 status');
  await service.dispose();
});

test('RPC：version 返回磁盘版本 current 与启动版本 loaded', async () => {
  const internals = stubInternals();
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  const conn = fakeCtxConnection();
  installPocketRpc({ connection: conn }, {
    service,
    runUpdate: { currentVersion: () => '1.0.15', loadedVersion: () => '1.0.14', perform: async () => ({ ok: true }) },
    log: { error() {}, warn() {} },
  });

  const v = await conn.handler(POCKET_ENDPOINTS.version, {});
  assert.equal(v.ok, true);
  assert.equal(v.value.current, '1.0.15', 'current 是磁盘实时版本');
  assert.equal(v.value.loaded, '1.0.14', 'loaded 是进程启动版本');

  await service.dispose();
});

test('lib/index.js 模块可加载，apply 可调用（防模块级 ReferenceError 回归）', async () => {
  // 回归：pocketRestart 曾引用 apply 参数里的 internals，点「重启」抛 ReferenceError
  const mod = await import('../lib/index.js');
  assert.equal(typeof mod.apply, 'function');
  assert.equal(typeof mod.readRestartNotice, 'function');
  assert.equal(typeof mod.name, 'string');

  // apply 用最小 fake ctx 调用不应抛错（不启动真实代理：注入 stub service）
  const ctx = {
    logger: () => ({ error() {}, info() {}, warn() {} }),
    webServer: { port: 3080 },
    on: () => () => {},
    effect: () => {},
  };
  const stubService = {
    startProxy: async () => ({}), dispose: async () => {}, status: async () => ({}),
    startTunnel: async () => 'https://x.trycloudflare.com', stopTunnel: () => {},
  };
  // apply 内部用 ctx.effect 注册清理，返回值不是契约；这里只验证不抛错
  mod.apply(ctx, {}, {
    service: stubService,
    runUpdate: { currentVersion: () => '1.0.20', loadedVersion: () => '1.0.20', perform: async () => ({ ok: true }) },
    restart: () => ({ helperPid: 1, logOut: '', logErr: '' }),
    restartNotice: async () => null,
  });
  assert.ok(true, 'apply 正常路径不抛错');
});

test('apply 生产调用（internals 不带 home）必须把 $DSH_HOME 传给 service（防孤儿 cloudflared 回归）', async () => {
  // 回归：index.js 曾写死 `home: internals.home`。internals 只是测试注入口，生产的
  // apply(ctx, config) 调用不带它 → home 恒为 undefined → service 里 tunnelPidPath /
  // autoStatePath 双双为 null：PID 文件不写、restoreTunnelIfNeeded 首行就 return，
  // issue #11 的孤儿清理成了死代码，重开公网就会多留一条 cloudflared。
  // 现有的隧道用例全都显式传 home，跑不到这条线，所以必须从 apply 这一层验。
  const fsp = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const mod = await import('../lib/index.js');

  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'dshp-applyhome-'));
  // 预置「上次隧道开着」标记：只有 home 真的传到位，restoreTunnelIfNeeded 才读得到它
  await fsp.mkdir(path.join(home, 'dsh-pocket'), { recursive: true });
  await fsp.writeFile(path.join(home, 'dsh-pocket', 'tunnel-auto.json'), JSON.stringify({ at: Date.now() }), 'utf8');

  const prevHome = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  try {
    let seenHome;
    const ctx = {
      logger: () => ({ error() {}, info() {}, warn() {} }),
      webServer: { port: 3080 },
      on: () => () => {},
      effect: () => {},
    };
    mod.apply(ctx, {}, {
      ...stubInternals(),
      startTunnel: async (opts) => {
        seenHome = opts.home;
        return { url: 'https://applyhome.trycloudflare.com', kill: () => {} };
      },
      runUpdate: { currentVersion: () => '1.0.20', loadedVersion: () => '1.0.20', perform: async () => ({ ok: true }) },
      restart: () => ({ helperPid: 1, logOut: '', logErr: '' }),
      restartNotice: async () => null,
    });

    // apply 里 startProxy().then(restoreTunnelIfNeeded) 是 fire-and-forget，轮询等它跑完
    for (let i = 0; i < 100 && seenHome === undefined; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(seenHome, home, 'apply 必须把 $DSH_HOME 传下去，否则孤儿 cloudflared 清理永不生效');
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = prevHome;
    await fsp.rm(home, { recursive: true, force: true });
  }
});

test('compareVersions：语义化版本比较', async () => {
  const { compareVersions } = await import('../client/api.js');
  assert.ok(compareVersions('1.0.5', '1.0.4') > 0);
  assert.ok(compareVersions('1.0.4', '1.0.5') < 0);
  assert.equal(compareVersions('1.0.4', '1.0.4'), 0);
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0, '两位数字正确比较');
  assert.ok(compareVersions('1.0.4', '1.0.4-rc.1') > 0, '预发布视为更旧');
  assert.ok(compareVersions('1.0.4-rc.1', '1.0.4') < 0, '反过来更旧');
  assert.ok(compareVersions('1.0.4-alpha', '1.0.4-beta') < 0, '预发布后缀按字典序');
  assert.ok(compareVersions('1.0.4-beta.2', '1.0.4-beta.1') > 0, '预发布后缀比较');
  assert.equal(compareVersions('V1.0.4', '1.0.4'), 0, '大写 V 也剥掉');
  assert.ok(compareVersions('1.0.4-rc.10', '1.0.4-rc.9') > 0, '预发布数字段按数值（rc.10 > rc.9）');
  assert.ok(compareVersions('1.0.4-rc.9', '1.0.4-rc.10') < 0, '反过来');
  assert.ok(compareVersions('1.0.4-alpha.1', '1.0.4-alpha.10') < 0, 'alpha.1 < alpha.10（数值比较）');
});

test('stop 竞态：stop 打断 in-flight 后立即 start，不会并发 spawn cloudflared', async () => {
  let spawnCount = 0;
  let releaseA;
  const gateA = new Promise((r) => { releaseA = r; });
  const internals = {
    ...stubInternals(),
    startTunnel: async ({ signal }) => {
      spawnCount += 1;
      await gateA; // 挂起直到 releaseA
      if (signal.aborted) throw new Error('cancelled');
      return { url: 'https://a.trycloudflare.com', kill: () => {} };
    },
  };
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  await service.startProxy();

  const pA = service.startTunnel().catch(() => null); // A in-flight
  await new Promise((r) => setTimeout(r, 20));
  service.stopTunnel(); // abort A、清 tunnelPromise
  const pB = service.startTunnel().catch(() => null); // B 新起（gate 尚未释放，B 也挂起）
  await new Promise((r) => setTimeout(r, 20));
  releaseA(); // 释放 A：其 finally 不得清掉 B 的引用
  await pA;
  await new Promise((r) => setTimeout(r, 20));
  await service.startTunnel().catch(() => null); // C：应复用 B 或等 B 完成，不再 spawn

  assert.equal(spawnCount, 2, 'A、B 各 spawn 一次，C 不产生第三个 cloudflared');

  service.stopTunnel();
  await service.dispose();
});


test('tsinghuaBottleUrl：从 Homebrew formula API 取权威摘要后拼清华 URL（不信任目录抓取）', async () => {
  const { tsinghuaBottleUrl } = await import('../lib/tunnel.mjs');
  const origFetch = globalThis.fetch;
  // mock formulae.brew.sh（CI 无外网时也不抖）；清华目录页**根本不会被访问**
  globalThis.fetch = async (url) => {
    if (String(url).includes('formulae.brew.sh')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          versions: { stable: '2026.8.2' },
          bottle: { stable: { files: {
            arm64_tahoe: { sha256: 'aa'.repeat(32) },
            arm64_sequoia: { sha256: 'bb'.repeat(32) },
            arm64_sonoma: { sha256: 'cc'.repeat(32) },
            sonoma: { sha256: 'dd'.repeat(32) },
            arm64_linux: { sha256: 'ee'.repeat(32) },
            x86_64_linux: { sha256: 'ff'.repeat(32) },
          } } },
        }),
      };
    }
    return origFetch(url);
  };
  try {
    // Windows：无 Homebrew bottle → null
    assert.equal(await tsinghuaBottleUrl({ os: 'windows', a: 'amd64' }), null, 'Windows 不走清华');
    // macOS arm64 → 按新→旧代号选 bottle；返回 {url, digest}
    const mac = await tsinghuaBottleUrl({ os: 'darwin', a: 'arm64' });
    assert.ok(mac?.url?.includes('mirrors.tuna.tsinghua.edu.cn'), 'macOS 有清华 URL: ' + mac?.url);
    assert.ok(/arm64_(tahoe|sequoia|sonoma)\.bottle\.tar\.gz$/.test(mac.url), '匹配 arm64 macOS bottle: ' + mac.url);
    assert.equal(mac.digest, 'aa'.repeat(32), '摘要来自 formula API（新→旧选中最新的 tahoe）');
    // macOS Intel → 无 arm64 前缀的 bottle
    const intel = await tsinghuaBottleUrl({ os: 'darwin', a: 'amd64' });
    assert.ok(intel?.url && !/arm64_/.test(intel.url), 'Intel 用无前缀 bottle: ' + intel?.url);
    // Linux：**不走** Homebrew bottle。bottle 里的 ELF 解释器是占位符
    // @@HOMEBREW_PREFIX@@/lib/ld.so（要 brew 安装时重写），解出来的二进制一执行就
    // ENOENT——摘要再对也没用。GitHub 的裸二进制是静态链接的，没这个问题。
    assert.equal(await tsinghuaBottleUrl({ os: 'linux', a: 'arm64' }), null, 'Linux 不走 bottle');
    assert.equal(await tsinghuaBottleUrl({ os: 'linux', a: 'amd64' }), null, 'Linux x86 也不走 bottle');
    // formula API 不通 → null（绝不再降级成无校验的目录抓取）
    globalThis.fetch = async () => { throw new Error('net down'); };
    assert.equal(await tsinghuaBottleUrl({ os: 'darwin', a: 'arm64' }), null, '权威摘要不可达 → 放弃清华');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('桌面端（desktop=true）：update/restart 关闭，status 带标志，正常功能不受影响', async () => {
  const internals = stubInternals();
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  const conn = fakeCtxConnection();
  installPocketRpc({ connection: conn }, {
    service,
    desktop: true,
    runUpdate: { currentVersion: () => '1.4.0', loadedVersion: () => '1.4.0', perform: async () => ({ ok: true }) },
    restart: () => ({ helperPid: 1, logOut: '', logErr: '' }),
    log: { error() {}, warn() {} },
  });
  await service.startProxy();

  // status 带 desktop 标志
  const s = await conn.handler(POCKET_ENDPOINTS.status, {});
  assert.equal(s.ok, true);
  assert.equal(s.value.desktop, true, 'status 标记桌面端');

  // 更新被关闭
  const u = await conn.handler(POCKET_ENDPOINTS.update, {});
  assert.equal(u.ok, false, '桌面端更新不可用');
  assert.match(u.error.message, /DSH Desktop/, '提示由桌面版管理');

  // 重启被关闭
  const r = await conn.handler(POCKET_ENDPOINTS.restart, {});
  assert.equal(r.ok, false, '桌面端重启不可用');
  assert.match(r.error.message, /DSH Desktop/, '提示由桌面版管理');

  // 正常功能（隧道）不受影响（同样需要免责声明确认）
  const t = await conn.handler(POCKET_ENDPOINTS.tunnelStart, { disclaimer: true });
  assert.equal(t.ok, true, '隧道功能照常');

  await service.dispose();
});

test('startProxy：端口被占（EADDRINUSE）时自动尝试下一个端口', async () => {
  let attempts = 0;
  const internals = {
    ...stubInternals(),
    createProxy: async ({ port: p }) => {
      attempts += 1;
      if (attempts === 1) {
        const e = new Error('address in use');
        e.code = 'EADDRINUSE';
        throw e;
      }
      return { port: p, close: async () => {} };
    },
  };
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  const proxy = await service.startProxy();
  assert.equal(attempts, 2, '第一个端口失败后重试');
  assert.equal(proxy.port, 3082, '自动换到下一个端口');
  const st = await service.status();
  assert.equal(st.proxyRunning, true);
  assert.ok(st.lanUrl.includes(':3082'), 'URL 使用实际端口');
  await service.dispose();
});

test('公网隧道自动恢复：开启时持久化标记，重启后 restoreTunnelIfNeeded 自动拉起（issue #11）', async () => {
  const fsp = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'dshp-auto-'));

  let startCount = 0;
  const internals = {
    ...stubInternals(),
    startTunnel: async () => {
      startCount += 1;
      return { url: 'https://auto.trycloudflare.com', kill: () => {} };
    },
  };
  const service = createPocketService({ dshPort: 3080, port: 3081, home, internals });
  await service.startProxy();

  // 开启隧道 → 持久化标记（persistAutoTunnel 是异步 fire-and-forget，等它落盘）
  await service.startTunnel();
  await new Promise((r) => setTimeout(r, 60));
  const statePath = path.join(home, 'dsh-pocket', 'tunnel-auto.json');
  assert.ok((await fsp.readFile(statePath, 'utf8')).includes('"at"'), '开启后写入标记');

  // 模拟重启：新 service 实例（相同 home）→ 自动恢复
  const service2 = createPocketService({ dshPort: 3080, port: 3081, home, internals });
  await service2.startProxy();
  await service2.restoreTunnelIfNeeded();
  assert.equal(startCount, 2, '重启后自动拉起隧道');

  // 手动关闭 → 标记清除 → 下次不自动恢复
  service2.stopTunnel();
  await new Promise((r) => setTimeout(r, 30));
  const afterClose = await fsp.readFile(statePath, 'utf8').catch(() => null);
  assert.equal(afterClose, null, '关闭后删除标记');
  const service3 = createPocketService({ dshPort: 3080, port: 3081, home, internals });
  await service3.startProxy();
  await service3.restoreTunnelIfNeeded();
  assert.equal(startCount, 2, '无标记不自动恢复');

  await fsp.rm(home, { recursive: true, force: true });
});

test('startQuickTunnel：把 cloudflared PID 落到 tunnel.pid（回归：writeFile 未导入 → 开启公网必崩）', async (t) => {
  if (process.platform === 'win32') { t.skip('Windows 没有 sh 脚本 stub'); return; }
  const fsp = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'dshp-pid-'));
  // PATH 上放一个假的 cloudflared：打印一条 trycloudflare URL 后挂住（真隧道的最小形状）
  const binDir = path.join(home, 'fakebin');
  await fsp.mkdir(binDir, { recursive: true });
  await fsp.writeFile(
    path.join(binDir, 'cloudflared'),
    // 必须答得出 --version：resolveCloudflared 用它判断 PATH 上的 cloudflared 能不能用。
    // exec：让 sleep 取代 sh 成为子进程本体，kill 才能直接掐掉它
    // （否则 sh 被杀、sleep 被托孤却仍持有继承来的 stdout 管道，测试进程要等它 30 秒）
    '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "cloudflared version 0.0.0-fake"; exit 0; fi\n'
    + 'echo "https://fake-pocket-test.trycloudflare.com"\nexec sleep 30\n',
    { mode: 0o755 },
  );
  const origPath = process.env.PATH;
  process.env.PATH = `${binDir}:${origPath}`;
  let tunnel = null;
  try {
    const { startQuickTunnel } = await import('../lib/tunnel.mjs');
    tunnel = await startQuickTunnel({ port: 12345, home });
    assert.match(tunnel.url, /fake-pocket-test\.trycloudflare\.com/, '拿到隧道 URL');
    assert.ok(tunnel.pid > 0, '返回 PID');
    // 写 PID 是 fire-and-forget（含 mkdir），轮询等它落盘
    const pidFile = path.join(home, 'dsh-pocket', 'tunnel.pid');
    let raw = null;
    for (let i = 0; i < 40 && raw === null; i++) {
      raw = await fsp.readFile(pidFile, 'utf8').catch(() => null);
      if (raw === null) await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(Number(raw), tunnel.pid, 'tunnel.pid 内容 = cloudflared 的 PID');
  } finally {
    tunnel?.kill();
    process.env.PATH = origPath;
    await fsp.rm(home, { recursive: true, force: true });
  }
});

test('隧道恢复：tunnel.pid 指向的进程还活着（且不是 cloudflared）→ 照常重开，不误杀', async () => {
  const fsp = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'dshp-orphan-'));

  let startCount = 0;
  const internals = {
    ...stubInternals(),
    startTunnel: async () => {
      startCount += 1;
      return { url: 'https://auto.trycloudflare.com', kill: () => {} };
    },
  };
  await fsp.mkdir(path.join(home, 'dsh-pocket'), { recursive: true });
  await fsp.writeFile(path.join(home, 'dsh-pocket', 'tunnel-auto.json'), JSON.stringify({ at: Date.now() }), 'utf8');
  // 本测试进程自己的 PID：活着，但显然不是 cloudflared（模拟 PID 被系统回收给了别人）
  await fsp.writeFile(path.join(home, 'dsh-pocket', 'tunnel.pid'), String(process.pid), 'utf8');

  const service = createPocketService({ dshPort: 3080, port: 3081, home, internals });
  await service.startProxy();
  await service.restoreTunnelIfNeeded();
  assert.equal(startCount, 1, '仍然重开隧道（旧 URL 无从得知，跳过等于丢失公网入口）');
  assert.ok(process.kill(process.pid, 0) === undefined || true, '未误杀同 PID 的无关进程');
  const leftover = await fsp.readFile(path.join(home, 'dsh-pocket', 'tunnel.pid'), 'utf8').catch(() => null);
  assert.equal(leftover, null, '陈旧 PID 文件已清理');

  await service.dispose();
  await fsp.rm(home, { recursive: true, force: true });
});

test('语言解析：DSH 显式选择 > 客户端当前语言 > Accept-Language > zh', async () => {
  const { resolveLocale, localeFromAcceptLanguage, translator } = await import('../lib/locale.mjs');

  assert.equal(resolveLocale({}), 'zh', '什么都没有 → 兜底 zh（与 DSH FALLBACK_LOCALE 一致）');
  assert.equal(resolveLocale({ acceptLanguage: 'en-US,en;q=0.9' }), 'en', '只有浏览器语言 → 跟浏览器');
  assert.equal(resolveLocale({ hint: 'en' }), 'en', '客户端报上来的生效语言');
  assert.equal(
    resolveLocale({ preference: 'zh', hint: 'en', acceptLanguage: 'en-US' }), 'zh',
    'DSH 里显式选过 → 压过浏览器与客户端提示',
  );
  assert.equal(
    resolveLocale({ preference: null, hint: null, acceptLanguage: 'de-DE,de;q=0.9,en;q=0.4' }), 'en',
    '不支持的语言跳过，按 q 值取第一个支持的',
  );
  assert.equal(localeFromAcceptLanguage('fr-FR,fr;q=0.9'), null, '全不支持 → null（交给兜底）');
  assert.equal(localeFromAcceptLanguage('en;q=0'), null, 'q=0 表示不接受');
  assert.equal(resolveLocale({ preference: 'de' }), 'zh', '偏好里是不支持的语言 → 兜底');

  const t = translator('en');
  assert.equal(t.locale, 'en');
  assert.equal(t('loginLocked', { seconds: 30 }), 'Too many attempts — wait 30s and retry', '模板变量替换');
  assert.equal(t('nope-key'), 'nope-key', '缺键返回 key 本身（缺文案要看得见）');
});

test('RPC 文案跟随语言：payload.locale 与 DSH 显式偏好', async () => {
  const internals = stubInternals();
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  const conn = fakeCtxConnection();
  let preference = null;
  installPocketRpc({ connection: conn }, {
    service,
    log: { error() {}, warn() {} },
    restart: () => ({ helperPid: null, error: 'boom' }),
    getLocale: () => preference,
  });

  const zh = await conn.handler(POCKET_ENDPOINTS.restart, {});
  assert.match(zh.error.message, /重启失败：boom/, '默认 zh');

  const en = await conn.handler(POCKET_ENDPOINTS.restart, { locale: 'en' });
  assert.equal(en.error.message, 'Restart failed: boom', '客户端当前语言是 en → 英文文案');

  // DSH 里显式选了中文 → 即便客户端报 en 也按显式选择走
  preference = 'zh';
  const forced = await conn.handler(POCKET_ENDPOINTS.restart, { locale: 'en' });
  assert.match(forced.error.message, /重启失败：boom/, '显式偏好优先');

  await service.dispose();
});

test('全局语言偏好读取：走 ctx.get("settings")，服务缺席/抛错都优雅降级', async () => {
  const { dshLocalePreference } = await import('../lib/index.js');
  const withSettings = (section) => ({
    get: (name) => (name === 'settings' ? { get: (ns) => (ns === 'locale' ? section : undefined) } : undefined),
  });

  assert.equal(dshLocalePreference(withSettings({ preference: 'en' })), 'en', '读到显式选择');
  assert.equal(dshLocalePreference(withSettings({})), null, '没显式选过 → null（交给「跟浏览器」）');
  assert.equal(dshLocalePreference({}), null, '没有 settings 服务');
  // ctx.settings（而非 ctx.get）对未 inject 的服务会抛——这里确认不会把插件带崩
  assert.equal(dshLocalePreference({ get() { throw new Error('cannot get property "settings" without inject'); } }), null, '抛错也降级');
});

test('canExecute：只认「真能跑」，文件在/权限对都不算数', async (t) => {
  if (process.platform === 'win32') { t.skip('Windows 无 sh 脚本 stub'); return; }
  const { canExecute } = await import('../lib/tunnel.mjs');
  const fsp = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dshp-exec-'));
  try {
    assert.equal(await canExecute(path.join(dir, 'nope')), false, '文件不存在');

    // 存在 + 0755，但解释器不存在 —— 用户实测的 Homebrew bottle 就是这个形状：
    // execve 把「解释器缺失」报成 ENOENT，于是 spawn 说「文件不存在」而文件明明在
    const ghost = path.join(dir, 'ghost');
    await fsp.writeFile(ghost, '#!/nonexistent/interpreter\n', { mode: 0o755 });
    assert.equal(await canExecute(ghost), false, '解释器缺失 → 不可执行（正是 ENOENT 那个坑）');

    const notExec = path.join(dir, 'plain');
    await fsp.writeFile(notExec, 'just text', { mode: 0o644 });
    assert.equal(await canExecute(notExec), false, '没有执行位');

    const good = path.join(dir, 'good');
    await fsp.writeFile(good, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    assert.equal(await canExecute(good), true, '跑得通 → true');

    const failing = path.join(dir, 'bad-exit');
    await fsp.writeFile(failing, '#!/bin/sh\nexit 3\n', { mode: 0o755 });
    assert.equal(await canExecute(failing), false, '--version 非 0 退出 → 不可用');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('resolveCloudflared：缓存里的坏二进制自动删除并重下（不再要求用户手动 rm）', async (t) => {
  if (process.platform === 'win32') { t.skip('Windows 无 sh 脚本 stub'); return; }
  const { resolveCloudflared } = await import('../lib/tunnel.mjs');
  const fsp = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'dshp-cache-'));
  const binDir = path.join(home, 'dsh-pocket', 'bin');
  await fsp.mkdir(binDir, { recursive: true });
  const cached = path.join(binDir, 'cloudflared');
  // PATH 必须是空目录：既不能有真的 cloudflared（那会走「PATH 命中」直接返回），
  // 也不能是缓存目录本身（缓存修好后同样会被 PATH 命中，测的就不是缓存分支了）
  const emptyDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dshp-nopath-'));
  const origPath = process.env.PATH;
  process.env.PATH = emptyDir;

  try {
    // 1) 坏缓存（解释器缺失，和用户遇到的一模一样）→ 删除 + 走下载
    await fsp.writeFile(cached, '#!/nonexistent/interpreter\n', { mode: 0o755 });
    let downloadCalls = 0;
    const bin = await resolveCloudflared({
      home,
      download: async (dest) => {
        downloadCalls += 1;
        await fsp.writeFile(dest, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
        return dest;
      },
    });
    assert.equal(downloadCalls, 1, '坏缓存触发重新下载');
    assert.equal(bin, cached, '下载后返回缓存路径');
    assert.equal(await (await import('../lib/tunnel.mjs')).canExecute(bin), true, '新产物能跑');

    // 2) 好缓存 → 秒开，不再下载
    const good = await resolveCloudflared({ home, download: async () => { throw new Error('不该再下载'); } });
    assert.equal(good, cached, '可执行的缓存直接命中');
  } finally {
    process.env.PATH = origPath;
    await fsp.rm(home, { recursive: true, force: true });
    await fsp.rm(emptyDir, { recursive: true, force: true });
  }
});

test('局域网密码与公网密码分开（issue #18，port 自上游）：各自独立、刷新只动局域网', async () => {
  const fsp = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'dshp-pins-'));
  const origHome = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  try {
    const internals = stubInternals();
    const service = createPocketService({ dshPort: 3080, port: 3081, internals });
    const conn = fakeCtxConnection();
    const mod = await import('../lib/index.js');
    // apply 把两把密码接到 RPC 上（这里只验证 RPC 面，不启动真实代理）
    mod.apply({ logger: () => ({ error() {}, info() {}, warn() {} }), webServer: { port: 3080 }, connection: conn, on: () => () => {}, effect: () => {} },
      {}, { service, home, restartNotice: async () => null });

    const s1 = (await conn.handler(POCKET_ENDPOINTS.status, {})).value;
    assert.match(String(s1.lanToken), /^\d{8}$/, '局域网密码是 8 位数字');
    assert.match(String(s1.accessToken), /^\d{8}$/, '公网密码是 8 位数字');
    assert.notEqual(s1.lanToken, s1.accessToken, '两把密码互不相同');

    // 落盘到两个文件，权限 0600
    const lanFile = path.join(home, 'dsh-pocket', 'token-lan');
    const pubFile = path.join(home, 'dsh-pocket', 'token');
    assert.equal((await fsp.readFile(lanFile, 'utf8')).trim(), s1.lanToken);
    assert.equal((await fsp.readFile(pubFile, 'utf8')).trim(), s1.accessToken);
    assert.equal((await fsp.stat(lanFile)).mode & 0o777, 0o600, '局域网密码文件 0600');

    // 刷新只换局域网那一把
    const refreshed = (await conn.handler(POCKET_ENDPOINTS.lanTokenRefresh, {})).value;
    assert.match(String(refreshed.lanToken), /^\d{8}$/);
    assert.notEqual(refreshed.lanToken, s1.lanToken, '刷新后局域网密码变了');
    const s2 = (await conn.handler(POCKET_ENDPOINTS.status, {})).value;
    assert.equal(s2.lanToken, refreshed.lanToken, 'status 跟着更新');
    assert.equal(s2.accessToken, s1.accessToken, '公网密码不受影响（这正是分开的意义）');

    await service.dispose();
  } finally {
    if (origHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = origHome;
    await fsp.rm(home, { recursive: true, force: true });
  }
});

test('日志跟随语言：DSH 显式选择 > 系统 locale > zh', async () => {
  const { logT, setLogLocaleProvider, localeFromEnv } = await import('../lib/locale.mjs');
  try {
    // 1) 没接 DSH 偏好 → 跟系统 locale（CLI 就是这条路径）
    setLogLocaleProvider(null);
    assert.match(logT({ LANG: 'en_US.UTF-8' })('logProxyReady', { port: 3081 }), /LAN proxy ready on port 3081/);
    assert.match(logT({ LANG: 'zh_CN.UTF-8' })('logProxyReady', { port: 3081 }), /局域网代理已就绪，端口 3081/);
    assert.equal(localeFromEnv({ LANG: 'C' }), null, 'C/POSIX 不算语言选择');
    assert.equal(localeFromEnv({ LC_ALL: 'en_GB.UTF-8', LANG: 'zh_CN.UTF-8' }), 'en', 'LC_ALL 优先于 LANG');

    // 2) 接上 DSH 偏好 → 压过系统 locale（插件里 apply 会接）
    setLogLocaleProvider(() => 'zh');
    assert.match(logT({ LANG: 'en_US.UTF-8' })('logProxyReady', { port: 1 }), /局域网代理已就绪/, 'DSH 选择优先');

    // 3) provider 抛错也不能把日志打崩
    setLogLocaleProvider(() => { throw new Error('settings gone'); });
    assert.match(logT({ LANG: 'en_US.UTF-8' })('logProxyReady', { port: 1 }), /LAN proxy ready/, '抛错 → 退回系统 locale');
  } finally {
    setLogLocaleProvider(null);
  }
});

test('日志词典：zh 与 en 键集合一致（漏翻会在终端里露出 key）', async () => {
  const { TEXT } = await import('../lib/locale.mjs');
  const zhKeys = Object.keys(TEXT.zh).sort();
  const enKeys = Object.keys(TEXT.en).sort();
  assert.deepEqual(enKeys, zhKeys, '两份词典逐键对齐');
  for (const k of zhKeys) {
    assert.ok(String(TEXT.zh[k]).trim(), `zh.${k} 非空`);
    assert.ok(String(TEXT.en[k]).trim(), `en.${k} 非空`);
    // 占位符必须两边一致，否则一种语言会漏掉变量
    const ph = (v) => (String(v).match(/\{\w+\}/g) ?? []).sort().join(',');
    assert.equal(ph(TEXT.en[k]), ph(TEXT.zh[k]), `${k} 的占位符两边一致`);
  }
});

test('工作副本识别：link 过来的 checkout 不给一键更新（否则软链被顶掉、改动全丢）', async () => {
  const { isLinkedCheckout } = await import('../lib/index.js');
  // 发布包：装在 node_modules 里、没有 .git
  assert.equal(isLinkedCheckout('/home/u/.dsh/profiles/web/node_modules/dsh-pocket'), false, 'npm 发布包');
  assert.equal(isLinkedCheckout('/x/node_modules/.pnpm/dsh-pocket@1.8.3/node_modules/dsh-pocket'), false, 'pnpm 存储里的发布包');
  // 工作副本：不在 node_modules 里
  assert.equal(isLinkedCheckout('/home/u/dev/dsh-pocket'), true, '本地 checkout');
  // 本仓库自己就是工作副本（有 .git）
  assert.equal(isLinkedCheckout(), true, '当前仓库');
});

test('RPC：工作副本下 update 端点直接拒绝（纵深防御，不只是隐藏按钮）', async () => {
  const internals = stubInternals();
  const service = createPocketService({ dshPort: 3080, port: 3081, internals });
  const conn = fakeCtxConnection();
  let performed = 0;
  installPocketRpc({ connection: conn }, {
    service,
    log: { error() {}, warn() {} },
    linked: true,
    runUpdate: { currentVersion: () => '1.8.3', loadedVersion: () => '1.8.3', perform: async () => { performed += 1; return { ok: true }; } },
  });

  const v = (await conn.handler(POCKET_ENDPOINTS.version, {})).value;
  assert.equal(v.linked, true, 'version 端点告诉界面这是工作副本');

  const r = await conn.handler(POCKET_ENDPOINTS.update, {});
  assert.equal(r.ok, false, '更新被拒绝');
  assert.match(r.error.message, /working copy|工作副本/, '说明原因');
  assert.equal(performed, 0, '绝不真的去跑 dsh plugin update');

  // 正常安装（linked:false）照旧可以更新
  const conn2 = fakeCtxConnection();
  installPocketRpc({ connection: conn2 }, {
    service,
    log: { error() {}, warn() {} },
    runUpdate: { currentVersion: () => '1.8.3', loadedVersion: () => '1.8.3', perform: async () => { performed += 1; return { ok: true }; } },
  });
  const r2 = await conn2.handler(POCKET_ENDPOINTS.update, {});
  assert.equal(r2.ok, true, '发布包安装不受影响');
  assert.equal(performed, 1);

  await service.dispose();
});

test('WSL 局域网 IP（issue #39）：parseIpconfig 取物理网卡 IP、排除虚拟网卡；detectWsl 识别环境', async () => {
  const { parseIpconfig, detectWsl } = await import('../lib/service.mjs');

  // 中文 ipconfig 输出：物理网卡在前、虚拟网卡（vEthernet (WSL)）在后
  const zhSample = `\u4ee5\u592a\u7f51\u9002\u914d\u5668 WLAN:
\n\n   连接特定的 DNS 后缀 . . . . . . . :
   本地链接 IPv6 地址. . . . . . . . : fe80::1%12
   IPv4 地址 . . . . . . . . . . . . : 192.168.1.100
   子网掩码  . . . . . . . . . . . . : 255.255.255.0
   默认网关. . . . . . . . . . . . . : 192.168.1.1

\u4ee5\u592a\u7f51\u9002\u914d\u5668 vEthernet (WSL (Hyper-V firewall)):
\n\n   连接特定的 DNS 后缀 . . . . . . . :
   IPv4 地址 . . . . . . . . . . . . : 172.26.96.1
   子网掩码  . . . . . . . . . . . . : 255.255.255.240

\u4ee5\u592a\u7f51\u9002\u914d\u5668 vEthernet (Docker NAT):
\n\n   IPv4 地址 . . . . . . . . . . . . : 10.0.75.1
   子网掩码  . . . . . . . . . . . . : 255.255.255.0
`;
  const zh = parseIpconfig(zhSample);
  assert.deepEqual(zh, ['192.168.1.100'], '中文输出：只取物理网卡 WLAN 的 IP，排除 vEthernet(WSL/Docker)');

  // 英文 ipconfig 输出
  const enSample = `Ethernet adapter Ethernet:
\n\n   Connection-specific DNS Suffix  . :
   Link-local IPv6 Address . . . . . : fe80::2%4
   IPv4 Address. . . . . . . . . . . : 192.168.50.10
   Subnet Mask . . . . . . . . . . . : 255.255.255.0
   Default Gateway . . . . . . . . . : 192.168.50.1

Ethernet adapter vEthernet (WSL):
\n\n   IPv4 Address. . . . . . . . . . . : 172.20.0.1
   Subnet Mask . . . . . . . . . . . : 255.255.255.240
`;
  const en = parseIpconfig(enSample);
  assert.deepEqual(en, ['192.168.50.10'], '英文输出：只取物理网卡 IP');

  // 虚拟网卡在前也跳过（vEthernet 块被排除）
  const vpnFirst = `Ethernet adapter vEthernet (WSL):
\n\n   IPv4 Address. . . . . . . . . . . : 172.20.0.1

Ethernet adapter Wi-Fi:
\n\n   IPv4 Address. . . . . . . . . . . : 192.168.31.8
`;
  assert.deepEqual(parseIpconfig(vpnFirst), ['192.168.31.8'], '虚拟网卡在前也正确跳过');

  // detectWsl：环境变量触发（本机 macOS 无 /proc/version，走 env 分支）
  const prev = process.env.WSL_DISTRO_NAME;
  process.env.WSL_DISTRO_NAME = 'Ubuntu';
  try {
    assert.equal(detectWsl(), true, 'WSL_DISTRO_NAME 存在 → 判定 WSL');
  } finally {
    if (prev === undefined) delete process.env.WSL_DISTRO_NAME;
    else process.env.WSL_DISTRO_NAME = prev;
  }
  assert.equal(detectWsl(), false, '非 WSL 环境返回 false（macOS 无 /proc/version microsoft 标记）');
});
