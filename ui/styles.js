export const CSS = `
@font-face {
  font-family:"DQ LXGW WenKai";
  src:url("/api/daily-question/vendor/lxgw-wenkai-regular-v1.530.woff2") format("woff2");
  font-style:normal; font-weight:400; font-display:swap;
}
.kd-page {
  --kd-bg-base:var(--dsw-alias-bg-base, #ffffff);
  --kd-bg-layer-1:var(--dsw-alias-bg-layer-1, #ffffff);
  --kd-bg-layer-2:color-mix(in srgb, var(--kd-ink) 5%, var(--kd-surface));
  --kd-bg-overlay:var(--dsw-alias-bg-overlay, #ffffff);
  --kd-label-primary:var(--dsw-alias-label-primary, #24332f);
  --kd-label-secondary:var(--dsw-alias-label-secondary, #66736e);
  --kd-border-l1:color-mix(in srgb, var(--kd-ink) 9%, var(--kd-surface));
  --kd-border-l2:color-mix(in srgb, var(--kd-ink) 17%, var(--kd-surface));
  --kd-brand-primary:#3d56e5;
  --kd-state-success-primary:#078443;
  --kd-state-error-primary:#db3144;
  --kd-state-warn-primary:#95702b;
  --kd-state-idle-primary:#85918b;
  --kd-ui-font:"DQ LXGW WenKai", "LXGW WenKai", "霞鹜文楷", system-ui, sans-serif;
  --kd-question-font:"Times New Roman", SimSun, "宋体", "Songti SC", "Noto Serif CJK SC", serif;
  --kd-code-font:ui-monospace,monospace;
  --kd-motion-out:cubic-bezier(.2,.75,.25,1);
  --kd-glass:color-mix(in srgb,var(--kd-surface) 88%,transparent);
  --kd-glass-edge:color-mix(in srgb,var(--kd-surface) 64%,transparent);
  --kd-ink:var(--kd-label-primary); --kd-surface:var(--kd-bg-base);
  font-family:var(--kd-ui-font);
  isolation:isolate; height:100%; min-height:0; display:flex; flex-direction:column; position:relative;
  background:color-mix(in srgb, var(--kd-brand-primary) 2%, var(--kd-surface)); color: var(--kd-label-primary);
  font-size:14px; line-height:1.65; -webkit-font-smoothing:antialiased; box-sizing:border-box; }
.kd-page[data-code-platform="windows"] { --kd-code-font:Consolas,ui-monospace,monospace; }
.kd-page[data-code-platform="macos"] { --kd-code-font:"SF Mono",SFMono-Regular,ui-monospace,Menlo,monospace; }
.kd-page *, .kd-page *::before, .kd-page *::after { box-sizing:border-box; }
.kd-page :where(button,input,select,textarea) { font-family:inherit; }
.kd-page :focus-visible { outline:2px solid var(--kd-brand-primary); outline-offset:2px; }
.kd-title, .kd-stats-heading h1, .kd-modal-title, .kd-memory-subject-card > h2, .kd-about-brand h3 {
  font-family:var(--kd-ui-font); font-weight:700; letter-spacing:.035em; }
.kd-cd-primary, .kd-cd-days, .kd-stats-metric strong {
  font-family:var(--kd-ui-font); font-variant-numeric:lining-nums tabular-nums; }
.kd-practice-screen { display:flex; flex:1; min-height:0; flex-direction:column; }
.kd-fullscreen { position:absolute; inset:0; z-index:65; display:flex; flex-direction:column;
  background:color-mix(in srgb, var(--kd-brand-primary) 3%, var(--kd-surface)); }
.kd-settings-screen { z-index:40; }
.kd-stats-header { flex:none; display:flex; align-items:center; justify-content:space-between; gap:12px;
  padding:18px clamp(14px,4vw,42px); background:var(--kd-surface); border-bottom:1px solid var(--kd-border-l1); }
.kd-stats-heading { display:flex; align-items:center; gap:12px; }
.kd-stats-heading h1 { margin:0; font-size:22px; }
.kd-stats-heading .kd-iconbtn { width:34px; height:34px; border:1px solid var(--kd-border-l2); }
.kd-stats-scroll { flex:1; min-height:0; overflow:auto; }
.kd-stats-content, .kd-settings-layout { display:grid; gap:16px; width:100%; max-width:1200px;
  margin:0 auto; padding:24px clamp(14px,4vw,42px) 40px; }
.kd-stats-metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr)); gap:12px; }
.kd-stats-card { min-width:0; padding:18px; border:1px solid var(--kd-border-l1); border-radius:14px; background:var(--kd-surface); }
.kd-stats-card h2 { margin:0; font-size:15px; }
.kd-stats-metric h2 { color:var(--kd-label-secondary); font-size:13px; }
.kd-stats-metric strong { display:block; margin-top:6px; color:var(--kd-brand-primary);
  font-size:clamp(25px,3vw,34px); line-height:1.25; }
.kd-stats-metric p { margin:6px 0 0; text-wrap:balance; }
.kd-stats-section-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px 18px; }
.kd-stats-periods { display:flex; flex-wrap:wrap; align-items:center; gap:4px; }
.kd-stats-periods .kd-tab { font-size:12px; padding:4px 8px; }
.kd-stats-chart-body { position:relative; }
.kd-stats-chart-empty { position:absolute; top:45%; inset-inline:0; margin:0; text-align:center; pointer-events:none; }
.kd-stats-legend { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:12px; margin-top:8px;
  color:var(--kd-label-secondary); font-size:12px; }
.kd-stats-legend span { display:inline-flex; align-items:center; gap:5px; }
.kd-stats-legend span::before { content:''; width:8px; height:8px; border-radius:50%; background:var(--kd-series); }
.kd-stats-legend .is-correct, .kd-stats-bar .is-correct { --kd-series:var(--kd-state-success-primary); }
.kd-stats-legend .is-wrong, .kd-stats-bar .is-wrong { --kd-series:var(--kd-state-error-primary); }
.kd-stats-chart { display:grid; grid-template-columns:repeat(var(--kd-stats-columns),minmax(var(--kd-stats-column-min),1fr));
  gap:4px; list-style:none; margin:16px 0 0; padding:0; overflow-x:auto; }
.kd-stats-chart li { min-width:0; text-align:center; color:var(--kd-label-secondary); font-size:11px; }
.kd-stats-bar-area { --kd-plot-height:134px; height:var(--kd-plot-height); display:flex; flex-direction:column; align-items:center;
  justify-content:flex-end; border-bottom:1px solid var(--kd-border-l1); }
.kd-stats-bar-value { color:var(--kd-label-primary); font-variant-numeric:tabular-nums; }
.kd-stats-bar { width:min(54%,34px); height:calc((var(--kd-plot-height) - 20px) * var(--kd-bar-share));
  display:flex; flex-direction:column-reverse; overflow:hidden; border-radius:5px 5px 0 0; }
.kd-stats-bar > span { background:var(--kd-series); }
.kd-stats-day { display:block; margin-top:6px; white-space:nowrap; }
.kd-stats-table-wrap { overflow:auto; margin-top:12px; }
.kd-stats-table { width:100%; border-collapse:collapse; white-space:nowrap; font-variant-numeric:tabular-nums; }
.kd-stats-table th, .kd-stats-table td { text-align:right; padding:9px 12px; border-bottom:1px solid var(--kd-border-l1); }
.kd-stats-table thead { color:var(--kd-label-secondary); font-size:12px; }
.kd-stats-table th:first-child { text-align:left; padding-inline-start:0; }
.kd-stats-table tbody th { white-space:normal; min-width:100px; }
.kd-stats-table small { margin-inline-start:8px; color:var(--kd-label-secondary); font-weight:400; }
.kd-stats-table tbody tr:last-child > * { border-bottom:0; }
.kd-memory-settings .kd-switch { margin-top:12px; }
.kd-memory-subject-card > h2 { font-size:17px; overflow-wrap:anywhere; }
.kd-memory-panel { border:1px solid var(--kd-border-l1); border-radius:12px; margin-top:16px; padding:clamp(12px,2vw,18px); }
.kd-memory-analysis-panel { background:color-mix(in srgb,var(--kd-brand-primary) 4%,var(--kd-surface)); }
.kd-memory-panel h3 { margin:0; font-size:15px; }
.kd-memory-panel .kd-stats-section-head .kd-actions { margin-top:0; }
.kd-memory-topics-summary { font-size:15px; font-weight:600; cursor:pointer; }
.kd-memory-topics-summary .kd-meta { margin-inline-start:8px; font-weight:400; }
.kd-memory-merge { margin-block:12px; padding:12px; border:1px solid var(--kd-border-l1); border-radius:10px; }
.kd-memory-merge h3 { margin:0; }
.kd-memory-merge-options { list-style:none; margin:8px 0 12px; padding:0; }
.kd-memory-merge-options label { display:flex; align-items:flex-start; gap:8px; padding:8px 0; overflow-wrap:anywhere; }
.kd-memory-merge-options label > span > span { display:block; }
.kd-memory-topic-controls { justify-content:space-between; margin-top:12px; }
.kd-memory-topic-filters { min-width:0; }
.kd-memory-topic-filters > :is(.kd-input, .kd-select) { height:36px; max-width:100%; }
.kd-memory-topic-pages { justify-content:flex-end; margin-top:10px; }
.kd-memory-topic { border-top:1px solid var(--kd-border-l1); }
.kd-memory-topic summary { padding:8px 0; cursor:pointer; overflow-wrap:anywhere; }
.kd-memory-topic-title { display:inline-flex; align-items:baseline; flex-wrap:wrap; gap:4px 10px; }
.kd-memory-topic-status { padding:1px 7px; border-radius:6px; background:var(--kd-bg-layer-2);
  color:var(--kd-label-secondary); font-size:12px; }
.kd-memory-topic form { padding-bottom:12px; }
.kd-textarea.kd-memory-note-input { min-height:92px; border:1px solid var(--kd-border-l2); border-radius:9px;
  background:var(--kd-bg-layer-2); padding:10px 12px; }
.kd-textarea.kd-memory-note-input:focus { border-color:var(--kd-brand-primary);
  outline:2px solid var(--kd-brand-primary); outline-offset:1px; }
.kd-memory-analysis { overflow-wrap:anywhere; }
.kd-memory-filter { margin-bottom:12px; }
.kd-header { container:kd-header / inline-size; padding:20px 28px 12px; background:var(--kd-surface); border-bottom:1px solid var(--kd-border-l1);
  display:flex; flex-direction:column; gap:12px; }
.kd-header-top { display:flex; gap:20px; justify-content:space-between; align-items:center; flex-wrap:wrap; }
.kd-header-left { min-width:0; flex:1 1 320px; display:flex; gap:12px; align-items:center; }
.kd-brand { flex:0 0 40px; }
.kd-title { margin:0; font-size:22px; letter-spacing:.055em; line-height:1.35; }
.kd-sub { margin-top:3px; font-size:12px; color:var(--kd-label-secondary); line-height:1.6; }
.kd-select { height:30px; padding:0 10px; border-radius:8px; font-size:13px; font-family:inherit;
  border:1px solid var(--kd-border-l2); background:var(--kd-bg-layer-1);
  color:var(--kd-label-primary); transition:border-color .15s; }
.kd-select:hover { border-color:var(--kd-brand-primary); }
.kd-select.is-placeholder { color:var(--kd-label-secondary); }
button.kd-select { display:inline-flex; align-items:center; justify-content:space-between; gap:10px;
  min-width:0; max-width:100%; text-align:start; cursor:pointer; }
button.kd-select:disabled { cursor:default; opacity:.6; }
button.kd-select[aria-expanded=true] { border-color:var(--kd-brand-primary); }
.kd-select-value { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
/* Rotate each arm about its own midpoint so the visible arrow stays centered throughout the flip. */
.kd-chevron { display:grid; place-items:center; width:14px; height:14px; flex:none; }
.kd-chevron > span { grid-area:1/1; width:7px; height:1.6px; border-radius:2px; background:currentColor; }
.kd-chevron > span:first-child { translate:-2.6px 0; rotate:35deg; }
.kd-chevron > span:last-child { translate:2.6px 0; rotate:-35deg; }
.kd-dropdown-layer { position:fixed; inset:0; width:100%; height:100%; margin:0; padding:0;
  border:0; background:transparent; pointer-events:none; overflow:visible; }
.kd-dropdown-list { position:absolute; width:max-content; overflow:clip; transform-origin:0 0; pointer-events:auto;
  border:1px solid var(--kd-border-l2); border-radius:11px; background:var(--kd-bg-overlay);
  color:var(--kd-label-primary); font:inherit; font-size:13px; text-align:start; white-space:normal;
  box-shadow:0 10px 32px rgb(18 27 52 / 16%),0 2px 5px rgb(18 27 52 / 6%); }
.kd-dropdown-content { position:relative; display:block; width:max-content; max-width:min(418px,calc(100vw - 18px));
  padding:4px; overflow:auto; overscroll-behavior:contain; }
.kd-dropdown-list [role=option] { display:flex; align-items:center; justify-content:space-between;
  padding:7px 10px; min-height:34px; gap:12px; border-radius:7px; line-height:1.45;
  cursor:pointer; overflow-wrap:anywhere; user-select:none; }
.kd-dropdown-list [role=option]::after { content:""; width:14px; flex:none; }
.kd-dropdown-list [aria-selected=true] { color:var(--kd-brand-primary); font-weight:600; }
.kd-dropdown-list [aria-selected=true]::after { content:"✓"; }
.kd-dropdown-list .is-current { background:color-mix(in srgb,var(--kd-brand-primary) 10%,var(--kd-bg-overlay)); }
.kd-dropdown-list [aria-disabled=true] { color:var(--kd-label-secondary); cursor:default; opacity:.65; }
@media (pointer:coarse) { .kd-dropdown-list [role=option] { min-height:44px; } }
.kd-select-sm { height:26px; font-size:12px; padding:0 6px; }
.kd-header-top:has(.kd-clock, .kd-cd-started) .kd-header-left { flex:1 1 0; }
.kd-clock { position:relative; flex:none; container-type:inline-size; display:grid; justify-items:end; }
.kd-header-top > .kd-clock { width:min(338px,100%); padding-inline-end:20px; }
.kd-header-top > .kd-clock::after { content:""; position:absolute; top:0; bottom:0; right:0; width:1px; background:var(--kd-border-l2); }
.kd-cd-lines > .kd-clock { width:216px; }
.kd-cd-lines .kd-clock-face { font-size:min(16cqi,36px); }
.kd-clock-face:has(.kd-clock-approx) { padding-inline-start:.76em; }
.kd-clock-face { display:flex; align-items:flex-start; color:var(--kd-brand-primary); font-variant-numeric:tabular-nums;
  font-family:var(--kd-ui-font);
  font-size:min(10.6cqi,36px); font-weight:400; line-height:1.16; }
.kd-clock-part { display:grid; justify-items:center; gap:2px; }
.kd-clock-digits { position:relative; display:flex; }
.kd-clock-approx { position:absolute; right:calc(100% + .22em); top:50%; transform:translateY(-50%);
  font:400 .61em/1 var(--kd-ui-font); }
.kd-clock-digit { display:grid; place-items:center; width:.64em; height:1.16em; }
.kd-clock-digit > span { grid-area:1/1; display:grid; place-items:center; width:100%; height:100%; }
.kd-number { display:inline-block; white-space:nowrap; font-variant-numeric:tabular-nums; }
/* Keep variable-width transitions in the same text rasterization grid as the static glyphs. */
@property --kd-digit-y { syntax:"<length>"; inherits:false; initial-value:0px; }
@property --kd-digit-scale { syntax:"<number>"; inherits:false; initial-value:1; }
@property --kd-digit-alpha { syntax:"<number>"; inherits:false; initial-value:1; }
@property --kd-digit-blur { syntax:"<length>"; inherits:false; initial-value:0px; }
@property --kd-digit-x { syntax:"<length-percentage>"; inherits:false; initial-value:0%; }
.kd-digit-label-transition { translate:var(--kd-digit-x) 0; }
.kd-digit-transition, .kd-clock-digit > span:last-child:has(svg) {
  transform:translateY(var(--kd-digit-y)) scale(var(--kd-digit-scale));
  opacity:var(--kd-digit-alpha); filter:blur(var(--kd-digit-blur)); translate:var(--kd-digit-x) 0;
}
.kd-integer { display:inline-block; text-align:right; }
.kd-place { display:inline-block; position:relative; width:1ch; text-align:center; vertical-align:baseline; }
.kd-place > span:last-child { display:inline-block; width:100%; }
.kd-ghosts { position:absolute; inset:0; pointer-events:none; user-select:none; }
.kd-clock-old { position:relative; pointer-events:none; }
.kd-clock-old:empty { opacity:0; }
.kd-ghosts > span, .kd-clock-old > span { position:absolute; inset:0; display:grid; place-items:center; }
.kd-ghosts > span::before, .kd-clock-old > span:not(:has(svg))::before { content:attr(data-glyph); }
.kd-place > span:last-child:empty::after { content:"\\200b"; }
.kd-clock-digit svg { width:.54em; height:1em; display:block; }
.kd-clock-unit { font-size:12px; color:var(--kd-label-secondary); line-height:1.3; }
/* Center the dot pair on the font's cap height, or on the SVG row for seven-segment digits. */
.kd-clock-colon { width:.64em; height:1.16em; opacity:.72; }
.kd-clock-colon::before { content:""; display:inline-block; width:100%; height:.75em; height:1.04cap;
  background:radial-gradient(circle, currentColor .05em, transparent .064em) center top / 100% 50% repeat-y; }
/* Keep a font baseline even in a host using quirks mode. */
.kd-clock-face:not(:has(svg)) .kd-clock-colon::after { content:"\\200b"; }
.kd-clock-face:has(svg) .kd-clock-colon { display:grid; place-items:center; }
.kd-cd-number, .kd-cd-days strong { font-family:var(--kd-ui-font); }
.kd-cd-lines { min-width:0; flex:0 1 auto; display:flex; flex-direction:column; align-items:flex-end;
  gap:2px; text-align:right; }
.kd-cd-primary, .kd-cd-days { font-size:21px; font-weight:400; color:var(--kd-brand-primary); line-height:1.3; }
.kd-cd-days strong { font-size:40px; line-height:1.1; font-weight:700; }
.kd-cd-secondary { font-size:12px; color:var(--kd-label-secondary); }
.kd-cd-target { font-size:11px; font-weight:400; color:var(--kd-label-primary); color:light-dark(#000, var(--kd-label-primary)); }
.kd-page:has(.kd-thread) { overflow-x:clip; }
.kd-shell { flex:1 1 auto; min-height:0; display:flex; }
.kd-nav { width:204px; flex:0 0 204px; background:var(--kd-surface); border-right:1px solid var(--kd-border-l1);
  padding:24px 14px; overflow:auto; display:flex; flex-direction:column; gap:18px; }
.kd-nav.is-empty { padding-block-start:0; row-gap:0; }
.kd-nav-empty { flex:1; display:grid; place-items:center; text-align:center; font-size:13px; color:var(--kd-label-secondary); }
.kd-nav-group { display:flex; flex-direction:column; gap:4px; }
.kd-nav-actions { gap:8px; }
.kd-preview-entry { display:grid; align-items:center; white-space:nowrap; }
.kd-preview-entry > .kd-btn { grid-area:1 / 1; padding-inline-end:48px; }
.kd-preview-entry > .kd-preview-notice { grid-area:1 / 1; justify-self:end; margin-inline-end:14px; }
.kd-mobilebar .kd-preview-entry > .kd-btn { padding-inline-end:42px; }
.kd-mobilebar .kd-preview-notice { margin-inline-end:8px; }
.kd-preview-badge { border:0; border-radius:4px; padding:0 4px; font-size:10px; line-height:1.6;
  font-weight:500; color:var(--kd-label-secondary); background:var(--kd-bg-layer-2); cursor:help; }
.kd-preview-badge:is(:hover,:focus-visible) { color:var(--kd-brand-primary); }
.kd-preview-notice { display:flex; flex:none; align-items:center; }
.kd-preview-tooltip { position:fixed; inset:auto; margin:0; width:max-content; max-width:min(260px,calc(100vw - 16px));
  padding:8px 12px; border:1px solid var(--kd-border-l2); border-radius:8px; background:var(--kd-surface);
  color:var(--kd-label-primary); box-shadow:0 4px 16px #0002; font:inherit; font-size:12px; line-height:1.55; white-space:normal; }
.kd-nav-group-label { display:flex; justify-content:space-between; gap:6px;
  font-size:10.5px; letter-spacing:.1em; color:var(--kd-label-secondary);
  padding:0 8px 4px; }
.kd-nav-item { position:relative; display:flex; align-items:center; justify-content:space-between; gap:7px; flex-direction:column; align-items:flex-start;
  width:100%; padding:12px; border-radius:9px; border:1px solid transparent; background:transparent;
  cursor:pointer; color:var(--kd-label-primary); font:inherit; font-size:13px; text-align:left;
  transition:background-color .15s, border-color .15s, color .15s; }
.kd-nav-item:hover { background:var(--kd-bg-layer-2); }
.kd-nav-item > span:first-child { min-width:0; overflow-wrap:anywhere; line-height:1.6; }
.kd-nav-item.is-active { background:color-mix(in srgb, var(--kd-brand-primary) 9%, var(--kd-surface)); border-color:transparent;
  color:var(--kd-brand-primary); font-weight:600; }
.kd-nav-item .kd-nav-count { flex:0 0 auto; white-space:nowrap; font-size:11px;
  color:var(--kd-label-secondary); }
.kd-nav-status { flex:0 0 auto; display:inline-flex; align-items:center; gap:4px; white-space:nowrap;
  font-size:10.5px; color:var(--kd-label-secondary); }
.kd-dot { width:6px; height:6px; border-radius:50%; background:var(--kd-state-success-primary); }
.kd-dot-idle { background:var(--kd-state-idle-primary); }
.kd-nav-spacer { flex:1 1 auto; }
.kd-main { position:relative; --kd-toolbar-control-height:36px; flex:1 1 auto; min-width:0; overflow:hidden; display:flex; flex-direction:column; }
.kd-main-toolbar { flex:none; padding:12px 28px 10px; display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px; }
.kd-daily-schedule { margin-inline-start:auto; align-self:stretch; display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.kd-daily-schedule > .kd-btn { min-height:var(--kd-toolbar-control-height); border-radius:12px; }
.kd-main-scroll { flex:1; min-height:0; overflow:auto; padding:0 28px 48px; scrollbar-gutter:stable; }
.kd-main-inner { width:100%; margin:0; }
.kd-main-scroll.is-no-subjects { display:flex; flex-direction:column; padding-block:16px; scrollbar-gutter:stable both-edges; }
.kd-main-scroll.is-no-subjects > .kd-main-inner { margin-block:auto; }
.kd-thread { --kd-pane-width:clamp(280px,calc((100% - 204px) * var(--kd-thread-ratio, .33)),55%);
  position:relative; width:var(--kd-pane-width); flex:0 0 auto; border-left:1px solid var(--kd-border-l1);
  display:flex; flex-direction:column; min-height:0; background:var(--kd-bg-layer-1); }
.kd-thread-resize { position:absolute; left:-5px; top:0; bottom:0; width:10px; cursor:col-resize; touch-action:none; z-index:2; }
.kd-thread-resize:hover, .kd-thread-resize:focus-visible { background:color-mix(in srgb,var(--kd-brand-primary) 20%,transparent); }
.kd-thread-head { padding:20px; border-bottom:1px solid var(--kd-border-l1);
  display:flex; align-items:center; justify-content:space-between; gap:8px; }
.kd-thread-title { font-size:13px; font-weight:600; }
.kd-thread-hint { padding:12px 20px 0; font-size:11px; line-height:1.6;
  color:var(--kd-label-secondary); }
.kd-thread-scroll { flex:1 1 auto; min-height:0; overflow:auto; padding:18px 20px; display:flex;
  flex-direction:column; gap:12px; }
.kd-thread-suggestions { display:grid; gap:6px; justify-items:start; min-width:0; }
.kd-thread-suggestions .kd-thread-suggestion { min-height:32px; max-width:100%; padding:5px 9px;
  font-size:12px; font-weight:400; line-height:1.5; text-align:left; white-space:normal; overflow-wrap:anywhere; }
.kd-thread-suggestion > .kd-md { min-width:0; line-height:inherit; }
.kd-msg { max-width:100%; border-radius:12px; padding:10px 12px; font-size:13px; line-height:1.72; }
.kd-msg-user { align-self:flex-end; background:color-mix(in srgb, var(--kd-brand-primary) 9%, transparent);
  border:1px solid color-mix(in srgb, var(--kd-brand-primary) 26%, transparent); }
.kd-msg-assistant { align-self:stretch; padding:0; border:0; background:transparent; }
.kd-msg-meta { font-size:10px; color:var(--kd-label-secondary); margin-top:6px; }
.kd-msg-failed { border-color:var(--kd-state-error-primary); }
.kd-thread-foot { border-top:1px solid var(--kd-border-l1); padding:12px 16px; }
.kd-composer { border:1px solid var(--kd-border-l2); border-radius:12px;
  background:var(--kd-bg-base); padding:6px; transition:border-color .15s, box-shadow .15s; }
.kd-composer:focus-within { border-color:var(--kd-brand-primary);
  box-shadow:0 0 0 3px color-mix(in srgb, var(--kd-brand-primary) 14%, transparent); }
.kd-composer .kd-thread-send { flex:none; width:32px; min-height:32px; height:32px; padding:0; border-radius:50%; }
.kd-textarea { width:100%; min-height:58px; max-height:180px; resize:vertical; padding:6px 8px;
  border:0; background:transparent; color:var(--kd-label-primary); font:inherit; font-size:13px; }
.kd-textarea:focus { outline:none; }
.kd-tabs { display:flex; width:fit-content; max-width:100%; min-width:0; height:var(--kd-toolbar-control-height);
  overflow:hidden; border:1px solid var(--kd-border-l1); border-radius:12px; background:var(--kd-surface);
  box-shadow:0 2px 7px rgb(18 27 52 / 4%); }
.kd-tab-strip { display:flex; gap:4px; min-width:0; padding:3px 4px; overflow-x:auto; scrollbar-width:none; }
.kd-tab-return { --kd-tab-return-size:calc(var(--kd-toolbar-control-height) - 2px); flex:none; width:0; overflow:hidden;
  transition:width .22s var(--kd-motion-out); }
.kd-tab-return.is-open { width:var(--kd-tab-return-size); }
.kd-tab-return-button { display:grid; place-items:center; width:var(--kd-tab-return-size); height:100%;
  padding:0; border:0; border-inline-start:1px solid var(--kd-border-l1);
  color:var(--kd-label-primary); background:transparent; cursor:pointer;
  transform:translateX(-100%); transition:transform .22s var(--kd-motion-out), background-color .15s; }
.kd-tab-return.is-open .kd-tab-return-button { transform:none; }
.kd-tab-return-button:hover:not(:disabled) { background:var(--kd-bg-layer-2); }
.kd-tab-return-button:focus-visible { outline-offset:-3px; }
.kd-tab { position:relative; display:inline-flex; align-items:center; gap:6px; padding:3px 14px; white-space:nowrap;
  border:0; background:transparent; color:var(--kd-label-secondary); font:inherit; font-size:13px;
  cursor:pointer; border-radius:8px; transition:color .15s, background-color .15s; }
.kd-tab:hover { color:var(--kd-label-primary); background:var(--kd-bg-layer-2); }
.kd-tab:disabled { opacity:.5; cursor:default; background:none; transform:none; }
.kd-tab.is-active { color:var(--kd-brand-primary); font-weight:600; background:color-mix(in srgb, var(--kd-brand-primary) 10%, var(--kd-surface)); }

.kd-tab-count { min-width:17px; padding:0 5px; border-radius:999px; font-size:10.5px; line-height:17px;
  text-align:center; background:var(--kd-bg-layer-2); color:var(--kd-label-secondary); }
.kd-tab.is-active .kd-tab-count { color:var(--kd-brand-primary); }
.kd-card { border:1px solid var(--kd-border-l1); border-radius:14px;
  background:var(--kd-bg-layer-1); padding:28px; box-shadow:0 4px 24px rgb(20 45 35 / 3%); }
.kd-card + .kd-card { margin-top:14px; }
.kd-question-tools { display:flex; align-items:flex-start; gap:12px; }
.kd-question-tools .kd-chips { min-width:0; align-self:center; }
.kd-iconbtn.kd-question-focus-toggle { flex:none; margin-inline-start:auto; width:36px; height:36px;
  border:1px solid var(--kd-border-l2); border-radius:9px; background:var(--kd-bg-base); }
.kd-page.is-question-focus { position:fixed; inset:0; z-index:2147483647; width:100%; height:100%;
  background:var(--kd-bg-layer-1); }
.is-question-focus :is(.kd-header,.kd-nav,.kd-mobilebar,.kd-main-toolbar,.kd-thread) { display:none; }
.is-question-focus .kd-main-scroll { padding:0 clamp(16px,5vw,72px) 40px; }
.is-question-focus .kd-main-inner { max-width:1200px; margin:0 auto; }
.is-question-focus .kd-question-card { border:0; padding:0; background:transparent; box-shadow:none; }
.is-question-focus .kd-question-tools { position:sticky; top:0; z-index:6; padding-block:12px 6px;
  background:var(--kd-bg-layer-1); }
.is-question-focus :is(.kd-stem,.kd-option,.kd-answer-copy) { font-size:clamp(20px,2.2vw,26px); }
.is-question-focus .kd-stem { margin-top:8px; }
.is-question-focus .kd-option-key { width:32px; height:32px; font-size:15px; }
.is-question-focus .kd-answer-panel-head { font-size:16px; }
.is-question-focus .kd-answer-label { font-size:14px; }
.is-question-focus :is(.kd-code,.kd-table) { font-size:.85em; }
.kd-meta { display:flex; gap:8px; flex-wrap:wrap; align-items:center; font-size:12px;
  color:var(--kd-label-secondary); }
.kd-meta-dot::before { content:'·'; margin-right:8px; }
.kd-chips { display:flex; gap:6px; flex-wrap:wrap; align-items:center; }
.kd-tag { display:inline-flex; align-items:center; gap:5px; padding:2px 8px; border-radius:6px;
  font-size:11.5px; line-height:1.7; white-space:nowrap;
  color:var(--kd-label-secondary); background:var(--kd-bg-layer-2); }
.kd-tag-brand { color:var(--kd-brand-primary);
  background:color-mix(in srgb, var(--kd-brand-primary) 10%, transparent); }
.kd-badge { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px;
  font-size:11px; line-height:1.6; border:1px solid var(--kd-border-l2);
  color:var(--kd-label-secondary); background:var(--kd-bg-layer-1); white-space:nowrap; }
.kd-badge-ok { color:var(--kd-state-success-primary);
  border-color:color-mix(in srgb, var(--kd-state-success-primary) 34%, transparent);
  background:color-mix(in srgb, var(--kd-state-success-primary) 10%, transparent); }
.kd-badge-bad { color:var(--kd-state-error-primary);
  border-color:color-mix(in srgb, var(--kd-state-error-primary) 34%, transparent);
  background:color-mix(in srgb, var(--kd-state-error-primary) 10%, transparent); }
.kd-badge-warn { color:var(--kd-state-warn-primary);
  border-color:color-mix(in srgb, var(--kd-state-warn-primary) 34%, transparent);
  background:color-mix(in srgb, var(--kd-state-warn-primary) 12%, transparent); }
.kd-badge-brand { color:var(--kd-brand-primary);
  border-color:color-mix(in srgb, var(--kd-brand-primary) 34%, transparent);
  background:color-mix(in srgb, var(--kd-brand-primary) 10%, transparent); }
.kd-stem { margin:24px 0; font-size:16px; line-height:1.85; }
.kd-stem, .kd-option-text, .kd-list-summary, .kd-bank-preview-stem, .kd-answer-copy {
  font-family:var(--kd-question-font);
}
.kd-options { display:flex; flex-direction:column; gap:8px; margin:0 0 4px; }
.kd-option { display:flex; gap:12px; align-items:flex-start; padding:14px 16px; border-radius:12px;
  border:1px solid var(--kd-border-l1); background:var(--kd-bg-base); cursor:pointer;
  text-align:left; color:var(--kd-label-primary); font:inherit; font-size:16px;
  transition:background-color .15s, border-color .15s; }
.kd-option:hover:not(:disabled) { border-color:var(--kd-border-l2);
  background:var(--kd-bg-layer-2); }
.kd-option:disabled { cursor:default; }
.kd-option.is-selected { border-color:var(--kd-brand-primary);
  background:color-mix(in srgb, var(--kd-brand-primary) 7%, transparent); }
.kd-option.is-correct { border-color:color-mix(in srgb, var(--kd-state-success-primary) 45%, var(--kd-surface));
  background:color-mix(in srgb, var(--kd-state-success-primary) 8%, transparent); }
.kd-option.is-wrong { border-color:var(--kd-state-error-primary);
  background:color-mix(in srgb, var(--kd-state-error-primary) 8%, transparent); }
.kd-option-key { flex:0 0 auto; align-self:center; width:24px; height:24px; border-radius:8px; display:inline-flex;
  align-items:center; justify-content:center; font-size:12px; font-weight:600;
  border:1px solid var(--kd-border-l2); background:var(--kd-bg-base); }
.kd-option.is-selected .kd-option-key { color:var(--kd-brand-primary); border-color:var(--kd-brand-primary); }
.kd-option.is-correct .kd-option-key { color:var(--kd-state-success-primary); border-color:var(--kd-state-success-primary); }
.kd-option.is-wrong .kd-option-key { color:var(--kd-state-error-primary); border-color:var(--kd-state-error-primary); }
.kd-option-text { min-width:0; flex:1 1 auto; }
.kd-actions { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-top:16px; }
.kd-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:36px;
  padding:0 14px; border-radius:8px; font-family:inherit; font-size:13px; font-weight:500; cursor:pointer;
  border:1px solid var(--kd-border-l2); background:var(--kd-bg-layer-1);
  color:var(--kd-label-primary);
  transition:background-color .15s, border-color .15s, color .15s; }
.kd-btn:hover:not(:disabled) { background:var(--kd-bg-layer-2); }
.kd-btn:disabled { opacity:.5; cursor:not-allowed; }
.kd-btn-primary { background:var(--kd-brand-primary); border-color:var(--kd-brand-primary); color:#fff; }
.kd-btn-primary:hover:not(:disabled) { background:var(--kd-brand-primary); filter:brightness(1.07); }
.kd-btn-ghost { border-color:transparent; background:transparent; color:var(--kd-label-secondary); }
.kd-btn-ghost:hover:not(:disabled) { background:var(--kd-bg-layer-2); color:var(--kd-label-primary); }
:is(.kd-nav-actions, .kd-mobilebar) .kd-btn { border-color:var(--kd-border-l2); }
:is(.kd-nav-actions, .kd-mobilebar) .kd-btn:is(:hover, :focus-visible) {
  border-color:var(--kd-brand-primary); }
/* Preserve the source's measurable box, including the separate preview badge. */
.kd-page [data-kd-origin], .kd-preview-entry > [data-kd-origin] + .kd-preview-notice { clip-path:inset(50%); }
.kd-origin-frame { position:absolute; z-index:66; pointer-events:none; overflow:hidden; contain:strict;
  border:1px solid var(--kd-brand-primary); box-shadow:0 0 0 1px color-mix(in srgb,var(--kd-brand-primary) 25%,transparent); }
.kd-origin-frame.is-action { --kd-origin-color:var(--kd-brand-primary); border-color:var(--kd-origin-color);
  box-shadow:0 0 0 1px var(--kd-origin-color), 0 8px 24px color-mix(in srgb,var(--kd-origin-color) 16%,transparent); }
.kd-page [data-kd-handoff] { overflow:clip; outline:none; }
.kd-origin-label { position:absolute; inset:0; display:grid; place-items:center; background:var(--kd-surface); }
.kd-origin-label > span { display:flex; align-items:center; gap:6px; white-space:nowrap; }
.kd-origin-label .kd-preview-badge { margin-inline-start:auto; }
.kd-nav-actions .kd-btn { justify-content:flex-start; text-align:left; }
.kd-btn-danger { color:var(--kd-state-error-primary); background:transparent;
  border-color:color-mix(in srgb, var(--kd-state-error-primary) 40%, transparent); }
.kd-btn-danger:hover:not(:disabled) { background:color-mix(in srgb, var(--kd-state-error-primary) 10%, transparent); }
.kd-btn-sm { min-height:26px; padding:0 9px; font-size:12px; }
.kd-iconbtn { display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px;
  border-radius:6px; border:0; background:transparent; color:var(--kd-label-secondary); cursor:pointer;
  transition:background-color .15s, color .15s; }
.kd-iconbtn:hover { background:var(--kd-bg-layer-2); color:var(--kd-label-primary); }
.kd-answer { margin-top:6px; }
.kd-answer-panel { margin-top:18px; border:1px solid var(--kd-border-l1); border-radius:14px;
  background:var(--kd-bg-layer-1); overflow:hidden; }
.kd-answer-panel-head { display:flex; align-items:center; justify-content:space-between; gap:10px;
  flex-wrap:wrap; padding:11px 18px; border-bottom:1px solid var(--kd-border-l1);
  background:color-mix(in srgb, var(--kd-brand-primary) 5%, var(--kd-surface)); font-size:13px; font-weight:600; }
.kd-answer-panel-head .kd-tag { background:var(--kd-bg-layer-1); font-weight:400; }
.kd-answer-panel-body { padding:18px; }
.kd-answer-copy { font-size:16px; }
.kd-answer-block + .kd-answer-block { margin-top:18px; padding-top:16px;
  border-top:1px solid var(--kd-border-l1); }
.kd-answer-label { font-size:10.5px; letter-spacing:.1em; color:var(--kd-label-secondary);
  margin-bottom:6px; }
.kd-verify { margin-top:14px; padding:11px 13px; border-radius:10px; font-size:12px; line-height:1.7;
  border:1px solid var(--kd-border-l1); background:var(--kd-bg-layer-2);
  color:var(--kd-label-secondary); }
.kd-verify ul { margin:6px 0 0; padding-left:18px; }
.kd-verify-copy { display:contents; }
.kd-verify-copy > .kd-p:only-child { display:inline; }
.kd-list-row { display:flex; gap:14px; align-items:flex-start; width:100%; text-align:left;
  padding:14px 16px; border-radius:12px; border:1px solid var(--kd-border-l1);
  background:var(--kd-bg-layer-1); color:var(--kd-label-primary);
  font:inherit; transition:background-color .15s, border-color .15s; }
.kd-list-row > .kd-btn { flex:none; white-space:nowrap; }
.kd-list-row { cursor:pointer; }
.kd-list-open { flex:none; display:flex; align-items:center; gap:6px; font-size:12px; color:var(--kd-label-secondary);
  white-space:nowrap; background:none; border:0; border-radius:4px; min-height:24px; padding:0 4px; cursor:pointer; }
.kd-list-row + .kd-list-row { margin-top:8px; }
.kd-list-row:hover { border-color:var(--kd-border-l2); background:var(--kd-bg-layer-2); }
.kd-list-body { min-width:0; flex:1 1 auto; }
.kd-list-heading { display:flex; gap:14px; align-items:flex-start; }
.kd-list-summary { --kd-preview-line-height:28px; display:block; font-size:14px; line-height:var(--kd-preview-line-height); min-width:0;
  flex:1 1 auto; max-height:calc(2 * var(--kd-preview-line-height)); overflow:hidden; }
.kd-list-summary .kd-md { line-height:inherit; }
.kd-list-summary-pending { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; }
.kd-list-summary .kd-md > * { display:inline; }
.kd-list-summary .kd-p, .kd-list-summary .kd-h, .kd-list-summary .kd-mathblock { margin:0; }
.kd-list-summary .kd-p::after { content:' '; }
.kd-list-summary .kd-mathblock { display:inline; padding:0; text-align:left; vertical-align:baseline; }
.kd-list-summary .kd-mathblock > mjx-container[display=true] { display:inline; min-width:0; width:auto; }
.kd-list-summary .kd-code-wrap { margin:0; border:0; }
.kd-list-summary .kd-code-lang { display:none; }
.kd-list-summary .kd-code { display:inline; padding:0; line-height:inherit; white-space:pre-wrap; }
.kd-list-summary.is-truncated { mask-image:linear-gradient(#000,#000),linear-gradient(to right,#000 var(--kd-preview-fade-start),transparent var(--kd-preview-fade-end));
  mask-size:100% var(--kd-preview-fade-top),100% calc(100% - var(--kd-preview-fade-top)); mask-position:top,bottom; mask-repeat:no-repeat; }
.kd-list-meta { margin-top:7px; display:flex; gap:6px; flex-wrap:wrap; font-size:11px;
  color:var(--kd-label-secondary); align-items:flex-end; }
.kd-list-tags, .kd-list-timing { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.kd-list-timing { margin-inline-start:auto; justify-content:flex-end; text-align:right; }
.kd-empty { padding:56px 24px; text-align:center; color:var(--kd-label-secondary); }
.kd-empty-icon { width:44px; height:44px; margin:0 auto 14px; border-radius:50%; display:flex;
  align-items:center; justify-content:center; border:1px solid var(--kd-border-l1);
  background:var(--kd-bg-layer-1); color:var(--kd-label-secondary); }
.kd-empty-title { font-size:15px; font-weight:600; color:var(--kd-label-primary); margin-bottom:6px; }
.kd-empty-body { font-size:13px; max-width:460px; margin:0 auto; line-height:1.8; }
.kd-empty .kd-actions { justify-content:center; }
.kd-overlay { position:absolute; inset:0; background:transparent; transition:none; display:flex; align-items:center;
  justify-content:center; padding:24px; z-index:40; }
.kd-overlay.is-open { background:rgb(18 27 52 / 24%); }
.kd-modal { position:relative; width:min(580px,100%); max-height:100%; display:flex; flex-direction:column;
  background:var(--kd-bg-overlay); color:var(--kd-label-primary);
  border:1px solid var(--kd-border-l2); border-radius:16px; overflow:hidden;
  box-shadow:0 16px 48px rgba(0,0,0,.24); }
.kd-modal-wide { width:min(880px,100%); }
.kd-modal-head { padding:16px 20px; border-bottom:1px solid var(--kd-border-l1);
  display:flex; align-items:center; justify-content:space-between; gap:10px; }
.kd-modal-title { font-size:19px; }
.kd-modal-body { padding:18px 20px; overflow:auto; min-height:0; }
.kd-modal-foot { padding:14px 20px; border-top:1px solid var(--kd-border-l1);
  display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap; }
.kd-field { display:flex; flex-direction:column; gap:6px; margin-bottom:14px; }
.kd-field-label { font-size:12px; font-weight:500; color:var(--kd-label-secondary); }
.kd-input { height:34px; padding:0 11px; border-radius:8px; border:1px solid var(--kd-border-l2);
  background:var(--kd-bg-base); color:var(--kd-label-primary); font:inherit; font-size:13px;
  transition:border-color .15s, box-shadow .15s; }
.kd-input:focus { outline:none; border-color:var(--kd-brand-primary);
  box-shadow:0 0 0 3px color-mix(in srgb, var(--kd-brand-primary) 14%, transparent); }
.kd-input::placeholder { color:var(--kd-label-secondary); }
.kd-row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.kd-question-filters { margin-bottom:12px; }
.kd-question-filters > :is(.kd-input, .kd-btn, .kd-select) { height:var(--kd-toolbar-control-height); max-width:100%; }
.kd-row-between { display:flex; gap:10px; align-items:center; justify-content:space-between; flex-wrap:wrap; }
.kd-divider { height:1px; background:var(--kd-border-l1); margin:16px 0; }
.kd-preview-item { border:1px solid var(--kd-border-l1); border-radius:12px; padding:12px 14px;
  background:var(--kd-bg-base); }
.kd-preview-item + .kd-preview-item { margin-top:8px; }
.kd-pdf-preview { display:grid; gap:10px; }
.kd-pdf-preview summary, .kd-manage-section details summary, .kd-bank-preview-stem summary {
  padding-block:7px; cursor:pointer; font-weight:550; overflow-wrap:anywhere; }
.kd-import-text { margin:0; max-height:320px; overflow:auto; padding:12px; border:1px solid var(--kd-border-l2);
  border-radius:8px; background:var(--kd-bg-layer-1); white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; }
.kd-warn-text { color:var(--kd-state-warn-primary); font-size:12px; line-height:1.7; }
.kd-error-text { color:var(--kd-state-error-primary); font-size:12px; line-height:1.7; }
.kd-notification-stack { position:absolute; inset-inline:0; bottom:0; z-index:70; pointer-events:none;
  display:flex; flex-direction:column; justify-content:flex-end; max-height:100%; overflow:hidden; }
.kd-notification-slot { flex:none; display:grid; grid-template-rows:1fr; overflow:hidden; }
.kd-notification-slot.is-leaving { grid-template-rows:0fr; }
.kd-notification-clip { min-height:0; }
.kd-notification { --kd-notification-color:var(--kd-state-success-primary); display:flex; align-items:center;
  justify-content:space-between; gap:12px; padding:6px 16px; min-height:42px; pointer-events:auto;
  color:var(--kd-notification-color); background:color-mix(in srgb, var(--kd-notification-color) 10%, var(--kd-bg-overlay));
  border-top:1px solid color-mix(in srgb, var(--kd-notification-color) 32%, var(--kd-bg-overlay));
  font-size:13px; }
.kd-notification-bad { --kd-notification-color:var(--kd-state-error-primary); }
.kd-notification-warn { --kd-notification-color:var(--kd-state-warn-primary); }
.kd-notification > span { min-width:0; overflow-wrap:anywhere; }
.kd-notification > .kd-iconbtn { flex:none; color:inherit; margin-bottom:2px; }
.kd-notification > .kd-btn { flex:none; color:inherit; }
.kd-notification.is-leaving { pointer-events:none; }
.kd-loading { padding:48px 0; text-align:center; color:var(--kd-label-secondary); font-size:13px; }
.kd-generation { max-width:360px; margin:0 auto; padding-inline:16px; }
.kd-generation-title { font-size:16px; font-weight:600; color:var(--kd-label-primary); }
.kd-generation-meter { margin:16px 0; pointer-events:none; user-select:none; }
.kd-generation-stage { display:flex; gap:12px; margin-bottom:6px; text-align:left; }
.kd-generation-stage strong { margin-inline-start:auto; color:var(--kd-label-primary); font-variant-numeric:tabular-nums; }
.kd-generation-meter progress { display:block; width:100%; height:10px; accent-color:var(--kd-brand-primary); }
.kd-generation-details { display:flex; flex-wrap:wrap; gap:4px 12px; margin-top:8px; text-align:left; }
.kd-generation-elapsed { margin-inline-start:auto; font-variant-numeric:tabular-nums; }
.kd-spinner { display:inline-block; width:14px; height:14px; border-radius:50%; vertical-align:-2px;
  border:2px solid var(--kd-border-l2); border-top-color:var(--kd-brand-primary);
  animation:kd-spin .8s linear infinite; margin-right:8px; }
@keyframes kd-spin { to { transform:rotate(360deg); } }
.kd-mobilebar { display:none; gap:8px; padding:10px 14px; border-bottom:1px solid var(--kd-border-l1);
  overflow:auto; }
.kd-mobilebar > * { flex:0 0 auto; white-space:nowrap; }
.kd-mobilebar .kd-select { max-width:180px; }
.kd-md { line-height:1.78; overflow-wrap:anywhere; }
.kd-md > *:first-child { margin-top:0; }
.kd-md > *:last-child { margin-bottom:0; }
.kd-p { margin:8px 0; white-space:pre-line; }
.kd-h { margin:14px 0 8px; line-height:1.4; font-weight:650; }
.kd-h1 { font-size:17px; } .kd-h2 { font-size:16px; } .kd-h3 { font-size:15px; }
.kd-h4, .kd-h5, .kd-h6 { font-size:14px; }
.kd-list { margin:8px 0; padding-left:22px; }
.kd-list li { margin:3px 0; }
.kd-quote { margin:10px 0; padding:6px 12px; border-left:3px solid var(--kd-border-l2);
  color:var(--kd-label-secondary); }
.kd-hr { border:0; border-top:1px solid var(--kd-border-l1); margin:14px 0; }
.kd-link { color:var(--kd-brand-primary); text-decoration:underline; text-underline-offset:2px; }
.kd-inline-code, .kd-code-lang, .kd-code { font-family:var(--kd-code-font); }
.kd-inline-code { font-size:.9em;
  padding:1px 5px; border-radius:5px; background:var(--kd-bg-layer-2);
  border:1px solid var(--kd-border-l1); }
.kd-code-wrap { margin:10px 0; border-radius:10px; overflow:hidden; border:1px solid var(--kd-border-l1);
  background:var(--kd-bg-layer-2); }
.kd-code-lang { padding:3px 10px; font-size:11px; color:var(--kd-label-secondary);
  border-bottom:1px solid var(--kd-border-l1); }
.kd-code { margin:0; padding:10px 12px; overflow:auto;
  font-size:12.5px; line-height:1.6; white-space:pre; tab-size:2; }
:where(.kd-stem, .kd-option-text, .kd-answer-copy) .kd-code { font-size:13.5px; }
.kd-code code { font:inherit; }
.kd-code .token:is(.comment,.prolog,.doctype) { color:var(--kd-label-secondary); }
.kd-code .token:is(.keyword,.atrule,.important) { color:light-dark(#7a259e,#d8a4f1); }
.kd-code .token:is(.function,.class-name,.builtin) { color:light-dark(#184ea5,#8fbcff); }
.kd-code .token:is(.string,.char,.attr-value,.inserted) { color:light-dark(#08714f,#80d7ab); }
.kd-code .token:is(.number,.boolean,.constant,.symbol,.property) { color:light-dark(#006678,#72cede); }
.kd-code .token:is(.operator,.tag,.deleted) { color:light-dark(#a03131,#ff9c9c); }
.kd-code .token:is(.attr-name,.selector,.regex) { color:light-dark(#805000,#eec582); }
.kd-table-wrap { overflow:auto; margin:10px 0; }
.kd-table { border-collapse:collapse; font-size:13px; min-width:0; }
.kd-table th, .kd-table td { border:1px solid var(--kd-border-l1); padding:5px 10px; text-align:left; }
.kd-table th { background:var(--kd-bg-layer-2); font-weight:600; }
.kd-image { max-width:100%; height:auto; border-radius:8px; display:block; margin:8px 0; }
.kd-image-fallback { display:inline-block; font-family:ui-monospace,monospace; font-size:12px;
  color:var(--kd-state-warn-primary); border:1px dashed var(--kd-state-warn-primary);
  border-radius:6px; padding:2px 6px; }
.kd-math { display:inline; font-size:1em; }
.kd-mathblock { max-width:100%; min-width:0; margin:1em 0; overflow-x:auto; text-align:center; }
.kd-mathblock > mjx-container[display=true] { min-width:100%; width:max-content; margin:0; }
.kd-math svg, .kd-mathblock svg { max-width:none; }
.kd-math-pending { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:.9em;
  opacity:.55; white-space:pre-wrap; }
.kd-math-error { color:var(--kd-state-error-primary);
  font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:.9em; }
.kd-checkline { display:flex; gap:8px; align-items:flex-start; padding:5px 0; font-size:13px; }
.kd-chip { display:inline-flex; align-items:center; gap:2px; padding:0 2px 0 8px; border-radius:999px;
  border:1px solid var(--kd-border-l2); background:var(--kd-bg-layer-1); font-size:12px; }
.kd-chip .kd-checkline { padding:0; }
.kd-chip .kd-iconbtn { width:20px; height:20px; }
.kd-option.is-correct { border-color:#22c55e; }
.kd-option.is-wrong { border-color:#f35464; }
.kd-page input[type=checkbox] { accent-color:var(--kd-brand-primary); width:16px; height:16px; flex:none; }
.kd-btn, .kd-iconbtn, .kd-tab, .kd-nav-item, .kd-option, .kd-list-row, .kd-settings-option {
  transition:background-color .16s, border-color .16s, color .16s, box-shadow .18s,
    transform .18s var(--kd-motion-out); }
.kd-btn:active:not(:disabled), .kd-iconbtn:active:not(:disabled), .kd-tab:active:not(:disabled) { transform:scale(.97); }
.kd-option:active:not(:disabled), .kd-nav-item:active {
  transform:translateY(1px); transition-duration:.08s; }
@media (hover:hover) and (pointer:fine) {
  .kd-list-row:hover, .kd-option:hover:not(:disabled) { box-shadow:0 3px 12px rgb(20 33 70 / 6%); }
}
.kd-view { animation:kd-content-in calc(180ms / var(--kd-speed,1)) var(--kd-motion-out) both; }
.kd-panel-layer { position:absolute; inset:0; z-index:1; pointer-events:none; overflow:clip; }
/* The live card and its unscaled stroke both travel above the fixed nav. */
.kd-panel-layer.is-settings { z-index:auto; }
.kd-settings-layout:has(+ .kd-panel-layer.is-settings) .kd-settings-card { z-index:4; overflow:clip; }
.kd-panel-layer.is-settings .kd-panel-frame { z-index:5; }
.kd-panel-frame { position:absolute; border:1px solid; overflow:clip; }
.kd-panel-copy { position:absolute; border:1px solid transparent; }
.kd-presence { display:contents; }
.kd-modal, .kd-fullscreen, .kd-thread, .kd-bulkbar, .kd-preview-tooltip { transform-origin:0 0; }
.kd-modal, .kd-fullscreen, .kd-modal-body, .kd-stats-content, .kd-settings-nav { overscroll-behavior:contain; }
.kd-page [data-returning], .kd-page [data-returning] * { pointer-events:none !important; }
.kd-page:has(.kd-fullscreen) .kd-practice-screen, .kd-page [inert] { overscroll-behavior:none; }
.kd-modal { border-radius:20px;
  box-shadow:inset 0 1px var(--kd-glass-edge), 0 22px 65px rgb(12 25 60 / 20%), 0 4px 14px rgb(12 25 60 / 7%); }
.kd-modal-head { padding:22px 24px; }
.kd-modal-body { padding:20px 24px; background:color-mix(in srgb, var(--kd-brand-primary) 2%, var(--kd-surface)); }
.kd-modal-foot { padding:16px 24px; }
.kd-settings-layout { flex:1; min-width:0; min-height:0; grid-template-columns:164px minmax(0,1fr); }
.kd-settings-nav { position:relative; z-index:2; display:flex; flex-direction:column; gap:4px; min-height:0; overflow:auto;
  padding:14px 10px; border:1px solid var(--kd-border-l1); border-radius:14px; background:var(--kd-surface); }
.kd-settings-option { flex:none; display:flex; align-items:center; justify-content:flex-start; gap:9px; width:100%; min-height:38px;
  border:1px solid var(--kd-border-l2); border-radius:8px; padding:6px 9px; background:transparent; color:var(--kd-label-secondary);
  font:inherit; text-align:left; white-space:nowrap; cursor:pointer; }
.kd-settings-option svg { flex:none; }
.kd-settings-option:hover:not(:disabled):not([aria-current]) {
  border-color:var(--kd-brand-primary); background:var(--kd-bg-layer-2); color:var(--kd-label-primary); }
.kd-settings-option[aria-current="page"] {
  border-color:var(--kd-brand-primary);
  background:color-mix(in srgb, var(--kd-brand-primary) 10%, var(--kd-surface));
  color:var(--kd-brand-primary); font-weight:650; }
.kd-settings-option:focus-visible { outline:2px solid var(--kd-brand-primary); outline-offset:-2px; }
.kd-settings-option:disabled { opacity:.55; cursor:default; }
.kd-settings-content, .kd-settings-card, .kd-settings-section { min-width:0; min-height:0; display:flex; flex-direction:column; }
.kd-settings-card { flex:1; transform-origin:0 0; border:1px solid var(--kd-border-l1); border-radius:14px; background:var(--kd-surface); }
.kd-settings-section { flex:1; }
.kd-settings-section > .kd-modal-head, .kd-settings-section > .kd-modal-foot { flex:none; }
.kd-settings-section > .kd-modal-head { padding-block:14px; flex-wrap:wrap; }
.kd-settings-section > .kd-modal-head .kd-modal-title { margin:0; font-size:18px; overflow-wrap:anywhere; }
.kd-settings-header-actions { margin-inline-start:auto; display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.kd-settings-header-actions .kd-btn:disabled { background:var(--kd-bg-layer-2); color:var(--kd-label-secondary); border-color:var(--kd-border-l2); }
.kd-settings-section > .kd-modal-body { flex:1; background:transparent; }
.kd-manage-fields { max-width:680px; }
.kd-paper-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(158px,100%),1fr)); gap:10px 12px; }
.kd-manage-fields .kd-field, .kd-manage-subject-options .kd-field { margin:0; }
.kd-manage-fields .kd-input, .kd-manage-fields .kd-select, .kd-custom-subject .kd-select {
  width:100%; min-width:0; min-height:38px; }
.kd-about { display:grid; gap:18px; align-content:start; justify-items:start; }
.kd-about-brand { display:flex; align-items:flex-start; gap:12px; }
.kd-about-brand svg { flex:none; }
.kd-about-brand h3 { margin:0 0 4px; font-size:16px; }
.kd-about-brand p { margin:0; color:var(--kd-label-secondary); line-height:1.65; }
.kd-about-github { text-decoration:none; }
.kd-update { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px 24px;
  width:100%; padding:14px 16px; border:1px solid var(--kd-border-l1); border-radius:12px; background:var(--kd-bg-base); }
.kd-update-info { min-width:0; overflow-wrap:anywhere; }
.kd-update-version { font-size:16px; }
.kd-update-version strong { font-weight:650; font-variant-numeric:tabular-nums; }
.kd-update-status { font-size:14px; color:var(--kd-label-secondary); }
.kd-backup-layout { display:grid; gap:16px; }
.kd-backup-actions { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr)); gap:16px; }
.kd-backup-card { min-width:0; padding:18px; border:1px solid var(--kd-border-l1); border-radius:14px;
  background:var(--kd-bg-base); }
.kd-backup-card h3 { margin:0; font-size:15px; }
.kd-backup-card p { margin:4px 0 0; }
.kd-backup-actions .kd-backup-card { display:flex; flex-direction:column; align-items:flex-start; }
.kd-backup-actions .kd-backup-card > .kd-meta { flex:1; }
.kd-backup-actions .kd-btn { margin-top:14px; }
.kd-backup-recovery .kd-backup-empty, .kd-recovery-list { margin:14px 0 0; padding:12px; border-radius:10px; background:var(--kd-bg-layer-2); }
.kd-recovery-list { list-style:none; padding:0 12px; }
.kd-recovery-list li { padding:12px 0; }
.kd-recovery-list li + li { border-top:1px solid var(--kd-border-l1); }
.kd-recovery-list strong, .kd-backup-confirm strong { font-weight:600; }
.kd-recovery-list strong { overflow-wrap:anywhere; }
.kd-export-panel { container-type:inline-size; }
.kd-export-panel > .kd-modal-head { gap:12px; }
.kd-export-panel > .kd-modal-head > .kd-settings-header-actions { flex:0 0 100%; display:block; }
.kd-export-panel > .kd-modal-foot { align-items:center; min-height:64px; }
.kd-export-panel > .kd-modal-foot > .kd-btn { min-width:96px; min-height:40px; }
.kd-export-tabs { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:4px; padding:3px;
  border-radius:10px; background:var(--kd-bg-layer-2); }
.kd-export-tab { min-height:36px; justify-content:center; white-space:normal; padding-inline:4px; }
.kd-export-tab:focus-visible { outline-offset:-2px; }
.kd-export-form, .kd-export-section, .kd-export-options { min-width:0; border:0; margin:0; padding:0; }
.kd-export-form { display:grid; gap:16px; max-width:1040px; margin-inline:auto; }
.kd-export-section { padding:12px; border:1px solid var(--kd-border-l1); border-radius:12px; }
.kd-export-section > legend { font-weight:650; padding:0 5px; }
.kd-export-section-head { margin-bottom:8px; }
.kd-export-section-head h3 { margin:0; font-size:14px; font-weight:650; }
.kd-export-section p { margin:8px 0 0; }
.kd-export-options { margin-block:8px; }
.kd-export-options > legend { color:var(--kd-label-secondary); }
.kd-export-options:disabled > div { opacity:.55; }
.kd-export-form .kd-field { margin:0; }
.kd-export-grid { display:grid; gap:8px; grid-template-columns:repeat(2,minmax(0,1fr)); }
.kd-export-choice { align-items:center; min-height:44px; padding:6px 10px;
  border:1px solid var(--kd-border-l2); border-radius:9px; cursor:pointer; overflow-wrap:anywhere; }
.kd-export-choice input, .kd-export-items input { flex:none; }
.kd-export-choice.is-selected { border-color:var(--kd-brand-primary);
  background:color-mix(in srgb,var(--kd-brand-primary) 8%,var(--kd-surface)); }
.kd-export-choice.has-description { align-items:flex-start; }
.kd-export-mode-info { display:block; margin-top:2px; }
.kd-export-subject-name { flex:1; min-width:0; }
.kd-export-subject-status { flex:none; font-size:12px; color:var(--kd-label-secondary); border-radius:6px;
  padding:1px 6px; background:var(--kd-bg-layer-2); }
.kd-export-subject-status.is-enabled { color:var(--kd-brand-primary); }
.kd-export-disclosure { width:100%; justify-content:space-between; min-height:40px; text-align:start; }
.kd-export-toolbar { margin-block:8px; }
.kd-export-filters { display:grid; gap:8px; grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.4fr); }
.kd-export-items { margin:0; padding:0; list-style:none; overflow-wrap:anywhere; }
.kd-export-items li + li { border-top:1px solid var(--kd-border-l1); }
.kd-export-items label { min-height:44px; align-items:center; padding:6px 4px; cursor:pointer; }
.kd-export-item-copy, .kd-export-item-copy > .kd-meta { display:block; }
.kd-export-items label > span { flex:1; min-width:0; }
.kd-export-item-copy .kd-math svg { max-width:100%; height:auto; }
.kd-export-dependency { padding-inline-start:10px; border-inline-start:2px solid var(--kd-border-l1); }
.kd-export-sort { align-items:flex-end; }
.kd-export-sort .kd-field { flex:1 1 160px; max-width:280px; }
.kd-export-destination { border-top:1px solid var(--kd-border-l1); }
.kd-export-footer-summary { flex:1 1 0; min-width:0; overflow-wrap:anywhere; }
.kd-export-footer-result { gap:6px; margin-top:4px; }
.kd-export-path { overflow-wrap:anywhere; user-select:text; }
.kd-export-confirm { margin:0; }
.kd-export-confirm > div { display:grid; gap:10px; grid-template-columns:84px minmax(0,1fr); padding-block:5px; }
.kd-export-confirm dt { color:var(--kd-label-secondary); }
.kd-export-confirm dd { margin:0; }
@container (width < 760px) {
  .kd-export-grid, .kd-export-filters { grid-template-columns:minmax(0,1fr); }
  .kd-export-panel > .kd-modal-foot { align-items:stretch; flex-direction:column; }
  .kd-export-footer-summary { flex:auto; }
}
.kd-backup-confirm { overflow-wrap:anywhere; }
.kd-manage-stack { display:grid; gap:16px; min-width:0; }
.kd-manage-fieldset { border:0; padding:0; margin:0; }
.kd-manage-section { min-width:0; padding:clamp(12px,2.2vw,20px); border:1px solid var(--kd-border-l1);
  border-radius:14px; background:var(--kd-surface); }
.kd-manage-section-head { margin-bottom:12px; }
.kd-manage-section-head h3 { margin:0; font-size:15px; }
.kd-manage-section-head p { margin:4px 0 0; }
.kd-manage-section > .kd-actions { margin-top:12px; }
.kd-manage-section > .kd-empty { padding:22px 12px; }
.kd-manage-card { padding:12px 14px; border:1px solid var(--kd-border-l1); border-radius:10px; background:var(--kd-bg-base); }
.kd-manage-card + .kd-manage-card { margin-top:8px; }
.kd-manage-card.is-enabled { border-color:color-mix(in srgb,var(--kd-brand-primary) 28%,var(--kd-border-l1)); }
.kd-exam-settings { display:flex; flex-wrap:wrap; gap:12px; }
.kd-exam-card { flex:1 1 260px; }
.kd-exam-settings > .kd-exam-card { min-width:0; margin:0; padding:16px 18px; }
.kd-exam-card h3, .kd-exam-year > span { margin:0; font-size:14px; font-weight:650; }
.kd-exam-year { display:grid; justify-items:start; gap:8px; }
.kd-exam-year .kd-select { min-height:36px; min-width:min(152px,100%); max-width:100%; }
.kd-clock-controls { display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin-top:12px; }
.kd-clock-modes { display:flex; flex-wrap:wrap; max-width:100%; gap:2px; padding:3px; background:var(--kd-bg-layer-2); border-radius:9px; }
.kd-clock-modes button { flex:1 0 auto; background:transparent; border:0; border-radius:6px; padding:6px 8px;
  color:var(--kd-label-secondary); font-size:13px; line-height:16px; cursor:pointer; }
.kd-clock-modes button:hover { color:var(--kd-brand-primary); }
.kd-clock-modes button[aria-pressed=true] { color:var(--kd-brand-primary); background:var(--kd-surface);
  box-shadow:0 1px 3px #0001; }
/* Anchorback MOT-004: the track and thumb share a grid cell. */
.kd-switch { display:grid; grid-template-columns:1fr 36px; align-items:center; gap:8px; font-weight:600; cursor:pointer; }
.kd-switch input[type=checkbox] { grid-area:1 / 2; appearance:none; cursor:pointer; margin:0; width:100%; height:21px;
  padding:0; border:1px solid transparent; border-radius:20px; background:var(--kd-label-secondary);
  transition:background-color 200ms ease-out; }
.kd-switch input:checked { background:var(--kd-brand-primary); }
.kd-switch-thumb { grid-area:1 / 2; justify-self:start; position:relative; left:0; display:grid; margin-left:3px;
  pointer-events:none; color:#52656b;
  border-radius:50%; background:white; box-shadow:0 1px 3px #152d3940;
  transition:left 200ms ease-out, color 200ms ease-out; }
.kd-switch input:checked + .kd-switch-thumb { left:15px; color:var(--kd-brand-primary); }
.kd-switch-thumb path { stroke-opacity:0; transition:stroke-opacity 100ms ease-out; }
.kd-switch input:not(:checked) + .kd-switch-thumb .kd-switch-off,
.kd-switch input:checked + .kd-switch-thumb .kd-switch-on { stroke-opacity:1; transition-delay:100ms; }
@media (forced-colors: active) {
  .kd-switch-thumb { outline:1px solid CanvasText; }
}
.kd-exam-card p { margin:8px 0 0; }
.kd-exam-date { display:flex; flex-wrap:wrap; align-items:baseline; gap:0 6px; margin-top:8px;
  font-size:16px; font-weight:650; color:var(--kd-label-primary); font-variant-numeric:tabular-nums; }
.kd-exam-date time { white-space:nowrap; }
.kd-clock-settings, .kd-exam-verification { flex-basis:100%; }
.kd-exam-evidence { margin-top:10px; gap:4px 16px; overflow-wrap:anywhere; }
.kd-manage-file { display:flex; align-items:center; flex-wrap:wrap; gap:10px 12px; }
.kd-manage-file-icon { display:grid; place-items:center; flex:none; width:36px; height:36px; border-radius:9px;
  color:var(--kd-brand-primary); background:color-mix(in srgb,var(--kd-brand-primary) 9%,var(--kd-surface)); }
.kd-manage-file-info { min-width:0; flex:1 1 140px; overflow-wrap:anywhere; }
.kd-manage-file-info strong { display:block; }
.kd-manage-badges { margin-top:5px; gap:5px; }
.kd-manage-subject-head { align-items:flex-start; }
.kd-manage-subject-label { flex:1 1 160px; min-width:0; padding:0; cursor:pointer; overflow-wrap:anywhere; }
.kd-manage-subject-code { margin-inline-start:8px; font-size:12px; color:var(--kd-label-secondary); }
.kd-manage-types { display:block; margin-top:3px; }
.kd-manage-subject-options { display:grid; gap:8px; margin-top:10px; padding-top:10px; border-top:1px solid var(--kd-border-l1); }
.kd-manage-subject .kd-select, .kd-pdf-preview .kd-select { max-width:100%; min-height:34px; }
.kd-add-subject { width:100%; min-height:44px; margin-top:12px; border-radius:12px; }
.kd-manage-types-options .kd-checkline { padding:5px 9px; border:1px solid var(--kd-border-l1);
  border-radius:8px; background:var(--kd-bg-layer-1); }
.kd-custom-subject { margin:0; gap:8px; }
.kd-custom-subject .kd-field { margin:0; }
.kd-manage-empty { margin:0; padding:14px; border:1px dashed var(--kd-border-l2); border-radius:10px; color:var(--kd-label-secondary); }
.kd-manage-feedback { padding:9px 12px; border:1px solid var(--kd-border-l1); border-radius:9px;
  margin:10px 0 0; font-size:13px; color:var(--kd-label-secondary); background:var(--kd-bg-layer-1); overflow-wrap:anywhere; }
.kd-manage-stack > .kd-manage-feedback, .kd-pdf-preview > .kd-manage-feedback { margin:0; }
.kd-manage-feedback:is(ul) { padding-inline-start:30px; }
.kd-manage-feedback.is-error { color:var(--kd-state-error-primary); border-color:currentColor; }
.kd-manage-feedback.is-warning { color:var(--kd-state-warn-primary); }
.kd-manage-metrics { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; }
.kd-manage-metrics > div { display:grid; padding:8px 10px; border-radius:10px; border:1px solid var(--kd-border-l1);
  color:var(--kd-label-secondary); font-size:12px; }
.kd-manage-metrics strong { font-size:19px; color:var(--kd-label-primary); font-variant-numeric:tabular-nums; }
.kd-field-label { font-size:13px; }
.kd-input { height:38px; }
.kd-outline-input { box-sizing:border-box; width:100%; height:auto; padding:8px 11px; line-height:1.6; resize:vertical; }
.kd-reference-name { flex:1 1 15rem; min-width:0; }
.kd-bulkbar { position:sticky; top:0; z-index:5; display:flex; flex-direction:column; gap:10px; padding:14px;
  margin-bottom:14px; border-radius:14px; border:1px solid color-mix(in srgb, var(--kd-brand-primary) 25%, var(--kd-surface));
  background:var(--kd-bg-base); box-shadow:0 5px 20px rgb(20 35 70 / 5%); }
.kd-list-row.is-selected { border-color:var(--kd-brand-primary); background:color-mix(in srgb, var(--kd-brand-primary) 5%, var(--kd-surface)); }
.kd-list-row input { margin-top:5px; }
@keyframes kd-content-in { from { opacity:.55; transform:translateY(4px); } to { opacity:1; transform:none; } }
@supports (backdrop-filter:blur(1px)) {
  .kd-modal { background:var(--kd-glass); backdrop-filter:blur(20px) saturate(1.2); }
  .kd-modal-body { background:color-mix(in srgb,var(--kd-surface) 82%,transparent); }
  .kd-notification-stack .kd-notification {
    background:color-mix(in srgb,var(--kd-notification-color) 8%,var(--kd-glass));
    backdrop-filter:blur(14px) saturate(1.15);
  }
}
@media (max-width: 1180px) {
  .kd-thread { --kd-pane-width:min(370px,92%); position:absolute; right:0; top:0; bottom:0; flex-basis:auto; z-index:30;
    box-shadow:-12px 0 32px rgb(18 27 52 / 17%); }
  @supports (backdrop-filter:blur(1px)) {
    .kd-thread { background:var(--kd-glass); backdrop-filter:blur(18px) saturate(1.15); }
  }
  .kd-thread-resize { display:none; }
}
@media (max-width: 860px) {
  .kd-nav { display:none; }
  .kd-mobilebar { display:flex; }
  .kd-main-toolbar { padding:10px 14px 8px; }
  .kd-main-scroll { padding:0 14px 40px; }
  .kd-header { padding:14px 14px 12px; gap:10px; }
  .kd-header-left { flex-basis:100%; }
  .kd-cd-lines { margin-inline-start:auto; }
  .kd-title, .kd-stats-heading h1 { font-size:20px; }
  .kd-stats-metric { padding-inline:12px; }
  .kd-cd-primary { font-size:19px; }
  .kd-tabs, .kd-tab-strip { flex:1; }
  .kd-tab { flex:1 0 auto; justify-content:center; padding-inline:10px; }
  .kd-card { padding:16px 14px; }
  .kd-answer-panel-body { padding:14px; }
  .kd-settings-layout { grid-template-columns:112px minmax(0,1fr); gap:8px; padding-block:12px; }
  .kd-settings-nav { padding:10px 5px; }
  .kd-settings-option { padding-inline:5px; gap:4px; font-size:12px; }
  .kd-settings-section > .kd-modal-head,
  .kd-settings-section > .kd-modal-body, .kd-settings-section > .kd-modal-foot { padding:12px; }
}
@container kd-header (max-width: 775px) {
  .kd-header-top:has(.kd-clock, .kd-cd-started) { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:10px; }
  .kd-header-top > .kd-clock { grid-row:2; grid-column:1 / -1; justify-self:end; padding:11px 0 0; }
  .kd-header-top > .kd-clock::after { bottom:auto; width:100%; height:1px; }
  .kd-cd-lines > .kd-clock { width:min(216px,52cqi); }
  .kd-header-top:has(.kd-clock, .kd-cd-started) .kd-cd-primary { font-size:16px; }
  .kd-header-top:has(.kd-clock, .kd-cd-started) .kd-cd-days strong { font-size:28px; }
}
@container kd-header (max-width: 420px) {
  .kd-header-top:has(.kd-clock, .kd-cd-started) .kd-title { font-size:16px; }
  .kd-header-top:has(.kd-clock, .kd-cd-started) .kd-brand { flex-basis:30px; width:30px; height:30px; }
  .kd-header-top:has(.kd-clock, .kd-cd-started) .kd-header-left { gap:6px; }
  .kd-header-top:has(.kd-clock, .kd-cd-started) .kd-cd-primary { font-size:14px; }
  .kd-header-top:has(.kd-clock, .kd-cd-started) .kd-cd-target { font-size:10px; }
}
@container kd-header (max-width: 320px) {
  .kd-header-top:has(.kd-clock, .kd-cd-started) .kd-brand { display:none; }
}
.kd-motion-options { display:grid; gap:16px; }
.kd-motion-groups { display:grid; gap:16px; grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr)); }
.kd-motion-group { min-width:0; border:1px solid var(--kd-border-l1); border-radius:14px; padding:12px 16px; }
.kd-motion-group .kd-switch { min-height:40px; }
.kd-motion-group .kd-switch + .kd-switch { border-top:1px solid var(--kd-border-l1); }
.kd-motion-group .kd-switch:has(:disabled) { opacity:.7; cursor:default; }
.kd-motion-line { display:flex; align-items:center; justify-content:space-between; font-weight:600; }
.kd-motion-hint { color:var(--kd-label-secondary); font-size:13px; line-height:1.6; font-weight:400; }
.kd-motion-value { font-size:19px; color:var(--kd-brand-primary); font-variant-numeric:tabular-nums; }
.kd-speed { position:relative; display:grid; align-items:center; height:44px; margin-bottom:22px; }
.kd-speed input { appearance:none; position:absolute; inset:0; margin:0; padding:0; border:0;
  width:100%; height:100%; opacity:0; touch-action:pan-y; cursor:pointer; }
.kd-speed input::-webkit-slider-thumb { appearance:none; width:20px; height:20px; }
.kd-speed input::-moz-range-thumb { width:20px; height:20px; border:none; }
.kd-speed-ticks { position:absolute; inset:14px 0 auto; display:flex; justify-content:space-between; color:var(--kd-label-secondary); }
.kd-speed-ticks > span { position:relative; width:0; height:5px; }
.kd-speed-ticks > span::before { content:''; position:absolute; width:1px; height:100%; background:currentColor; opacity:.5; }
.kd-speed-ticks > span:nth-child(5n+1) { height:8px; }
.kd-speed-ticks > span[data-selected] { color:var(--kd-brand-primary); height:9px; font-weight:700; }
.kd-speed-ticks > span[data-selected]::before { width:3px; left:-1px; border-radius:2px; opacity:1; }
.kd-speed-ticks span span { position:absolute; top:9px; transform:translateX(-50%); font-size:12px; white-space:nowrap; }
.kd-speed-rail { position:relative; margin:0 10px; height:6px; background:var(--kd-border-l1); border-radius:8px; pointer-events:none; }
.kd-speed-fill { position:relative; height:100%; background:var(--kd-brand-primary); border-radius:inherit; }
.kd-speed-fill::after { content:''; position:absolute; right:-10px; top:-7px; box-sizing:border-box; width:20px; height:20px;
  background:white; border:2px solid var(--kd-brand-primary); border-radius:50%; box-shadow:0 1px 4px #152d3933;
  transition:transform 220ms cubic-bezier(.2,1.6,.4,1); }
.kd-speed input[data-pressed] + .kd-speed-rail .kd-speed-fill::after { transform:scale(1.25); transition:transform 100ms ease-out; }
.kd-speed input:focus-visible + .kd-speed-rail .kd-speed-fill::after { outline:2px solid var(--kd-brand-primary); outline-offset:3px; }
.kd-page[data-motion-off~="cardOpen"] .kd-view { animation:none; }
.kd-page[data-reduce-motion] *:not(.kd-switch *),
.kd-page[data-reduce-motion] *::before, .kd-page[data-reduce-motion] *::after { animation:none !important; transition:none !important; }
@media (prefers-reduced-motion: reduce) {
  .kd-page *, .kd-page *::before, .kd-page *::after { transition:none !important; animation:none !important; }
}

`
