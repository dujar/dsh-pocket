// Telegram 机器人通道测试：真实链路（本地假 Telegram API + 真实 HTTP + 持久化），
// 不用 stub 顶替被测逻辑——之前的教训：全 stub 的测试会漏掉真实环境才出现的 bug。
// 桥（文本 → 一轮回复）的行为由 bot-bridge.test.js 覆盖；这里覆盖传输与生命周期。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createBotChannel,
  generatePairCode,
  PAIR_TTL_MS,
  TG_MESSAGE_MAX,
} from '../lib/bot.mjs';

/** BotFather 形状的合法 token。 */
const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw';

/** 时钟注入：测试里手动拨针（配对码过期等）。 */
function clock() {
  const now = { value: Date.now() };
  return {
    now: () => now.value,
    advance: (ms) => { now.value += ms; },
  };
}

/** 默认假桥：不可用（测默认拒绝与桥缺失路径）。 */
const deadBridge = { available: () => false, forget() {}, runTurn: async () => '' };

/**
 * 本地假 Telegram API：
 *   getMe → { ok:true, result:{ username } }
 *   sendMessage → 记录调用
 *   getUpdates → 弹出排队的更新批次，然后一直回空数组（循环快转）
 * failToken 时一律 401（token 校验失败路径）。
 */
async function fakeTelegram({ username = 'my_dsh_bot', failToken = false } = {}) {
  const sent = [];
  const updates = [];
  const server = createServer((req, res) => {
    const m = /^\/bot([^/]+)\/(\w+)/.exec(req.url);
    const json = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (!m) return json(404, { ok: false });
    const [, rawToken, method] = m;
    if (failToken || !decodeURIComponent(rawToken).includes(':')) {
      return json(401, { ok: false, description: 'Unauthorized' });
    }
    if (method === 'getMe') {
      return json(200, { ok: true, result: { id: 42, username, first_name: 'DSH' } });
    }
    if (method === 'sendMessage') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const p = JSON.parse(body);
        sent.push(p);
        json(200, { ok: true, result: { message_id: sent.length } });
      });
      return;
    }
    if (method === 'getUpdates') {
      const batch = updates.splice(0, updates.length);
      return json(200, { ok: true, result: batch });
    }
    return json(404, { ok: false, description: 'unknown method' });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    server,
    sent,
    push: (u) => updates.push(u),
    close: () => new Promise((r) => server.close(r)),
    url: `http://127.0.0.1:${server.address().port}`,
  };
}

/** 建通道的公共壳：独立 DSH_HOME + 假 API + 注入时钟/睡眠/桥。 */
async function makeChannel(tgApi, home, { clk = clock(), bridge = deadBridge } = {}) {
  return createBotChannel({
    home,
    bridge,
    log: { error() {}, warn() {}, info() {} },
    internals: {
      apiBase: tgApi.url,
      fetch,
      sleep: () => Promise.resolve(),
      // 序列化假随机源：每次调用都换值——这样「旧码已用」与「新码」才区分得开
      // （真实环境是 CSPRNG；测试里固定值会让新旧码同值，一次性作废测不出来）。
      randomInt: (() => {
        let n = 123456;
        return (_lo, hi) => { n = (n + 111_111) % (hi - _lo); return n; };
      })(),
      now: clk.now,
    },
  });
}

/** 组一条聊天消息（直接给 __handleMessage；update() 再包一层给 __handleUpdates）。 */
function msg(id, text, title = undefined) {
  return { chat: { id, type: 'private', ...(title ? { title } : { first_name: 'Bits', last_name: 'Slicer' }) }, text };
}

/** 把一条消息包成 Telegram update（批量处理入口用）。 */
let updateSeq = 1000;
function update(m) {
  return { update_id: updateSeq++, message: m };
}

/** 快捷建站 + 已配置 bot。 */
async function linkedBot(tgApi, home, opts = {}) {
  const bot = await makeChannel(tgApi, home, opts);
  await bot.setToken(TOKEN);
  return bot;
}

test('token 校验：格式错直接拒；Telegram 401 如实报错且不落盘', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    const bot = await makeChannel(tg, home);
    await assert.rejects(() => bot.setToken('nope'), /invalid bot token format/, '格式不对直接拒');
    assert.equal(bot.status().configured, false, '仍是未配置');

    const tgBad = await fakeTelegram({ failToken: true });
    try {
      const bad = await makeChannel(tgBad, home);
      await assert.rejects(() => bad.setToken(TOKEN), /token rejected/, '401 要如实上抛');
    } finally {
      await tgBad.close();
    }

    // 好路径:getMe 通过 → configured + username 落盘
    const s = await bot.setToken(TOKEN);
    assert.equal(s.configured, true);
    assert.equal(s.username, 'my_dsh_bot');
    const raw = JSON.parse(readFileSync(join(home, 'dsh-pocket', 'bot.json'), 'utf8'));
    assert.equal(raw.token, TOKEN);
    assert.equal(raw.username, 'my_dsh_bot');
    if (process.platform !== 'win32') {
      assert.equal(statSync(join(home, 'dsh-pocket', 'bot.json')).mode & 0o777, 0o600, '权限 0600');
    }
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('默认拒绝：未配对聊天只有 /start 一条路，问任务状态也只给配对指引', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    const bot = await linkedBot(tg, home);
    await bot.__handleMessage(msg(100, 'hello there'));
    assert.equal(tg.sent.length, 1);
    assert.match(tg.sent[0].text, /Not paired/, '英文指引在');
    assert.doesNotMatch(tg.sent[0].text, /running|idle/i, '不泄露运行态');
    tg.sent.length = 0;
    await bot.__handleMessage(msg(100, '/stop'));
    assert.match(tg.sent[0].text, /Not paired/, '/stop 同样被默认拒绝');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('配对：码错拒绝；码对即配对并作废一次性配对码；重启后配对关系保留', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    const bot = await linkedBot(tg, home);
    const code = bot.status().pairCode;
    assert.match(code, /^\d{6}$/, '设置页有码可发');
    assert.ok(bot.status().pairExpiresAt > Date.now(), '15 分钟有效');

    await bot.__handleMessage(msg(200, `/start ${code}`));
    assert.match(tg.sent[0].text, /Paired/, '配对成功回执');
    assert.equal(bot.status().chats.length, 1);
    assert.equal(bot.status().chats[0].id, 200);

    tg.sent.length = 0;
    await bot.__handleMessage(msg(201, `/start ${code}`));
    assert.match(tg.sent[0].text, /Wrong or expired/, '旧码已死（一次性）');

    const reborn = await makeChannel(tg, home); // 重启：从同一 HOME 读盘
    assert.equal(reborn.status().configured, true, 'token 从磁盘恢复');
    assert.equal(reborn.status().chats.length, 1, '配对关系从磁盘恢复');
    assert.equal(reborn.status().chats[0].title, 'Bits Slicer', '显示名持久化');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('配对码过期：时钟拨过 TTL 后 /start 判过期，下一次轮询自动换新', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  const clk = clock();
  try {
    const bot = await makeChannel(tg, home, { clk });
    await bot.setToken(TOKEN);
    const code = bot.status().pairCode; // 固定随机源 → 恒 123456
    clk.advance(PAIR_TTL_MS + 1000);
    await bot.__handleMessage(msg(300, `/start ${code}`));
    assert.match(tg.sent[0].text, /Wrong or expired/, '过期码被拒');
    void bot.status(); // 下一次轮询
    assert.ok(bot.status().pairExpiresAt > clk.now(), '新窗口生效');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('派活与回复：配对聊天发文本 → 桥收到原文+聊天名，回复经 sendMessage 回去；长回复按 4096 拆段', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    const turns = [];
    const script = ['short reply', 'x'.repeat(TG_MESSAGE_MAX * 2 + 5)]; // 第二条超长（2.5 段）
    const bridge = {
      available: () => true,
      forget() {},
      async runTurn({ chat, text }) {
        turns.push({ chatId: chat.id, title: chat.title, text });
        return script.shift() ?? '';
      },
    };
    const longReply = script[1];
    const bot = await linkedBot(tg, home, { bridge });
    const code = bot.status().pairCode;
    await bot.__handleMessage(msg(400, `/start ${code}`, 'Team Chat'));
    tg.sent.length = 0;

    await bot.__handleMessage(msg(400, 'run the tests please'));
    assert.deepEqual(turns[0], { chatId: 400, title: 'Team Chat', text: 'run the tests please' });
    assert.equal(tg.sent.length, 1);
    assert.equal(tg.sent[0].chat_id, 400);
    assert.equal(tg.sent[0].text, 'short reply');

    tg.sent.length = 0;
    await bot.__handleMessage(msg(400, 'long one'));
    assert.equal(turns[1].text, 'long one');
    assert.equal(tg.sent.length, 3, '超长回复拆成 3 段');
    assert.ok(tg.sent.every((m) => m.text.length <= TG_MESSAGE_MAX), '每段都不超过硬限');
    assert.equal(tg.sent.map((m) => m.text).join(''), longReply, '拆段后拼回与原文一致');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('忙碌闸：一轮没跑完时再来一条 → 拒收并提示 /stop；桥不被并发调用', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    let running = 0;
    let maxConcurrent = 0;
    const bridge = {
      available: () => true,
      forget() {},
      runTurn({ text }) {
        running += 1;
        maxConcurrent = Math.max(maxConcurrent, running);
        return new Promise((resolve) => setTimeout(() => { running -= 1; resolve(`done:${text}`); }, 30));
      },
    };
    const bot = await linkedBot(tg, home, { bridge });
    const code = bot.status().pairCode;
    await bot.__handleMessage(msg(410, `/start ${code}`));
    tg.sent.length = 0;

    const p1 = bot.__handleMessage(msg(410, 'first'));
    await bot.__handleMessage(msg(410, 'second')); // 第一轮还在跑
    await p1;
    assert.match(tg.sent.find((m) => /Previous task still running/.test(m.text))?.text ?? '', /\/stop/, '忙碌提示给出 /stop 出口');
    assert.equal(maxConcurrent, 1, '同一聊天绝不并发两轮');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('打断：进行中的一轮被 /stop 中止——不再回错误文案，桥侧 signal 已 abort', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    let observedSignal = null;
    const bridge = {
      available: () => true,
      forget() {},
      runTurn({ signal, text }) {
        observedSignal = signal;
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => resolve(`done:${text}`), 5000); // 没人打断的话 5 秒后才完成
          signal.addEventListener('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('interrupted'), { interrupted: true })); });
        });
      },
    };
    const bot = await linkedBot(tg, home, { bridge });
    const code = bot.status().pairCode;
    await bot.__handleMessage(msg(420, `/start ${code}`));
    tg.sent.length = 0;

    const turn = bot.__handleMessage(msg(420, 'slow task'));
    await new Promise((r) => setTimeout(r, 20)); // 等它进桥
    await bot.__handleMessage(msg(420, '/stop'));
    await turn; // 打断后安静收尾：不抛错、不发 ❌
    assert.equal(observedSignal.aborted, true, '桥收到的 signal 已 abort');
    assert.equal(tg.sent.some((m) => m.text.startsWith('❌')), false, '用户主动打断不算故障');
    assert.equal(tg.sent.filter((m) => m.text.includes('Interrupted')).length, 1, '一次「已打断」回执');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('命令面：/stop 无任务时如实说闲着；/new 回执下条开新话题', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    const bot = await linkedBot(tg, home);
    const code = bot.status().pairCode;
    await bot.__handleMessage(msg(500, `/start ${code}`));
    tg.sent.length = 0;
    await bot.__handleMessage(msg(500, '/stop'));
    assert.match(tg.sent[0].text, /Nothing is running/, '没任务时 /stop 如实说');
    tg.sent.length = 0;
    await bot.__handleMessage(msg(500, '/new'));
    assert.match(tg.sent[0].text, /fresh topic/, '/new 回执');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('桥不可用：配对聊天发文本得到如实说明，而不是静默吞掉', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    const bot = await linkedBot(tg, home);
    const code = bot.status().pairCode;
    await bot.__handleMessage(msg(430, `/start ${code}`));
    tg.sent.length = 0;
    await bot.__handleMessage(msg(430, 'hello?'));
    assert.match(tg.sent[0].text, /subagents/, '如实说明缺 subagents 服务');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('解除配对：unlink 后该聊天立即回到默认拒绝', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    const bot = await linkedBot(tg, home);
    const code = bot.status().pairCode;
    await bot.__handleMessage(msg(440, `/start ${code}`));
    assert.equal(bot.unlink(440).chats.length, 0, '列表清空');
    tg.sent.length = 0;
    await bot.__handleMessage(msg(440, 'still there?'));
    assert.match(tg.sent[0].text, /Not paired/, '立即失效');
    assert.throws(() => bot.unlink(440), /not paired/, '重复解除报错给 RPC 层');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('长轮询循环与批量处理：更新逐条处理、偏移量推进；start/stop 幂等', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-'));
  try {
    const bot = await linkedBot(tg, home);
    const code = bot.status().pairCode;
    await bot.__handleMessage(msg(600, `/start ${code}`));
    tg.sent.length = 0;

    const batch = [msg(700, '/new'), msg(701, 'hello'), msg(702, '/stop')];
    await bot.__handleUpdates(batch.map(update));
    assert.equal(tg.sent.length, 3, '三条消息各得一条回复（含默认拒绝提示）');

    // 循环本体：推一批进假 API → start() 后应被取走处理
    tg.push({ update_id: 900, message: { chat: { id: 600, type: 'private' }, text: '/new' } });
    const s = bot.start();
    assert.equal(s.running, true);
    assert.equal(bot.start().running, true, '幂等：重复 start 不炸');
    await new Promise((r) => setTimeout(r, 50)); // 给循环一圈机会
    bot.stop();
    assert.equal(bot.status().running, false, '停止后回 configured 态');
    bot.stop(); // 幂等：重复 stop 不炸
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('生成器：6 位前导零保留', () => {
  for (let i = 0; i < 64; i++) {
    const c = generatePairCode((lo, hi) => i % (hi - lo));
    assert.match(c, /^\d{6}$/);
  }
});

// ── RPC 层：设置页 ⇄ Host 的机器人配置面（web-rpc.js 接线）──────────────

function fakeCtxConnection() {
  let handler = null;
  const handle = (channel, fn) => {
    handler = fn;
    return () => { handler = null; };
  };
  return { rpc: { handle }, get handler() { return handler; } };
}

test('RPC：bot.* 端点走真实通道——token 永不出主机，未接 bot 时明确失败', async () => {
  const tg = await fakeTelegram();
  const home = mkdtempSync(join(tmpdir(), 'dshp-bot-rpc-'));
  try {
    const bot = await makeChannel(tg, home);
    const conn = fakeCtxConnection();
    const { installPocketRpc } = await import('../lib/web-rpc.js');
    const { POCKET_RPC_CHANNEL } = await import('../client/api.js');
    installPocketRpc({ connection: conn }, {
      service: { status: async () => ({}) },
      log: { error() {}, warn() {} },
      bot,
    });
    const call = async (endpoint, payload = {}) => conn.handler(endpoint, payload);
    // setToken → ok；回包里绝无 token 字段
    const linked = await call('bot.setToken', { token: TOKEN });
    assert.equal(linked.ok, true);
    assert.equal(linked.value.configured, true);
    assert.equal(linked.value.username, 'my_dsh_bot');
    assert.ok(!JSON.stringify(linked).includes(TOKEN), 'token 不出现在任何响应里');

    // pairRefresh → 新码；status 读得到
    const r1 = await call('bot.pairRefresh', {});
    assert.match(r1.value.pairCode, /^\d{6}$/);
    const st = await call('bot.status', {});
    assert.equal(st.value.running, false);
    assert.deepEqual(st.value.chats, []);

    // start/stop 幂等往返
    const started = await call('bot.start', {});
    assert.equal(started.value.running, true);
    const stopped = await call('bot.stop', {});
    assert.equal(stopped.value.running, false);

    // 未配对的聊天解除 → 明确失败（bad-request）
    const badUnlink = await call('bot.unlink', { chatId: 999 });
    assert.equal(badUnlink.ok, false);
    assert.equal(badUnlink.error.code, 'bad-request');

    // 没接 bot 的环境：端点如实报「不可用」，不假装成功
    const conn2raw = fakeCtxConnection();
    installPocketRpc({ connection: conn2raw }, { service: { status: async () => ({}) }, log: { error() {}, warn() {} } });
    const noBot = await conn2raw.handler('bot.status', {});
    assert.equal(noBot.ok, false, 'bot 未接线时明确失败');
  } finally {
    await tg.close();
    rmSync(home, { recursive: true, force: true });
  }
});
