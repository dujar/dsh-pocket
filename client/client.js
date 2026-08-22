window.__ModuleLoader__.load({
  id: "dsh-pocket",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    // The DSH client module system provides react as a module, never as a
    // global. esbuild keeps react external (see the build config above) and
    // its classic JSX transform emits bare React.createElement calls for the
    // mobile components (which import only named hooks, not React itself), so
    // the bundle must bind React itself - otherwise every mobile component
    // crashes at render time with "ReferenceError: React is not defined".
    var React = require("react");
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// client/index.jsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name,
  redactStatus: () => redactStatus
});
module.exports = __toCommonJS(index_exports);
var import_react3 = require("react");
var import_dsh_client_ui_primitives4 = require("@deepseek-ai/dsh-client-ui-primitives");

// client/phone-icon.ts
var import_react = require("react");
var BODY_PATH = "M6.3 1.3H9.7A2.1 2.1 0 0 1 11.8 3.4V12.6A2.1 2.1 0 0 1 9.7 14.7H6.3A2.1 2.1 0 0 1 4.2 12.6V3.4A2.1 2.1 0 0 1 6.3 1.3ZM6.5 2.55A0.85 0.85 0 0 0 5.45 3.4V12.6A0.85 0.85 0 0 0 6.5 13.45H9.5A0.85 0.85 0 0 0 10.55 12.6V3.4A0.85 0.85 0 0 0 9.5 2.55H6.5Z";
var BAR_PATH = "M7.15 11.0H8.85A0.6 0.6 0 0 1 8.85 12.2H7.15A0.6 0.6 0 0 1 7.15 11.0Z";
var PHONE_ICON_SVG_CONTENT = `<path fill-rule="evenodd" clip-rule="evenodd" d="${BODY_PATH}" fill="currentColor"></path><path d="${BAR_PATH}" fill="currentColor"></path>`;
function IconPhone16({ size = 16, style }) {
  return (0, import_react.createElement)(
    "svg",
    { width: size, height: size, viewBox: "0 0 16 16", fill: "none", xmlns: "http://www.w3.org/2000/svg", style, "aria-hidden": "true" },
    (0, import_react.createElement)("path", { key: "body", fillRule: "evenodd", clipRule: "evenodd", d: BODY_PATH, fill: "currentColor" }),
    (0, import_react.createElement)("path", { key: "bar", d: BAR_PATH, fill: "currentColor" })
  );
}
var MARK = "dshPocketNavIcon";
function installSettingsNavIcon(ctx, getLabel) {
  ctx.effect(() => {
    if (typeof document === "undefined") return () => {
    };
    const paint = () => {
      const list = document.querySelector('[class$="_navList"]');
      if (list === null) return;
      const label = getLabel();
      for (const span of list.querySelectorAll('[class$="_navLabel"]')) {
        if ((span.textContent ?? "").trim() !== label) continue;
        const svg = span.parentElement?.querySelector("svg");
        if (!(svg instanceof SVGElement) || svg.dataset[MARK] === "1") continue;
        svg.dataset[MARK] = "1";
        svg.innerHTML = PHONE_ICON_SVG_CONTENT;
      }
    };
    let scheduled = false;
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        try {
          paint();
        } catch {
        }
      });
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    schedule();
    return () => observer.disconnect();
  }, "dsh-pocket: settings nav icon");
}

// client/tab-css.ts
var TAG_ID = "dsh-pocket/settings-tab";
var TAB_CSS = `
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
/* \u300C\u8FDB\u884C\u4E2D\u300D\u4E0D\u7B49\u4E8E\u300C\u4E0D\u53EF\u7528\u300D\uFF1A\u771F disabled \u7528\u5B98\u65B9\u7684 .4\uFF0C\u8FDB\u884C\u4E2D\u7528 .7 + cursor:progress\uFF0C
   \u5426\u5219\u767D\u5B57\u538B\u5728 40% \u7684\u54C1\u724C\u84DD\u4E0A\u51E0\u4E4E\u8BFB\u4E0D\u51FA\u6765\uFF0C\u800C\u8FD9\u6070\u6070\u662F\u6700\u9700\u8981\u8BFB\u6E05\u695A\u7684\u4E00\u5206\u949F\u3002 */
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

/* \u8BBF\u95EE\u5BC6\u7801\u884C\uFF1A\u6574\u9875\u6700\u5173\u952E\u7684\u4E00\u6761\u4FE1\u606F\uFF08\u624B\u673A\u4E0A\u5FC5\u987B\u8F93\u5B83\uFF09\uFF0C\u6240\u4EE5\u7ED9\u5B83\u4E00\u5757\u72EC\u7ACB\u5E95\u8272\uFF0C
   \u800C\u4E0D\u662F\u6DF7\u5728\u7070\u8272\u5C0F\u5B57\u91CC\u3002\u6570\u5B57\u7528\u7B49\u5BBD + \u5B57\u8DDD\uFF0C\u7167\u7740\u5FF5\u3001\u7167\u7740\u6572\u90FD\u4E0D\u4F1A\u4E32\u884C\u3002 */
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
  user-select: all; /* \u53CC\u51FB\u5373\u53EF\u6574\u6BB5\u9009\u4E2D\uFF0C\u65B9\u4FBF\u624B\u8F93\u4E4B\u5916\u7684\u573A\u666F */
}

/* URL \u884C\uFF1A\u5730\u5740\u5360\u6EE1\u5269\u4F59\u5BBD\u5EA6\uFF0C\u590D\u5236\u6309\u94AE\u9489\u5728\u53F3\u4FA7\u4E0D\u968F\u957F\u5EA6\u8DF3\u52A8 */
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

/* \u8FDB\u884C\u4E2D\u7684\u6309\u94AE\u91CC\u653E\u4E00\u679A 12px \u8F6C\u5708\uFF1A\u6587\u6848\u6362\u6210\u300C\u5F00\u542F\u4E2D\u2026\u300D\u8FD8\u4E0D\u591F\uFF0C
   \u7B49\u5F85\u671F\u6700\u957F 1-2 \u5206\u949F\uFF08\u9996\u6B21\u8981\u4E0B cloudflared\uFF09\uFF0C\u9700\u8981\u4E00\u4E2A\u4E00\u76F4\u5728\u52A8\u7684\u4FE1\u53F7\u3002 */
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

/* \u2500\u2500 \u7EDF\u4E00\u8FDE\u63A5\u5361\u7247 \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
/* \u6807\u9898\u884C\u91CC\u7684\u5C0F\u5FBD\u6807\uFF1A\u6709\u65B0\u7248\u672C\u65F6\u51FA\u73B0\u5728\u6807\u9898\u65C1\uFF0C\u70B9\u51FB\u5C55\u5F00\u8BE6\u60C5\u3002
   \u7528 <button> \u800C\u4E0D\u662F <span>\uFF1A\u8FD9\u662F\u6574\u9875\u552F\u4E00\u4E00\u4E2A\u300C\u70B9\u4E86\u624D\u770B\u5F97\u5230\u5185\u5BB9\u300D\u7684\u63A7\u4EF6\uFF0C
   \u952E\u76D8\u8D70\u4E0D\u5230\u5B83 = \u66F4\u65B0\u5165\u53E3\u5BF9\u952E\u76D8\u7528\u6237\u4E0D\u5B58\u5728\u3002 */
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
/* \u5FBD\u6807\u8DDF\u7740\u66F4\u65B0\u6D41\u7A0B\u6362\u8272\uFF1A\u66F4\u65B0\u5931\u8D25\u8FD8\u7559\u5728\u300C\u6709\u65B0\u7248\u672C\u300D\u7684\u9EC4\u8272\u4E0A\u4F1A\u8BFB\u6210\u300C\u8FD8\u6CA1\u5F00\u59CB\u300D\u3002 */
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

/* \u6807\u7B7E\u680F\uFF1A\u5206\u9694\u300C\u5C40\u57DF\u7F51\u300D\u548C\u300C\u516C\u7F51\u300D\u4E24\u4E2A\u5B50\u9762\u677F */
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

/* \u8FDE\u63A5\u5361\u7247\u6574\u4F53\u5BB9\u5668\uFF1A\u5706\u89D2 + \u8FB9\u6846 + \u5185\u8FB9\u8DDD */
.dshp-card {
  background: var(--dsw-alias-bg-layer-1, #fff);
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  border-radius: 12px;
  padding: 16px 20px;
  overflow: hidden;
}

/* \u2500\u2500 \u53EF\u5C55\u5F00\u7684\u66F4\u65B0\u8BE6\u60C5\u533A \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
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

/* \u6807\u7B7E\u4E0A\u7684\u72B6\u6001\u70B9\uFF1A\u4E0D\u70B9\u8FDB\u53BB\u4E5F\u77E5\u9053\u516C\u7F51\u5F00\u6CA1\u5F00\u3002\u6574\u9875\u7684\u6838\u5FC3\u72B6\u6001\u5C31\u8FD9\u4E00\u4E2A\uFF0C
   \u628A\u5B83\u538B\u6210 6px \u7684\u4E00\u9897\u70B9\u6BD4\u518D\u5199\u4E00\u884C\u8BF4\u660E\u6587\u5B57\u66F4\u5FEB\u88AB\u8BFB\u5230\u3002 */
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

/* \u9762\u677F\u7ED9\u4E00\u4E2A\u4E0B\u9650\u9AD8\u5EA6\uFF1A\u5C40\u57DF\u7F51\u9762\u677F\u6709\u4E8C\u7EF4\u7801\u3001\u516C\u7F51\u672A\u5F00\u542F\u53EA\u6709\u4E00\u53E5\u8BDD\u52A0\u4E00\u9897\u6309\u94AE\uFF0C
   \u6765\u56DE\u5207\u6807\u7B7E\u65F6\u6574\u5F20\u5361\u7247\u4F1A\u8DF3\u534A\u5C4F\u2014\u2014\u56FA\u5B9A\u4E0B\u9650\u8BA9\u5207\u6362\u53EA\u6362\u5185\u5BB9\uFF0C\u4E0D\u6362\u7248\u9762\u3002 */
.dshp-panel {
  min-height: 300px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 4px 0;
}

/* \u5C40\u57DF\u7F51\u5BC6\u7801\u5F00\u5173\uFF08issue #24\uFF09\uFF1A\u4E24\u9897\u80F6\u56CA\u7684\u5206\u6BB5\u63A7\u4EF6\u3002\u4E0A\u6E38\u7528\u7684\u662F\u4E24\u9897\u72EC\u7ACB\u6309\u94AE\uFF0C
   \u9009\u4E2D\u6001\u9760\u80CC\u666F\u8272\u533A\u5206\u2014\u2014\u5206\u6BB5\u63A7\u4EF6\u80FD\u540C\u65F6\u8868\u8FBE\u300C\u4E8C\u9009\u4E00\u300D\u548C\u300C\u73B0\u5728\u9009\u7684\u662F\u54EA\u4E2A\u300D\u3002 */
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
/* \u5173\u6389\u5BC6\u7801\u662F\u628A\u95E8\u5F00\u7740\uFF0C\u7528\u8B66\u793A\u8272\u8BF4\u6E05\u695A\u4EE3\u4EF7\u2014\u2014\u4E0D\u80FD\u548C\u666E\u901A\u8BF4\u660E\u6587\u5B57\u957F\u4E00\u6837\u3002 */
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
`;
function installTabStyles(ctx) {
  ctx.effect(() => {
    if (typeof document === "undefined") return () => {
    };
    const selector = `style[data-plugin-css="${TAG_ID}"]`;
    if (document.querySelector(selector) !== null) return () => {
    };
    const tag = document.createElement("style");
    tag.dataset.plugin = "dsh-pocket";
    tag.dataset.pluginCss = TAG_ID;
    tag.textContent = TAB_CSS;
    document.head.appendChild(tag);
    return () => tag.remove();
  }, "dsh-pocket: settings tab styles");
}

// client/api.js
var POCKET_RPC_CHANNEL = "/dsh-pocket";
var POCKET_ENDPOINTS = Object.freeze({
  status: "pocket.status",
  tunnelStart: "tunnel.start",
  tunnelStop: "tunnel.stop",
  version: "pocket.version",
  lanTokenRefresh: "token.lanRefresh",
  lanAuthSetEnabled: "lanAuth.setEnabled",
  update: "pocket.update",
  restart: "pocket.restart",
  // Telegram bot 通道（v1.10）：设置页 ⇄ Host 的机器人配置面
  botStatus: "bot.status",
  botSetToken: "bot.setToken",
  botStart: "bot.start",
  botStop: "bot.stop",
  botPairRefresh: "bot.pairRefresh",
  botUnlink: "bot.unlink",
  // 自定义访问密码（issue #33）
  pinSetCustom: "pin.setCustom"
});
function compareVersions(a, b) {
  const pa = String(a).replace(/^[vV]/, "").split(".");
  const pb = String(b).replace(/^[vV]/, "").split(".");
  for (let i = 0; i < 3; i++) {
    const x = parseInt(pa[i], 10) || 0;
    const y = parseInt(pb[i], 10) || 0;
    if (x !== y) return x - y;
  }
  const aPre = String(a).replace(/^[vV]/, "").match(/-.*$/)?.[0] ?? "";
  const bPre = String(b).replace(/^[vV]/, "").match(/-.*$/)?.[0] ?? "";
  if (!aPre && !bPre) return 0;
  if (!aPre) return 1;
  if (!bPre) return -1;
  const aParts = aPre.slice(1).split(".");
  const bParts = bPre.slice(1).split(".");
  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    const ax = aParts[i] ?? "";
    const bx = bParts[i] ?? "";
    if (ax === bx) continue;
    const aNum = /^\d+$/.test(ax);
    const bNum = /^\d+$/.test(bx);
    if (aNum && bNum) return Number(ax) - Number(bx);
    if (aNum) return 1;
    if (bNum) return -1;
    return ax < bx ? -1 : 1;
  }
  return 0;
}
function redactStatus(s) {
  return {
    proxyRunning: s?.proxyRunning === true,
    proxyPort: s?.proxyPort ?? null,
    lanUrl: s?.lanUrl ?? null,
    lanQr: s?.lanQr ?? null,
    tunnelRunning: s?.tunnelRunning === true,
    tunnelUrl: s?.tunnelUrl ?? null,
    tunnelQr: s?.tunnelQr ?? null,
    tunnelState: s?.tunnelState ?? { phase: "idle" },
    dshPort: s?.dshPort ?? null
  };
}

// client/mobile/MobileNavToggle.tsx
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
function MobileNavToggle({ toggleSidebar, t }) {
  const toggleExplorer = () => {
    const frame = document.querySelector('[data-mobile-nav="frame"]');
    if (frame === null) return;
    if (frame.hasAttribute("data-aionui-explorer-open")) {
      frame.removeAttribute("data-aionui-explorer-open");
    } else {
      frame.setAttribute("data-aionui-explorer-open", "");
    }
  };
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      "data-mobile-nav": "toggle",
      "aria-label": t("open"),
      title: t("open"),
      onClick: () => toggleSidebar()
    },
    /* @__PURE__ */ React.createElement(import_dsh_client_ui_primitives.IconPanelLeftOutline16, { size: 16 })
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      "data-mobile-nav": "files",
      "aria-label": t("files"),
      title: t("files"),
      onClick: toggleExplorer
    },
    /* @__PURE__ */ React.createElement(import_dsh_client_ui_primitives.IconFolderOpenOutline16, { size: 16 })
  ));
}

// client/mobile/MobileNavOverlay.tsx
var import_react2 = require("react");
var import_dsh_client_ui_primitives2 = require("@deepseek-ai/dsh-client-ui-primitives");
var MOBILE_QUERY = "(max-width: 1023px)";
function useMobile() {
  const [mobile, setMobile] = (0, import_react2.useState)(() => window.matchMedia(MOBILE_QUERY).matches);
  (0, import_react2.useEffect)(() => {
    const query = window.matchMedia(MOBILE_QUERY);
    const onChange = (event) => setMobile(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return mobile;
}
function findFrame() {
  return document.querySelector("[data-shell-overlay]")?.parentElement ?? null;
}
function MobileNavOverlay({ toggleSidebar, t }) {
  const mobile = useMobile();
  const [open, setOpen] = (0, import_react2.useState)(false);
  const [fabVisible, setFabVisible] = (0, import_react2.useState)(false);
  (0, import_react2.useLayoutEffect)(() => {
    if (!mobile) {
      setOpen(false);
      return;
    }
    const frame = findFrame();
    if (frame === null) return;
    frame.setAttribute("data-mobile-nav", "frame");
    const sync = () => setOpen(!frame.hasAttribute("data-sidebar-collapsed"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(frame, { attributes: true, attributeFilter: ["data-sidebar-collapsed"] });
    return () => {
      observer.disconnect();
      frame.removeAttribute("data-mobile-nav");
    };
  }, [mobile]);
  (0, import_react2.useEffect)(() => {
    if (!mobile) {
      setFabVisible(false);
      return;
    }
    const sync = () => setFabVisible(document.querySelector('[data-phase="active"]') === null);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-phase"]
    });
    return () => observer.disconnect();
  }, [mobile]);
  (0, import_react2.useEffect)(() => {
    if (!mobile || !open) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape" && document.querySelector('[aria-modal="true"]') === null) toggleSidebar();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [mobile, open, toggleSidebar]);
  (0, import_react2.useEffect)(() => {
    if (!mobile || !open) return;
    const onDrawerClick = (event) => {
      if (document.querySelector('[aria-modal="true"]') !== null) return;
      const target = event.target;
      if (target === null) return;
      const drawer = document.querySelector('[data-mobile-nav="frame"] > :first-child');
      if (drawer === null || !drawer.contains(target)) return;
      if (target.closest('[class*="sessionRow"] button') !== null) return;
      const navigates = target.closest(
        'button[data-dsh-taskboard-entry], button[data-dsh-ssh-entry], [class*="newSession"], [class*="sessionRow"], [class*="searchResultRow"], [class*="searchResultWorkspace"]'
      );
      if (navigates !== null) toggleSidebar();
    };
    document.addEventListener("click", onDrawerClick, true);
    return () => document.removeEventListener("click", onDrawerClick, true);
  }, [mobile, open, toggleSidebar]);
  (0, import_react2.useEffect)(() => {
    if (!mobile || !open) return;
    const onOutsideClick = (event) => {
      if (document.querySelector('[aria-modal="true"]') !== null) return;
      const target = event.target;
      if (target === null) return;
      if (target.closest('[data-mobile-nav="toggle"]') !== null) return;
      const drawer = document.querySelector('[data-mobile-nav="frame"] > :first-child');
      if (drawer !== null && drawer.contains(target)) return;
      toggleSidebar();
    };
    document.addEventListener("click", onOutsideClick, true);
    return () => document.removeEventListener("click", onOutsideClick, true);
  }, [mobile, open, toggleSidebar]);
  if (!mobile) return null;
  return /* @__PURE__ */ React.createElement(React.Fragment, null, open && /* @__PURE__ */ React.createElement("div", { "data-mobile-nav": "backdrop" }), fabVisible && !open && /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      "data-mobile-nav": "fab",
      "aria-label": t("open"),
      title: t("open"),
      onClick: () => toggleSidebar()
    },
    /* @__PURE__ */ React.createElement(import_dsh_client_ui_primitives2.IconPanelLeftOutline16, { size: 18 })
  ));
}

// client/mobile/MobileDrawerFooter.tsx
var import_dsh_client_ui_primitives3 = require("@deepseek-ai/dsh-client-ui-primitives");
function MobileDrawerFooter({ useSessions, downloadSessionLog, toggleSidebar, t }) {
  const sessionId = useSessions((state) => state.current);
  const openExplorer = () => {
    document.querySelector('[data-mobile-nav="frame"]')?.setAttribute("data-aionui-explorer-open", "");
    toggleSidebar();
  };
  return /* @__PURE__ */ React.createElement("div", { "data-mobile-nav": "drawer-actions" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      "data-mobile-nav": "explorer",
      "aria-label": t("files"),
      title: t("files"),
      onClick: openExplorer
    },
    /* @__PURE__ */ React.createElement(import_dsh_client_ui_primitives3.IconPanelLeftOutline16, { size: 14 }),
    /* @__PURE__ */ React.createElement("span", null, t("files"))
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      "data-mobile-nav": "session-log",
      "aria-label": t("sessionLog"),
      title: t("sessionLog"),
      disabled: sessionId === void 0,
      onClick: () => {
        if (sessionId !== void 0) downloadSessionLog(sessionId);
      }
    },
    /* @__PURE__ */ React.createElement(import_dsh_client_ui_primitives3.IconDownloadOutline16, { size: 14 }),
    /* @__PURE__ */ React.createElement("span", null, t("sessionLog"))
  ));
}

// client/mobile/mobile.css.ts
var MOBILE_CSS = `
/* ---------- base control styles (rendered at any width, hidden where unused) ---------- */

[data-mobile-nav="toggle"],
[data-mobile-nav="files"] {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex: none;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="toggle"]:hover,
[data-mobile-nav="files"]:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
}
[data-mobile-nav="toggle"]:focus-visible,
[data-mobile-nav="files"]:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
  outline-offset: 1px;
}

/* Drawer footer actions: the relocated Session log download plus the Files
   action that opens the dsh-web-ui explorer sheet. */
[data-mobile-nav="drawer-actions"] {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
[data-mobile-nav="session-log"],
[data-mobile-nav="explorer"] {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .12));
  border-radius: 12px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-family: inherit;
  font-size: 13px;
  line-height: 20px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="session-log"]:hover:not(:disabled),
[data-mobile-nav="explorer"]:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
}
[data-mobile-nav="session-log"]:disabled {
  color: var(--dsw-alias-label-dimmed, rgba(0, 0, 0, .35));
  cursor: default;
}

/* Floating fallback button (hero / blank phases without a session header).
   The top clears the camera band below the status bar; when the client has
   set viewport-fit=cover the safe-area inset moves it below the notch too. */
[data-mobile-nav="fab"] {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 72px);
  left: 10px;
  z-index: 21;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .12));
  border-radius: 50%;
  background: var(--dsw-alias-button-floating-fill, #ffffff);
  color: var(--dsw-alias-label-primary, inherit);
  cursor: pointer;
  box-shadow: 0 2px 12px rgba(0, 0, 0, .18);
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="fab"]:hover {
  background: var(--dsw-alias-button-floating-hover, rgba(0, 0, 0, .08));
}
[data-mobile-nav="fab"]:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
  outline-offset: 2px;
}

/* Dimmed backdrop under the open drawer; above every column, below the drawer.
   pointer-events: none \u2014\u2014 \u70B9\u51FB\u7A7F\u900F\uFF08issue #38\uFF09\uFF1Abackdrop \u53EA\u8D1F\u8D23\u89C6\u89C9\u538B\u6697\uFF0C
   \u4E0D\u62A2\u70B9\u51FB\u3002\u5173\u95ED\u62BD\u5C49\u6539\u7531 MobileNavOverlay \u7684 document \u7EA7\u300C\u62BD\u5C49\u5916\u70B9\u51FB\u300D\u76D1\u542C\u5904\u7406
   \uFF08\u7B49\u4EF7\u4E8E\u539F\u6765\u7684\u70B9\u51FB\u906E\u7F69\u5173\u95ED\uFF0C\u4E14\u62BD\u5C49\u5185\u70B9\u51FB\u4E0D\u518D\u88AB backdrop \u5403\u6389\uFF09\u3002 */
[data-mobile-nav="backdrop"] {
  position: absolute;
  inset: 0;
  z-index: 30;
  background: rgba(0, 0, 0, .45);
  pointer-events: none;
  animation: dsh-mobile-nav-fade .2s var(--ds-ease-in-out, ease-in-out);
  -webkit-tap-highlight-color: transparent;
}
@keyframes dsh-mobile-nav-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
/* Settings sheet entrance: the official dialog mounts with no animation at
   all, so it snaps in. Fade + slight rise/scale reads as a proper sheet. */
@keyframes dsh-mobile-nav-sheet-in {
  from {
    opacity: 0;
    transform: translateY(14px) scale(.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
/* Preview sheet rise: the aionui preview column opens as a bottom sheet. */
@keyframes dsh-mobile-nav-sheet-up {
  from {
    opacity: 0;
    transform: translateY(28px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* ---------- mobile-only layout ---------- */

@media (max-width: 1023px) {
  /* --- Phone chrome ---
     The system status bar stays visible (no fullscreen). Two adjustments
     make it behave:
     - touch-action: manipulation kills double-tap-to-zoom (and the 300ms
       tap delay) while keeping pan and pinch zoom; the client also
       suppresses legacy-iOS gesturestart as a fallback.
     - With the client's viewport-fit=cover, env(safe-area-inset-top) is the
       status bar / notch height; the rules below push the app content below
       it so the status bar never covers anything. Off notched phones (or in
       a normal browser tab where the layout viewport already sits below the
       status bar) the inset is 0 and nothing shifts. */
  html,
  body {
    touch-action: manipulation !important;
  }

  /* AppFrame: the drawer takes the sidebar column out of grid flow, so the
     remaining in-flow items (center, details) land in tracks 1..2: give the
     center every pixel and keep the details track at zero. The top padding
     clears the status bar / notch for every in-flow surface (session header,
     messages, composer); the absolutely-positioned drawer is unaffected (its
     containing block is the frame's padding box, i.e. still the frame top). */
  [data-mobile-nav="frame"] {
    position: relative !important;
    grid-template-columns: minmax(0, 1fr) 0 0 !important;
    padding-top: env(safe-area-inset-top, 0px) !important;
  }

  /* \u4E3B\u5185\u5BB9\u5217\uFF08\u7B2C 2 \u4E2A\u7F51\u683C\u5B50\u5143\u7D20\uFF09\u5728\u5B98\u65B9\u6837\u5F0F\u91CC\u6709\u663E\u5F0F grid-column: 2\u2014\u2014
     \u7F51\u683C\u88AB\u538B\u7F29\u6210 [1fr, 0, 0] \u540E\u5B83\u4F1A\u843D\u5728 0px \u7684\u7B2C 2 \u8F68\uFF0C\u6574\u4E2A\u4E3B\u754C\u9762\u88AB\u6324\u51FA
     \u89C6\u53E3\uFF08\u53EA\u5269\u80CC\u666F\u56FE\uFF09\u3002\u5FC5\u987B\u663E\u5F0F\u628A\u5B83\u62C9\u56DE\u7B2C 1 \u8F68\uFF08issue #5\uFF09\u3002
     \u7B2C 3 \u5217\uFF08details\uFF09\u4FDD\u6301 0 \u8F68\u5373\u53EF\uFF0C\u65E0\u9700\u5904\u7406\u3002 */
  [data-mobile-nav="frame"] > :nth-child(2) {
    grid-column: 1 !important;
    grid-row: 1 !important;
    min-width: 0 !important;
  }

  /* The sidebar column (first grid child) becomes a left drawer. The drawer
     hugs the sidebar content exactly (the wide sidebar carries an inline
     width, ~280px): a fixed 92vw box would leave a white strip where the
     container background shows beside the content.
     Closed state: translateX(-110%) \u2014 more than -100% of the max-content
     width \u2014 guarantees the whole drawer (and its shadow, had it one) leaves
     the viewport. A mere -100% leaves a sliver on screen; -105% (as used
     before) left 14px of the drawer plus a long 32px-blur shadow gradient
     visible along the left edge of the main UI. No box-shadow at all: the
     dimmed backdrop already separates drawer from content.
     Z-index note: the backdrop renders inside the shell's overlay layer
     ([data-shell-overlay]), which forms its own stacking context. Third-party
     plugins can force that layer up with !important (dsh-update-checker sets
     it to 500), and when the layer outranks the drawer, the backdrop paints
     ABOVE the drawer and swallows every tap \u2014 the drawer opens but no row
     can be pressed (every tap just closes it). The drawer must therefore
     outrank any such raise: 600 clears the known 500 while staying under the
     fixed-position banners/toasts (z 9999) that float at the viewport level. */
  [data-mobile-nav="frame"] > :first-child {
    position: absolute !important;
    inset: 0 auto 0 0 !important;
    width: max-content !important;
    max-width: 92vw !important;
    z-index: 600 !important;
    transform: translateX(-110%);
    transition: transform .28s var(--ds-ease-in-out, ease-in-out);
    background: var(--dsw-alias-bg-base, #ffffff);
    /* Keep the drawer's own content below the status bar / notch: the drawer
       spans the full frame height (its absolute containing block is the
       frame's padding box, so the frame's own safe-area padding does NOT
       reach it). The drawer background paints the status-bar strip, which
       the client's theme-color meta matches, so the strip reads seamless. */
    padding-top: env(safe-area-inset-top, 0px) !important;
    /* Kill the official sidebarCol right border: with the backdrop the edge
       reads cleanly, and the settings dialog (width:100% of this box) stays
       pixel-flush with the drawer. */
    border-right: none !important;
  }

  /* Expanded state (frame without data-sidebar-collapsed) slides the drawer in.
     The open state must be transform:none \u2014 NOT translateX(0): an identity
     transform still makes the drawer the containing block for fixed-position
     descendants (the settings dialog's .VOzbGW_overlay is portaled into the
     sidebar DOM). With the identity transform the wide settings sheet
     (100vw-16) overflows the 280px drawer, the dialog's focus scrolls the
     overflow:hidden drawer to scrollLeft=102, and every static child (plus the
     fixed overlay) shifts 102px off-screen. With transform:none the overlay is
     viewport-anchored: it dims the full screen and the sheet sits at left:8. */
  [data-mobile-nav="frame"]:not([data-sidebar-collapsed]) > :first-child {
    transform: none !important;
  }

  /* Drag handles are useless on touch and would float over the drawer. */
  [data-side="sidebar"],
  [data-side="details"] {
    display: none !important;
  }

  /* --- Conversation text on mobile ---
     The official message flow keeps desktop's 32px side gutters and 16px
     type. On a phone: shrink the type a notch and widen the lines by
     trimming the gutters (the sidebar drawer list keeps its size). The
     flow's scroll container is the only _scroll element holding markdown
     <p> paragraphs \u2014 the composer's own scroll (textarea) is excluded
     via :has(p). */
  /* The official main scroll body reserves scrollbar-gutter for desktop
     scrollbars (8px), which shoves every column off-center on a phone.
     Classic desktop scrollbars (Edge/Chrome) also occupy ~8-17px in a
     phone-sized viewport, shifting the column further. Mobile scrolling
     is touch/wheel, so remove the scrollbar entirely on phones: the
     column is then exactly centered in every browser. */
  [data-phase] [class$="_scrollBody"] {
    scrollbar-gutter: auto !important;
    scrollbar-width: none !important;
  }
  [data-phase] [class$="_scrollBody"]::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }
  /* Message action rows (copy / run-time badges) can overflow the right
     edge on narrow screens \u2014 keep them inside the message width. */
  [data-phase] [class$="_actions"] {
    overflow: hidden !important;
  }
  [data-phase] [class$="_actions"] [class$="_timeEnd"] {
    flex: 0 1 auto !important;
    min-width: 0 !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    white-space: nowrap !important;
  }

  [data-phase] [class$="_scroll"]:has(p) {
    padding-left: 20px !important;
    padding-right: 20px !important;
    font-size: 15px !important;
  }
  /* The official markdown styles set an explicit 16px on paragraphs and
     list items, so the container's inherited 15px is not enough. User
     messages render their text in a div whose class carries _text_
     (16px too) \u2014 cover it as well. */
  [data-phase] [class$="_scroll"]:has(p) p,
  [data-phase] [class$="_scroll"]:has(p) li,
  [data-phase] [class$="_scroll"]:has(p) [class*="_text_"] {
    font-size: 15px !important;
  }

  /* --- Composer bottom row on mobile ---
     The official row gives the model pill (trailing) flex:0 0 auto, which
     squeezes the agent-permission pill (modes) down to 15px: the pill's
     chevron then overflows on top of the model name. Let the permission
     pill keep its natural width and let the model pill shrink instead.
     Anchored by the composer card (:has(textarea)): row = last child,
     tools = first child, permission pill = its 2nd child, model pill =
     row's last child. */
  [data-phase] [class*="_card"]:has(textarea) > :last-child {
    gap: 8px !important;
  }
  [data-phase] [class*="_card"]:has(textarea) > :last-child > :first-child {
    gap: 8px !important;
  }
  [data-phase] [class*="_card"]:has(textarea) > :last-child > :first-child > :nth-child(2) {
    flex: 0 0 auto !important;
  }
  [data-phase] [class*="_card"]:has(textarea) > :last-child > :last-child {
    flex: 1 1 auto !important;
    min-width: 0 !important;
  }

  /* --- Session header on mobile ---
     Layout goal: [toggle] [session title] [mode badge] in a row, with the
     Session log capsule removed from the header (relocated to the drawer
     footer). Stable structural hooks only:
       [data-phase] header                     the session header element
       header > :first-child                   titleRow (titleCluster + utilities)
       header > :first-child > :last-child     headerUtilities (Session log seat) */
  [data-phase] header {
    padding-right: 12px !important;
  }
  /* Give the title row a lane clear of the absolutely-placed toggle, then
     balance the header: with header padding-right 12px, a 20px left
     padding puts the title's geometric center exactly on the viewport
     center (measured 195/195 at 390px). */
  [data-phase] header > :first-child {
    padding-left: 20px !important;
  }
  /* The directory toggle sits at the far left of the header (the header
     is position:relative; the data-slot wrappers are display:contents). */
  [data-mobile-nav="toggle"] {
    position: absolute !important;
    left: 8px !important;
    top: 12px !important;
    z-index: 2 !important;
  }
  /* The Files action sits at the FAR RIGHT of the header so it reads as a
     distinct control from the directory toggle on the left (which opens
     the history sidebar). */
  [data-mobile-nav="files"] {
    position: absolute !important;
    left: auto !important;
    right: 8px !important;
    top: 12px !important;
    z-index: 2 !important;
  }
  /* Session log download: gone from the header row on mobile (the utilities
     seat holds only the session-log-export capsule). */
  [data-phase] header > :first-child > :last-child {
    display: none !important;
  }

  /* --- Settings dialog on mobile ---
     Desktop: 800px two-column flex (188px nav + content). Mobile: a
     near-full-width sheet \u2014 nav tabs wrap into rows on top, option rows
     stay horizontal (title+description left, control right). Structural
     selectors are scoped to the unique aria-modal dialog; every
     settings-specific rule is gated with
     :has(> :first-child > :last-child > button) \u2014 the settings nav tab
     list holds <button> tabs, so the transient export dialog (the same
     primitives Modal, header(title+close)+description+body) keeps its
     official centered card layout. Requires :has() support
     (Chromium 105+, 2022). */
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) {
    position: absolute !important;
    left: 8px !important;
    /* Fixed top (no translateY): a transform on the panel combined with the
       panel overflowing the max-content drawer shifts the fixed overlay's
       coordinate frame, dragging the whole sidebar content off-screen. The
       safe-area inset keeps the sheet below the status bar / notch. */
    top: calc(env(safe-area-inset-top, 0px) + 12px) !important;
    width: calc(100vw - 16px) !important;
    max-width: calc(100vw - 16px) !important;
    /* Height follows the content (no dead space under a short page); it
       caps at 100dvh-24 (less the safe-area top) and the options area
       scrolls only then. */
    height: auto !important;
    max-height: min(800px, calc(100vh - 24px - env(safe-area-inset-top, 0px))) !important;
    max-height: min(800px, calc(100dvh - 24px - env(safe-area-inset-top, 0px))) !important;
    flex-direction: column !important;
    border-radius: 14px !important;
    animation: dsh-mobile-nav-sheet-in .22s var(--ds-ease-out, ease-in-out);
  }
  /* The settings sheet's dimmed mask fades in with the panel (the mask is
     the first child of the overlay that directly contains the sheet). */
  :has(> [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"]))) > :first-child {
    animation: dsh-mobile-nav-fade .18s var(--ds-ease-out, ease-in-out);
  }
  @media (prefers-reduced-motion: reduce) {
    [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])),
    :has(> [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"]))) > :first-child {
      animation: none !important;
    }
  }
  /* The export dialog (not the settings sheet) must never overflow the
     viewport: the official centered card can be wider than 390px. */
  [aria-modal="true"]:not(:has(> :first-child > :last-child > button)) {
    max-width: calc(100vw - 32px) !important;
  }
  /* Nav bar: hide the "Settings" caption (redundant on a full-width sheet)
     and wrap the tab list so every tab is visible \u2014 a horizontal scroll cut
     the last tab ("Plugins") off with no affordance to scroll. */
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :first-child {
    width: 100% !important;
    flex-direction: row !important;
    align-items: center !important;
    gap: 6px !important;
    padding: 10px 12px 8px !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :first-child > :first-child {
    display: none !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :first-child > :last-child {
    flex-direction: row !important;
    flex-wrap: wrap !important;
    width: 100% !important;
    gap: 6px !important;
    overflow: visible !important;
  }
  /* Content toolbar (Open configuration file + close): spread to the edges
     instead of clustering right with a dead zone on the left. The toolbar
     children carry official auto-margins that would defeat space-between,
     so neutralize them. The close button gets a round tappable base so it
     reads as its own control, not part of the outline button. */
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :last-child > :first-child {
    justify-content: space-between !important;
    align-items: center !important;
    padding: 0 12px !important;
    min-height: 40px !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :last-child > :first-child > * {
    margin-left: 0 !important;
    margin-right: 0 !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :last-child > :first-child > :last-child {
    width: 32px !important;
    height: 32px !important;
    border-radius: 50% !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06)) !important;
  }
  /* Appearance mode cards: the official cube row renders three tall
     vertical cards (~268px) that eat half the sheet. Turn them into a
     compact horizontal trio (icon + label inline, equal widths).
     Relies on the official cube-row class name of this version. */
  [aria-modal="true"] [class$="_cubeRow"] {
    gap: 6px !important;
  }
  [aria-modal="true"] [class$="_cubeRow"] > * {
    flex: 1 1 0 !important;
    flex-direction: row !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 6px !important;
    padding: 10px 8px !important;
    min-height: 0 !important;
  }
  /* Content: the options scroll area gets bottom breathing room so the last
     row never sits flush against the sheet's rounded corner. */
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :last-child {
    flex: 1 1 auto !important;
    min-height: 0 !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :last-child > :last-child {
    padding: 0 12px 24px !important;
  }

  /* ---------- dsh-web-ui family compatibility ----------
     The linxin666 plugin suite extends the shell frame directly:
       - aionui-panel appends two trailing grid columns (explorer / preview)
         plus absolute drag handles to [data-dsh-frame]; its 5-track inline
         grid is already overridden above, but the handles and columns would
         still float over the main UI. On mobile the columns leave the grid
         as floating bottom sheets and keep their own visibility state \u2014
         the suite's collapse chevron / preview tabs still work, so no
         feature is lost. The task-board / ssh plugins inject sidebar
         entries and center-column takeover panels; the entries need
         spacing and the kanban needs scrollable columns. */

  /* Touch devices: the drag handles are useless \u2014 the floating expand
     button is the opener. */
  .aionui-explorer-handle,
  .aionui-preview-handle {
    display: none !important;
  }

  /* Shared base: both columns leave the grid as floating panels. The
     explorer is gated shut by default (its own persisted expanded state
     must never cover the mobile UI on load); the header Files action opens
     it via the frame marker below, and the sheet's own collapse chevron
     clears it. Preview stays owned by the suite (hidden while no tab is
     open). The per-column rules below override the geometry. */
  [data-aionui-explorer-col],
  [data-aionui-preview-col] {
    position: fixed !important;
    z-index: 55 !important;
    background: var(--aion-bg-base, #ffffff) !important;
    border-left: none !important;
  }
  /* Explorer (file tree) bottom sheet: bottom edge aligned exactly with
     the composer card's bottom line \u2014 the card sits 36px above the
     viewport bottom (8px composer padding + the 28px stats strip below
     the card), so the sheet uses the same 36px bottom offset. */
  [data-aionui-explorer-col] {
    visibility: hidden !important;
    left: 8px !important;
    right: 8px !important;
    top: auto !important;
    bottom: 36px !important;
    width: auto !important;
    height: min(55dvh, 460px) !important;
    max-height: calc(100dvh - 44px) !important;
    border-radius: 14px !important;
    overflow: hidden !important;
    box-shadow: 0 -4px 28px rgba(0, 0, 0, .18) !important;
    animation: dsh-mobile-nav-sheet-up .24s var(--ds-ease-out, ease-in-out) !important;
  }
  /* Preview (file content) bottom sheet. Gated shut by default: the suite
     persists open preview tabs in localStorage and restores them on load,
     which would pop the sheet over the fresh UI. The client only sets the
     frame marker after the user taps a file row in the explorer; the
     suite's own collapse chevron clears it via the visibility watcher. */
  [data-aionui-preview-col] {
    visibility: hidden !important;
    position: fixed !important;
    left: 8px !important;
    right: 8px !important;
    top: auto !important;
    bottom: 40px !important;
    width: auto !important;
    height: min(50dvh, 420px) !important;
    max-height: calc(100dvh - 48px) !important;
    border-radius: 14px !important;
    overflow: hidden !important;
    box-shadow: 0 -4px 28px rgba(0, 0, 0, .18) !important;
    z-index: 56 !important;
    animation: dsh-mobile-nav-sheet-up .24s var(--ds-ease-out, ease-in-out) !important;
  }
  /* User-opened preview sheet (frame marker, set on file-row tap). */
  [data-mobile-nav="frame"][data-aionui-preview-open] [data-aionui-preview-col] {
    visibility: visible !important;
  }
  /* The Files action opens the explorer sheet (frame marker). */
  [data-mobile-nav="frame"][data-aionui-explorer-open] [data-aionui-explorer-col] {
    visibility: visible !important;
  }
  /* The open drawer must never sit under a sheet: while the frame is in the
     narrow-expanded state both sheets yield (later in the file than the
     open marker rule, so it wins at equal specificity). */
  [data-mobile-nav="frame"]:not([data-sidebar-collapsed]) [data-aionui-explorer-col],
  [data-mobile-nav="frame"]:not([data-sidebar-collapsed]) [data-aionui-preview-col] {
    visibility: hidden !important;
  }
  /* The suite's own expand button reads the store state we bypass on
     mobile \u2014 hide it; the header Files action is the opener. */
  .aionui-floating-expand {
    display: none !important;
  }

  /* dsh-web-ui sidebar entries (task board / ssh) sit flush against each
     other \u2014 give the injected rows breathing room. */
  button[data-dsh-taskboard-entry],
  button[data-dsh-ssh-entry] {
    margin-bottom: 8px !important;
  }

  /* Task board: five kanban columns at minmax(0,1fr) crush into ~78px phone
     strips. Give every column a usable minimum and let the row scroll. */
  [data-dsh-taskboard-board] > [class$="_columns"] {
    grid-template-columns: repeat(5, minmax(240px, 1fr)) !important;
    overflow-x: auto !important;
  }
  /* The floating button must not float over a takeover panel (task board /
     ssh own the center column while active). */
  html[data-dsh-taskboard-active] [data-mobile-nav="fab"],
  html[data-dsh-ssh-active] [data-mobile-nav="fab"],
  html[data-dsh-taskboard-active] [data-mobile-nav="backdrop"],
  html[data-dsh-ssh-active] [data-mobile-nav="backdrop"] {
    display: none !important;
  }
  /* Board header: let the search field take the slack instead of squeezing
     the action buttons. */
  [data-dsh-taskboard-board] > [class$="_boardHeader"] [class$="_search"] {
    flex: 1 1 auto !important;
    min-width: 80px !important;
  }

  /* ---------- dsh-web-ui polish: plugin market search ----------
     The market tab row (Discover / Themes / Installed + the plugin search
     box) is a no-wrap flex: at 390px the tabs plus the ~218px search box
     (~475px total) overflow the ~334px sheet and the search box runs off
     the right edge of the screen (it also forces a horizontal scrollbar on
     the sheet's options area). Let the row wrap: the tabs keep the first
     line and the search box gets its own full-width second line. */

  [aria-modal="true"] [class$="_tabs"] {
    flex-wrap: wrap !important;
    row-gap: 8px !important;
  }
  [aria-modal="true"] [class$="_searchInline"] {
    flex: 1 1 100% !important;
    width: 100% !important;
    max-width: 100% !important;
  }

  /* ---------- dsh-usage-stats polish: usage & balance panel ----------
     The panel's stats row shows three token counters side by side
     (today / month / total). The counters use tabular nowrap figures whose
     min-content width overflows the ~336px panel body on a phone: figures
     clip at the row's edges and the panel grows a horizontal scrollbar.
     Stack the three counters vertically \u2014 full-width rows, so the figures
     always fit. */

  [class*="usg_"][class$="_statsRow"] {
    flex-direction: column !important;
  }
  [class*="usg_"][class$="_stat"] {
    flex: 0 0 auto !important;
    width: 100% !important;
    min-width: 0 !important;
  }

  /* ---------- dsh-web-ui polish: settings sheet ----------
     The official dialog is a desktop two-column form; on a phone the
     label/control split leaves a huge dead gap and long descriptions wrap
     into tall stacks. Stack each row (text above, control full-width) and
     compact the nav tabs into an even wrap. */

  /* Nav tabs: a stable 3-per-row grid (two clean rows instead of a ragged
     wrap) with tighter cells. */
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :first-child > :last-child {
    display: grid !important;
    grid-template-columns: repeat(3, 1fr) !important;
    gap: 6px !important;
  }
  [aria-modal="true"] [class$="_navCell"] {
    padding: 6px 8px !important;
    gap: 6px !important;
    font-size: 13px !important;
    justify-content: flex-start !important;
  }
  [aria-modal="true"] [class$="_navCell"] svg {
    width: 14px !important;
    height: 14px !important;
    flex: none !important;
  }
  /* Setting rows: text on top, control below at full width. */
  [aria-modal="true"] [class$="_section"] [class$="_row"] {
    flex-direction: column !important;
    align-items: stretch !important;
    gap: 8px !important;
  }
  [aria-modal="true"] [class$="_section"] [class$="_row"] > :first-child {
    width: 100% !important;
    max-width: none !important;
  }
  [aria-modal="true"] [class$="_section"] [class$="_row"] > :last-child {
    width: 100% !important;
    max-width: none !important;
  }
  /* Appearance mode group: give the cube row a consistent bordered
     segmented look (the official borders differ per state). */
  [aria-modal="true"] [class$="_cubeRow"] > * {
    border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .12)) !important;
  }

  /* ---------- dsh-web-ui polish: explorer sheet ----------
     The aionui explorer was designed for a desktop side column: compact the
     header, search box and tree rows so a phone shows more entries, and pad
     the scroll bottom so the last row never sits flush on the edge. */

  [data-aionui-explorer-col] [class$="_tabBar"] {
    height: 36px !important;
  }
  [data-aionui-explorer-col] [class$="_tabBtn"],
  [data-aionui-explorer-col] [class$="_tabBtnActive"] {
    padding: 0 12px !important;
    font-size: 13px !important;
  }
  [data-aionui-explorer-col] [class$="_searchBox"] {
    height: 32px !important;
    font-size: 13px !important;
  }
  [data-aionui-explorer-col] [class$="_treeRow"] {
    height: 30px !important;
    font-size: 13px !important;
  }
  [data-aionui-explorer-col] [class$="_treeRow"] svg {
    width: 14px !important;
    height: 14px !important;
  }
  [data-aionui-explorer-col] [class$="_scrollArea"] {
    padding-bottom: 28px !important;
  }

  /* ---------- dsh-web-ui polish: drawer footer ----------
     The injected footer actions (Files + Session log) become two equal pill
     buttons instead of text-width capsules. */

  /* The official footerActions row also hosts the remote-web-ui entry
     row (two icon buttons); without wrapping the two groups squeeze each
     other on one line. Wrap so each group gets its own full-width row. */
  [data-mobile-nav="frame"] [class$="_footerActions"] {
    flex-wrap: wrap !important;
    gap: 6px !important;
  }
  [data-mobile-nav="drawer-actions"] {
    width: 100% !important;
  }
  [data-mobile-nav="drawer-actions"] > button {
    flex: 1 1 0 !important;
    padding: 0 8px !important;
    white-space: nowrap !important;
  }

  /* ---------- dsh-web-ui polish: floating pet ----------
     The whale-girl pet (dsh-pet) floats at the viewport corner with a
     persisted, draggable position. On phones the pet is scaled down so
     it does not dominate the screen; the plugin's own drag + persist
     still work (the position itself is left alone \u2014 the mobile default
     position is seeded via the pet API to just above the composer). */

  body > [class$="_float"]:has([class$="_sprite"][role="button"]) {
    transform: scale(.66);
    transform-origin: bottom right;
  }
  /* While a modal dialog (settings sheet / export) owns the screen the pet
     floats ABOVE it and covers the dialog content; modal semantics say the
     background is inert, so hide the pet for the modal's lifetime. */
  body:has([aria-modal="true"]) > [class$="_float"]:has([class$="_sprite"][role="button"]) {
    display: none !important;
  }

  /* ---------- dsh-web-ui polish: conversation stats line ----------
     The official session-status row (turns / steps / LLM time / TTFT /
     cache) is long. The client marks the exact row with
     [data-mobile-nav="stats"] (text-anchored, hashed classes can't be
     targeted). Layout: ONE fixed-height (28px) flex strip that scrolls
     horizontally \u2014 the full metrics stream stays reachable by swiping,
     the row never grows vertically, no ellipsis or fade, 12px gaps
     between metric groups, a 2px scrollbar as the swipe affordance. */

  [data-mobile-nav="stats"] {
    display: flex !important;
    flex-flow: row nowrap !important;
    align-items: center !important;
    width: 100% !important;
    max-width: 100% !important;
    min-width: 0 !important;
    height: 28px !important;
    min-height: 28px !important;
    max-height: 28px !important;
    box-sizing: border-box !important;
    white-space: nowrap !important;
    overflow-x: auto !important;
    overflow-y: hidden !important;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-x: contain;
    scrollbar-width: thin !important;
    scrollbar-color: var(--dsw-alias-border-l1, rgba(0, 0, 0, .28)) transparent !important;
    padding: 0 0 4px !important;
    line-height: 20px !important;
    font-size: 12px !important;
  }
  [data-mobile-nav="stats"]::-webkit-scrollbar {
    height: 2px !important;
  }
  [data-mobile-nav="stats"]::-webkit-scrollbar-thumb {
    background: var(--dsw-alias-label-tertiary, rgba(0, 0, 0, .3)) !important;
    border-radius: 2px !important;
  }
  [data-mobile-nav="stats"]::-webkit-scrollbar-track {
    background: transparent !important;
  }
  [data-mobile-nav="stats"] > * {
    display: flex !important;
    flex: 0 0 auto !important;
    flex-flow: row nowrap !important;
    align-items: center !important;
    width: max-content !important;
    min-width: max-content !important;
    max-width: none !important;
    white-space: nowrap !important;
    margin-right: 12px !important;
    padding: 0 !important;
  }
  [data-mobile-nav="stats"] > *:last-child {
    margin-right: 0 !important;
  }
  [data-mobile-nav="stats"] * {
    white-space: nowrap !important;
  }

  /* ---------- hero composer on mobile ----------
     The official hero card carries a 2-line textarea plus a tall tool row,
     which reads oversized on a phone. Tighten the empty-state rhythm: keep
     the official centered hero, shrink the textarea line box, slim the card
     padding and the tool row, and close the gap under the headline. */

  [data-phase="hero"] [class$="_card"]:has(textarea) {
    padding-top: 6px !important;
    gap: 8px !important;
  }
  /* The official composer autosizes the textarea and writes an inline
     height (2 lines on the hero empty state) on the textarea's scroll/grow
     wrappers. :placeholder-shown lets us collapse the EMPTY state to one
     line with !important; as soon as the user types, the pseudo-class no
     longer matches and the autosizer's inline height takes over again \u2014 so
     multi-line growth keeps working. */
  [data-phase="hero"] textarea:placeholder-shown {
    height: 28px !important;
  }
  [data-phase="hero"] [class$="_card"]:has(textarea:placeholder-shown) > [class$="_scroll"],
  [data-phase="hero"] [class$="_card"]:has(textarea:placeholder-shown) [class$="_grow"] {
    height: 28px !important;
  }
  [data-phase="hero"] [class$="_card"]:has(textarea) > [class$="_row"] {
    padding-top: 2px !important;
  }
  [data-phase="hero"] [class$="_headline"] {
    line-height: 1.15 !important;
    margin-bottom: 0 !important;
  }
  [data-phase="hero"] [class$="_stack"] {
    gap: 0 !important;
  }
}

/* ---------- desktop: the mobile controls must never appear ---------- */

@media (min-width: 1024px) {
  [data-mobile-nav="toggle"],
  [data-mobile-nav="files"],
  [data-mobile-nav="fab"],
  [data-mobile-nav="backdrop"],
  [data-mobile-nav="session-log"],
  [data-mobile-nav="explorer"],
  [data-mobile-nav="drawer-actions"] {
    display: none !important;
  }
}
`;

// client/mobile/locales.ts
var NS = "mobileNav";
var zh = {
  "open": "\u6253\u5F00\u76EE\u5F55",
  "close": "\u6536\u8D77\u76EE\u5F55",
  "backdrop": "\u70B9\u51FB\u5173\u95ED\u76EE\u5F55",
  "sessionLog": "\u5BFC\u51FA\u4F1A\u8BDD\u65E5\u5FD7",
  "files": "\u6587\u4EF6\u6D4F\u89C8"
};
var en = {
  "open": "Open directory",
  "close": "Close directory",
  "backdrop": "Click to close directory",
  "sessionLog": "Session log",
  "files": "Files"
};

// client/mobile/mobile-apply.tsx
function mobileApply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-mobile-nav: dictionaries");
  ctx.effect(() => {
    const tag = document.createElement("style");
    tag.dataset.plugin = "@dsh-external/dsh-mobile-nav";
    tag.dataset.pluginCss = "@dsh-external/dsh-mobile-nav/mobile.css";
    tag.textContent = MOBILE_CSS;
    document.head.appendChild(tag);
    return () => {
      tag.remove();
    };
  }, "dsh-mobile-nav: styles");
  ctx.effect(() => {
    const narrow = window.matchMedia("(max-width: 1023px)");
    const viewport = document.querySelector('meta[name="viewport"]');
    const originalViewport = viewport?.content ?? "";
    const themeMeta = document.createElement("meta");
    themeMeta.name = "theme-color";
    const bodyBg = () => getComputedStyle(document.body).backgroundColor;
    const sync = () => {
      if (viewport !== null) viewport.content = "width=device-width, initial-scale=1, viewport-fit=cover";
      themeMeta.content = bodyBg();
      if (themeMeta.parentElement === null) document.head.appendChild(themeMeta);
    };
    const restore = () => {
      if (viewport !== null) viewport.content = originalViewport;
      themeMeta.remove();
    };
    const onGestureStart = (event) => event.preventDefault();
    if (narrow.matches) sync();
    const onChange = (event) => event.matches ? sync() : restore();
    narrow.addEventListener("change", onChange);
    const observer = new MutationObserver(() => {
      if (narrow.matches) themeMeta.content = bodyBg();
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ["data-ds-dark-theme"] });
    document.addEventListener("gesturestart", onGestureStart);
    return () => {
      narrow.removeEventListener("change", onChange);
      observer.disconnect();
      document.removeEventListener("gesturestart", onGestureStart);
      restore();
    };
  }, "dsh-mobile-nav: status bar theme + viewport + zoom guard");
  ctx.effect(() => {
    const narrow = window.matchMedia("(max-width: 1023px)");
    if (!narrow.matches) return () => {
    };
    const onChevronClick = (event) => {
      const target = event.target;
      if (target === null || !target.closest(".aionui-collapse-chevron")) return;
      document.querySelector('[data-mobile-nav="frame"]')?.removeAttribute("data-aionui-explorer-open");
    };
    document.addEventListener("click", onChevronClick, true);
    return () => document.removeEventListener("click", onChevronClick, true);
  }, "dsh-mobile-nav: aionui explorer close marker");
  ctx.effect(() => {
    const narrow = window.matchMedia("(max-width: 1023px)");
    if (!narrow.matches) return () => {
    };
    const frame = () => document.querySelector('[data-mobile-nav="frame"]');
    const onTap = (event) => {
      const target = event.target;
      if (target === null) return;
      if (target.closest('[data-aionui-explorer-col] [class$="_treeRow"]') === null) return;
      frame()?.setAttribute("data-aionui-preview-open", "");
    };
    const sync = () => {
      const pv = document.querySelector("[data-aionui-preview-col]");
      if (pv === null) return;
      if (getComputedStyle(pv).visibility === "hidden") frame()?.removeAttribute("data-aionui-preview-open");
    };
    document.addEventListener("click", onTap, true);
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["style"] });
    sync();
    return () => {
      document.removeEventListener("click", onTap, true);
      observer.disconnect();
    };
  }, "dsh-mobile-nav: preview sheet open marker");
  ctx.effect(() => {
    const narrow = window.matchMedia("(max-width: 1023px)");
    if (!narrow.matches) return () => {
    };
    const moveTps = (stats) => {
      if ([...stats.children].some((c) => /^TPS\s+\d/.test((c.textContent ?? "").trim()))) return;
      const stack = stats.closest('[class$="_composerStack"]');
      if (stack === null) return;
      for (const el of stack.querySelectorAll("div")) {
        const text = (el.textContent ?? "").trim();
        if (!/^TPS\s+\d/.test(text)) continue;
        if (el.children.length > 0) continue;
        stats.appendChild(el);
        return;
      }
    };
    const mark = () => {
      for (const root of document.querySelectorAll('[data-phase] [class$="_root"]')) {
        if (root.closest('[class$="_composerStack"]') === null) continue;
        const text = root.textContent ?? "";
        if (!/(turns|steps|\bLLM\b|轮|步)/.test(text)) continue;
        if (root.querySelector("textarea") !== null) continue;
        root.setAttribute("data-mobile-nav", "stats");
        moveTps(root);
        return;
      }
    };
    const observer = new MutationObserver(mark);
    observer.observe(document.body, { childList: true, subtree: true });
    mark();
    return () => {
      observer.disconnect();
    };
  }, "dsh-mobile-nav: stats line marker");
  ctx.effect(() => {
    const narrow = window.matchMedia("(max-width: 1023px)");
    if (!narrow.matches) return () => {
    };
    const cols = ["[data-aionui-explorer-col]", "[data-aionui-preview-col]"];
    const seen = /* @__PURE__ */ new Map();
    const play = (el) => {
      el.animate(
        [
          { opacity: 0, transform: "translateY(28px)" },
          { opacity: 1, transform: "none" }
        ],
        { duration: 280, easing: "cubic-bezier(.16, 1, .3, 1)", fill: "backwards" }
      );
    };
    const check = () => {
      for (const sel of cols) {
        const el = document.querySelector(sel);
        if (el === null) continue;
        const visible = getComputedStyle(el).visibility === "visible";
        const prev = seen.get(sel) ?? false;
        if (visible && !prev) play(el);
        seen.set(sel, visible);
      }
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["style", "class", "data-aionui-explorer-open"] });
    check();
    return () => {
      observer.disconnect();
    };
  }, "dsh-mobile-nav: sheet rise animation replay");
  ctx.slots.inject("conversation.session.header.actions", () => ctx.slots.register({
    name: "conversation.session.header.actions",
    id: "mobile-nav-toggle",
    order: 10,
    locale: NS,
    inject: () => ({
      toggleSidebar: () => ctx.layout.toggleSidebar()
    })
  }, MobileNavToggle));
  ctx.slots.inject("shell.overlay", () => ctx.slots.register({
    name: "shell.overlay",
    id: "mobile-nav-overlay",
    order: 10,
    locale: NS,
    inject: () => ({
      toggleSidebar: () => ctx.layout.toggleSidebar()
    })
  }, MobileNavOverlay));
  ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
    name: "sidebar.footer.action",
    id: "mobile-nav-session-log",
    order: 10,
    locale: NS,
    inject: () => ({
      downloadSessionLog: (sessionId) => ctx.sessionLogDownload.download(sessionId),
      toggleSidebar: () => ctx.layout.toggleSidebar()
    })
  }, MobileDrawerFooter));
}

// client/locales.ts
var NS2 = "dshPocket";
var zh2 = {
  /** 设置面板左侧导航行的文案（品牌名，两种语言相同）。 */
  navLabel: "Pocket",
  title: "\u624B\u673A\u8BBF\u95EE",
  subtitle: "\u624B\u673A\u626B\u7801\u6253\u5F00\u7684\u5C31\u662F\u7535\u8111\u4E0A\u7684\u8FD9\u4E2A\u754C\u9762\uFF0C\u5B9E\u65F6\u540C\u6B65",
  /** Tab labels for the unified connection card. */
  tabLan: "\u5C40\u57DF\u7F51",
  tabPublic: "\u516C\u7F51",
  // Telegram 机器人通道（v1.10）：聊天软件里直接派活
  tabBot: "Telegram",
  botIntro: "\u5728 Telegram \u91CC\u76F4\u63A5\u7ED9\u7535\u8111\u4E0A\u7684 DSH \u6D3E\u6D3B\u3001\u770B\u7ED3\u679C\u2014\u2014\u4E0D\u7528\u626B\u7801\u3001\u4E0D\u7528\u5F00\u7F51\u9875\u3002\u5148\u627E @BotFather \u5EFA\u4E2A\u673A\u5668\u4EBA\uFF0C\u628A token \u8D34\u8FDB\u6765\u3002",
  botHowTitle: "\u4E09\u6B65\u63A5\u597D\uFF1A",
  botHow1: "\u2460 Telegram \u91CC\u627E @BotFather\uFF0C\u53D1 /newbot\uFF0C\u8D77\u4E2A\u540D\u5B57",
  botHow2: "\u2461 \u590D\u5236\u5B83\u7ED9\u4F60\u7684 token\uFF08\u5F62\u5982 123456:AA\u2026\uFF09",
  botHow3: "\u2462 \u8D34\u8FDB\u4E0B\u9762\u7684\u8F93\u5165\u6846\uFF0C\u70B9\u300C\u5173\u8054\u673A\u5668\u4EBA\u300D",
  botTokenLabel: "BotFather Token",
  botTokenPlaceholder: "123456789:AA\u2026\uFF08\u53EA\u5B58\u672C\u673A\uFF09",
  botSaveToken: "\u5173\u8054\u673A\u5668\u4EBA",
  botOpenBotfather: "\u6253\u5F00 BotFather \u2197",
  botStartPolling: "\u542F\u52A8\u673A\u5668\u4EBA",
  botStopPolling: "\u505C\u6B62\u673A\u5668\u4EBA",
  botPairLabel: "\u{1F91D} \u914D\u5BF9\u7801",
  botPairScope: "\u914D\u5BF9\u540E\u8FD9\u4E2A\u804A\u5929\u624D\u80FD\u6D3E\u6D3B\uFF08\u9ED8\u8BA4\u62D2\u7EDD\uFF09\u3002\u5728 Telegram \u91CC\u7ED9\u673A\u5668\u4EBA\u53D1 /start <\u914D\u5BF9\u7801>\uFF1B15 \u5206\u949F\u6709\u6548\uFF0C\u70B9\u300C\u5237\u65B0\u300D\u6362\u65B0\uFF0C\u914D\u5BF9\u6210\u529F\u5373\u4F5C\u5E9F\u3002",
  botChatsLabel: "\u5DF2\u914D\u5BF9\u804A\u5929",
  botNoChats: "\u8FD8\u6CA1\u6709\u914D\u5BF9\u7684\u804A\u5929\u2014\u2014\u628A\u4E0A\u9762\u7684\u914D\u5BF9\u7801\u53D1\u7ED9\u673A\u5668\u4EBA\u5B8C\u6210\u914D\u5BF9",
  botUnlink: "\u89E3\u9664",
  botSecurityHint: "\u26A0\uFE0F \u914D\u5BF9\u540E\u7684\u804A\u5929\u80FD\u50CF\u624B\u673A\u754C\u9762\u4E00\u6837\u64CD\u63A7\u4F60\u7684\u7535\u8111\uFF08\u8DD1\u4EFB\u52A1\u3001\u6539\u6587\u4EF6\uFF09\u2014\u2014\u8BF7\u53EA\u914D\u5BF9\u4F60\u81EA\u5DF1\u7684\u8D26\u53F7\uFF1B\u968F\u65F6\u53EF\u89E3\u9664\u3002",
  botBridgeMissing: "\u26A0\uFE0F \u8FD9\u4E2A dsh \u7248\u672C\u6CA1\u6709 subagents \u670D\u52A1\u2014\u2014\u673A\u5668\u4EBA\u53EF\u4EE5\u914D\u5BF9\uFF0C\u4F46\u6682\u65F6\u6D3E\u4E0D\u4E86\u6D3B\u3002",
  /** Expandable update pill text (shown when update is available). */
  updateHint: "\u6709\u65B0\u7248\u672C",
  /** 徽标随更新流程换文案：更新中还写「有新版本」等于没反馈。 */
  pillUpdating: "\u66F4\u65B0\u4E2D",
  pillRestart: "\u91CD\u542F\u751F\u6548",
  pillFailed: "\u66F4\u65B0\u5931\u8D25",
  /** 标签上状态点的 tooltip。 */
  stateReady: "\u5DF2\u5C31\u7EEA",
  stateOff: "\u672A\u5F00\u542F",
  stateStarting: "\u5F00\u542F\u4E2D",
  stateError: "\u5F00\u542F\u5931\u8D25",
  restarted: "\u{1F504} \u5DF2\u91CD\u542F",
  ok: "\u77E5\u9053\u4E86",
  restartedHint: "\u8FDB\u7A0B\u5728\u540E\u53F0\u8FD0\u884C\uFF08\u4E0D\u6302\u7EC8\u7AEF\uFF09\uFF0C\u65E0\u9700\u4FDD\u6301\u7A97\u53E3\u6253\u5F00",
  updatedRestart: "\u2705 \u5DF2\u66F4\u65B0 v{version}\uFF0C\u91CD\u542F\u751F\u6548",
  updatedRestarting: "\u2705 \u5DF2\u66F4\u65B0 v{version}\uFF0C\u6B63\u5728\u81EA\u52A8\u91CD\u542F\u2026",
  updated: "\u2705 \u5DF2\u66F4\u65B0 v{version}",
  updateAvailable: "\u{1F4E6} \u65B0\u7248\u672C v{version}",
  upstreamAvailable: "\u{1F4E6} \u4E0A\u6E38\u53D1\u5E03\u4E86 v{version}",
  upstreamLinked: "\u672C\u63D2\u4EF6\u6B63\u4ECE\u672C\u5730\u5DE5\u4F5C\u526F\u672C\u8FD0\u884C\uFF0C\u4E0D\u80FD\u4E00\u952E\u66F4\u65B0\uFF08\u4F1A\u9876\u6389\u8F6F\u94FE\u3001\u4E22\u6389\u672C\u5730\u6539\u52A8\uFF09\u3002\u5230\u4ED3\u5E93\u91CC\u6311\u8981\u5408\u7684\u4E1C\u897F\uFF0C\u7136\u540E\u91CD\u542F dsh web\u3002",
  upstreamCompare: "\u770B\u770B\u4E0A\u6E38\u6539\u4E86\u4EC0\u4E48 \u2192",
  updating: "\u66F4\u65B0\u4E2D\u2026",
  updateTo: "\u66F4\u65B0\u5230 v{version}",
  restarting: "\u6B63\u5728\u91CD\u542F\u751F\u6548\u2026",
  restartNow: "\u{1F504} \u91CD\u542F dsh web \u751F\u6548",
  updatingDetail: "\u23F3 \u66F4\u65B0\u4E2D\uFF08\u901A\u5E38 1-2 \u5206\u949F\uFF09\xB7 \u5DF2\u7B49\u5F85 {seconds} \u79D2",
  restartingDetail: "\u23F3 \u6B63\u5728\u91CD\u542F\u751F\u6548\uFF08\u901A\u5E38 10-30 \u79D2\uFF09\xB7 \u5DF2\u7B49\u5F85 {seconds} \u79D2",
  updatedAutoDetail: "\u2705 \u5DF2\u66F4\u65B0\uFF0C\u6B63\u5728\u81EA\u52A8\u91CD\u542F\u751F\u6548\uFF0C\u8BF7\u7A0D\u5019\u5237\u65B0",
  updatedManualDetail: "\u2705 \u5DF2\u66F4\u65B0\uFF0C\u91CD\u542F dsh web \u751F\u6548",
  updateFailed: "\u274C \u5931\u8D25\uFF1A{message}\uFF08\u624B\u52A8\u66F4\u65B0\uFF1Adsh plugin --profile web update dsh-pocket --latest -w\uFF09",
  currentToLatest: "\u5F53\u524D v{current} \u2192 \u6700\u65B0 v{latest}",
  pinLabel: "\u{1F510} \u5C40\u57DF\u7F51\u5BC6\u7801",
  pinScope: "\u624B\u673A\u5728\u540C\u4E00 WiFi \u4E0B\u6253\u5F00\u94FE\u63A5\u65F6\u8981\u8F93\u5B83\uFF1B\u4E00\u76F4\u6709\u6548\uFF0C\u70B9\u300C\u5237\u65B0\u300D\u624D\u6362",
  /** 局域网访问密码开关（issue #24，port 自上游 b3f33d0）。 */
  lanAuthLabel: "\u5C40\u57DF\u7F51\u8BBF\u95EE\u5BC6\u7801",
  lanAuthOn: "\u5F00",
  lanAuthOff: "\u5173",
  lanAuthOffNotice: "\u{1F513} \u5BC6\u7801\u5DF2\u5173\u95ED\uFF1A\u540C\u4E00\u7F51\u7EDC\u4E0B\u7684\u8BBE\u5907\u626B\u7801\u5373\u53EF\u76F4\u8FDE\u3002\u516C\u7F51\u94FE\u63A5\u4E0D\u53D7\u5F71\u54CD\uFF0C\u4ECD\u7136\u8981\u5BC6\u7801\u3002",
  refresh: "\u5237\u65B0",
  publicPinLabel: "\u{1F510} \u516C\u7F51\u5BC6\u7801",
  publicPinScope: "\u516C\u7F51\u94FE\u63A5\u5355\u72EC\u4E00\u628A\u5BC6\u7801\uFF0C\u6BCF\u6B21\u5F00\u542F\u516C\u7F51\u81EA\u52A8\u6362\u65B0\uFF08\u4E0E\u5C40\u57DF\u7F51\u5BC6\u7801\u4E92\u4E0D\u5F71\u54CD\uFF09",
  /** 自定义访问密码（issue #33，port 自上游 2830d44）。 */
  pinCustomize: "\u81EA\u5B9A\u4E49",
  pinCustomizing: "\u65B0\u5BC6\u7801\uFF088 \u4F4D\u6570\u5B57\uFF09\uFF1A",
  pinSave: "\u4FDD\u5B58",
  pinCancel: "\u53D6\u6D88",
  pinScopeCustom: "\u5DF2\u8BBE\u4E3A\u56FA\u5B9A\u5BC6\u7801\uFF1A\u4E0D\u518D\u81EA\u52A8\u6362\u65B0\uFF1B\u70B9\u300C\u5237\u65B0\u300D\u53EF\u6362\u56DE\u968F\u673A\u503C",
  /** 安全免责声明（issue #31，port 自上游 e26d5f2）：开启公网前必须勾选。 */
  disclaimerTitle: "\u26A0\uFE0F \u5B89\u5168\u514D\u8D23\u58F0\u660E",
  disclaimerBody: "\u5F00\u542F\u516C\u7F51 = \u628A\u672C\u673A DSH\uFF08\u80FD\u6267\u884C\u4EE3\u7801\uFF09\u66B4\u9732\u5230\u4E92\u8054\u7F51\u3002\u4EFB\u4F55\u4EBA\u62FF\u5230\u516C\u7F51\u94FE\u63A5\u548C\u5BC6\u7801\uFF0C\u90FD\u80FD\u8BBF\u95EE\u751A\u81F3\u64CD\u4F5C\u4F60\u7684\u7535\u8111\u3002\u8BF7\u786E\u8BA4\uFF1A\u2460 \u4F7F\u7528\u81EA\u5B9A\u4E49\u5F3A\u5BC6\u7801\u6216\u59A5\u5584\u4FDD\u7BA1\u81EA\u52A8\u5BC6\u7801\uFF1B\u2461 \u7528\u5B8C\u7ACB\u5373\u300C\u5173\u95ED\u516C\u7F51\u300D\uFF1B\u2462 \u516C\u53F8/\u6D89\u5BC6\u7F51\u7EDC\u8BF7\u5148\u786E\u8BA4\u5408\u89C4\u3002",
  disclaimerAgree: "\u6211\u5DF2\u77E5\u60C5\uFF0C\u540C\u610F\u5F00\u542F",
  disclaimerHint: "\u8BF7\u52FE\u9009\u300C\u6211\u5DF2\u77E5\u60C5\u300D\u540E\u518D\u5F00\u542F\u516C\u7F51",
  copy: "\u590D\u5236",
  copied: "\u5DF2\u590D\u5236",
  lanHint: "\u624B\u673A\u8FDE\u540C\u4E00 WiFi \u540E\u626B\u7801\u6253\u5F00\uFF0C\u6309\u63D0\u793A\u8F93\u5165\u4E0A\u9762\u7684\u8BBF\u95EE\u5BC6\u7801",
  proxyStarting: "\u4EE3\u7406\u672A\u5C31\u7EEA\u2026",
  publicIntro: "\u751F\u6210\u516C\u7F51\u94FE\u63A5\uFF0C\u4EBA\u5728\u5916\u9762\u4E5F\u80FD\u8BBF\u95EE\uFF1B\u9996\u6B21\u5F00\u542F\u9700\u4E0B\u8F7D cloudflared\uFF08\u7EA6 20-50MB\uFF09",
  tunnelAnywhere: "\u4EFB\u4F55\u7F51\u7EDC\u626B\u7801\u5373\u7528\uFF08URL \u6BCF\u6B21\u91CD\u542F\u81EA\u52A8\u6362\u65B0\uFF09",
  stopTunnel: "\u5173\u95ED\u516C\u7F51\u8BBF\u95EE",
  startTunnel: "\u5F00\u542F\u516C\u7F51\u8BBF\u95EE",
  starting: "\u5F00\u542F\u4E2D\u2026",
  downloadingCloudflared: "\u23F3 \u4E0B\u8F7D cloudflared\uFF08\u9996\u6B21\u7EA6 20-50MB\uFF0C\u901A\u5E38 1-2 \u5206\u949F\uFF1B\u4E4B\u540E\u79D2\u5F00\uFF09\xB7 \u5DF2\u7B49\u5F85 {seconds} \u79D2",
  connectingEdge: "\u23F3 \u8FDE\u63A5 Cloudflare \u8FB9\u7F18\uFF08\u901A\u5E38 5-30 \u79D2\uFF09\xB7 \u5DF2\u7B49\u5F85 {seconds} \u79D2",
  slowHint: " \u2014 \u6709\u70B9\u4E45\uFF1F\u68C0\u67E5\u662F\u5426\u5F00\u7740\u4EE3\u7406/VPN\uFF08Clash TUN \u7B49\uFF09",
  tunnelFailed: "\u274C \u5F00\u542F\u5931\u8D25\uFF1A{detail}\uFF08\u53EF\u91CD\u8BD5\uFF1B\u82E5\u662F\u4EE3\u7406/VPN \u95EE\u9898\u89C1 README \u6392\u969C\uFF09",
  unknownError: "\u672A\u77E5\u9519\u8BEF",
  feedback: "\u6709\u95EE\u9898\uFF1F\u6B22\u8FCE\u5230 GitHub Issues \u53CD\u9988 \u{1F64F}"
};
var en2 = {
  navLabel: "Pocket",
  title: "Phone access",
  subtitle: "Your phone shows this exact screen, live",
  tabLan: "LAN",
  tabPublic: "Public",
  // Telegram bot channel (v1.10): dispatch work straight from your chat app
  tabBot: "Telegram",
  botIntro: "Dispatch work to the DSH on your computer and read results right in Telegram \u2014 no QR, no web page. Create a bot with @BotFather first, then paste its token below.",
  botHowTitle: "Three steps:",
  botHow1: "\u2460 Find @BotFather in Telegram, send /newbot, pick a name",
  botHow2: "\u2461 Copy the token it gives you (looks like 123456:AA\u2026)",
  botHow3: '\u2462 Paste it below and click "Link bot"',
  botTokenLabel: "BotFather token",
  botTokenPlaceholder: "123456789:AA\u2026 (stored locally only)",
  botSaveToken: "Link bot",
  botOpenBotfather: "Open BotFather \u2197",
  botStartPolling: "Start bot",
  botStopPolling: "Stop bot",
  botPairLabel: "\u{1F91D} Pairing code",
  botPairScope: "Only paired chats can dispatch work (default deny). Send /start <code> to the bot; valid 15 min \u2014 refresh for a new one; codes die once used.",
  botChatsLabel: "Paired chats",
  botNoChats: "No paired chats yet \u2014 send the code above to the bot to pair",
  botUnlink: "Unlink",
  botSecurityHint: "\u26A0\uFE0F Paired chats can drive your computer like the phone UI (run tasks, edit files) \u2014 pair only your own account; unlink any time.",
  botBridgeMissing: "\u26A0\uFE0F This dsh build lacks the subagents service \u2014 the bot can pair but cannot run tasks yet.",
  updateHint: "Update available",
  pillUpdating: "Updating",
  pillRestart: "Restart to apply",
  pillFailed: "Update failed",
  stateReady: "Ready",
  stateOff: "Off",
  stateStarting: "Starting",
  stateError: "Failed",
  restarted: "\u{1F504} Restarted",
  ok: "OK",
  restartedHint: "The process runs in the background (detached) \u2014 no window to keep open",
  updatedRestart: "\u2705 Updated to v{version} \u2014 restart to apply",
  updatedRestarting: "\u2705 Updated to v{version}, restarting\u2026",
  updated: "\u2705 Updated to v{version}",
  updateAvailable: "\u{1F4E6} Update available: v{version}",
  upstreamAvailable: "\u{1F4E6} Upstream released v{version}",
  upstreamLinked: "This plugin runs from your local working copy, so one-click update is off (it would replace the symlink and discard local work). Port what you want in the repo, then restart dsh web.",
  upstreamCompare: "See what changed upstream \u2192",
  updating: "Updating\u2026",
  updateTo: "Update to v{version}",
  restarting: "Restarting\u2026",
  restartNow: "\u{1F504} Restart dsh web",
  updatingDetail: "\u23F3 Updating (usually 1-2 min) \xB7 {seconds}s elapsed",
  restartingDetail: "\u23F3 Restarting (usually 10-30s) \xB7 {seconds}s elapsed",
  updatedAutoDetail: "\u2705 Updated \u2014 restarting automatically, refresh shortly",
  updatedManualDetail: "\u2705 Updated \u2014 restart dsh web to apply",
  updateFailed: "\u274C Failed: {message} (manual: dsh plugin --profile web update dsh-pocket --latest -w)",
  currentToLatest: "Current v{current} \u2192 Latest v{latest}",
  pinLabel: "\u{1F510} LAN PIN",
  pinScope: "Entered on the phone when it opens the link over Wi-Fi; stays valid until you refresh it",
  lanAuthLabel: "LAN access PIN",
  lanAuthOn: "On",
  lanAuthOff: "Off",
  lanAuthOffNotice: "\u{1F513} PIN is off \u2014 any device on this network can scan and connect. The public link is unaffected and still requires its PIN.",
  refresh: "Refresh",
  publicPinLabel: "\u{1F510} Public PIN",
  publicPinScope: "The public link has its own PIN, re-rolled every time you start the tunnel (the LAN PIN is untouched)",
  pinCustomize: "Customize",
  pinCustomizing: "New PIN (8 digits):",
  pinSave: "Save",
  pinCancel: "Cancel",
  pinScopeCustom: "Fixed PIN set \u2014 never auto-rotated; hit Refresh to go back to a random one",
  disclaimerTitle: "\u26A0\uFE0F Security disclaimer",
  disclaimerBody: "Enabling public access exposes this computer\u2019s DSH (which can execute code) to the internet. Anyone with the public link and PIN can reach \u2014 and operate \u2014 your computer. Please confirm: \u2460 use a strong custom PIN or keep the auto-generated one safe; \u2461 turn public access OFF as soon as you\u2019re done; \u2462 on a corporate/classified network, confirm compliance first.",
  disclaimerAgree: "I understand and agree",
  disclaimerHint: 'Check "I understand" before enabling public access',
  copy: "Copy",
  copied: "Copied",
  lanHint: "Scan from a phone on the same Wi-Fi, then enter the PIN above",
  proxyStarting: "Proxy starting\u2026",
  publicIntro: "Creates a public link you can use from any network; the first run downloads cloudflared (~20-50MB)",
  tunnelAnywhere: "Works from any network (URL rotates each restart)",
  stopTunnel: "Turn off",
  startTunnel: "Enable public access",
  starting: "Starting\u2026",
  downloadingCloudflared: "\u23F3 Downloading cloudflared (first run ~20-50MB, usually 1-2 min; instant afterwards) \xB7 {seconds}s",
  connectingEdge: "\u23F3 Connecting to Cloudflare edge (usually 5-30s) \xB7 {seconds}s",
  slowHint: " \u2014 taking long? Check for a proxy/VPN (e.g. Clash TUN)",
  tunnelFailed: "\u274C Failed: {detail} (retry; see README if using a proxy/VPN)",
  unknownError: "unknown error",
  feedback: "Questions? Open an issue on GitHub \u{1F64F}"
};

// client/index.jsx
var name = "dsh-pocket";
var inject = ["slots", "connection", "layout", "locale", "sessionLogDownload"];
var styles = {
  card: { background: "var(--dsw-alias-bg-layer-1,#fff)", border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", borderRadius: 12, padding: "16px 20px", maxWidth: 480, marginInline: "auto" },
  block: { borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", marginTop: 16, paddingTop: 16 },
  muted: { color: "var(--dsw-alias-label-tertiary,#8b93a1)", fontSize: 12, lineHeight: 1.5 },
  code: { fontFamily: "ui-monospace,Menlo,monospace", fontSize: 12, wordBreak: "break-all", margin: "6px 0 10px", color: "var(--dsw-alias-label-primary,inherit)" },
  // 按钮的形状与 hover/focus/disabled 状态都在 client/tab-css.ts（内联 style 写不出状态）
  qr: { width: 220, height: 220, borderRadius: 10, border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", margin: "8px 0" },
  warn: { color: "var(--dsw-alias-state-warn-primary,#b45309)", fontSize: 12, lineHeight: 1.5 },
  // 面板内部：两个标签共用同一套居中列布局，切换时版面不变，只换内容
  panelInner: { width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 },
  hint: { color: "var(--dsw-alias-label-tertiary,#8b93a1)", fontSize: 12, lineHeight: 1.5, textAlign: "center" }
};
function CopyButton({ text, t }) {
  const [done, setDone] = (0, import_react3.useState)(false);
  (0, import_react3.useEffect)(() => {
    if (!done) return void 0;
    const timer = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(timer);
  }, [done]);
  return (0, import_react3.createElement)("button", {
    type: "button",
    className: "dshp-btn dshp-btn-ghost dshp-btn-sm",
    style: { flex: "none" },
    onClick: async () => {
      if (await (0, import_dsh_client_ui_primitives4.writeClipboard)(String(text))) setDone(true);
    }
  }, done ? t("copied") : t("copy"));
}
function UrlRow({ url, t }) {
  return (0, import_react3.createElement)(
    "div",
    { className: "dshp-url-row" },
    (0, import_react3.createElement)("span", { className: "dshp-url" }, url),
    (0, import_react3.createElement)(CopyButton, { text: url, t })
  );
}
function PinRow({ label, pin, hint, t, onRefresh, onCustomize }) {
  return (0, import_react3.createElement)(
    "div",
    { className: "dshp-pin-row", style: { width: "100%" }, title: hint },
    (0, import_react3.createElement)("span", { style: { fontWeight: 600, fontSize: 13, flex: "none" } }, label),
    (0, import_react3.createElement)("span", { className: "dshp-pin" }, String(pin).replace(/(\d{4})(\d{4})/, "$1 $2")),
    (0, import_react3.createElement)(
      "div",
      { style: { display: "flex", gap: 6, marginLeft: "auto", flex: "none" } },
      (0, import_react3.createElement)(CopyButton, { text: pin, t }),
      onRefresh ? (0, import_react3.createElement)("button", { type: "button", className: "dshp-btn dshp-btn-ghost dshp-btn-sm", onClick: onRefresh }, t("refresh")) : null,
      // 自定义密码（issue #33）：把随机 PIN 换成自己固定的 8 位数字
      onCustomize ? (0, import_react3.createElement)("button", { type: "button", className: "dshp-btn dshp-btn-ghost dshp-btn-sm", onClick: onCustomize }, t("pinCustomize")) : null
    )
  );
}
function PocketSettingsTab({ rpcCall, t, locale }) {
  (0, import_react3.useSyncExternalStore)(
    locale.subscribe.bind(locale),
    locale.getSnapshot.bind(locale)
  );
  const [status, setStatus] = (0, import_react3.useState)(null);
  const [busy, setBusy] = (0, import_react3.useState)(false);
  const [error, setError] = (0, import_react3.useState)(null);
  const [tunnelState, setTunnelState] = (0, import_react3.useState)(null);
  const [restartNotice, setRestartNotice] = (0, import_react3.useState)(false);
  const [updateInfo, setUpdateInfo] = (0, import_react3.useState)(null);
  const [isDesktop, setIsDesktop] = (0, import_react3.useState)(false);
  const [linked, setLinked] = (0, import_react3.useState)(false);
  const [now, setNow] = (0, import_react3.useState)(Date.now());
  const [updateExpanded, setUpdateExpanded] = (0, import_react3.useState)(false);
  const [activeTab, setActiveTab] = (0, import_react3.useState)("lan");
  const [tabPicked, setTabPicked] = (0, import_react3.useState)(false);
  const [botStatus, setBotStatus] = (0, import_react3.useState)(null);
  const [botTokenDraft, setBotTokenDraft] = (0, import_react3.useState)("");
  const [botBusy, setBotBusy] = (0, import_react3.useState)(false);
  (0, import_react3.useEffect)(() => {
    const t2 = setInterval(() => setNow(Date.now()), 1e3);
    return () => clearInterval(t2);
  }, []);
  const elapsed = (startedAt) => startedAt ? Math.max(0, Math.floor((Date.now() - startedAt) / 1e3)) : 0;
  const call = async (endpoint, payload) => {
    const res = await rpcCall(endpoint, { ...payload, locale: locale.getSnapshot().active });
    if (!res?.ok) throw new Error(res?.error?.message ?? "RPC failed");
    return res.value;
  };
  const load = async () => {
    try {
      const s = await call(POCKET_ENDPOINTS.status, {});
      setStatus(s);
      setTunnelState(s.tunnelState ?? null);
      if (s.desktop) setIsDesktop(true);
      if (s.restartNotice) {
        setRestartNotice(true);
        setUpdateInfo(null);
        setUpdateExpanded(false);
        if (!sessionStorage.getItem("dshp-auto-reloaded")) {
          sessionStorage.setItem("dshp-auto-reloaded", "1");
          setTimeout(() => {
            try {
              location.reload();
            } catch {
            }
          }, 2e3);
        }
      }
    } catch {
    }
  };
  const loadBot = async () => {
    try {
      setBotStatus(await call(POCKET_ENDPOINTS.botStatus, {}));
    } catch {
    }
  };
  (0, import_react3.useEffect)(() => {
    load();
    loadBot();
    const t2 = setInterval(() => {
      load();
      loadBot();
    }, 3e3);
    return () => clearInterval(t2);
  }, []);
  (0, import_react3.useEffect)(() => {
    try {
      sessionStorage.removeItem("dshp-auto-reloaded");
    } catch {
    }
  }, []);
  (0, import_react3.useEffect)(() => {
    if (isDesktop) return;
    let alive = true;
    const check = async () => {
      try {
        const v = await call(POCKET_ENDPOINTS.version, {});
        if (!alive) return;
        setLinked(v.linked === true);
        const meta = await (await fetch("https://registry.npmjs.org/dsh-pocket/latest", { cache: "no-store" })).json();
        if (!alive) return;
        const latest = typeof meta?.version === "string" ? meta.version : null;
        if (latest && v.current && compareVersions(latest, v.current) > 0) {
          setUpdateInfo({ current: v.current, latest, updating: false, result: null });
        } else if (v.current && v.loaded && compareVersions(v.current, v.loaded) > 0) {
          setUpdateInfo({ current: v.current, latest: v.current, updating: false, result: "ok", updated: true });
        }
      } catch {
      }
    };
    check();
    const t2 = setInterval(check, 5 * 60 * 1e3);
    return () => {
      alive = false;
      clearInterval(t2);
    };
  }, [isDesktop]);
  const refreshLanPin = async () => {
    try {
      const r = await call(POCKET_ENDPOINTS.lanTokenRefresh, {});
      setStatus((s) => ({ ...s, lanToken: r.lanToken }));
      setError(null);
    } catch (err) {
      setError(err?.message ?? String(err));
    }
  };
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
      await Promise.race([
        call(POCKET_ENDPOINTS.restart, {}),
        new Promise((_, rej) => setTimeout(() => rej(new Error("restart requested (no reply within 3s)")), 3e3))
      ]);
      setUpdateInfo((u) => ({ ...u, restarting: true, result: "ok" }));
    } catch (err) {
      const msg = String(err?.message ?? "");
      if (/connection|socket|fetch|network|abort|cancelled|ECONN|disconnect|closed|timeout/i.test(msg)) {
        setUpdateInfo((u) => ({ ...u, restarting: true, result: "ok" }));
        return;
      }
      setUpdateInfo((u) => ({ ...u, restarting: false, result: "fail", output: err.message }));
    }
  };
  const runUpdate = async () => {
    setUpdateInfo((u) => ({ ...u, updating: true, result: null, startedAt: Date.now() }));
    try {
      const r = await call(POCKET_ENDPOINTS.update, {});
      setUpdateInfo((u) => ({
        ...u,
        updating: false,
        result: r.ok ? "ok" : "fail",
        autoRestart: r.autoRestart === true,
        output: r.output ?? r.error
      }));
    } catch (err) {
      setUpdateInfo((u) => ({ ...u, updating: false, result: "fail", output: err.message }));
    }
  };
  const [disclaimerOpen, setDisclaimerOpen] = (0, import_react3.useState)(false);
  const [disclaimerChecked, setDisclaimerChecked] = (0, import_react3.useState)(false);
  const doStartTunnel = async () => {
    setBusy(true);
    setError(null);
    setTunnelState({ phase: "starting", detail: "\u6B63\u5728\u5F00\u542F\u2026", startedAt: Date.now() });
    try {
      setStatus(await call(POCKET_ENDPOINTS.tunnelStart, { disclaimer: true }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const startTunnel = () => {
    setDisclaimerChecked(false);
    setDisclaimerOpen(true);
  };
  const confirmDisclaimer = () => {
    if (!disclaimerChecked) return;
    setDisclaimerOpen(false);
    doStartTunnel();
  };
  const stopTunnel = async () => {
    try {
      setStatus(await call(POCKET_ENDPOINTS.tunnelStop, {}));
    } catch {
    }
  };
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
    if (botBusy || botTokenDraft.trim() === "") return;
    setBotBusy(true);
    try {
      setBotStatus(await call(POCKET_ENDPOINTS.botSetToken, { token: botTokenDraft.trim() }));
      setBotTokenDraft("");
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBotBusy(false);
    }
  };
  const [customPin, setCustomPin] = (0, import_react3.useState)(null);
  const saveCustomPin = async (which) => {
    try {
      const r = await call(POCKET_ENDPOINTS.pinSetCustom, { which, value: customPin?.value ?? "" });
      setStatus((s) => ({
        ...s,
        accessToken: which === "public" ? r.pin : s.accessToken,
        lanToken: which === "lan" ? r.pin : s.lanToken,
        publicPinCustom: which === "public" ? true : s.publicPinCustom,
        lanPinCustom: which === "lan" ? true : s.lanPinCustom
      }));
      setCustomPin(null);
      setError(null);
    } catch (err) {
      setCustomPin((c) => ({ ...c, err: err?.message ?? String(err) }));
    }
  };
  const customPinRow = (which) => (0, import_react3.createElement)(
    "div",
    { style: { display: "flex", gap: 6, width: "100%", alignItems: "center", marginTop: 6, flexWrap: "wrap" } },
    (0, import_react3.createElement)("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary,#6b7280)", flex: "none" } }, t("pinCustomizing")),
    (0, import_react3.createElement)("input", {
      type: "password",
      inputMode: "numeric",
      maxLength: 8,
      value: customPin?.value ?? "",
      autoFocus: true,
      "aria-label": t("pinCustomizing"),
      onChange: (e) => setCustomPin((c) => ({ ...c, value: e.target.value.replace(/\D/g, ""), err: null })),
      onKeyDown: (e) => {
        if (e.key === "Enter") void saveCustomPin(which);
        if (e.key === "Escape") setCustomPin(null);
      },
      style: {
        width: 110,
        height: 28,
        border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)",
        borderRadius: 8,
        padding: "0 10px",
        fontSize: 13,
        letterSpacing: 2,
        textAlign: "center",
        outline: "none"
      }
    }),
    (0, import_react3.createElement)("button", { type: "button", className: "dshp-btn dshp-btn-sm", onClick: () => void saveCustomPin(which) }, t("pinSave")),
    (0, import_react3.createElement)("button", { type: "button", className: "dshp-btn dshp-btn-ghost dshp-btn-sm", onClick: () => setCustomPin(null) }, t("pinCancel")),
    customPin?.err ? (0, import_react3.createElement)("span", { style: { fontSize: 12, color: "var(--dsw-alias-state-error-primary,#dc2626)" } }, customPin.err) : null
  );
  const lanUrl = status?.lanUrl;
  const tunnelUrl = status?.tunnelUrl;
  const tunnelPhase = tunnelState?.phase ?? "idle";
  const tunnelStarting = ["downloading", "starting", "registering"].includes(tunnelPhase);
  const tunnelStateDetail = tunnelState?.detail ?? "";
  const tunnelStateStarted = tunnelState?.startedAt ?? null;
  const lanDot = lanUrl ? "on" : "off";
  const publicDot = tunnelUrl ? "on" : busy || tunnelStarting ? "busy" : tunnelPhase === "error" ? "err" : "off";
  const botDot = botStatus?.error ? "err" : botStatus?.running ? "on" : "off";
  const dotLabel = (s) => s === "on" ? t("stateReady") : s === "busy" ? t("stateStarting") : s === "err" ? t("stateError") : t("stateOff");
  (0, import_react3.useEffect)(() => {
    if (tabPicked) return;
    if (tunnelUrl) {
      setActiveTab("public");
      setTabPicked(true);
    } else if (lanUrl) setTabPicked(true);
  }, [tabPicked, tunnelUrl, lanUrl]);
  const lanAuthOn = status?.lanAuthEnabled !== false;
  const pill = !updateInfo ? null : updateInfo.updating ? { text: t("pillUpdating"), busy: true } : updateInfo.restarting ? { text: t("restarting"), busy: true } : updateInfo.result === "fail" ? { text: t("pillFailed"), tone: "err" } : updateInfo.updated || updateInfo.result === "ok" ? { text: t("pillRestart"), tone: "ok" } : { text: t("updateHint") };
  const UpdateActions = () => {
    if (!updateInfo) return null;
    const showActions = !linked && updateInfo.result !== "ok";
    return (0, import_react3.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
      (0, import_react3.createElement)(
        "span",
        { style: { fontWeight: 600, fontSize: 13 } },
        linked && updateInfo.result !== "ok" && !updateInfo.updated ? t("upstreamAvailable", { version: updateInfo.latest }) : updateInfo.updated ? t("updatedRestart", { version: updateInfo.current }) : updateInfo.result === "ok" ? updateInfo.autoRestart ? t("updatedRestarting", { version: updateInfo.latest }) : t("updated", { version: updateInfo.latest }) : t("updateAvailable", { version: updateInfo.latest })
      ),
      linked ? (0, import_react3.createElement)("a", {
        href: `https://github.com/shaobeichen/dsh-pocket/compare/v${updateInfo.current}...v${updateInfo.latest}`,
        target: "_blank",
        rel: "noreferrer",
        style: { fontSize: 12, color: "var(--dsw-alias-brand-primary,#4f6ef7)", textDecoration: "underline", flex: "none" }
      }, t("upstreamCompare")) : showActions ? (0, import_react3.createElement)(
        "button",
        {
          type: "button",
          className: updateInfo.updating ? "dshp-btn dshp-btn-primary dshp-btn-loading" : "dshp-btn dshp-btn-primary",
          onClick: runUpdate,
          disabled: updateInfo.updating
        },
        updateInfo.updating ? (0, import_react3.createElement)("span", { className: "dshp-spinner" }) : null,
        updateInfo.updating ? t("updating") : t("updateTo", { version: updateInfo.latest })
      ) : updateInfo.restarting ? (0, import_react3.createElement)("button", {
        type: "button",
        className: "dshp-btn dshp-btn-ghost dshp-btn-loading",
        disabled: true
      }, (0, import_react3.createElement)("span", { className: "dshp-spinner" }), t("restarting")) : (0, import_react3.createElement)(
        "button",
        {
          type: "button",
          className: "dshp-btn dshp-btn-primary",
          onClick: restartPocket,
          disabled: updateInfo.restarting
        },
        updateInfo.restarting ? (0, import_react3.createElement)("span", { className: "dshp-spinner" }) : null,
        updateInfo.restarting ? t("restarting") : t("restartNow")
      )
    );
  };
  const UpdateDetail = () => {
    if (!updateInfo) return null;
    return (0, import_react3.createElement)(
      "div",
      { style: { ...styles.muted, marginTop: 4, fontSize: 11 } },
      linked ? t("upstreamLinked") : updateInfo.updating ? t("updatingDetail", { seconds: elapsed(updateInfo.startedAt) }) : updateInfo.restarting ? t("restartingDetail", { seconds: elapsed(updateInfo.startedAt) }) : updateInfo.result === "ok" ? updateInfo.autoRestart ? t("updatedAutoDetail") : t("updatedManualDetail") : updateInfo.result === "fail" ? t("updateFailed", { message: updateInfo.output || "?" }) : t("currentToLatest", { current: updateInfo.current, latest: updateInfo.latest })
    );
  };
  const LanContent = () => !lanUrl ? (0, import_react3.createElement)("div", { style: styles.muted }, t("proxyStarting")) : (0, import_react3.createElement)(
    "div",
    { style: styles.panelInner },
    (0, import_react3.createElement)("img", { src: status.lanQr, alt: "LAN QR", style: styles.qr }),
    (0, import_react3.createElement)(UrlRow, { url: lanUrl, t }),
    lanAuthOn && status.lanToken ? customPin?.which === "lan" ? customPinRow("lan") : (0, import_react3.createElement)(PinRow, {
      label: t("pinLabel"),
      pin: status.lanToken,
      hint: status?.lanPinCustom ? t("pinScopeCustom") : t("pinScope"),
      t,
      onRefresh: refreshLanPin,
      onCustomize: () => setCustomPin({ which: "lan", value: "", err: null })
    }) : null,
    lanAuthOn ? (0, import_react3.createElement)("div", { style: styles.hint }, t("lanHint")) : (0, import_react3.createElement)("div", { className: "dshp-notice-warn" }, t("lanAuthOffNotice")),
    // 开关放在最后：它是设置，不是这个面板的主角（顺序同上游 4cdd3ec）
    (0, import_react3.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 4 } },
      (0, import_react3.createElement)("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary,#6b7280)" } }, t("lanAuthLabel")),
      (0, import_react3.createElement)(
        "div",
        { className: "dshp-seg", role: "group", "aria-label": t("lanAuthLabel") },
        (0, import_react3.createElement)("button", {
          type: "button",
          className: `dshp-seg-btn ${lanAuthOn ? "dshp-seg-btn--active" : ""}`,
          "aria-pressed": lanAuthOn,
          onClick: () => setLanAuth(true)
        }, t("lanAuthOn")),
        (0, import_react3.createElement)("button", {
          type: "button",
          className: `dshp-seg-btn dshp-seg-btn--off ${lanAuthOn ? "" : "dshp-seg-btn--active"}`,
          "aria-pressed": !lanAuthOn,
          onClick: () => setLanAuth(false)
        }, t("lanAuthOff"))
      )
    )
  );
  const PublicContent = () => {
    if (!tunnelUrl) {
      return (0, import_react3.createElement)(
        "div",
        { style: styles.panelInner },
        (0, import_react3.createElement)("div", { style: { ...styles.hint, maxWidth: 320 } }, t("publicIntro")),
        (0, import_react3.createElement)(
          "button",
          {
            type: "button",
            className: busy || tunnelStarting ? "dshp-btn dshp-btn-primary dshp-btn-loading" : "dshp-btn dshp-btn-primary",
            onClick: startTunnel,
            disabled: busy || tunnelStarting
          },
          busy || tunnelStarting ? (0, import_react3.createElement)("span", { className: "dshp-spinner" }) : null,
          busy || tunnelStarting ? t("starting") : t("startTunnel")
        ),
        tunnelStarting ? (0, import_react3.createElement)(
          "div",
          { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary,#6b7280)", lineHeight: 1.5 } },
          tunnelPhase === "downloading" ? t("downloadingCloudflared", { seconds: elapsed(tunnelStateStarted) }) : t("connectingEdge", { seconds: elapsed(tunnelStateStarted) }) + (elapsed(tunnelStateStarted) > 30 ? t("slowHint") : "")
        ) : tunnelPhase === "error" ? (0, import_react3.createElement)(
          "div",
          { style: { fontSize: 12, color: "var(--dsw-alias-state-error-primary,#dc2626)", lineHeight: 1.5 } },
          t("tunnelFailed", { detail: tunnelStateDetail || t("unknownError") })
        ) : null
      );
    }
    return (0, import_react3.createElement)(
      "div",
      { style: styles.panelInner },
      (0, import_react3.createElement)("img", { src: status.tunnelQr, alt: "Tunnel QR", style: styles.qr }),
      (0, import_react3.createElement)(UrlRow, { url: tunnelUrl, t }),
      status.accessToken ? customPin?.which === "public" ? customPinRow("public") : (0, import_react3.createElement)(PinRow, {
        label: t("publicPinLabel"),
        pin: status.accessToken,
        hint: status?.publicPinCustom ? t("pinScopeCustom") : t("publicPinScope"),
        t,
        onCustomize: () => setCustomPin({ which: "public", value: "", err: null })
      }) : null,
      (0, import_react3.createElement)("div", { style: styles.hint }, t("tunnelAnywhere")),
      (0, import_react3.createElement)("button", {
        type: "button",
        className: "dshp-btn dshp-btn-ghost",
        style: { marginTop: 4 },
        onClick: stopTunnel
      }, t("stopTunnel"))
    );
  };
  const BotContent = () => {
    const b = botStatus;
    if (!b?.configured) {
      return (0, import_react3.createElement)(
        "div",
        { style: styles.panelInner },
        (0, import_react3.createElement)("div", { style: { ...styles.hint, maxWidth: 340 } }, t("botIntro")),
        (0, import_react3.createElement)(
          "div",
          { style: { alignSelf: "flex-start", fontSize: 12, lineHeight: 1.7, color: "var(--dsw-alias-label-secondary,#6b7280)" } },
          (0, import_react3.createElement)("div", null, t("botHowTitle")),
          (0, import_react3.createElement)("div", null, t("botHow1")),
          (0, import_react3.createElement)("div", null, t("botHow2")),
          (0, import_react3.createElement)("div", null, t("botHow3"))
        ),
        (0, import_react3.createElement)(
          "div",
          { style: { display: "flex", gap: 6, width: "100%", alignItems: "center" } },
          (0, import_react3.createElement)("input", {
            type: "password",
            value: botTokenDraft,
            placeholder: t("botTokenPlaceholder"),
            onChange: (e) => setBotTokenDraft(e.target.value),
            onKeyDown: (e) => {
              if (e.key === "Enter") void linkBotToken();
            },
            style: {
              flex: 1,
              minWidth: 0,
              height: 32,
              border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)",
              borderRadius: 8,
              padding: "0 10px",
              fontSize: 12,
              background: "var(--dsw-alias-bg-layer-1,#fff)",
              color: "var(--dsw-alias-label-primary,inherit)"
            },
            "aria-label": t("botTokenLabel")
          }),
          (0, import_react3.createElement)("a", {
            href: "https://t.me/BotFather",
            target: "_blank",
            rel: "noreferrer",
            className: "dshp-btn dshp-btn-ghost dshp-btn-sm",
            style: { textDecoration: "none" }
          }, t("botOpenBotfather")),
          (0, import_react3.createElement)("button", {
            type: "button",
            className: botBusy || botTokenDraft.trim() === "" ? "dshp-btn dshp-btn-primary dshp-btn-loading" : "dshp-btn dshp-btn-primary",
            onClick: linkBotToken,
            disabled: botBusy || botTokenDraft.trim() === ""
          }, botBusy ? (0, import_react3.createElement)("span", { className: "dshp-spinner" }) : null, botBusy ? t("starting") : t("botSaveToken"))
        )
      );
    }
    const pairLeft = b.pairExpiresAt ? Math.max(0, Math.ceil((b.pairExpiresAt - Date.now()) / 1e3)) : 0;
    return (0, import_react3.createElement)(
      "div",
      { style: styles.panelInner },
      (0, import_react3.createElement)(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8 } },
        (0, import_react3.createElement)("span", { style: { fontSize: 13, fontWeight: 600 } }, b.username ? "@" + b.username : "Telegram"),
        b.running ? (0, import_react3.createElement)("span", { className: "dshp-dot dshp-dot--on", title: dotLabel("on") }) : (0, import_react3.createElement)("span", { className: "dshp-dot", title: dotLabel("off") }),
        b.error ? (0, import_react3.createElement)("span", { style: { color: "var(--dsw-alias-state-error-primary,#dc2626)", fontSize: 12 } }, b.error) : null,
        (0, import_react3.createElement)("button", {
          type: "button",
          className: botBusy ? "dshp-btn dshp-btn-ghost dshp-btn-loading" : "dshp-btn dshp-btn-ghost",
          style: { marginLeft: "auto" },
          onClick: b.running ? botRun(POCKET_ENDPOINTS.botStop) : botRun(POCKET_ENDPOINTS.botStart),
          disabled: botBusy
        }, botBusy ? (0, import_react3.createElement)("span", { className: "dshp-spinner" }) : null, b.running ? t("botStopPolling") : t("botStartPolling"))
      ),
      // 配对码（有就展示；没有点「刷新」生成）
      b.pairCode ? (0, import_react3.createElement)(PinRow, {
        label: t("botPairLabel"),
        pin: b.pairCode,
        hint: `${t("botPairScope")} (${Math.floor(pairLeft / 60)}:${String(pairLeft % 60).padStart(2, "0")})`,
        t,
        onRefresh: () => void botRun(POCKET_ENDPOINTS.botPairRefresh)()
      }) : (0, import_react3.createElement)("button", {
        type: "button",
        className: "dshp-btn dshp-btn-ghost dshp-btn-sm",
        onClick: () => void botRun(POCKET_ENDPOINTS.botPairRefresh)()
      }, t("refresh")),
      (0, import_react3.createElement)("div", { style: { ...styles.hint, maxWidth: 340 } }, t("botPairScope")),
      // 已配对聊天
      (b.chats?.length ?? 0) > 0 ? (0, import_react3.createElement)(
        "div",
        { style: { width: "100%" } },
        (0, import_react3.createElement)("div", { style: { fontWeight: 600, fontSize: 13, marginBottom: 4 } }, `${t("botChatsLabel")} \xB7 ${b.chats.length}`),
        ...b.chats.map((c) => (0, import_react3.createElement)(
          "div",
          { key: c.id, className: "dshp-url-row", style: { width: "100%" } },
          (0, import_react3.createElement)("span", { className: "dshp-url", style: { flex: 1 } }, `${c.title || c.id} \xB7 ${String(c.id)}`),
          (0, import_react3.createElement)("button", {
            type: "button",
            className: "dshp-btn dshp-btn-ghost dshp-btn-sm",
            onClick: () => void botRun(POCKET_ENDPOINTS.botUnlink, { chatId: c.id })()
          }, t("botUnlink"))
        ))
      ) : (0, import_react3.createElement)("div", { style: styles.hint }, t("botNoChats")),
      (0, import_react3.createElement)("div", { style: { ...styles.warn, marginTop: 4 } }, t("botSecurityHint"))
    );
  };
  return (0, import_react3.createElement)(
    "div",
    { style: styles.card },
    // ── 标题行 ──────────────────────────────────────────────────────
    (0, import_react3.createElement)(
      "div",
      { style: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 } },
      (0, import_react3.createElement)(
        "div",
        null,
        (0, import_react3.createElement)(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 8 } },
          (0, import_react3.createElement)(IconPhone16, { size: 18, style: { color: "var(--dsw-alias-brand-primary,#4f6ef7)", flexShrink: 0 } }),
          (0, import_react3.createElement)("strong", null, t("title"))
        ),
        (0, import_react3.createElement)("div", { style: styles.muted }, t("subtitle"))
      ),
      // 紧凑更新徽标（桌面端不显示）。详情不再吊在标题右下角——那会把标题挤窄；
      // 展开的是标题行下面的一整条，宽度够放按钮和一整句说明。
      !isDesktop && pill ? (0, import_react3.createElement)(
        "button",
        {
          type: "button",
          className: `dshp-pill${pill.tone ? ` dshp-pill--${pill.tone}` : ""}`,
          onClick: () => setUpdateExpanded((e) => !e),
          "aria-expanded": updateExpanded
        },
        pill.busy ? (0, import_react3.createElement)("span", { className: "dshp-spinner", style: { width: 8, height: 8, borderWidth: 1 } }) : (0, import_react3.createElement)("span", { className: `dshp-dot${pill.tone === "err" ? " dshp-dot--err" : pill.tone === "ok" ? " dshp-dot--on" : " dshp-dot--busy"}` }),
        pill.text
      ) : null
    ),
    // 更新详情：折叠态高度为 0（元素常驻，所以展开真的会动画；之前是条件挂载，
    // 挂上来就已经是展开态，那套 max-height 过渡从来没播过）
    !isDesktop && pill ? (0, import_react3.createElement)(
      "div",
      { className: `dshp-expand${updateExpanded ? " dshp-expand--open" : ""}` },
      (0, import_react3.createElement)(
        "div",
        { style: { background: "var(--dsw-alias-bg-layer-2,#f3f4f6)", borderRadius: 10, padding: "10px 12px", marginTop: 10 } },
        (0, import_react3.createElement)(UpdateActions),
        (0, import_react3.createElement)(UpdateDetail)
      )
    ) : null,
    // 重启后提示（进程在后台运行，停止方法）——左侧蓝色色条（桌面端不会触发本插件的自重启）
    !isDesktop && restartNotice ? (0, import_react3.createElement)(
      "div",
      { style: { ...styles.block, borderLeft: "4px solid var(--dsw-alias-brand-primary,#4f6ef7)", borderRadius: 8, background: "var(--dsw-alias-bg-layer-2,#f3f4f6)", padding: "10px 12px" } },
      (0, import_react3.createElement)(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } },
        (0, import_react3.createElement)("div", { style: { fontWeight: 600, fontSize: 13 } }, t("restarted")),
        (0, import_react3.createElement)("button", { type: "button", className: "dshp-btn dshp-btn-ghost dshp-btn-sm", onClick: () => setRestartNotice(false) }, t("ok"))
      ),
      (0, import_react3.createElement)("div", { style: { ...styles.muted, marginTop: 4, wordBreak: "break-all" } }, t("restartedHint"))
    ) : null,
    // ── 统一连接卡片（LAN / Public 标签页）───────────────────────
    (0, import_react3.createElement)(
      "div",
      { className: "dshp-card", style: { marginTop: 12 } },
      (0, import_react3.createElement)(
        "div",
        { className: "dshp-tabs", role: "tablist" },
        [["lan", t("tabLan"), lanDot], ["public", t("tabPublic"), publicDot], ["bot", t("tabBot"), botDot]].map(([id, label, dot]) => (0, import_react3.createElement)(
          "button",
          {
            key: id,
            type: "button",
            role: "tab",
            id: `dshp-tab-${id}`,
            "aria-selected": activeTab === id,
            "aria-controls": "dshp-panel",
            title: `${label} \xB7 ${dotLabel(dot)}`,
            className: `dshp-tab ${activeTab === id ? "dshp-tab--active" : ""}`,
            onClick: () => {
              setActiveTab(id);
              setTabPicked(true);
            }
          },
          (0, import_react3.createElement)("span", { className: `dshp-dot${dot === "off" ? "" : ` dshp-dot--${dot}`}` }),
          label
        ))
      ),
      (0, import_react3.createElement)(
        "div",
        {
          className: "dshp-panel",
          id: "dshp-panel",
          role: "tabpanel",
          "aria-labelledby": `dshp-tab-${activeTab}`
        },
        activeTab === "lan" ? LanContent() : activeTab === "bot" ? BotContent() : PublicContent()
      )
    ),
    error ? (0, import_react3.createElement)("div", { style: { color: "var(--dsw-alias-state-error-primary,#dc2626)", fontSize: 12, marginTop: 8 } }, `\u274C ${error}`) : null,
    // 安全免责声明弹框（issue #31）：每次开启公网访问前确认
    disclaimerOpen ? (0, import_react3.createElement)(
      "div",
      { style: { position: "fixed", inset: 0, zIndex: 1e4, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 } },
      (0, import_react3.createElement)(
        "div",
        { style: { background: "var(--dsw-alias-bg-layer-1,#fff)", borderRadius: 12, maxWidth: 420, width: "100%", padding: "20px 22px", boxShadow: "0 8px 32px rgba(0,0,0,.18)" } },
        (0, import_react3.createElement)("div", { style: { fontWeight: 600, fontSize: 15, color: "var(--dsw-alias-state-warn-primary,#b45309)", marginBottom: 10 } }, t("disclaimerTitle")),
        (0, import_react3.createElement)("div", { style: { fontSize: 13, lineHeight: 1.7, color: "var(--dsw-alias-label-primary,inherit)" } }, t("disclaimerBody")),
        (0, import_react3.createElement)(
          "label",
          { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 14, fontSize: 13, cursor: "pointer" } },
          (0, import_react3.createElement)("input", { type: "checkbox", checked: disclaimerChecked, onChange: (e) => setDisclaimerChecked(e.target.checked), style: { width: 16, height: 16 } }),
          t("disclaimerAgree")
        ),
        (0, import_react3.createElement)(
          "div",
          { style: { display: "flex", gap: 8, marginTop: 16 } },
          (0, import_react3.createElement)("button", { className: "dshp-btn dshp-btn-ghost", style: { flex: 1 }, onClick: () => setDisclaimerOpen(false) }, t("pinCancel")),
          (0, import_react3.createElement)("button", {
            className: "dshp-btn dshp-btn-primary",
            style: { flex: 1, opacity: disclaimerChecked ? 1 : 0.5 },
            disabled: !disclaimerChecked,
            onClick: confirmDisclaimer
          }, t("disclaimerAgree"))
        ),
        !disclaimerChecked ? (0, import_react3.createElement)("div", { style: { marginTop: 8, fontSize: 12, color: "var(--dsw-alias-state-error-primary,#dc2626)" } }, t("disclaimerHint")) : null
      )
    ) : null,
    // 页面最底部：反馈入口
    (0, import_react3.createElement)(
      "div",
      { style: { ...styles.block, textAlign: "center" } },
      (0, import_react3.createElement)(
        "a",
        { href: "https://github.com/shaobeichen/dsh-pocket/issues", target: "_blank", rel: "noreferrer", style: { fontSize: 12, color: "var(--dsw-alias-label-secondary,#6b7280)", textDecoration: "none" } },
        t("feedback")
      )
    )
  );
}
function apply(ctx) {
  mobileApply(ctx);
  const rpcCall = (endpoint, payload, signal) => ctx.connection.rpc.call(POCKET_RPC_CHANNEL, endpoint, payload, signal);
  ctx.effect(() => ctx.locale.register(NS2, { zh: zh2, en: en2 }), "dsh-pocket: dictionaries");
  const t = ctx.locale.bind(NS2);
  ctx.slots.inject(
    "settings.section",
    () => ctx.slots.register(
      {
        name: "settings.section",
        id: "pocket",
        order: 1,
        label: () => t("navLabel"),
        inject: () => ({ rpcCall, t, locale: ctx.locale })
      },
      PocketSettingsTab
    )
  );
  installSettingsNavIcon(ctx, () => t("navLabel"));
  installTabStyles(ctx);
}

    return module.exports;
  }
});
