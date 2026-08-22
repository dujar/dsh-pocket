// dsh-pocket Web RPC（loopback-only）：设置页 ⇄ Host 的手机访问通道

import { POCKET_RPC_CHANNEL, POCKET_ENDPOINTS, redactStatus, redactBot } from '../client/api.js';
import { resolveLocale, translator } from './locale.mjs';

function ok(value) {
  return { ok: true, value };
}

/**
 * 构造符合 DSH rpcErrorSchema 的错误（按 code 的 discriminated union，
 * details 必填且分分支定形；'internal' 不在合法 code 集合里）。
 */
function fail(code, message) {
  if (code === 'cancelled') return { ok: false, error: { code: 'cancelled', message, details: {} } };
  // 其余一律归入 bad-request（issues 是自由数组）
  return { ok: false, error: { code: 'bad-request', message, details: { issues: [{ message }] } } };
}

/** 注册 /dsh-pocket 逻辑通道（仅本机 loopback 可调）。 */
export function installPocketRpc(ctx, { service, log = console, desktop = false, runUpdate = null, restart = null, restartNotice = null, getToken = null, getLanToken = null, refreshLanToken = null, getLanAuthEnabled = null, setLanAuthEnabled = null, getLocale = null, linked = false, bot = null, getPinCustom = null, setCustomPin = null }) {
  if (!ctx?.connection?.rpc?.handle) {
    log.warn?.('dsh-pocket: DSH Host Connection RPC unavailable — settings tab disabled | 无 Connection RPC，设置页不可用');
    return () => {};
  }
  return ctx.connection.rpc.handle(POCKET_RPC_CHANNEL, async (endpoint, payload = {}, signal) => {
    if (signal?.aborted) return fail('cancelled', 'The request was cancelled.');

    // 回给设置页的文案要和页面本身同语言：优先 DSH 里显式选择的语言，其次客户端
    // 报上来的当前生效语言（payload.locale——用户没显式选过时它是「跟浏览器」的结果）
    const t = translator(resolveLocale({ preference: getLocale?.() ?? null, hint: payload?.locale ?? null }));

    // status 响应：redact 后的服务状态 + 重启提示（重启后 30 分钟内有效）+ 桌面端标志 + 访问密码
    const statusPayload = async () => {
      let notice = null;
      try { notice = (await restartNotice?.()) ?? null; } catch { notice = null; }
      const s = await service.status();
      return ok({
        ...redactStatus(s),
        desktop,
        restartNotice: notice,
        accessToken: getToken?.() ?? null,   // 公网密码（开隧道时轮换）
        lanToken: getLanToken?.() ?? null,   // 局域网密码（常驻，手动刷新）
        lanAuthEnabled: getLanAuthEnabled?.() ?? true, // 局域网是否要密码（issue #24，默认要）
        publicPinCustom: getPinCustom?.('public') ?? false, // 公网密码是否用户自定义（issue #33）
        lanPinCustom: getPinCustom?.('lan') ?? false,       // 局域网密码是否用户自定义（issue #33）
      });
    };

    try {
      if (endpoint === POCKET_ENDPOINTS.status) {
        return await statusPayload();
      }
      // ── Telegram 机器人通道（v1.10）：bot 未配置时这些端点如实报错 ──
      if (endpoint === POCKET_ENDPOINTS.botStatus) {
        if (!bot) return fail('bad-request', t('botUnavailable'));
        return ok(redactBot(bot.status()));
      }
      if (endpoint === POCKET_ENDPOINTS.botSetToken) {
        if (!bot) return fail('bad-request', t('botUnavailable'));
        const next = await bot.setToken(payload?.token);
        log.info?.(t('logBotLinked', { username: next.username ?? '?' }));
        return ok(next);
      }
      if (endpoint === POCKET_ENDPOINTS.botStart) {
        if (!bot) return fail('bad-request', t('botUnavailable'));
        return ok(redactBot(bot.start()));
      }
      if (endpoint === POCKET_ENDPOINTS.botStop) {
        if (!bot) return fail('bad-request', t('botUnavailable'));
        return ok(redactBot(bot.stop()));
      }
      if (endpoint === POCKET_ENDPOINTS.botPairRefresh) {
        if (!bot) return fail('bad-request', t('botUnavailable'));
        return ok(redactBot(bot.refreshPairCode()));
      }
      if (endpoint === POCKET_ENDPOINTS.botUnlink) {
        if (!bot) return fail('bad-request', t('botUnavailable'));
        try {
          return ok(redactBot(bot.unlink(payload?.chatId)));
        } catch (err) {
          return fail('bad-request', t('botUnlinkFailed', { error: err?.message ?? String(err) }));
        }
      }
      if (endpoint === POCKET_ENDPOINTS.lanAuthSetEnabled) {
        const enabled = setLanAuthEnabled?.(payload?.on === true);
        if (enabled === undefined) return fail('bad-request', t('lanAuthUnavailable'));
        return ok({ lanAuthEnabled: enabled });
      }
      if (endpoint === POCKET_ENDPOINTS.pinSetCustom) {
        const which = payload?.which === 'public' || payload?.which === 'lan' ? payload.which : null;
        if (!which) return fail('bad-request', '未知密码类型 | unknown PIN kind');
        try {
          const pin = setCustomPin?.(which, payload?.value);
          if (pin === undefined) return fail('bad-request', '自定义密码不可用 | custom PIN unavailable');
          return ok({ which, pin, custom: true });
        } catch (err) {
          return fail('bad-request', err?.message ?? String(err));
        }
      }
      if (endpoint === POCKET_ENDPOINTS.tunnelStart) {
        // 安全免责声明（issue #31）：每次开启公网都必须先确认（前端弹框勾选）。
        // 服务端强制校验，防止绕过前端直接调 RPC。
        if (payload?.disclaimer !== true) {
          return fail('bad-request', '开启公网前请先阅读并勾选安全免责声明 | please accept the security disclaimer before enabling public access');
        }
        await service.startTunnel();
        return await statusPayload();
      }
      if (endpoint === POCKET_ENDPOINTS.tunnelStop) {
        service.stopTunnel();
        return await statusPayload();
      }
      if (endpoint === POCKET_ENDPOINTS.version) {
        return ok({
          current: runUpdate?.currentVersion?.() ?? null,
          loaded: runUpdate?.loadedVersion?.() ?? null,
          // 工作副本：设置页据此把「更新」按钮降级成提示（一键更新会顶掉软链）
          linked,
        });
      }
      if (endpoint === POCKET_ENDPOINTS.lanTokenRefresh) {
        const fresh = refreshLanToken?.() ?? null;
        if (!fresh) return fail('bad-request', t('lanRefreshUnavailable'));
        return ok({ lanToken: fresh });
      }
      if (endpoint === POCKET_ENDPOINTS.update) {
        // 桌面端：更新由 DSH Desktop 管理，这里关闭（不删除，仅禁用）
        if (desktop) return fail('bad-request', t('updateDesktop'));
        // 纵深防御：就算界面上按钮被降级了，端点本身也要拒绝——
        // 更新会把 link 过来的工作副本换成 npm 发布包，本地改动直接消失
        if (linked) return fail('bad-request', t('updateLinked'));
        if (!runUpdate) return fail('bad-request', t('updateUnavailable'));
        const result = await runUpdate.perform(payload?.profile ?? 'web');
        // 更新成功 → 自动重启生效（用户只点一次；helper 拉起失败则保持现状，可手动重启）
        if (result?.ok && restart) {
          const rr = restart();
          result.autoRestart = rr?.helperPid != null;
        }
        return ok(result);
      }
      if (endpoint === POCKET_ENDPOINTS.restart) {
        // 桌面端：重启由 DSH Desktop 管理，这里关闭（不删除，仅禁用）
        if (desktop) return fail('bad-request', t('restartDesktop'));
        if (!restart) return fail('bad-request', t('restartUnavailable'));
        const result = restart();
        // 重启拉起失败（helper 都没 spawn 出来）→ 如实报错，别让 UI 误报成功
        if (!result || result.helperPid == null) {
          return fail('bad-request', t('restartFailed', { error: result?.error ?? t('restartUnknownError') }));
        }
        return ok({ ...result, hint: t('restartHint') });
      }
      return fail('bad-request', t('unknownEndpoint', { endpoint }));
    } catch (err) {
      log.error?.('dsh-pocket: rpc %s failed | RPC 失败: %s', endpoint, err?.message ?? err);
      return fail('bad-request', err?.message ?? String(err));
    }
  }, { authority: 'loopback' });
}
