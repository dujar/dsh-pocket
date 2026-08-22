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
  card: { background: 'var(--dsw-alias-bg-layer-1,#fff)', border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', borderRadius: 12, padding: '16px 20px', maxWidth: 480, marginInline: 'auto' },
  block: { borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', marginTop: 16, paddingTop: 16 },
  muted: { color: 'var(--dsw-alias-label-tertiary,#8b93a1)', fontSize: 12, lineHeight: 1.5 },
  code: { fontFamily: 'ui-monospace,Menlo,monospace', fontSize: 12, wordBreak: 'break-all', margin: '6px 0 10px', color: 'var(--dsw-alias-label-primary,inherit)' },
  // 按钮的形状与 hover/focus/disabled 状态都在 client/tab-css.ts（内联 style 写不出状态）
  qr: { width: 220, height: 220, borderRadius: 10, border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', margin: '8px 0' },
  warn: { color: 'var(--dsw-alias-state-warn-primary,#b45309)', fontSize: 12, lineHeight: 1.5 },
  // 面板内部：两个标签共用同一套居中列布局，切换时版面不变，只换内容
  panelInner: { width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 },
  hint: { color: 'var(--dsw-alias-label-tertiary,#8b93a1)', fontSize: 12, lineHeight: 1.5, textAlign: 'center' },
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

/** 密码行：局域网与公网共用同一份排版——同一个东西不该在两个标签里长得不一样。
    动作按钮靠 marginLeft:auto 钉在右侧，公网少一颗「刷新」也不会让复制按钮换位置。 */
function PinRow({ label, pin, hint, t, onRefresh, onCustomize }) {
  return h('div', { className: 'dshp-pin-row', style: { width: '100%' }, title: hint },
    h('span', { style: { fontWeight: 600, fontSize: 13, flex: 'none' } }, label),
    h('span', { className: 'dshp-pin' }, String(pin).replace(/(\d{4})(\d{4})/, '$1 $2')),
    h('div', { style: { display: 'flex', gap: 6, marginLeft: 'auto', flex: 'none' } },
      h(CopyButton, { text: pin, t }),
      onRefresh
        ? h('button', { type: 'button', className: 'dshp-btn dshp-btn-ghost dshp-btn-sm', onClick: onRefresh }, t('refresh'))
        : null,
      // 自定义密码（issue #33）：把随机 PIN 换成自己固定的 8 位数字
      onCustomize
        ? h('button', { type: 'button', className: 'dshp-btn dshp-btn-ghost dshp-btn-sm', onClick: onCustomize }, t('pinCustomize'))
        : null,
    ),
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
  const [updateExpanded, setUpdateExpanded] = useState(false); // 更新详情是否展开
  const [activeTab, setActiveTab] = useState('lan'); // 当前选中的连接标签：'lan' | 'public' | 'bot'
  const [tabPicked, setTabPicked] = useState(false); // 标签是否已由用户/首屏状态定过

  // Telegram 机器人通道（v1.10）：配置态、轮询开关与输入框草稿。
  // bot 状态独立于主状态：旧 host 没有 bot 端点时静默降级，别拖垮整个页签。
  const [botStatus, setBotStatus] = useState(null);
  const [botTokenDraft, setBotTokenDraft] = useState('');
  const [botBusy, setBotBusy] = useState(false);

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
        setUpdateExpanded(false);
        if (!sessionStorage.getItem('dshp-auto-reloaded')) {
          sessionStorage.setItem('dshp-auto-reloaded', '1');
          setTimeout(() => { try { location.reload(); } catch { /* 忽略 */ } }, 2000);
        }
      }
    } catch { /* 忽略瞬时失败 */ }
  };

  // bot 状态独立轮询：端点不存在（旧 host）时静默降级，别在页签上刷红
  const loadBot = async () => {
    try {
      setBotStatus(await call(POCKET_ENDPOINTS.botStatus, {}));
    } catch { /* 静默 */ }
  };

  useEffect(() => {
    load();
    loadBot();
    const t = setInterval(() => { load(); loadBot(); }, 3000);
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
      setError(null);
    } catch (err) {
      setError(err?.message ?? String(err));
    }
  };

  // 局域网访问密码开关（issue #24）：默认开启；关掉后同网段设备扫码直连（公网不受影响）。
  // status 可能还是 null（首次渲染），一律走可选链——上游 1.9.0 就是在这里裸取 status.lanAuthEnabled
  // 白屏了一整个版本（见 upstream 9cffedd）。
  const setLanAuth = async (on) => {
    try {
      const r = await call(POCKET_ENDPOINTS.lanAuthSetEnabled, { on });
      setStatus((s) => ({ ...s, lanAuthEnabled: r.lanAuthEnabled }));
      setError(null);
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

  // 安全免责声明（issue #31）：每次开启公网都必须先弹框勾选「我已知情」。
  // 服务端同样强制（tunnel.start 需 disclaimer: true），防绕过前端直接调 RPC。
  const [disclaimerOpen, setDisclaimerOpen] = useState(false);
  const [disclaimerChecked, setDisclaimerChecked] = useState(false);

  const doStartTunnel = async () => {
    setBusy(true);
    setError(null);
    setTunnelState({ phase: 'starting', detail: '正在开启…', startedAt: Date.now() });
    try {
      setStatus(await call(POCKET_ENDPOINTS.tunnelStart, { disclaimer: true }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const startTunnel = () => {
    // 每次开启都弹免责确认（勾选后才能继续）
    setDisclaimerChecked(false);
    setDisclaimerOpen(true);
  };
  const confirmDisclaimer = () => {
    if (!disclaimerChecked) return; // 未勾选不允许
    setDisclaimerOpen(false);
    doStartTunnel();
  };

  const stopTunnel = async () => {
    try { setStatus(await call(POCKET_ENDPOINTS.tunnelStop, {})); } catch { /* 忽略 */ }
  };

  // ── Telegram 机器人动作：每个都回新快照，错误就地显示在页签里 ──
  const botRun = (endpoint, payload) => async () => {
    if (botBusy) return;
    setBotBusy(true);
    try {
      setBotStatus(await call(endpoint, payload ?? {}));
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBotBusy(false);
    }
  };
  const linkBotToken = async () => {
    if (botBusy || botTokenDraft.trim() === '') return;
    setBotBusy(true);
    try {
      setBotStatus(await call(POCKET_ENDPOINTS.botSetToken, { token: botTokenDraft.trim() }));
      setBotTokenDraft(''); // 关联成功即清空：token 不该在输入框里过夜
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBotBusy(false);
    }
  };
  // 自定义访问密码（issue #33，cherry-pick 自上游 v1.11.0）：公网/局域网各自设固定
  // 的 8 位数字；自定义后公网开启不再自动轮换。customPin: { which, value, err } | null
  const [customPin, setCustomPin] = useState(null);
  const saveCustomPin = async (which) => {
    try {
      const r = await call(POCKET_ENDPOINTS.pinSetCustom, { which, value: customPin?.value ?? '' });
      setStatus((s) => ({
        ...s,
        accessToken: which === 'public' ? r.pin : s.accessToken,
        lanToken: which === 'lan' ? r.pin : s.lanToken,
        publicPinCustom: which === 'public' ? true : s.publicPinCustom,
        lanPinCustom: which === 'lan' ? true : s.lanPinCustom,
      }));
      setCustomPin(null);
      setError(null);
    } catch (err) {
      setCustomPin((c) => ({ ...c, err: err?.message ?? String(err) }));
    }
  };
  // 自定义输入行（公网/局域网共用）：输入框 + 保存/取消（样式对齐 bot token 输入行）
  const customPinRow = (which) => h('div', { style: { display: 'flex', gap: 6, width: '100%', alignItems: 'center', marginTop: 6, flexWrap: 'wrap' } },
    h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', flex: 'none' } }, t('pinCustomizing')),
    h('input', {
      type: 'password',
      inputMode: 'numeric',
      maxLength: 8,
      value: customPin?.value ?? '',
      autoFocus: true,
      'aria-label': t('pinCustomizing'),
      onChange: (e) => setCustomPin((c) => ({ ...c, value: e.target.value.replace(/\D/g, ''), err: null })),
      onKeyDown: (e) => { if (e.key === 'Enter') void saveCustomPin(which); if (e.key === 'Escape') setCustomPin(null); },
      style: {
        width: 110, height: 28,
        border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', borderRadius: 8,
        padding: '0 10px', fontSize: 13, letterSpacing: 2, textAlign: 'center', outline: 'none',
      },
    }),
    h('button', { type: 'button', className: 'dshp-btn dshp-btn-sm', onClick: () => void saveCustomPin(which) }, t('pinSave')),
    h('button', { type: 'button', className: 'dshp-btn dshp-btn-ghost dshp-btn-sm', onClick: () => setCustomPin(null) }, t('pinCancel')),
    customPin?.err ? h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-state-error-primary,#dc2626)' } }, customPin.err) : null,
  );
  const lanUrl = status?.lanUrl;
  const tunnelUrl = status?.tunnelUrl;
  const tunnelPhase = tunnelState?.phase ?? 'idle';
  const tunnelStarting = ['downloading', 'starting', 'registering'].includes(tunnelPhase);
  const tunnelStateDetail = tunnelState?.detail ?? '';
  const tunnelStateStarted = tunnelState?.startedAt ?? null;

  // 标签上的状态点：不点进去也知道公网开没开——整页唯一真正会变的状态就是它。
  const lanDot = lanUrl ? 'on' : 'off';
  const publicDot = tunnelUrl ? 'on' : (busy || tunnelStarting) ? 'busy' : tunnelPhase === 'error' ? 'err' : 'off';
  // Telegram 标签的状态点：running → on；配置了但停着/报错 → off / err；没配过不显示点
  const botDot = botStatus?.error ? 'err' : botStatus?.running ? 'on' : 'off';
  const dotLabel = (s) => (s === 'on' ? t('stateReady') : s === 'busy' ? t('stateStarting') : s === 'err' ? t('stateError') : t('stateOff'));

  // 首屏落点：公网已经开着就直接进公网标签（否则要点一下才看得到自己开过的东西）。
  // 只在用户还没自己点过标签时生效——之后一切以用户的选择为准。
  useEffect(() => {
    if (tabPicked) return;
    if (tunnelUrl) { setActiveTab('public'); setTabPicked(true); }
    else if (lanUrl) setTabPicked(true);
  }, [tabPicked, tunnelUrl, lanUrl]);

  // 徽标文案跟着更新流程走：原来无论「更新中」还是「更新失败」都写「有新版本」，
  // 折叠状态下等于整段流程没有任何反馈。
  const lanAuthOn = status?.lanAuthEnabled !== false; // 默认开启：字段缺失/status 未到都按「要密码」

  const pill = !updateInfo ? null
    : updateInfo.updating ? { text: t('pillUpdating'), busy: true }
    : updateInfo.restarting ? { text: t('restarting'), busy: true }
    : updateInfo.result === 'fail' ? { text: t('pillFailed'), tone: 'err' }
    : (updateInfo.updated || updateInfo.result === 'ok') ? { text: t('pillRestart'), tone: 'ok' }
    : { text: t('updateHint') };

  // ── 更新按钮组（提取出来，标题栏和展开区共用）───────────────────────
  const UpdateActions = () => {
    if (!updateInfo) return null;
    const showActions = !linked && updateInfo.result !== 'ok';
    return h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
      h('span', { style: { fontWeight: 600, fontSize: 13 } },
        linked && updateInfo.result !== 'ok' && !updateInfo.updated
          ? t('upstreamAvailable', { version: updateInfo.latest })
          : updateInfo.updated
          ? t('updatedRestart', { version: updateInfo.current })
          : updateInfo.result === 'ok'
            ? (updateInfo.autoRestart ? t('updatedRestarting', { version: updateInfo.latest }) : t('updated', { version: updateInfo.latest }))
            : t('updateAvailable', { version: updateInfo.latest })),
      linked
        ? h('a', {
          href: `https://github.com/shaobeichen/dsh-pocket/compare/v${updateInfo.current}...v${updateInfo.latest}`,
          target: '_blank',
          rel: 'noreferrer',
          style: { fontSize: 12, color: 'var(--dsw-alias-brand-primary,#4f6ef7)', textDecoration: 'underline', flex: 'none' },
        }, t('upstreamCompare'))
        : showActions
        ? h('button', {
          type: 'button',
          className: updateInfo.updating ? 'dshp-btn dshp-btn-primary dshp-btn-loading' : 'dshp-btn dshp-btn-primary',
          onClick: runUpdate,
          disabled: updateInfo.updating,
        },
          updateInfo.updating ? h('span', { className: 'dshp-spinner' }) : null,
          updateInfo.updating ? t('updating') : t('updateTo', { version: updateInfo.latest }))
        : updateInfo.restarting
        ? h('button', {
          type: 'button',
          className: 'dshp-btn dshp-btn-ghost dshp-btn-loading',
          disabled: true,
        }, h('span', { className: 'dshp-spinner' }), t('restarting'))
        : h('button', {
          type: 'button',
          className: 'dshp-btn dshp-btn-primary',
          onClick: restartPocket,
          disabled: updateInfo.restarting,
        },
          updateInfo.restarting ? h('span', { className: 'dshp-spinner' }) : null,
          updateInfo.restarting ? t('restarting') : t('restartNow')),
    );
  };

  const UpdateDetail = () => {
    if (!updateInfo) return null;
    return h('div', { style: { ...styles.muted, marginTop: 4, fontSize: 11 } },
      linked
        ? t('upstreamLinked')
        : updateInfo.updating
        ? t('updatingDetail', { seconds: elapsed(updateInfo.startedAt) })
        : updateInfo.restarting
        ? t('restartingDetail', { seconds: elapsed(updateInfo.startedAt) })
        : updateInfo.result === 'ok'
        ? (updateInfo.autoRestart ? t('updatedAutoDetail') : t('updatedManualDetail'))
        : updateInfo.result === 'fail'
        ? t('updateFailed', { message: updateInfo.output || '?' })
        : t('currentToLatest', { current: updateInfo.current, latest: updateInfo.latest }));
  };

  // ── LAN tab 内容 ──────────────────────────────────────────────────
  // 顺序刻意和公网面板一模一样：二维码 → 地址 → 密码 → 一句说明。
  // 这也是真实操作顺序（先扫码或复制链接，手机才会问密码），两个标签来回切时
  // 眼睛不用重新找东西。密码的适用范围收进 title，不再多占一行和 lanHint 说重话。
  const LanContent = () => (
    !lanUrl
      ? h('div', { style: styles.muted }, t('proxyStarting'))
      : h('div', { style: styles.panelInner },
        h('img', { src: status.lanQr, alt: 'LAN QR', style: styles.qr }),
        h(UrlRow, { url: lanUrl, t }),
        lanAuthOn && status.lanToken
          ? (customPin?.which === 'lan'
            ? customPinRow('lan')
            : h(PinRow, {
              label: t('pinLabel'),
              pin: status.lanToken,
              hint: status?.lanPinCustom ? t('pinScopeCustom') : t('pinScope'),
              t,
              onRefresh: refreshLanPin,
              onCustomize: () => setCustomPin({ which: 'lan', value: '', err: null }),
            }))
          : null,
        lanAuthOn
          ? h('div', { style: styles.hint }, t('lanHint'))
          : h('div', { className: 'dshp-notice-warn' }, t('lanAuthOffNotice')),
        // 开关放在最后：它是设置，不是这个面板的主角（顺序同上游 4cdd3ec）
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 } },
          h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)' } }, t('lanAuthLabel')),
          h('div', { className: 'dshp-seg', role: 'group', 'aria-label': t('lanAuthLabel') },
            h('button', {
              type: 'button',
              className: `dshp-seg-btn ${lanAuthOn ? 'dshp-seg-btn--active' : ''}`,
              'aria-pressed': lanAuthOn,
              onClick: () => setLanAuth(true),
            }, t('lanAuthOn')),
            h('button', {
              type: 'button',
              className: `dshp-seg-btn dshp-seg-btn--off ${lanAuthOn ? '' : 'dshp-seg-btn--active'}`,
              'aria-pressed': !lanAuthOn,
              onClick: () => setLanAuth(false),
            }, t('lanAuthOff')),
          ),
        ),
      )
  );

  // ── Public tab 内容 ───────────────────────────────────────────────
  const PublicContent = () => {
    if (!tunnelUrl) {
      // 未开启：先说清楚点下去会发生什么（首次要下 20-50MB，等 1-2 分钟很正常），
      // 再给按钮——否则这里只有一颗蓝色胶囊，点之前无从判断代价
      return h('div', { style: styles.panelInner },
        h('div', { style: { ...styles.hint, maxWidth: 320 } }, t('publicIntro')),
        h('button', {
          type: 'button',
          className: busy || tunnelStarting ? 'dshp-btn dshp-btn-primary dshp-btn-loading' : 'dshp-btn dshp-btn-primary',
          onClick: startTunnel,
          disabled: busy || tunnelStarting,
        },
          busy || tunnelStarting ? h('span', { className: 'dshp-spinner' }) : null,
          busy || tunnelStarting ? t('starting') : t('startTunnel')),
        tunnelStarting
          ? h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)', lineHeight: 1.5 } },
            tunnelPhase === 'downloading'
              ? t('downloadingCloudflared', { seconds: elapsed(tunnelStateStarted) })
              : t('connectingEdge', { seconds: elapsed(tunnelStateStarted) }) + (elapsed(tunnelStateStarted) > 30 ? t('slowHint') : ''))
          : tunnelPhase === 'error'
          ? h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-state-error-primary,#dc2626)', lineHeight: 1.5 } },
            t('tunnelFailed', { detail: tunnelStateDetail || t('unknownError') }))
          : null,
      );
    }
    // 已开启——顺序与局域网面板对齐
    return h('div', { style: styles.panelInner },
      h('img', { src: status.tunnelQr, alt: 'Tunnel QR', style: styles.qr }),
      h(UrlRow, { url: tunnelUrl, t }),
      status.accessToken
        ? (customPin?.which === 'public'
          ? customPinRow('public')
          : h(PinRow, {
            label: t('publicPinLabel'),
            pin: status.accessToken,
            hint: status?.publicPinCustom ? t('pinScopeCustom') : t('publicPinScope'),
            t,
            onCustomize: () => setCustomPin({ which: 'public', value: '', err: null }),
          }))
        : null,
      h('div', { style: styles.hint }, t('tunnelAnywhere')),
      h('button', {
        type: 'button',
        className: 'dshp-btn dshp-btn-ghost',
        style: { marginTop: 4 },
        onClick: stopTunnel,
      }, t('stopTunnel')),
    );
  };

  // ── Telegram tab 内容 ─────────────────────────────────────────────
  // 三段式：未配置 → 引导 + token 输入；已配置 → 运行开关 + 配对码 + 已配对聊天。
  // botStatus 为 null（端点还没回）时按「未配置」渲染但不给按钮，避免闪错。
  const BotContent = () => {
    const b = botStatus;
    // 未配置：引导三步 + token 输入框
    if (!b?.configured) {
      return h('div', { style: styles.panelInner },
        h('div', { style: { ...styles.hint, maxWidth: 340 } }, t('botIntro')),
        h('div', { style: { alignSelf: 'flex-start', fontSize: 12, lineHeight: 1.7, color: 'var(--dsw-alias-label-secondary,#6b7280)' } },
          h('div', null, t('botHowTitle')),
          h('div', null, t('botHow1')),
          h('div', null, t('botHow2')),
          h('div', null, t('botHow3'))),
        h('div', { style: { display: 'flex', gap: 6, width: '100%', alignItems: 'center' } },
          h('input', {
            type: 'password',
            value: botTokenDraft,
            placeholder: t('botTokenPlaceholder'),
            onChange: (e) => setBotTokenDraft(e.target.value),
            onKeyDown: (e) => { if (e.key === 'Enter') void linkBotToken(); },
            style: {
              flex: 1, minWidth: 0, height: 32,
              border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', borderRadius: 8,
              padding: '0 10px', fontSize: 12,
              background: 'var(--dsw-alias-bg-layer-1,#fff)',
              color: 'var(--dsw-alias-label-primary,inherit)',
            },
            'aria-label': t('botTokenLabel'),
          }),
          h('a', {
            href: 'https://t.me/BotFather', target: '_blank', rel: 'noreferrer',
            className: 'dshp-btn dshp-btn-ghost dshp-btn-sm', style: { textDecoration: 'none' },
          }, t('botOpenBotfather')),
          h('button', {
            type: 'button',
            className: botBusy || botTokenDraft.trim() === '' ? 'dshp-btn dshp-btn-primary dshp-btn-loading' : 'dshp-btn dshp-btn-primary',
            onClick: linkBotToken,
            disabled: botBusy || botTokenDraft.trim() === '',
          }, botBusy ? h('span', { className: 'dshp-spinner' }) : null, botBusy ? t('starting') : t('botSaveToken')),
        ),
      );
    }
    // 已配置：运行态 + 配对码 + 已配对聊天列表
    const pairLeft = b.pairExpiresAt ? Math.max(0, Math.ceil((b.pairExpiresAt - Date.now()) / 1000)) : 0;
    return h('div', { style: styles.panelInner },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
        h('span', { style: { fontSize: 13, fontWeight: 600 } }, b.username ? '@' + b.username : 'Telegram'),
        b.running
          ? h('span', { className: 'dshp-dot dshp-dot--on', title: dotLabel('on') })
          : h('span', { className: 'dshp-dot', title: dotLabel('off') }),
        b.error ? h('span', { style: { color: 'var(--dsw-alias-state-error-primary,#dc2626)', fontSize: 12 } }, b.error) : null,
        h('button', {
          type: 'button',
          className: botBusy ? 'dshp-btn dshp-btn-ghost dshp-btn-loading' : 'dshp-btn dshp-btn-ghost',
          style: { marginLeft: 'auto' },
          onClick: b.running ? botRun(POCKET_ENDPOINTS.botStop) : botRun(POCKET_ENDPOINTS.botStart),
          disabled: botBusy,
        }, botBusy ? h('span', { className: 'dshp-spinner' }) : null, b.running ? t('botStopPolling') : t('botStartPolling')),
      ),
      // 配对码（有就展示；没有点「刷新」生成）
      b.pairCode
        ? h(PinRow, {
          label: t('botPairLabel'),
          pin: b.pairCode,
          hint: `${t('botPairScope')} (${Math.floor(pairLeft / 60)}:${String(pairLeft % 60).padStart(2, '0')})`,
          t,
          onRefresh: () => void botRun(POCKET_ENDPOINTS.botPairRefresh)(),
        })
        : h('button', {
          type: 'button', className: 'dshp-btn dshp-btn-ghost dshp-btn-sm',
          onClick: () => void botRun(POCKET_ENDPOINTS.botPairRefresh)(),
        }, t('refresh')),
      h('div', { style: { ...styles.hint, maxWidth: 340 } }, t('botPairScope')),
      // 已配对聊天
      (b.chats?.length ?? 0) > 0
        ? h('div', { style: { width: '100%' } },
          h('div', { style: { fontWeight: 600, fontSize: 13, marginBottom: 4 } }, `${t('botChatsLabel')} · ${b.chats.length}`),
          ...b.chats.map((c) => h('div', { key: c.id, className: 'dshp-url-row', style: { width: '100%' } },
            h('span', { className: 'dshp-url', style: { flex: 1 } }, `${c.title || c.id} · ${String(c.id)}`),
            h('button', {
              type: 'button', className: 'dshp-btn dshp-btn-ghost dshp-btn-sm',
              onClick: () => void botRun(POCKET_ENDPOINTS.botUnlink, { chatId: c.id })(),
            }, t('botUnlink')))))
        : h('div', { style: styles.hint }, t('botNoChats')),
      h('div', { style: { ...styles.warn, marginTop: 4 } }, t('botSecurityHint')),
    );
  };

  return h('div', { style: styles.card },
    // ── 标题行 ──────────────────────────────────────────────────────
    h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 } },
      h('div', null,
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          h(IconPhone16, { size: 18, style: { color: 'var(--dsw-alias-brand-primary,#4f6ef7)', flexShrink: 0 } }),
          h('strong', null, t('title')),
        ),
        h('div', { style: styles.muted }, t('subtitle')),
      ),
      // 紧凑更新徽标（桌面端不显示）。详情不再吊在标题右下角——那会把标题挤窄；
      // 展开的是标题行下面的一整条，宽度够放按钮和一整句说明。
      !isDesktop && pill
        ? h('button', {
          type: 'button',
          className: `dshp-pill${pill.tone ? ` dshp-pill--${pill.tone}` : ''}`,
          onClick: () => setUpdateExpanded((e) => !e),
          'aria-expanded': updateExpanded,
        },
          pill.busy
            ? h('span', { className: 'dshp-spinner', style: { width: 8, height: 8, borderWidth: 1 } })
            : h('span', { className: `dshp-dot${pill.tone === 'err' ? ' dshp-dot--err' : pill.tone === 'ok' ? ' dshp-dot--on' : ' dshp-dot--busy'}` }),
          pill.text,
        )
        : null,
    ),

    // 更新详情：折叠态高度为 0（元素常驻，所以展开真的会动画；之前是条件挂载，
    // 挂上来就已经是展开态，那套 max-height 过渡从来没播过）
    !isDesktop && pill
      ? h('div', { className: `dshp-expand${updateExpanded ? ' dshp-expand--open' : ''}` },
        h('div', { style: { background: 'var(--dsw-alias-bg-layer-2,#f3f4f6)', borderRadius: 10, padding: '10px 12px', marginTop: 10 } },
          h(UpdateActions),
          h(UpdateDetail),
        ))
      : null,

    // 重启后提示（进程在后台运行，停止方法）——左侧蓝色色条（桌面端不会触发本插件的自重启）
    !isDesktop && restartNotice ? h('div', { style: { ...styles.block, borderLeft: '4px solid var(--dsw-alias-brand-primary,#4f6ef7)', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-2,#f3f4f6)', padding: '10px 12px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
        h('div', { style: { fontWeight: 600, fontSize: 13 } }, t('restarted')),
        h('button', { type: 'button', className: 'dshp-btn dshp-btn-ghost dshp-btn-sm', onClick: () => setRestartNotice(false) }, t('ok')),
      ),
      h('div', { style: { ...styles.muted, marginTop: 4, wordBreak: 'break-all' } }, t('restartedHint')),
    ) : null,

    // ── 统一连接卡片（LAN / Public 标签页）───────────────────────
    h('div', { className: 'dshp-card', style: { marginTop: 12 } },
      h('div', { className: 'dshp-tabs', role: 'tablist' },
        [['lan', t('tabLan'), lanDot], ['public', t('tabPublic'), publicDot], ['bot', t('tabBot'), botDot]].map(([id, label, dot]) =>
          h('button', {
            key: id,
            type: 'button',
            role: 'tab',
            id: `dshp-tab-${id}`,
            'aria-selected': activeTab === id,
            'aria-controls': 'dshp-panel',
            title: `${label} · ${dotLabel(dot)}`,
            className: `dshp-tab ${activeTab === id ? 'dshp-tab--active' : ''}`,
            onClick: () => { setActiveTab(id); setTabPicked(true); },
          },
            h('span', { className: `dshp-dot${dot === 'off' ? '' : ` dshp-dot--${dot}`}` }),
            label)),
      ),
      h('div', {
        className: 'dshp-panel',
        id: 'dshp-panel',
        role: 'tabpanel',
        'aria-labelledby': `dshp-tab-${activeTab}`,
      },
        activeTab === 'lan' ? LanContent() : activeTab === 'bot' ? BotContent() : PublicContent(),
      ),
    ),

    error ? h('div', { style: { color: 'var(--dsw-alias-state-error-primary,#dc2626)', fontSize: 12, marginTop: 8 } }, `❌ ${error}`) : null,

    // 安全免责声明弹框（issue #31）：每次开启公网访问前确认
    disclaimerOpen ? h('div', { style: { position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 } },
      h('div', { style: { background: 'var(--dsw-alias-bg-layer-1,#fff)', borderRadius: 12, maxWidth: 420, width: '100%', padding: '20px 22px', boxShadow: '0 8px 32px rgba(0,0,0,.18)' } },
        h('div', { style: { fontWeight: 600, fontSize: 15, color: 'var(--dsw-alias-state-warn-primary,#b45309)', marginBottom: 10 } }, t('disclaimerTitle')),
        h('div', { style: { fontSize: 13, lineHeight: 1.7, color: 'var(--dsw-alias-label-primary,inherit)' } }, t('disclaimerBody')),
        h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, fontSize: 13, cursor: 'pointer' } },
          h('input', { type: 'checkbox', checked: disclaimerChecked, onChange: (e) => setDisclaimerChecked(e.target.checked), style: { width: 16, height: 16 } }),
          t('disclaimerAgree'),
        ),
        h('div', { style: { display: 'flex', gap: 8, marginTop: 16 } },
          h('button', { className: 'dshp-btn dshp-btn-ghost', style: { flex: 1 }, onClick: () => setDisclaimerOpen(false) }, t('pinCancel')),
          h('button', {
            className: 'dshp-btn dshp-btn-primary',
            style: { flex: 1, opacity: disclaimerChecked ? 1 : .5 },
            disabled: !disclaimerChecked,
            onClick: confirmDisclaimer,
          }, t('disclaimerAgree')),
        ),
        !disclaimerChecked ? h('div', { style: { marginTop: 8, fontSize: 12, color: 'var(--dsw-alias-state-error-primary,#dc2626)' } }, t('disclaimerHint')) : null,
      ),
    ) : null,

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
