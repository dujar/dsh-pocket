// 设置页签的按钮样式表。
//
// 为什么用样式表而不是内联 style：hover / focus-visible / disabled / 动画这些状态
// 内联样式根本写不出来——之前的按钮把 disabled 传给了 <button>，视觉上却毫无变化
// （还保持 cursor:pointer），开启公网的整个等待过程里按钮看起来都还能再点一次。
//
// 数值与 token 不是自己发明的，抄的是官方设置分区（dsh-client-ui-settings-models
// 的 .primaryButton / .secondaryButton）：36px 高、hover 用 --dsw-alias-button-primary-hover、
// disabled 用 opacity .4 + cursor:default、focus-visible 用 2px 的 --dsw-alias-border-l3 描边。
// 前景色也走 --dsw-alias-label-primary-foreground，不再硬编码 #fff（深色主题下会脏）。
// 注入方式同样照官方 CSS Modules 的做法：带 data-plugin-css 标记，重复注入自动跳过。

const TAG_ID = 'dsh-pocket/settings-tab'

export const TAB_CSS = `
.dshp-btn {
  box-sizing: border-box;
  height: 36px;
  padding: 0 16px;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 22px;
  border: none;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  transition: background-color .15s cubic-bezier(.22,1,.36,1), opacity .15s cubic-bezier(.22,1,.36,1);
}
.dshp-btn:disabled { opacity: .4; cursor: default; }
/* 「进行中」不等于「不可用」：真 disabled 用官方的 .4，进行中用 .7 + cursor:progress，
   否则白字压在 40% 的品牌蓝上几乎读不出来，而这恰恰是最需要读清楚的一分钟。 */
.dshp-btn-loading:disabled { opacity: .7; cursor: progress; }
.dshp-btn:focus-visible { box-shadow: 0 0 0 2px var(--dsw-alias-border-l3, #d1d5db); outline: none; }
.dshp-btn-sm { height: 28px; padding: 0 12px; font-size: 12px; line-height: 18px; }

.dshp-btn-primary {
  background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #4f6ef7));
  color: var(--dsw-alias-label-primary-foreground, #fff);
}
.dshp-btn-primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary, #4f6ef7));
}
.dshp-btn-primary:active:not(:disabled) { transform: translateY(.5px); }

.dshp-btn-ghost {
  background: transparent;
  border: 1px solid var(--dsw-alias-border-l2, #d1d5db);
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 400;
}
.dshp-btn-ghost:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover-solid, var(--dsw-alias-interactive-bg-hover, #f3f4f6));
}

/* 访问密码行：整页最关键的一条信息（手机上必须输它），所以给它一块独立底色，
   而不是混在灰色小字里。数字用等宽 + 字距，照着念、照着敲都不会串行。 */
.dshp-pin-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--dsw-alias-bg-module-platform, #f3f4f6);
}
.dshp-pin {
  font-family: ui-monospace, Menlo, monospace;
  font-size: 18px;
  line-height: 24px;
  letter-spacing: 2px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary, inherit);
  user-select: all; /* 双击即可整段选中，方便手输之外的场景 */
}

/* URL 行：地址占满剩余宽度，复制按钮钉在右侧不随长度跳动 */
.dshp-url-row { display: flex; align-items: center; gap: 8px; margin: 6px 0 10px; }
.dshp-url {
  font-family: ui-monospace, Menlo, monospace;
  font-size: 12px;
  line-height: 18px;
  word-break: break-all;
  flex: 1;
  min-width: 0;
  color: var(--dsw-alias-label-primary, inherit);
}

/* 进行中的按钮里放一枚 12px 转圈：文案换成「开启中…」还不够，
   等待期最长 1-2 分钟（首次要下 cloudflared），需要一个一直在动的信号。 */
.dshp-spinner {
  width: 12px;
  height: 12px;
  flex: none;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  border-right-color: transparent;
  animation: dshp-spin .7s linear infinite;
}
@keyframes dshp-spin { to { transform: rotate(360deg); } }

/* ── 统一连接卡片 ─────────────────────────────────────────────────── */
/* 标题行里的小徽标：有新版本时出现在标题旁，点击展开详情。
   用 <button> 而不是 <span>：这是整页唯一一个「点了才看得到内容」的控件，
   键盘走不到它 = 更新入口对键盘用户不存在。 */
.dshp-pill {
  appearance: none;
  border: none;
  font: inherit;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  background: var(--dsw-alias-state-warn-fill, #fef3c7);
  color: var(--dsw-alias-state-warn-primary, #b45309);
  cursor: pointer;
  transition: background-color .15s cubic-bezier(.22,1,.36,1);
  white-space: nowrap;
  flex-shrink: 0;
}
.dshp-pill:hover {
  background: var(--dsw-alias-state-warn-hover, #fde68a);
}
.dshp-pill:focus-visible {
  outline: 2px solid var(--dsw-alias-border-l3, #d1d5db);
  outline-offset: 2px;
}
/* 徽标跟着更新流程换色：更新失败还留在「有新版本」的黄色上会读成「还没开始」。 */
.dshp-pill--ok {
  background: var(--dsw-alias-state-success-fill, #dcfce7);
  color: var(--dsw-alias-state-success-primary, #15803d);
}
.dshp-pill--ok:hover { background: var(--dsw-alias-state-success-hover, #bbf7d0); }
.dshp-pill--err {
  background: var(--dsw-alias-state-error-fill, #fee2e2);
  color: var(--dsw-alias-state-error-primary, #dc2626);
}
.dshp-pill--err:hover { background: var(--dsw-alias-state-error-hover, #fecaca); }

/* 标签栏：分隔「局域网」和「公网」两个子面板 */
.dshp-tabs {
  display: flex;
  gap: 0;
  border-bottom: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  margin-bottom: 16px;
}
.dshp-tab {
  flex: 1;
  height: 36px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary, #8b93a1);
  cursor: pointer;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  transition: color .15s cubic-bezier(.22,1,.36,1), border-color .15s cubic-bezier(.22,1,.36,1);
  white-space: nowrap;
}
.dshp-tab:hover {
  color: var(--dsw-alias-label-secondary, #6b7280);
}
.dshp-tab:focus-visible {
  outline: 2px solid var(--dsw-alias-border-l3, #d1d5db);
  outline-offset: -2px;
  border-radius: 4px 4px 0 0;
}
.dshp-tab--active {
  color: var(--dsw-alias-brand-primary, #4f6ef7);
  border-bottom-color: var(--dsw-alias-brand-primary, #4f6ef7);
}

/* 连接卡片整体容器：圆角 + 边框 + 内边距 */
.dshp-card {
  background: var(--dsw-alias-bg-layer-1, #fff);
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  border-radius: 12px;
  padding: 16px 20px;
  overflow: hidden;
}

/* ── 可展开的更新详情区 ───────────────────────────────────────────── */
.dshp-expand {
  max-height: 0;
  overflow: hidden;
  transition: max-height .25s cubic-bezier(.22,1,.36,1), opacity .2s ease;
  opacity: 0;
}
.dshp-expand--open {
  max-height: 300px;
  opacity: 1;
}

/* 标签上的状态点：不点进去也知道公网开没开。整页的核心状态就这一个，
   把它压成 6px 的一颗点比再写一行说明文字更快被读到。 */
.dshp-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
  background: var(--dsw-alias-label-quaternary, #c4c9d4);
}
.dshp-dot--on { background: var(--dsw-alias-state-success-primary, #16a34a); }
.dshp-dot--busy {
  background: var(--dsw-alias-state-warn-primary, #b45309);
  animation: dshp-pulse 1.2s ease-in-out infinite;
}
.dshp-dot--err { background: var(--dsw-alias-state-error-primary, #dc2626); }
@keyframes dshp-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .25; } }

/* 面板给一个下限高度：局域网面板有二维码、公网未开启只有一句话加一颗按钮，
   来回切标签时整张卡片会跳半屏——固定下限让切换只换内容，不换版面。 */
.dshp-panel {
  min-height: 300px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 4px 0;
}

/* 局域网密码开关（issue #24）：两颗胶囊的分段控件。上游用的是两颗独立按钮，
   选中态靠背景色区分——分段控件能同时表达「二选一」和「现在选的是哪个」。 */
.dshp-seg {
  display: inline-flex;
  padding: 2px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-module-platform, #f3f4f6);
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  flex: none;
}
.dshp-seg-btn {
  appearance: none;
  border: none;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  height: 24px;
  padding: 0 12px;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8b93a1);
  cursor: pointer;
  transition: background-color .15s cubic-bezier(.22,1,.36,1), color .15s cubic-bezier(.22,1,.36,1);
}
.dshp-seg-btn:hover:not(:disabled) { color: var(--dsw-alias-label-primary, inherit); }
.dshp-seg-btn:focus-visible { outline: 2px solid var(--dsw-alias-border-l3, #d1d5db); outline-offset: 1px; }
.dshp-seg-btn--active {
  background: var(--dsw-alias-bg-layer-1, #fff);
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, .06);
}
/* 关掉密码是把门开着，用警示色说清楚代价——不能和普通说明文字长一样。 */
.dshp-seg-btn--active.dshp-seg-btn--off {
  color: var(--dsw-alias-state-warn-primary, #b45309);
}
.dshp-notice-warn {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
  background: var(--dsw-alias-state-warn-fill, #fef3c7);
  color: var(--dsw-alias-state-warn-primary, #b45309);
}

@media (prefers-reduced-motion: reduce) {
  .dshp-btn { transition: none; }
  .dshp-btn-primary:active:not(:disabled) { transform: none; }
  .dshp-spinner { animation: none; opacity: .6; }
  .dshp-expand { transition: none; }
  .dshp-dot--busy { animation: none; }
}
`

/** 注入一次（重复调用/热重载都安全）；返回移除函数交给 ctx.effect。 */
export function installTabStyles(ctx: any): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const selector = `style[data-plugin-css="${TAG_ID}"]`
    if (document.querySelector(selector) !== null) return () => {}
    const tag = document.createElement('style')
    tag.dataset.plugin = 'dsh-pocket'
    tag.dataset.pluginCss = TAG_ID
    tag.textContent = TAB_CSS
    document.head.appendChild(tag)
    return () => tag.remove()
  }, 'dsh-pocket: settings tab styles')
}
