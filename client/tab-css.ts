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

@media (prefers-reduced-motion: reduce) {
  .dshp-btn { transition: none; }
  .dshp-btn-primary:active:not(:disabled) { transform: none; }
  .dshp-spinner { animation: none; opacity: .6; }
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
