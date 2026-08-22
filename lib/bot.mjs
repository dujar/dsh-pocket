// dsh-pocket Telegram 机器人通道：把 DSH 装进你的聊天软件。
//
// - 零依赖：Node ≥22 自带 fetch / crypto（与本项目「零依赖安装」一致）。
// - 安全模型（必读）：
//   · 默认拒绝——未配对的聊天除 /start 外收不到任何东西，连「有没有在跑任务」都问不出来；
//   · 配对需要设置页里的 6 位数字码（只经本机 loopback RPC 发放），15 分钟过期、
//     点「刷新」立即作废、配对成功即用掉；
//   · Bot 能像手机界面一样操控你的电脑——同一信任级别，/unlink 随时撤销；
//   · token 只存本机（0600），永不出主机（RPC 一律脱敏）。
// - 长轮询：getUpdates 偏移量 + 指数退避；401（token 失效）/ 409（另一个消费者）
//   如实写进状态并停止空转，不让 UI 误报「运行中」。

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { randomInt } from 'node:crypto';

/** 配对码长度：6 位数字。 */
export const PAIR_CODE_LEN = 6;
/** 配对码有效期：15 分钟。 */
export const PAIR_TTL_MS = 15 * 60 * 1000;
/** 长轮询服务端挂起时长：30 秒（客户端 35 秒超时兜底）。 */
const POLL_TIMEOUT_S = 30;
const POLL_FETCH_TIMEOUT_MS = 35 * 1000;
/** 退避：500ms 起、×2、封顶 30 秒；成功一次即复位。 */
const BACKOFF_BASE_MS = 500;
const BACKOFF_MAX_MS = 30 * 1000;
/** 单条消息上限：Telegram 硬限 4096 字符，超出按段拆发。 */
export const TG_MESSAGE_MAX = 4096;

function botConfigPath(home) {
  return join(home ?? join(homedir(), '.dsh'), 'dsh-pocket', 'bot.json');
}

function readBotConfig(home) {
  try {
    const raw = JSON.parse(readFileSync(botConfigPath(home), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch { /* 无文件 / 损坏 → 默认 */ }
  return {};
}

function writeBotConfig(home, s) {
  mkdirSync(dirname(botConfigPath(home)), { recursive: true });
  writeFileSync(botConfigPath(home), JSON.stringify(s, null, 2), { mode: 0o600 });
  return s;
}

/** 生成 6 位配对码（CSPRNG，前导零保留）。 */
export function generatePairCode(ints = randomInt) {
  return String(ints(0, 10 ** PAIR_CODE_LEN)).padStart(PAIR_CODE_LEN, '0');
}

/** 聊天显示名（群名 → first/last → @username → 数字 id）。 */
export function chatTitleOf(chat) {
  return [chat?.title, chat?.first_name && [chat.first_name, chat.last_name].filter(Boolean).join(' '), chat?.username && '@' + chat.username]
    .find((v) => typeof v === 'string' && v.trim() !== '')
    ?? 'Chat ' + String(chat?.id);
}

/**
 * 创建 Telegram 机器人通道。
 *
 * 职责边界：这里只管**传输与生命周期**（配对、长轮询、命令、一聊天一轮的并发闸），
 * 「一条文本怎么跑成一轮回复」全在 bridge.runTurn——测试与未来其它通道（飞书等）
 * 都能复用同一个桥。
 *
 * @param {object} opts
 * @param {string} [opts.home]   $DSH_HOME（持久化根目录）
 * @param {object} opts.bridge   DSH 桥：{
 *   available(): boolean —— subagents 服务是否可用；
 *   runTurn({ chat, text, signal }): Promise<string> —— 一轮跑完回最终文本；
 * }
 * @param {object} [opts.log]       日志对象（error/warn/info）
 * @param {object} [opts.internals] 测试注入口：apiBase / fetch / sleep / randomInt / now
 */
export function createBotChannel({
  home,
  bridge,
  log = console,
  internals: {
    apiBase = 'https://api.telegram.org',
    fetch: doFetch = fetch,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    randomInt: ints = randomInt,
    now: clockNow = () => Date.now(),
  } = {},
} = {}) {
  /** 运行态：stopped（没 token）| configured | running；error 是给人看的文案。 */
  let state = { phase: 'stopped', error: null };
  /** 已保存的 token 与机器人用户名（磁盘读一次，内存持有）。 */
  const saved = readBotConfig(home);
  let token = typeof saved.token === 'string' && /^\d+:[\w-]{20,}$/.test(saved.token) ? saved.token : null;
  let username = typeof saved.username === 'string' ? saved.username : null;
  if (token) state = { phase: 'configured', error: null };

  /** 已配对聊天：Map<id, { id, title, pairedAt }>。 */
  const chats = new Map();
  for (const c of Array.isArray(saved.chats) ? saved.chats : []) {
    if (c && Number.isFinite(c.id)) chats.set(c.id, { id: c.id, title: String(c.title ?? ''), pairedAt: Number(c.pairedAt) || 0 });
  }

  /** 当前配对码 { code, expiresAt }；null 表示没有有效的。 */
  let pairCode = null;
  /** 长轮询循环的中止控制器。 */
  let controller = null;
  /** 每个聊天进行中的一轮：Map<id, { controller, startedAt }>（一聊天一轮）。 */
  const turns = new Map();
  /** getUpdates 偏移量（内存即可；重启后最多重放上一批，命令均幂等）。 */
  let offset = 0;

  /** 还在有效期内的配对码（过期视为没有——验证时**不**顺手生成新码，
      否则设置页 15 分钟前发过的码会在用户输入那一刻被判「过期」还换了新）。 */
  function activePairCode() {
    return pairCode && pairCode.expiresAt > clockNow() ? pairCode : null;
  }

  /** 状态快照（无 token 字段——调用方无需再脱敏）。 */
  function snapshot() {
    // 没有有效配对码就现生成一个（15 分钟 TTL）：设置页打开即有码可发，
    // 不用先手点一次「刷新」；过期后下一次轮询（≤3 秒）自动换新。
    const pc = activePairCode() ?? (pairCode = { code: generatePairCode(ints), expiresAt: clockNow() + PAIR_TTL_MS });
    return {
      configured: state.phase !== 'stopped',
      running: state.phase === 'running',
      phase: state.phase,
      error: state.error,
      username,
      chats: [...chats.values()].sort((a, b) => a.id - b.id),
      pairCode: pc?.code ?? null,
      pairExpiresAt: pc?.expiresAt ?? null,
    };
  }

  /**
   * 调 Telegram Bot API（JSON POST；HTTP 非 200 或 ok:false 抛 ApiError）。
   * 网络/超时错误原样上抛，由调用方决定退避还是放弃。
   */
  async function callApi(method, body, signal) {
    const res = await doFetch(`${apiBase}/bot${encodeURIComponent(token)}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      signal: signal ?? AbortSignal.timeout(POLL_FETCH_TIMEOUT_MS),
    });
    const data = await res.json().catch(() => undefined);
    if (!res.ok || data?.ok !== true) {
      const err = new Error(`telegram ${method} failed (${res.status}): ${data?.description ?? res.statusText}`);
      err.status = res.status;
      throw err;
    }
    return data.result;
  }

  /**
   * 设置 BotFather token：先 getMe 验真拿 username，通过才落盘进 configured 态。
   * 正在运行先停（旧轮询攥着旧 token，留着只会 401 刷屏）。
   * @returns {Promise<object>} 新快照
   */
  async function setToken(next) {
    const raw = String(next ?? '').trim();
    if (!/^\d+:[\w-]{20,}$/.test(raw)) throw new Error('invalid bot token format');
    stop();
    // 验真用临时 token 直连，不动闭包里的旧值：失败时旧配置原封不动
    const res = await doFetch(`${apiBase}/bot${encodeURIComponent(raw)}/getMe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(POLL_FETCH_TIMEOUT_MS),
    }).catch((err) => {
      err.message = `token rejected: ${err.message}`;
      throw err;
    });
    const data = await res.json().catch(() => undefined);
    if (!res.ok || data?.ok !== true || !data.result?.username) {
      const err = new Error(`token rejected (${res.status}): ${data?.description ?? 'getMe failed'}`);
      err.status = res.status;
      throw err;
    }
    token = raw;
    username = String(data.result.username);
    writeBotConfig(home, { ...readBotConfig(home), token, username });
    state = { phase: 'configured', error: null };
    log.info?.(`[dsh-pocket] telegram bot @${username} linked`);
    return snapshot();
  }

  /**
   * 中止感知的睡眠：stop()/dispose() 能立刻唤醒退避等待，不用干等满 30 秒。
   */
  function backoffSleep(ms, signal) {
    return new Promise((resolve) => {
      const timer = setTimeout(done, Math.max(1, ms));
      function done() {
        clearTimeout(timer);
        signal?.removeEventListener('abort', done);
        resolve();
      }
      signal?.addEventListener('abort', done, { once: true });
    });
  }

  /**
   * 把最终回复发给聊天：纯文本、>4096 拆段。刻意不用 parse_mode——
   * 用户内容里的 _*[] 等符号不会破坏格式，也不会注入 Markdown。
   */
  async function sendMessage(chatId, text) {
    const raw = String(text ?? '').trim();
    if (raw === '') return;
    for (let i = 0; i < raw.length; i += TG_MESSAGE_MAX) {
      try {
        await callApi('sendMessage', { chat_id: chatId, text: raw.slice(i, i + TG_MESSAGE_MAX) });
      } catch (err) {
        log.error?.(`[dsh-pocket] telegram sendMessage failed: ${err.message}`);
      }
    }
  }

  /** 配对关系落盘（token/username 由 setToken 单独写，这里不碰）。 */
  function persistChats() {
    try {
      writeBotConfig(home, { ...readBotConfig(home), chats: [...chats.values()] });
    } catch (err) {
      log.error?.(`[dsh-pocket] telegram persist failed: ${err.message}`);
    }
  }

  /** 双语提示（中文一行 + 英文一行，和本项目 README 的双语风格一致）。 */
  const hint = {
    pairBad: '❌ 配对码不对或已过期——到电脑上的 dsh-pocket 设置页取最新配对码。\n❌ Wrong or expired pairing code — grab a fresh one from the Pocket settings page.',
    paired: '✅ 已配对！直接发消息即可；/new 开新话题，/stop 打断当前任务。\n✅ Paired! Just type; /new starts a fresh topic, /stop interrupts.',
    denied: '🔒 还未配对——到电脑上的 dsh-pocket 设置页拿 6 位配对码，然后发 /start <code>。\n🔒 Not paired — open the Pocket settings page on your computer and send /start <code>.',
    noBridge: '⚠️ 这个 dsh 版本没有 subagents 服务，机器人暂时派不了活。\n⚠️ This dsh build lacks the subagents service — cannot run tasks yet.',
    busy: '⏳ 上一条还在跑——发 /stop 可打断。\n⏳ Previous task still running — send /stop to interrupt.',
    stopped: '⏹️ 已打断当前任务。\n⏹️ Interrupted.',
    idleStop: 'ℹ️ 当前没有进行中的任务。\nℹ️ Nothing is running right now.',
    fresh: '🆕 好，下一条消息将开始全新话题。\n🆕 OK — next message starts a fresh topic.',
  };

  /**
   * 处理一条消息。命令面刻意小：
   *   /start <code> 配对 · /stop 打断 · /new 下条开新对话 · 其余文本 = 派活。
   * 未配对的聊天只有 /start 一条路（默认拒绝的底线：其余一律同一条提示）。
   */
  async function handleMessage(message) {
    const id = message?.chat?.id;
    if (!Number.isFinite(id)) return; // 不是聊天消息（频道帖子等）→ 忽略
    const text = String(message.text ?? '').trim();
    if (text === '') return;

    // ── /start <code>:唯一不要求已配对的命令 ──
    const startMatch = /^\/start(?:@\w+)?\s+(\d{6})$/.exec(text);
    if (startMatch) {
      const pc = activePairCode();
      if (!pc || startMatch[1] !== pc.code) {
        return sendMessage(id, hint.pairBad);
      }
      chats.set(id, { id, title: chatTitleOf(message.chat), pairedAt: clockNow() });
      pairCode = null; // 一次性：用掉即作废
      persistChats();
      log.info?.(`[dsh-pocket] telegram chat ${id} (${chats.get(id).title}) paired`);
      return sendMessage(id, hint.paired);
    }

    // ── 未配对：默认拒绝，只给配对指引 ──
    if (!chats.has(id)) return sendMessage(id, hint.denied);

    // ── /stop:打断该聊天进行中的一轮 ──
    if (/^\/stop(?:@\w+)?$/.test(text)) {
      const turn = turns.get(id);
      if (!turn) return sendMessage(id, hint.idleStop);
      turns.delete(id); // 先摘再 abort:runTurn 的 finally 不会误判成自己的轮还在册
      try { turn.controller.abort(); } catch { /* 忽略 */ }
      return sendMessage(id, hint.stopped);
    }

    // ── /new:下条消息开新对话（清掉续聊上下文指针）──
    if (/^\/new(?:@\w+)?$/.test(text)) {
      const turn = turns.get(id);
      if (turn) {
        turns.delete(id);
        try { turn.controller.abort(); } catch { /* 忽略 */ }
      }
      await bridge.forget?.(id);
      return sendMessage(id, hint.fresh);
    }

    // ── 桥不可用:如实说（别静默吞掉）──
    if (!bridge.available()) return sendMessage(id, hint.noBridge);

    // ── 忙碌:一聊天一轮，拒收并给出口 ──
    if (turns.has(id)) return sendMessage(id, hint.busy);

    // ── 派活:一轮一个 AbortController,/stop 或 /new 都靠它打断 ──
    const turnCtl = new AbortController();
    turns.set(id, { controller: turnCtl, startedAt: clockNow() });
    try {
      const reply = await bridge.runTurn({
        chat: { id, title: chats.get(id)?.title ?? chatTitleOf(message.chat) },
        text,
        signal: turnCtl.signal,
      });
      await sendMessage(id, reply ?? '(no output)');
    } catch (err) {
      // 用户主动 /stop 触发的中止不是故障：安静收尾即可
      if (!turnCtl.signal.aborted) await sendMessage(id, `❌ ${String(err?.message ?? err).slice(0, 800)}`);
    } finally {
      // 只摘自己这轮:/stop 后立刻派的新活不能被旧轮的收尾误删
      if (turns.get(id)?.controller === turnCtl) turns.delete(id);
    }
  }

  /** 处理一批更新：逐条处理，处理完才推进偏移量（崩溃最多重放未处理的尾巴）。 */
  async function handleUpdates(updates) {
    for (const u of updates ?? []) {
      try {
        await handleMessage(u.message);
      } catch (err) {
        log.error?.(`[dsh-pocket] telegram update ${u.update_id} failed: ${err.message}`);
      } finally {
        offset = Math.max(offset, Number(u.update_id) + 1);
      }
    }
  }

  /**
   * 启动长轮询循环（幂等；需已 configured）。
   * 退出路径：stop() 的 abort（正常）；401/409 进 error 态停转；
   * 其余错误指数退避重试（成功一次即复位）。
   */
  function start() {
    if (!token) throw new Error('no token set');
    if (state.phase === 'running') return snapshot();
    controller = new AbortController();
    const signal = controller.signal;
    state = { phase: 'running', error: null };
    void (async () => {
      let backoffMs = BACKOFF_BASE_MS;
      while (!signal.aborted) {
        try {
          const updates = await callApi('getUpdates', { timeout: POLL_TIMEOUT_S, offset, allowed_updates: ['message'] }, signal);
          backoffMs = BACKOFF_BASE_MS;
          await handleUpdates(updates);
        } catch (err) {
          if (signal.aborted) break; // stop() 触发：正常退出
          const status = Number(err?.status);
          if (status === 401 || status === 409) {
            state = {
              phase: 'configured',
              error: status === 401 ? 'token rejected (401)' : 'another poller is active (409)',
            };
            log.error?.(`[dsh-pocket] telegram stopped: ${state.error}`);
            break;
          }
          log.warn?.(`[dsh-pocket] telegram poll failed, retrying in ${backoffMs}ms: ${err.message}`);
          await backoffSleep(backoffMs, signal);
          backoffMs = Math.min(BACKOFF_MAX_MS, backoffMs * 2);
        }
      }
    })();
    return snapshot();
  }

  /** 停止长轮询（幂等；配置与配对关系保留，随时可再 start）。 */
  function stop() {
    try { controller?.abort(); } catch { /* 忽略 */ }
    controller = null;
    if (state.phase === 'running') state = { phase: 'configured', error: null };
    return snapshot();
  }

  /** 刷新配对码：旧的立即作废，新的 15 分钟有效（设置页按钮）。 */
  function refreshPairCode() {
    pairCode = { code: generatePairCode(ints), expiresAt: clockNow() + PAIR_TTL_MS };
    return snapshot();
  }

  /** 解除某聊天的配对（撤销访问权；进行中的一轮一并打断）。 */
  function unlink(id) {
    const key = Number(id);
    if (!chats.delete(key)) throw new Error('chat not paired');
    const turn = turns.get(key);
    if (turn) {
      turns.delete(key);
      try { turn.controller.abort(); } catch { /* 忽略 */ }
    }
    void bridge.forget?.(key);
    persistChats();
    return snapshot();
  }

  /** 释放一切（插件卸载）：停轮询、清各轮（配置保留）。 */
  function dispose() {
    stop();
    turns.clear();
  }

  return {
    status: snapshot,
    setToken,
    start,
    stop,
    refreshPairCode,
    unlink,
    dispose,
    /** 测试口：直测消息处理逻辑，绕过长轮询。 */
    __handleMessage: handleMessage,
    __handleUpdates: handleUpdates,
  };
}
