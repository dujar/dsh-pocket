// dsh-pocket 的 DSH 桥：把一条 Telegram 文本跑成一轮回复。
//
// 职责边界（与 lib/bot.mjs 对半分）：bot.mjs 只管传输与生命周期；这里只管
// 「一条文本 → 一轮 → 最终文本」。每个已配对聊天对应**一个**可续聊子代理：
//
//   首条消息  ctx.subagents.startContinuable({ provider:'spawn', … })
//             → { childId }；child = ctx.agents.get(childId)
//   后续消息  child.followup(userMessage) —— 直接对 Agent 句柄排队下一轮，
//             不需要父代理授权（我们是这间「聊天室」的属主操作者，与网页
//             停止按钮同一信任级别）
//   /stop     child.cancel({ cause }) —— 打断当前轮、丢弃排队任务
//
// - available() 惰性探测（不写进 inject 硬依赖）：没有 subagents 服务的组合里
//   插件照常起，机器人如实回「派不了活」（与 dshLocalePreference 同一手法）。
// - 续聊范围是**进程生命周期内**：dsh web 重启后 childId 失活，下条消息开新
//   子代理（诚实降级，README 里写明）。
// - 回复提取走 session 事件折叠（turn/end 或 whenIdle 收口），与 dsh-team 的
//   观察器同一套事件形状。

const NL = String.fromCharCode(10);

/** 文本块拼接（assistant/message.content → 可发文本）。 */
function blocksToText(content) {
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
  }
  return parts.join(NL).trim();
}

/** 从一段事件切片里取最后一条 assistant 文本（模型中间步骤只保留最终答复）。 */
function lastAssistantText(events, fromSeq) {
  let text = '';
  for (let i = Math.max(0, Number(fromSeq) || 0); i < (events?.length ?? 0); i++) {
    const e = events[i];
    if (e?.type !== 'assistant/message') continue;
    const t = blocksToText(e.data?.message?.content);
    if (t !== '') text = t;
  }
  return text;
}

/** 事件切片里是否出现过 turn/end（含 reason.kind）。 */
function turnEnded(events, fromSeq) {
  for (let i = Math.max(0, Number(fromSeq) || 0); i < (events?.length ?? 0); i++) {
    if (events[i]?.type === 'turn/end') return events[i].data?.reason ?? { kind: 'completed' };
  }
  return null;
}

/**
 * 创建 DSH 桥。
 *
 * @param {object} opts
 * @param {object} opts.ctx          cordis Context（惰性 get('subagents')/get('agents')）
 * @param {object} [opts.log]        日志对象
 * @param {object} [opts.internals]  测试注入口：pollMs / maxQuietPolls / now
 */
export function createBotBridge({
  ctx,
  log = console,
  internals: { pollMs = 250, maxQuietPolls = 120 } = {},
} = {}) {
  /** 每个聊天的续聊指针：Map<chatId, childId>。 */
  const sessions = new Map();

  /** subagents + agents 服务都在才可用（每次现查——服务可能中途注册）。 */
  function services() {
    let subagents = null;
    let agents = null;
    try { subagents = ctx?.get?.('subagents') ?? null; } catch { /* 没注册 */ }
    try { agents = ctx?.get?.('agents') ?? null; } catch { /* 没注册 */ }
    return { subagents, agents };
  }

  /** 该聊天是否有活的子代理句柄（重启后 agents.get 返回 undefined）。 */
  function liveChild(chatId) {
    const childId = sessions.get(chatId);
    if (!childId) return null;
    try {
      const child = services().agents?.get?.(childId);
      return child ?? null;
    } catch {
      return null;
    }
  }

  /**
   * 等一轮收口。三个独立信号，谁先到算谁：
   *   1. turn/end 出现在切片里（精确）；
   *   2. 已有新事件且驱动空闲（whenIdle）——覆盖「一轮跑得太快、收口事件落在
   *      光标之前」与「事件形状漂移」两种情况，保证不挂死；
   *   3. 连续安静超限——「从未开轮」的兜底放弃。
   */
  async function awaitTurnEnd(child, fromSeq, signal) {
    let quiet = 0;
    let total = 0;
    const TOTAL_CAP = Math.max(maxQuietPolls * 40, 4800); // 绝对上限：约 20 分钟（250ms 档）
    while (!signal.aborted) {
      total += 1;
      if (total > TOTAL_CAP) throw new Error('the turn never settled');
      const events = (() => { try { return child.session?.events; } catch { return undefined; } })();
      if (Array.isArray(events) && turnEnded(events, fromSeq)) return;
      const hasNew = Array.isArray(events) && events.length > fromSeq;
      if (hasNew && typeof child.whenIdle === 'function') {
        // 驱动空闲 + 切片里已有内容 → 这轮已经收完（哪怕没等到 turn/end）
        try { await child.whenIdle(); } catch { /* 忽略：句柄失效等 */ }
        if (signal.aborted) break;
        return;
      }
      if (!hasNew) quiet += 1; // 完全没动静才算安静；工具调用期间日志一直在长
      else quiet = 0;
      if (quiet > maxQuietPolls) throw new Error('the turn never opened');
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
    if (signal.aborted) throw Object.assign(new Error('interrupted'), { interrupted: true });
  }

  /**
   * 把一条文本跑成一轮并回最终 assistant 文本。
   * @returns {Promise<string>} 最终回复（空输出回占位符，由调用方决定措辞）
   */
  async function runTurn({ chat, text, signal }) {
    const { subagents, agents } = services();
    if (!subagents || !agents) throw new Error('subagents service unavailable');

    const existing = liveChild(chat.id);
    let child = null;
    let fromSeq = 0;

    if (existing) {
      // 续聊：直接对 Agent 句柄排队下一轮（无需父授权）。
      // 光标在**投递前**取——投递后取会漏掉「跑得飞快的一轮」（收口事件落在光标之前）。
      child = existing;
      fromSeq = (() => { try { return Number(child.session?.seq) || 0; } catch { return 0; } })();
      try {
        child.followup({
          role: 'user',
          content: [{ type: 'text', text }],
          source: { kind: 'plugin', plugin: 'dsh-pocket', chatId: String(chat.id) },
        });
      } catch (err) {
        // 句柄失效（会话被清理等）：换新子代理重来，别让这条消息丢在半路
        log.warn?.(`[dsh-pocket] telegram followup failed (${err.message}); starting fresh`);
        sessions.delete(chat.id);
        child = null;
      }
    }

    if (!child) {
      const started = await subagents.startContinuable({
        provider: 'spawn',
        label: `telegram:${chat.title || chat.id}`.slice(0, 80),
        request: { prompt: [{ type: 'text', text }] },
        signal,
      });
      const childId = String(started.childId);
      sessions.set(chat.id, childId);
      child = agents.get(childId);
      if (!child) throw new Error('the harness did not publish a session for this task');
      // 全新子代理从 **0** 扫：它的日志里只有我们这条种子 prompt 的轮次，
      // 无论事件何时落地都不会被光标错过（续聊路径才需要光标区分历史轮）。
      fromSeq = 0;
    }

    try {
      await awaitTurnEnd(child, fromSeq, signal);
    } catch (err) {
      if (signal.aborted) {
        // 属主动手（/stop、/unlink）：把排队工作一并清掉，别留着半夜自己跑
        try { child.cancel?.({ kind: 'user' }); } catch { /* 忽略 */ }
      }
      throw err;
    }
    const events = (() => { try { return child.session?.events; } catch { return []; } })();
    return lastAssistantText(events, fromSeq);
  }

  /** 忘掉该聊天的续聊指针（/new、unlink 后下条消息开新对话）。 */
  function forget(chatId) {
    sessions.delete(chatId);
  }

  /** 卸载：清全部指针（子代理本身归 DSH 管，这里不动它们）。 */
  function dispose() {
    sessions.clear();
  }

  return {
    available: () => Boolean(services().subagents && services().agents),
    runTurn,
    forget,
    dispose,
    /** 测试口：当前续聊指针表。 */
    __sessions: sessions,
  };
}
