// dsh-pocket DSH 桥测试（lib/bot-bridge.mjs）：假 subagents/agents 服务 + 真实
// 事件折叠时序——一条文本如何变成「一轮 → 最终 assistant 文本」。
//
// 覆盖：首条消息开新子代理、后续消息对活句柄 followup、turn/end 收口提取回复、
// /stop 中断 → child.cancel({kind:'user'})、句柄失效自动换新、服务缺失如实报错。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createBotBridge } from '../lib/bot-bridge.mjs';

/** 假 child agent：session 事件数组可被测试推进；followup/cancel 记录调用。 */
function fakeChild() {
  const calls = { followups: [], cancels: [] };
  const child = {
    id: 'child-1',
    session: { seq: 0, events: [] },
    followup(message) { calls.followups.push(message); },
    cancel(cause) { calls.cancels.push(cause); },
    whenIdle() { return Promise.resolve(); },
    __calls: calls,
    /** 测试口：追加事件并推 seq。 */
    emit(type, data) {
      child.session.events.push({ seq: child.session.events.length, type, data });
      child.session.seq = child.session.events.length;
    },
  };
  return child;
}

/** 假 ctx：get(name) 按注册表回服务；未注册的抛错（cordis 语义）。 */
function fakeCtx({ subagents, agents } = {}) {
  const registry = new Map();
  if (subagents) registry.set('subagents', subagents);
  if (agents) registry.set('agents', agents);
  return { get: (name) => { if (!registry.has(name)) throw new Error(`service ${name} not found`); return registry.get(name); } };
}

test('available：两个服务都在才可用；缺一个或都没注册就不可用', () => {
  const full = createBotBridge({ ctx: fakeCtx({ subagents: {}, agents: {} }) });
  assert.equal(full.available(), true);
  const half = createBotBridge({ ctx: fakeCtx({ subagents: {} }) });
  assert.equal(half.available(), false);
  const none = createBotBridge({ ctx: fakeCtx({}) });
  assert.equal(none.available(), false);
});

test('首条消息：startContinuable 开新子代理，turn/end 后回最终 assistant 文本', async () => {
  let startedSpec = null;
  const child = fakeChild();
  const subagents = {
    async startContinuable(spec) {
      startedSpec = spec;
      // 子代理在 start 返回前就收到 prompt 并跑完一轮
      queueMicrotask(() => {
        child.emit('turn/start', { turn: 0 });
        child.emit('assistant/message', { message: { role: 'assistant', content: [{ type: 'text', text: 'thinking…' }] } });
        child.emit('assistant/message', { message: { role: 'assistant', content: [{ type: 'text', text: 'final answer' }] } });
        child.emit('turn/end', { reason: { kind: 'completed' } });
      });
      return { childId: 'child-1', messageId: 'm1' };
    },
  };
  const agents = new Map([['child-1', child]]);
  const bridge = createBotBridge({ ctx: fakeCtx({ subagents, agents }), internals: { pollMs: 5 } });

  const reply = await bridge.runTurn({ chat: { id: 7, title: 'Bits' }, text: 'do the thing', signal: new AbortController().signal });
  assert.equal(reply, 'final answer', '取最后一条 assistant 文本');
  assert.equal(startedSpec.provider, 'spawn');
  assert.match(startedSpec.label, /^telegram:/, 'label 带通道前缀');
  assert.equal(bridge.__sessions.get(7), 'child-1', '续聊指针已记录');
});

test('续聊：活句柄走 followup（不再开新子代理）；/new 或 forget 后下条重新开始', async () => {
  let starts = 0;
  const child = fakeChild();
  const subagents = {
    async startContinuable() {
      starts += 1;
      queueMicrotask(() => child.emit('turn/end', { reason: { kind: 'completed' } }));
      return { childId: 'child-1', messageId: 'm1' };
    },
  };
  // followup 也要真的「跑一轮」：投递后异步补事件（真实 DSH 的时序）
  const origFollowup = child.followup.bind(child);
  child.followup = (message) => {
    origFollowup(message);
    queueMicrotask(() => {
      child.emit('assistant/message', { message: { role: 'assistant', content: [{ type: 'text', text: `echo:${message.content[0].text}` }] } });
      child.emit('turn/end', { reason: { kind: 'completed' } });
    });
  };
  const agents = new Map([['child-1', child]]);
  const bridge = createBotBridge({ ctx: fakeCtx({ subagents, agents }), internals: { pollMs: 5 } });
  const signal = new AbortController().signal;

  await bridge.runTurn({ chat: { id: 8, title: '' }, text: 'one', signal });
  const two = await bridge.runTurn({ chat: { id: 8, title: '' }, text: 'two', signal });
  assert.equal(starts, 1, '第二轮没有再开新子代理');
  assert.equal(child.__calls.followups.length, 1, '走了 followup');
  assert.deepEqual(child.__calls.followups[0].content, [{ type: 'text', text: 'two' }]);
  assert.equal(child.__calls.followups[0].role, 'user');
  assert.equal(two, 'echo:two', '续聊轮回最终文本');

  bridge.forget(8);
  await bridge.runTurn({ chat: { id: 8, title: '' }, text: 'three', signal });
  assert.equal(starts, 2, 'forget 后重开新子代理');
});

test('中断：/stop 使 signal abort → runTurn 抛 interrupted 且对句柄 cancel({kind:"user"})', async () => {
  const child = fakeChild();
  const subagents = {
    async startContinuable() {
      // 永远不收口的一轮：等外部 cancel
      return { childId: 'child-1', messageId: 'm1' };
    },
  };
  const agents = new Map([['child-1', child]]);
  const bridge = createBotBridge({ ctx: fakeCtx({ subagents, agents }), internals: { pollMs: 5 } });
  const ctl = new AbortController();

  const turn = bridge.runTurn({ chat: { id: 9, title: '' }, text: 'long', signal: ctl.signal });
  await new Promise((r) => setTimeout(r, 20)); // 让它先进轮询
  ctl.abort(); // bot 的 /stop 语义
  await assert.rejects(() => turn, (err) => err?.interrupted === true);
  assert.deepEqual(child.__calls.cancels, [{ kind: 'user' }], '排队工作一并清掉');
});

test('句柄失效：followup 抛错 → 自动换新子代理，消息不丢在半路', async () => {
  let starts = 0;
  const dying = fakeChild(); // 第一轮正常；第二轮句柄「被清理」
  const fresh = fakeChild();
  const subagents = {
    async startContinuable() {
      starts += 1;
      const target = starts === 1 ? dying : fresh;
      queueMicrotask(() => target.emit('turn/end', { reason: { kind: 'completed' } }));
      return { childId: starts === 1 ? 'dying-child' : 'fresh-child', messageId: `m${starts}` };
    },
  };
  const agents = new Map([['dying-child', dying], ['fresh-child', fresh]]);
  const warns = [];
  const bridge = createBotBridge({
    ctx: fakeCtx({ subagents, agents }),
    log: { warn: (m) => warns.push(m), error() {} },
    internals: { pollMs: 5 },
  });
  const signal = new AbortController().signal;

  await bridge.runTurn({ chat: { id: 10, title: '' }, text: 'first', signal }); // 指针指向 dying
  dying.followup = () => { throw new Error('session gone'); }; // 第二轮开始前句柄坏掉
  const reply = await bridge.runTurn({ chat: { id: 10, title: '' }, text: 'second', signal });
  assert.equal(reply, '', '换新子代理后正常收口（无 assistant 文本回空）');
  assert.equal(bridge.__sessions.get(10), 'fresh-child', '指针换成新的');
  assert.ok(warns.some((w) => String(w).includes('starting fresh')), '降级留痕');
});

test('句柄不在注册表（会话被清理）：agents.get 回 undefined → 直接开新子代理', async () => {
  let starts = 0;
  const child = fakeChild();
  const subagents = {
    async startContinuable() {
      starts += 1;
      queueMicrotask(() => child.emit('turn/end', { reason: { kind: 'completed' } }));
      return { childId: 'child-1', messageId: 'm1' };
    },
  };
  const agents = new Map(); // 注册表里没有 ghost
  // 真实语义：provider 建好子代理就发布进注册表（bridge 随后 agents.get 能拿到）
  const origStart = subagents.startContinuable.bind(subagents);
  subagents.startContinuable = async (spec) => {
    const r = await origStart(spec);
    agents.set('child-1', child);
    return r;
  };
  const bridge = createBotBridge({ ctx: fakeCtx({ subagents, agents }), internals: { pollMs: 5 } });
  bridge.__sessions.set(11, 'ghost-child'); // 残留指针
  const signal = new AbortController().signal;
  await bridge.runTurn({ chat: { id: 11, title: '' }, text: 'after cleanup', signal });
  assert.equal(starts, 1, '幽灵指针直接换新');
  assert.equal(bridge.__sessions.get(11), 'child-1');
});

test('turn 不收口兜底：quiet 超限报错而不是挂死', async () => {
  const child = fakeChild(); // 永远没有 turn/end
  const subagents = { async startContinuable() { return { childId: 'child-1', messageId: 'm1' }; } };
  const agents = new Map([['child-1', child]]);
  const bridge = createBotBridge({
    ctx: fakeCtx({ subagents, agents }),
    internals: { pollMs: 5, maxQuietPolls: 10 },
  });
  await assert.rejects(
    () => bridge.runTurn({ chat: { id: 12, title: '' }, text: 'stuck', signal: new AbortController().signal }),
    /never opened/,
    '超限放弃并抛错（bot 层会回 ❌）',
  );
});
