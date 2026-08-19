// 「手机」图标：设置页签自己的标题行用它，设置面板左侧导航行也用它。
//
// 为什么要自带一个：@deepseek-ai/dsh-client-ui-primitives 的图标集里没有手机/移动
// 设备（只有 share / download / panel-left 之类），所以按官方 16 网格自己画一个
// （1.25 粗的描边转成填充路径 + fill="currentColor"，与官方图标同一画法，跟随主题色）。

import { createElement as h } from 'react'

/** 机身外框（evenodd 挖空成描边效果）。 */
const BODY_PATH = 'M6.3 1.3H9.7A2.1 2.1 0 0 1 11.8 3.4V12.6A2.1 2.1 0 0 1 9.7 14.7H6.3A2.1 2.1 0 0 1 4.2 12.6V3.4A2.1 2.1 0 0 1 6.3 1.3ZM6.5 2.55A0.85 0.85 0 0 0 5.45 3.4V12.6A0.85 0.85 0 0 0 6.5 13.45H9.5A0.85 0.85 0 0 0 10.55 12.6V3.4A0.85 0.85 0 0 0 9.5 2.55H6.5Z'
/** 底部 Home 横条（16px 下也留得出空隙，1x 屏不会和机身下沿糊在一起）。 */
const BAR_PATH = 'M7.15 11.0H8.85A0.6 0.6 0 0 1 8.85 12.2H7.15A0.6 0.6 0 0 1 7.15 11.0Z'

/** 供 DOM 补丁直接塞进既有 <svg> 的内容（与下面的 React 组件同一份路径）。 */
export const PHONE_ICON_SVG_CONTENT =
  `<path fill-rule="evenodd" clip-rule="evenodd" d="${BODY_PATH}" fill="currentColor"></path>`
  + `<path d="${BAR_PATH}" fill="currentColor"></path>`

/** React 版（设置页签标题行用）。接口对齐官方图标：size + style。 */
export function IconPhone16({ size = 16, style }: { size?: number, style?: object }): ReturnType<typeof h> {
  return h(
    'svg',
    { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', style, 'aria-hidden': 'true' },
    h('path', { key: 'body', fillRule: 'evenodd', clipRule: 'evenodd', d: BODY_PATH, fill: 'currentColor' }),
    h('path', { key: 'bar', d: BAR_PATH, fill: 'currentColor' }),
  )
}

/** 已替换过的 svg 打个标记，避免观察器每帧重复写入。 */
const MARK = 'dshPocketNavIcon'

/**
 * 把设置面板左侧导航行里属于本插件那一行的图标换成手机图标。
 *
 * 为什么要动 DOM：外壳的图标是**按 section id 硬编码**的
 * （dsh-client-ui-settings-general 的 `navIcon()`：models / agent-presets / plugins，
 * 其余一律回落到设置齿轮），注册项里没有任何可以传图标的位置。
 *
 * 约束与降级：
 * - 类名是 CSS Modules 哈希（每次构建都变），只能按后缀匹配——与 client/mobile/ 里
 *   既有的 `[class$="_composerStack"]` 等补丁同一手法；
 * - 认行靠导航文案（本插件的 label）。找不到就什么都不做，回落成默认齿轮，绝不抛错；
 * - 面板重新挂载会重建 svg（标记随之消失）→ MutationObserver 再补一次。React 在
 *   同一 svg 上重渲染时不会碰它的子节点（前后 vdom 相同），所以补一次就稳。
 */
export function installSettingsNavIcon(ctx: any, getLabel: () => string): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}

    const paint = (): void => {
      // 面板没打开就没有导航列表：一次 querySelector 直接退出（观察器每帧最多问一次）
      const list = document.querySelector('[class$="_navList"]')
      if (list === null) return
      const label = getLabel()
      for (const span of list.querySelectorAll('[class$="_navLabel"]')) {
        if ((span.textContent ?? '').trim() !== label) continue
        const svg = span.parentElement?.querySelector('svg')
        if (!(svg instanceof SVGElement) || svg.dataset[MARK] === '1') continue
        svg.dataset[MARK] = '1'
        svg.innerHTML = PHONE_ICON_SVG_CONTENT
      }
    }

    let scheduled = false
    const schedule = (): void => {
      if (scheduled) return
      scheduled = true
      requestAnimationFrame(() => {
        scheduled = false
        try { paint() } catch { /* 外壳结构变了 → 保持默认图标 */ }
      })
    }
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true })
    schedule()
    return () => observer.disconnect()
  }, 'dsh-pocket: settings nav icon')
}
