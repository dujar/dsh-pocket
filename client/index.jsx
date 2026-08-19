// dsh-pocket 网页客户端：
//   1. 设置页签「手机访问」（局域网/公网二维码 + 更新/重启提示）
//   2. 移动端适配（移植自 MIT 项目 dsh-web-mobile，见 client/mobile/LICENSE.dsh-web-mobile）
//
// 手机扫码打开的就是电脑上的 dsh web，实时同步；窄屏自动变成抽屉布局。
//
// 注：Web Push 已移除——浏览器推送依赖 Google FCM（Chrome）等境外服务，
// 国内直连被墙，普通用户用不了。专注扫码同屏这一件事。

import { createElement as h, useEffect, useState, useSyncExternalStore } from 'react';

import { writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives';

import { IconPhone16, installSettingsNavIcon } from './phone-icon.ts';
import { installTabStyles } from './tab-css.ts';

import { POCKET_RPC_CHANNEL, POCKET_ENDPOINTS, redactStatus, compareVersions } from './api.js';
import { mobileApply } from './mobile/mobile-apply.tsx';
import { NS, zh, en } from './locales.ts';

const name = 'dsh-pocket';
const inject = ['slots', 'connection', 'layout', 'locale', 'sessionLogDownload'];

// 官方 DeepSeek Harness 设计系统（dsh-client-ui-theme design-platform.css）：
// 按钮 md=36px 胶囊形 / sm=28px；品牌色 --dsw-alias-brand-primary；
// hover 走 --dsw-alias-button-*-hover；间距 4px 栅格；正文 13px。
const styles = {
  card: { background: 'var(--dsw-alias-bg-layer-1,#fff)', border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', borderRadius: 12, padding: '16px 20px', maxWidth: 480 },
  block: { borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', marginTop: 16, paddingTop: 16 },
  muted: { color: 'var(--dsw-alias-label-tertiary,#8b93a1)', fontSize: 12, lineHeight: 1.5 },
  code: { fontFamily: 'ui-monospace,Menlo,monospace', fontSize: 12, wordBreak: 'break-all', margin: '6px 0 10px', color: 'var(--dsw-alias-label-primary,inherit)' },
  // 按钮的形状与 hover/focus/disabled 状态都在 client/tab-css.ts（内联 style 写不出状态）
  qr: { width: 220, height: 220, borderRadius: 10, border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', margin: '8px 0' },
  warn: { color: 'var(--dsw-alias-state-warn-primary,#b45309)', fontSize: 12, lineHeight: 1.5 },
};

/** 复制按钮：点完给 1.6 秒的「已复制」回执——没有回执的复制等于没反馈。 */
function CopyButton({ text, t }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const timer = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(timer);
  }, [done]);
  return h('button', {
    type: 'button',
    className: 'dshp-btn dshp-btn-ghost dshp-btn-sm',
    style: { flex: 'none' },
    onClick: async () => { if (await writeClipboard(String(text))) setDone(true); },
  }, done ? t('copied') : t('copy'));
}

/** 地址行：地址 + 复制。手机扫码是主路径，复制是「发到手机上」的那条路。 */
function UrlRow({ url, t }) {
  return h('div', { className: 'dshp-url-row' },
    h('span', { className: 'dshp-url' }, url),
    h(CopyButton, { text: url, t }),
  );
}

function PocketSettingsTab({ rpcCall, t, locale }) {
  // 语言切换 → 快照 revision 变化 → 重渲染（t 本身是稳定引用，调用时读当前语言）
  useSyncExternalStore(
    locale.subscribe.bind(locale),
    locale.getSnapshot.bind(locale),
  );
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [tunnelState, setTunnelState] = useState(null); // 隧道进度 {phase, detail, startedAt}
  const [restartNotice, setRestartNotice] = useState(false); // 重启后提示
  const [updateInfo, setUpdateInfo] = useState(null); // { current, latest, updating, result, startedAt } | null
  const [isDesktop, setIsDesktop] = useState(false); // DSH Desktop（Electron）环境：更新/重启由桌面版管理
  const [linked, setLinked] = useState(false); // 从本地工作副本（link: 的 checkout）运行：一键更新会顶掉软链
  const [now, setNow] = useState(Date.now()); // 每秒 tick，驱动倒计时

  // 进行中操作的「已等待 X 秒」倒计时
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = (startedAt) => (startedAt ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000)) : 0);

  // 每次调用都带上**当前生效语言**：Host 侧拼好的文案（重启失败提示等）要和页面同语言。
  // DSH 里显式选过语言时 Host 直接读那份持久化偏好；没选过时（DSH 跟浏览器走）
  // 这里报上来的就是浏览器推导出的结果 —— 两种情况都对得上（见 lib/locale.mjs）。
  const call = async (endpoint, payload) => {
    const res = await rpcCall(endpoint, { ...payload, locale: locale.getSnapshot().active });
    if (!res?.ok) throw new Error(res?.error?.message ?? 'RPC failed');
    return res.value;
  };

  const load = async () => {
    try {
      const s = await call(POCKET_ENDPOINTS.status, {});
      setStatus(s);
      setTunnelState(s.tunnelState ?? null);
      if (s.desktop) setIsDesktop(true);
      if (s.restartNotice) {
        // 新进程确认起来了：显示一次「已重启」，清掉旧的更新横幅（单状态，不并存），
        // 然后自动刷新页面加载新代码——不用用户手动刷新
        setRestartNotice(true);
        setUpdateInfo(null);
        if (!sessionStorage.getItem('dshp-auto-reloaded')) {
          sessionStorage.setItem('dshp-auto-reloaded', '1');
          setTimeout(() => { try { location.reload(); } catch { /* 忽略 */ } }, 2000);
        }
      }
    } catch { /* 忽略瞬时失败 */ }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);

  // 每次页面加载清掉自动刷新标记——这样下次重启（更新后）才能再次触发自动刷新
  useEffect(() => {
    try { sessionStorage.removeItem('dshp-auto-reloaded'); } catch { /* 忽略 */ }
  }, []);

  // 版本检测：host 当前版本 vs npm registry latest（registry 带 CORS *）
  // 两种情况显示横幅：① 有新版可更新；② 磁盘已更新但进程还是旧代码（重启生效）
  // cache: 'no-store' —— registry 响应带缓存头，浏览器会缓存旧版本号导致「小版本不提示」
  // 周期重查（每 5 分钟）：npm registry 的 /latest 走 CDN 边缘缓存，刚发布后打开页面
  // 可能拿到旧版本号——周期性重查让更新提示在缓存刷新后自动出现，不用重开页面。
  // 桌面端（isDesktop）：更新/重启由 DSH Desktop 管理，这里不做版本检测、不显示更新横幅
  useEffect(() => {
    if (isDesktop) return;
    let alive = true;
    const check = async () => {
      try {
        const v = await call(POCKET_ENDPOINTS.version, {});
        if (!alive) return;
        setLinked(v.linked === true);
        const meta = await (await fetch('https://registry.npmjs.org/dsh-pocket/latest', { cache: 'no-store' })).json();
        if (!alive) return;
        const latest = typeof meta?.version === 'string' ? meta.version : null;
        if (latest && v.current && compareVersions(latest, v.current) > 0) {
          setUpdateInfo({ current: v.current, latest, updating: false, result: null });
        } else if (v.current && v.loaded && compareVersions(v.current, v.loaded) > 0) {
          // 已更新未重启：显示「已更新，重启生效」+ 重启按钮
          setUpdateInfo({ current: v.current, latest: v.current, updating: false, result: 'ok', updated: true });
        }
      } catch { /* 网络失败静默 */ }
    };
    check();
    const t = setInterval(check, 5 * 60 * 1000);
    return () => { alive = false; clearInterval(t); };
  }, [isDesktop]);

  // 重启宿主（更新生效必需：刷新页面不会重载服务端代码）
  // 刷新局域网密码（旧密码与已登录会话立即作废）
  const refreshLanPin = async () => {
    try {
      const r = await call(POCKET_ENDPOINTS.lanTokenRefresh, {});
      setStatus((s) => ({ ...s, lanToken: r.lanToken }));
    } catch (err) {
      setError(err?.message ?? String(err));
    }
  };

  const restartPocket = async () => {
    setUpdateInfo((u) => ({ ...u, restarting: true, startedAt: Date.now() }));
    try {
      // 宿主 500ms 后自杀，RPC 响应可能来不及送达 → 3 秒超时兜底，别让按钮永远卡「重启中…」
      await Promise.race([
        call(POCKET_ENDPOINTS.restart, {}),
        new Promise((_, rej) => setTimeout(() => rej(new Error('restart requested (no reply within 3s)')), 3000)),
      ]);
      setUpdateInfo((u) => ({ ...u, restarting: true, result: 'ok' }));
    } catch (err) {
      // 网络断连/超时同样视为「已请求重启」——旧进程即将退出，等新进程起来后刷新即可
      const msg = String(err?.message ?? '');
      if (/connection|socket|fetch|network|abort|cancelled|ECONN|disconnect|closed|timeout/i.test(msg)) {
        setUpdateInfo((u) => ({ ...u, restarting: true, result: 'ok' }));
        return;
      }
      setUpdateInfo((u) => ({ ...u, restarting: false, result: 'fail', output: err.message }));
    }
  };

  // 一键更新：调宿主 dsh plugin update（成功后宿主自动重启生效，用户只点一次）
  const runUpdate = async () => {
    setUpdateInfo((u) => ({ ...u, updating: true, result: null, startedAt: Date.now() }));
    try {
      const r = await call(POCKET_ENDPOINTS.update, {});
      setUpdateInfo((u) => ({
        ...u,
        updating: false,
        result: r.ok ? 'ok' : 'fail',
        autoRestart: r.autoRestart === true,
        output: r.output ?? r.error,
      }));
    } catch (err) {
      setUpdateInfo((u) => ({ ...u, updating: false, result: 'fail', output: err.message }));
    }
  };

  const startTunnel = async () => {
    setBusy(true);
    setError(null);
    setTunnelState({ phase: 'starting', detail: '正在开启…', startedAt: Date.now() });
    try {
      setStatus(await call(POCKET_ENDPOINTS.tunnelStart, {}));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const stopTunnel = async () => {
    try { setStatus(await call(POCKET_ENDPOINTS.tunnelStop, {})); } catch { /* 忽略 */ }
  };

  const lanUrl = status?.lanUrl;
  const tunnelUrl = status?.tunnelUrl;
  const tunnelPhase = tunnelState?.phase ?? 'idle';
  const tunnelStarting = ['downloading', 'starting', 'registering'].includes(tunnelPhase);
  const tunnelStateDetail = tunnelState?.detail ?? '';
  const tunnelStateStarted = tunnelState?.startedAt ?? null;

  return h('div', { style: styles.card },
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
      h('div', null,
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          // 与左侧导航行换上的是同一个手机图标（同一份路径，见 client/phone-icon.ts）
          h(IconPhone16, { size: 18, style: { color: 'var(--dsw-alias-brand-primary,#4f6ef7)', flexShrink: 0 } }),
          h('strong', null, t('title')),
        ),
        h('div', { style: styles.muted }, t('subtitle')),
      ),
      h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-tertiary,#8b93a1)', textAlign: 'right' } },
        h('div', { style: { whiteSpace: 'nowrap' } }, t('developer')),
        h('div', { style: { whiteSpace: 'nowrap' } }, t('starLine')),
        h('a', { href: 'https://github.com/shaobeichen/dsh-pocket', target: '_blank', rel: 'noreferrer', style: { color: 'var(--dsw-alias-brand-primary,#4f6ef7)', fontSize: 12, lineHeight: 1.6, textDecoration: 'underline' } },
          t('starLink')),
      ),
    ),

    // 桌面端不显示更新/重启横幅（更新由 DSH Desktop 管理），也不需要额外提示

    // 重启后提示（进程在后台运行，停止方法）——左侧蓝色色条（桌面端不会触发本插件的自重启）
    !isDesktop && restartNotice ? h('div', { style: { ...styles.block, borderLeft: '4px solid var(--dsw-alias-brand-primary,#4f6ef7)', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-2,#f3f4f6)', padding: '10px 12px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
        h('div', { style: { fontWeight: 600, fontSize: 13 } }, t('restarted')),
        h('button', { type: 'button', className: 'dshp-btn dshp-btn-ghost dshp-btn-sm', onClick: () => setRestartNotice(false) }, t('ok')),
      ),
      h('div', { style: styles.muted, marginTop: 4, wordBreak: 'break-all' }, t('restartedHint')),
    ) : null,

    // 更新提示——左侧黄色色条（提示有新版本）；单状态：有更新/更新中/已更新自动重启，不并存
    // 桌面端不渲染（更新由 DSH Desktop 管理）
    !isDesktop && updateInfo ? h('div', { style: { ...styles.block, borderLeft: '4px solid var(--dsw-alias-state-warn-primary,#b45309)', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-2,#f3f4f6)', padding: '10px 12px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
        h('div', { style: { fontWeight: 600, fontSize: 13 } },
          linked && updateInfo.result !== 'ok' && !updateInfo.updated
            ? t('upstreamAvailable', { version: updateInfo.latest })
            : updateInfo.updated
            ? t('updatedRestart', { version: updateInfo.current })
            : updateInfo.result === 'ok'
              ? (updateInfo.autoRestart ? t('updatedRestarting', { version: updateInfo.latest }) : t('updated', { version: updateInfo.latest }))
              : t('updateAvailable', { version: updateInfo.latest })),
        linked
          // 工作副本：一键更新会把软链换成 npm 包（本地改动全没），只给「看看改了什么」
          ? h('a', {
            href: `https://github.com/shaobeichen/dsh-pocket/compare/v${updateInfo.current}...v${updateInfo.latest}`,
            target: '_blank',
            rel: 'noreferrer',
            style: { fontSize: 12, color: 'var(--dsw-alias-brand-primary,#4f6ef7)', textDecoration: 'underline', flex: 'none' },
          }, t('upstreamCompare'))
          : updateInfo.result !== 'ok'
          ? h('button', { type: 'button', className: updateInfo.updating ? 'dshp-btn dshp-btn-primary dshp-btn-loading' : 'dshp-btn dshp-btn-primary', onClick: runUpdate, disabled: updateInfo.updating },
            updateInfo.updating ? h('span', { className: 'dshp-spinner' }) : null,
            updateInfo.updating ? t('updating') : t('updateTo', { version: updateInfo.latest }))
          : updateInfo.autoRestart
            ? h('button', { type: 'button', className: 'dshp-btn dshp-btn-ghost dshp-btn-loading', disabled: true }, h('span', { className: 'dshp-spinner' }), t('restarting'))
            : h('button', { type: 'button', className: 'dshp-btn dshp-btn-primary', onClick: restartPocket, disabled: updateInfo.restarting },
              updateInfo.restarting ? h('span', { className: 'dshp-spinner' }) : null,
              updateInfo.restarting ? t('restarting') : t('restartNow')),
      ),
      h('div', { style: styles.muted, marginTop: 4 },
        linked
          ? t('upstreamLinked')
          : updateInfo.updating
          ? t('updatingDetail', { seconds: elapsed(updateInfo.startedAt) })
        : updateInfo.restarting
          ? t('restartingDetail', { seconds: elapsed(updateInfo.startedAt) })
        : updateInfo.result === 'ok'
          ? (updateInfo.autoRestart ? t('updatedAutoDetail') : t('updatedManualDetail'))
        : updateInfo.result === 'fail' ? t('updateFailed', { message: updateInfo.output || '?' })
        : t('currentToLatest', { current: updateInfo.current, latest: updateInfo.latest })),
    ) : null,

    // 访问密码：局域网与公网共用同一个，所以放在两个区块之前统一展示。
    // 回归防线：v1.8 起局域网也要密码，而这里以前只在「公网已开启」时才渲染，
    // 于是默认状态下手机被要求输一个界面上根本没出现过的密码。
    status?.lanToken
      ? h('div', { style: styles.block },
        h('div', { className: 'dshp-pin-row' },
          h('div', { style: { fontWeight: 600, fontSize: 13, flex: 'none' } }, t('pinLabel')),
          h('span', { className: 'dshp-pin' }, String(status.lanToken).replace(/(\d{4})(\d{4})/, '$1 $2')),
          h(CopyButton, { text: status.lanToken, t }),
          h('button', {
            type: 'button',
            className: 'dshp-btn dshp-btn-ghost dshp-btn-sm',
            style: { flex: 'none' },
            onClick: refreshLanPin,
          }, t('refresh')),
        ),
        h('div', { style: { ...styles.muted, marginTop: 6 } }, t('pinScope')),
      )
      : null,

    // 局域网
    h('div', { style: styles.block },
      h('div', { style: { fontWeight: 600, fontSize: 13 } }, t('lanTitle')),
      lanUrl
        ? h('div', null,
          h('img', { src: status.lanQr, alt: 'LAN QR', style: styles.qr }),
          h(UrlRow, { url: lanUrl, t }),
          h('div', { style: styles.muted }, t('lanHint')),
        )
        : h('div', { style: styles.muted }, t('proxyStarting')),
    ),

    // 公网
    h('div', { style: styles.block },
      h('div', { style: { fontWeight: 600, fontSize: 13 } }, t('publicTitle')),
      tunnelUrl
        ? h('div', null,
          h('img', { src: status.tunnelQr, alt: 'Tunnel QR', style: styles.qr }),
          h(UrlRow, { url: tunnelUrl, t }),
          status.accessToken
            ? h('div', { className: 'dshp-pin-row', style: { marginBottom: 8 } },
              h('span', { style: { fontWeight: 600, fontSize: 13, flex: 'none' } }, t('publicPinLabel')),
              h('span', { className: 'dshp-pin' }, String(status.accessToken).replace(/(\d{4})(\d{4})/, '$1 $2')),
              h(CopyButton, { text: status.accessToken, t }),
            )
            : null,
          h('div', { style: styles.muted }, t('publicPinScope')),
          h('div', { style: styles.muted }, t('tunnelAnywhere')),
          h('button', { type: 'button', className: 'dshp-btn dshp-btn-ghost', style: { marginTop: 12 }, onClick: stopTunnel }, t('stopTunnel')),
        )
        // 未开启：先说清楚点下去会发生什么（首次要下 20-50MB，等 1-2 分钟很正常），
        // 再给按钮——否则这里只有一颗蓝色胶囊，点之前无从判断代价
        : h('div', null,
          h('div', { style: { marginTop: 6, fontSize: 12, lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary,#6b7280)' } }, t('publicIntro')),
          h('button', {
            type: 'button',
            className: busy || tunnelStarting ? 'dshp-btn dshp-btn-primary dshp-btn-loading' : 'dshp-btn dshp-btn-primary',
            style: { marginTop: 12 },
            onClick: startTunnel,
            disabled: busy || tunnelStarting,
          },
          busy || tunnelStarting ? h('span', { className: 'dshp-spinner' }) : null,
          busy || tunnelStarting ? t('starting') : t('startTunnel')),
          tunnelStarting
            ? h('div', { style: { marginTop: 8, fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', lineHeight: 1.5 } },
              tunnelPhase === 'downloading'
                ? t('downloadingCloudflared', { seconds: elapsed(tunnelStateStarted) })
                : t('connectingEdge', { seconds: elapsed(tunnelStateStarted) }) + (elapsed(tunnelStateStarted) > 30 ? t('slowHint') : ''))
            : tunnelPhase === 'error'
              ? h('div', { style: { marginTop: 8, fontSize: 12, color: 'var(--dsw-alias-state-error-primary,#dc2626)', lineHeight: 1.5 } },
                t('tunnelFailed', { detail: tunnelStateDetail || t('unknownError') }))
              : null,
        ),
    ),

    error ? h('div', { style: { color: 'var(--dsw-alias-state-error-primary,#dc2626)', fontSize: 12, marginTop: 8 } }, `❌ ${error}`) : null,

    // 页面最底部：反馈入口
    h('div', { style: { ...styles.block, textAlign: 'center' } },
      h('a', { href: 'https://github.com/shaobeichen/dsh-pocket/issues', target: '_blank', rel: 'noreferrer', style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', textDecoration: 'none' } },
        t('feedback')),
    ),
  );
}

export function apply(ctx) {
  // 移动端适配（dsh-web-mobile 移植）：抽屉布局/触控/安全区，仅窄屏生效
  mobileApply(ctx);

  const rpcCall = (endpoint, payload, signal) =>
    ctx.connection.rpc.call(POCKET_RPC_CHANNEL, endpoint, payload, signal);

  // 多语言：注册本页签的词典；bind 返回稳定引用的翻译函数（调用时读当前语言）。
  // 入口只注册一次：settings 外壳的 sections 快照按 ctx.locale 的 revision 失效并
  // 重新 resolve 每个 entry 的 label（见 dsh-client-ui-settings-general），所以
  // `label: () => t('title')` 会在语言切换后被重新求值，无需重注册。
  // ——也**不能**重注册：list slot 同 id 同优先级的第二次 register 会抛
  //   「already has an entry with id "pocket"」，把语言切换一起带崩。
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-pocket: dictionaries');
  const t = ctx.locale.bind(NS);
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      {
        name: 'settings.section',
        id: 'pocket',
        order: 1,
        label: () => t('navLabel'),
        inject: () => ({ rpcCall, t, locale: ctx.locale }),
      },
      PocketSettingsTab,
    ),
  );
  // 外壳的导航图标按 section id 硬编码（未知 id 一律给设置齿轮），只能自己补一次
  installSettingsNavIcon(ctx, () => t('navLabel'));
  // 按钮的 hover / focus-visible / disabled / 转圈都在这张表里（内联 style 写不出状态）
  installTabStyles(ctx);
}

export { name, inject, redactStatus };
