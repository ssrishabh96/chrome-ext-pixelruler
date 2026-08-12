/**
 * PixelRuler — Content Script
 * Creates an overlay layer for measurement, inspection, grid, and guide tools.
 * All rendering uses a Shadow DOM container to avoid style conflicts.
 *
 * MODES:
 *   ruler     — click-drag to measure distances
 *   inspector — hover/click to inspect element box models
 *   grid      — toggle a configurable grid overlay
 *   guides    — click to place horizontal/vertical guide lines
 *   spacing   — click two elements to measure the gap
 */

(() => {
  /* ---------------------------------------------------------------- */
  /*  Guard: only inject once                                          */
  /* ---------------------------------------------------------------- */
  if (window.__pixelruler_injected) return;
  window.__pixelruler_injected = true;

  /* ---------------------------------------------------------------- */
  /*  State                                                            */
  /* ---------------------------------------------------------------- */
  let activeMode = null;
  let settings = {
    unit: 'px',
    rootFontSize: 16,
    gridSpacing: 8,
    gridColumns: 12,
    gridColor: '#4F46E5',
    gridOpacity: 0.15,
    snapToGrid: true,
    showMagnifier: true,
    guideColor: '#06B6D4'
  };

  const measurements = [];
  const guides = [];
  let rulerStart = null;
  let rulerDragging = false;
  let spacingFirst = null;
  let inspectedElement = null;
  let pinnedInspections = [];
  let gridVisible = false;
  let measurementIdCounter = 0;
  let guideIdCounter = 0;

  /* ---------------------------------------------------------------- */
  /*  Shadow DOM Container                                             */
  /* ---------------------------------------------------------------- */
  const host = document.createElement('div');
  host.id = 'pixelruler-host';
  host.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:2147483646;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; margin: 0; padding: 0; }

    .pr-overlay {
      position: fixed; top: 0; left: 0;
      width: 100vw; height: 100vh;
      pointer-events: none;
      z-index: 2147483646;
    }

    .pr-overlay.active { pointer-events: auto; cursor: crosshair; }
    .pr-overlay.inspector-mode { cursor: default; }

    /* Canvas for ruler drawings */
    .pr-canvas {
      position: absolute; top: 0; left: 0;
      width: 100%; height: 100%;
    }

    /* Grid overlay */
    .pr-grid {
      position: fixed; top: 0; left: 0;
      width: 100vw; height: 100vh;
      pointer-events: none;
      z-index: 2147483645;
      display: none;
    }
    .pr-grid.visible { display: block; }

    /* Guide line */
    .pr-guide {
      position: fixed;
      pointer-events: none;
      z-index: 2147483645;
    }
    .pr-guide.horizontal {
      left: 0; width: 100vw; height: 2px;
    }
    .pr-guide.vertical {
      top: 0; height: 100vh; width: 2px;
    }
    .pr-guide-label {
      position: absolute;
      background: var(--guide-color, #06B6D4);
      color: #fff;
      font: 11px/1 'Inter', system-ui, sans-serif;
      padding: 2px 6px;
      border-radius: 3px;
      white-space: nowrap;
      pointer-events: auto;
      cursor: grab;
    }
    .pr-guide.horizontal .pr-guide-label { top: 4px; left: 4px; }
    .pr-guide.vertical .pr-guide-label { top: 4px; left: 6px; }

    /* Inspector tooltip */
    .pr-inspector-tooltip {
      position: fixed;
      background: rgba(17, 24, 39, 0.95);
      color: #f9fafb;
      font: 12px/1.5 'Inter', system-ui, sans-serif;
      padding: 8px 12px;
      border-radius: 6px;
      border: 1px solid #4F46E5;
      max-width: 320px;
      pointer-events: none;
      z-index: 2147483647;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    }
    .pr-inspector-tooltip .tag { color: #818CF8; font-weight: 600; }
    .pr-inspector-tooltip .dim { color: #34D399; }
    .pr-inspector-tooltip .margin-info { color: #F97316; }
    .pr-inspector-tooltip .padding-info { color: #22C55E; }
    .pr-inspector-tooltip .pos-info { color: #94A3B8; font-size: 11px; }
    .pr-inspector-tooltip .divider { border-top: 1px solid #374151; margin: 4px 0; }

    /* Inspector element highlight */
    .pr-highlight {
      position: fixed;
      pointer-events: none;
      z-index: 2147483644;
    }
    .pr-highlight-margin {
      background: rgba(249, 115, 22, 0.15);
      border: 1px dashed rgba(249, 115, 22, 0.5);
    }
    .pr-highlight-padding {
      background: rgba(34, 197, 94, 0.15);
      border: 1px dashed rgba(34, 197, 94, 0.5);
    }
    .pr-highlight-content {
      background: rgba(79, 70, 229, 0.1);
      border: 2px solid #4F46E5;
    }

    /* Measurement label on canvas */
    .pr-measure-label {
      position: fixed;
      background: rgba(79, 70, 229, 0.9);
      color: #fff;
      font: 600 11px/1 'Inter', system-ui, sans-serif;
      padding: 3px 8px;
      border-radius: 4px;
      pointer-events: auto;
      cursor: pointer;
      white-space: nowrap;
      z-index: 2147483646;
      user-select: none;
      transition: background 0.15s;
    }
    .pr-measure-label:hover { background: rgba(79, 70, 229, 1); }
    .pr-measure-label.spacing { background: rgba(239, 68, 68, 0.9); }
    .pr-measure-label.spacing:hover { background: rgba(239, 68, 68, 1); }

    /* Crosshair lines */
    .pr-crosshair-h, .pr-crosshair-v {
      position: fixed;
      pointer-events: none;
      z-index: 2147483644;
    }
    .pr-crosshair-h {
      left: 0; width: 100vw; height: 1px;
      background: rgba(129, 140, 248, 0.4);
      border-top: 1px dashed rgba(129, 140, 248, 0.6);
    }
    .pr-crosshair-v {
      top: 0; height: 100vh; width: 1px;
      background: rgba(129, 140, 248, 0.4);
      border-left: 1px dashed rgba(129, 140, 248, 0.6);
    }

    /* Cursor position label */
    .pr-cursor-pos {
      position: fixed;
      background: rgba(17, 24, 39, 0.85);
      color: #94a3b8;
      font: 10px/1 'Menlo', 'Consolas', monospace;
      padding: 2px 6px;
      border-radius: 3px;
      pointer-events: none;
      z-index: 2147483647;
      white-space: nowrap;
    }

    /* Spacing connector line */
    .pr-spacing-line {
      position: fixed;
      pointer-events: none;
      z-index: 2147483645;
      background: rgba(239, 68, 68, 0.6);
    }

    @media (prefers-reduced-motion: reduce) {
      * { transition: none !important; animation: none !important; }
    }
  `;

  const overlay = document.createElement('div');
  overlay.className = 'pr-overlay';

  const canvas = document.createElement('canvas');
  canvas.className = 'pr-canvas';

  const gridCanvas = document.createElement('canvas');
  gridCanvas.className = 'pr-grid';

  const crosshairH = document.createElement('div');
  crosshairH.className = 'pr-crosshair-h';
  crosshairH.style.display = 'none';

  const crosshairV = document.createElement('div');
  crosshairV.className = 'pr-crosshair-v';
  crosshairV.style.display = 'none';

  const cursorPos = document.createElement('div');
  cursorPos.className = 'pr-cursor-pos';
  cursorPos.style.display = 'none';

  const inspectorTooltip = document.createElement('div');
  inspectorTooltip.className = 'pr-inspector-tooltip';
  inspectorTooltip.style.display = 'none';

  overlay.appendChild(canvas);
  shadow.appendChild(style);
  shadow.appendChild(gridCanvas);
  shadow.appendChild(overlay);
  shadow.appendChild(crosshairH);
  shadow.appendChild(crosshairV);
  shadow.appendChild(cursorPos);
  shadow.appendChild(inspectorTooltip);

  document.documentElement.appendChild(host);

  /* ---------------------------------------------------------------- */
  /*  Canvas Setup                                                     */
  /* ---------------------------------------------------------------- */
  const ctx = canvas.getContext('2d');
  const gridCtx = gridCanvas.getContext('2d');

  function resizeCanvases() {
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    gridCanvas.width = w * dpr;
    gridCanvas.height = h * dpr;
    gridCanvas.style.width = w + 'px';
    gridCanvas.style.height = h + 'px';
    gridCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    redrawMeasurements();
    if (gridVisible) drawGrid();
    sendViewportUpdate();
  }

  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();

  /* ---------------------------------------------------------------- */
  /*  Unit Conversion                                                  */
  /* ---------------------------------------------------------------- */
  function convertUnit(px) {
    const u = settings.unit;
    switch (u) {
      case 'rem': return (px / settings.rootFontSize).toFixed(2) + ' rem';
      case '%': return ((px / window.innerWidth) * 100).toFixed(1) + '%';
      case 'vw': return ((px / window.innerWidth) * 100).toFixed(2) + ' vw';
      case 'vh': return ((px / window.innerHeight) * 100).toFixed(2) + ' vh';
      default: return Math.round(px) + ' px';
    }
  }

  function snapValue(val) {
    if (!settings.snapToGrid) return val;
    const grid = settings.gridSpacing || 8;
    return Math.round(val / grid) * grid;
  }

  /* ---------------------------------------------------------------- */
  /*  Mode Management                                                  */
  /* ---------------------------------------------------------------- */
  function setMode(mode) {
    // Deactivate previous mode
    deactivateMode();

    activeMode = mode;

    if (mode) {
      overlay.classList.add('active');
      if (mode === 'inspector' || mode === 'spacing') {
        overlay.classList.add('inspector-mode');
      }
      crosshairH.style.display = (mode === 'ruler' || mode === 'guides') ? 'block' : 'none';
      crosshairV.style.display = (mode === 'ruler' || mode === 'guides') ? 'block' : 'none';
      cursorPos.style.display = (mode === 'ruler' || mode === 'guides') ? 'block' : 'none';
    } else {
      overlay.classList.remove('active', 'inspector-mode');
      crosshairH.style.display = 'none';
      crosshairV.style.display = 'none';
      cursorPos.style.display = 'none';
    }
  }

  function deactivateMode() {
    rulerStart = null;
    rulerDragging = false;
    spacingFirst = null;
    inspectedElement = null;
    clearHighlights();
    inspectorTooltip.style.display = 'none';
    redrawMeasurements();
  }

  /* ---------------------------------------------------------------- */
  /*  Ruler Mode                                                       */
  /* ---------------------------------------------------------------- */
  function onRulerMouseDown(e) {
    const x = settings.snapToGrid ? snapValue(e.clientX) : e.clientX;
    const y = settings.snapToGrid ? snapValue(e.clientY) : e.clientY;
    rulerStart = { x, y };
    rulerDragging = true;
  }

  function onRulerMouseMove(e) {
    if (!rulerDragging || !rulerStart) return;
    const x = settings.snapToGrid ? snapValue(e.clientX) : e.clientX;
    const y = settings.snapToGrid ? snapValue(e.clientY) : e.clientY;

    redrawMeasurements();

    // Draw the in-progress line
    ctx.save();
    ctx.strokeStyle = '#4F46E5';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(rulerStart.x, rulerStart.y);
    ctx.lineTo(x, y);
    ctx.stroke();

    // Endpoints
    ctx.fillStyle = '#4F46E5';
    ctx.setLineDash([]);
    drawEndpoint(ctx, rulerStart.x, rulerStart.y, 4);
    drawEndpoint(ctx, x, y, 4);

    // Distance label
    const dx = x - rulerStart.x;
    const dy = y - rulerStart.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const mx = (rulerStart.x + x) / 2;
    const my = (rulerStart.y + y) / 2;

    ctx.font = '600 12px Inter, system-ui, sans-serif';
    const label = convertUnit(dist);
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(79, 70, 229, 0.9)';
    roundRect(ctx, mx - tw / 2 - 6, my - 10, tw + 12, 20, 4);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my);

    ctx.restore();
  }

  function onRulerMouseUp(e) {
    if (!rulerDragging || !rulerStart) return;

    const x = settings.snapToGrid ? snapValue(e.clientX) : e.clientX;
    const y = settings.snapToGrid ? snapValue(e.clientY) : e.clientY;
    const dx = x - rulerStart.x;
    const dy = y - rulerStart.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > 3) {
      const id = ++measurementIdCounter;
      const m = {
        id,
        type: 'ruler',
        x1: rulerStart.x, y1: rulerStart.y,
        x2: x, y2: y,
        distance: dist,
        label: convertUnit(dist),
        timestamp: Date.now(),
        page: window.location.hostname
      };
      measurements.push(m);

      chrome.runtime.sendMessage({
        type: 'MEASUREMENT_ADDED',
        measurement: m
      }).catch(() => {});

      if (typeof EngagementTracker !== 'undefined') {
        EngagementTracker.trackFeature('ruler_measure').catch(() => {});
        if (settings.snapToGrid) {
          EngagementTracker.trackFeature('snap_to_grid').catch(() => {});
        }
      }
    }

    rulerStart = null;
    rulerDragging = false;
    redrawMeasurements();
  }

  /* ---------------------------------------------------------------- */
  /*  Inspector Mode                                                   */
  /* ---------------------------------------------------------------- */
  function onInspectorMouseMove(e) {
    // Temporarily disable pointer events on our overlay to find the real element
    overlay.style.pointerEvents = 'none';
    const el = document.elementFromPoint(e.clientX, e.clientY);
    overlay.style.pointerEvents = 'auto';

    if (!el || el === host || host.contains(el)) {
      clearHighlights();
      inspectorTooltip.style.display = 'none';
      inspectedElement = null;
      return;
    }

    if (el === inspectedElement) return;
    inspectedElement = el;

    clearHighlights();
    showElementHighlight(el);
    showInspectorTooltip(el, e.clientX, e.clientY);

    // Send inspection data to side panel
    const rect = el.getBoundingClientRect();
    const computed = window.getComputedStyle(el);
    chrome.runtime.sendMessage({
      type: 'ELEMENT_INSPECTED',
      element: {
        tag: el.tagName.toLowerCase(),
        id: el.id || '',
        classes: Array.from(el.classList).join('.'),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        margin: {
          top: parseInt(computed.marginTop) || 0,
          right: parseInt(computed.marginRight) || 0,
          bottom: parseInt(computed.marginBottom) || 0,
          left: parseInt(computed.marginLeft) || 0
        },
        padding: {
          top: parseInt(computed.paddingTop) || 0,
          right: parseInt(computed.paddingRight) || 0,
          bottom: parseInt(computed.paddingBottom) || 0,
          left: parseInt(computed.paddingLeft) || 0
        },
        border: {
          top: parseInt(computed.borderTopWidth) || 0,
          right: parseInt(computed.borderRightWidth) || 0,
          bottom: parseInt(computed.borderBottomWidth) || 0,
          left: parseInt(computed.borderLeftWidth) || 0
        },
        position: {
          top: Math.round(rect.top),
          left: Math.round(rect.left)
        }
      }
    }).catch(() => {});
  }

  function onInspectorClick(e) {
    if (!inspectedElement) return;
    e.preventDefault();
    e.stopPropagation();

    const el = inspectedElement;
    const rect = el.getBoundingClientRect();
    const computed = window.getComputedStyle(el);

    const id = ++measurementIdCounter;
    const m = {
      id,
      type: 'inspect',
      tag: el.tagName.toLowerCase(),
      classes: Array.from(el.classList).join('.'),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      label: `${Math.round(rect.width)} × ${Math.round(rect.height)} px`,
      timestamp: Date.now(),
      page: window.location.hostname
    };
    measurements.push(m);

    chrome.runtime.sendMessage({
      type: 'MEASUREMENT_ADDED',
      measurement: m
    }).catch(() => {});

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('inspect_element').catch(() => {});
      EngagementTracker.trackFeature('pin_inspection').catch(() => {});
    }
  }

  function showElementHighlight(el) {
    const rect = el.getBoundingClientRect();
    const computed = window.getComputedStyle(el);

    const mt = parseInt(computed.marginTop) || 0;
    const mr = parseInt(computed.marginRight) || 0;
    const mb = parseInt(computed.marginBottom) || 0;
    const ml = parseInt(computed.marginLeft) || 0;
    const pt = parseInt(computed.paddingTop) || 0;
    const pr = parseInt(computed.paddingRight) || 0;
    const pb = parseInt(computed.paddingBottom) || 0;
    const pl = parseInt(computed.paddingLeft) || 0;

    // Margin highlight
    const marginBox = document.createElement('div');
    marginBox.className = 'pr-highlight pr-highlight-margin';
    marginBox.style.cssText = `
      top: ${rect.top - mt}px; left: ${rect.left - ml}px;
      width: ${rect.width + ml + mr}px; height: ${rect.height + mt + mb}px;
    `;

    // Content highlight
    const contentBox = document.createElement('div');
    contentBox.className = 'pr-highlight pr-highlight-content';
    contentBox.style.cssText = `
      top: ${rect.top}px; left: ${rect.left}px;
      width: ${rect.width}px; height: ${rect.height}px;
    `;

    // Padding highlight (within the content box)
    if (pt || pr || pb || pl) {
      const paddingBox = document.createElement('div');
      paddingBox.className = 'pr-highlight pr-highlight-padding';
      paddingBox.style.cssText = `
        top: ${rect.top + pt}px; left: ${rect.left + pl}px;
        width: ${rect.width - pl - pr}px; height: ${rect.height - pt - pb}px;
      `;
      shadow.appendChild(paddingBox);
    }

    shadow.appendChild(marginBox);
    shadow.appendChild(contentBox);
  }

  function showInspectorTooltip(el, mx, my) {
    const rect = el.getBoundingClientRect();
    const computed = window.getComputedStyle(el);

    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const cls = el.classList.length ? `.${Array.from(el.classList).join('.')}` : '';
    const selector = `${tag}${id}${cls}`;

    const w = Math.round(rect.width);
    const h = Math.round(rect.height);

    const mt = parseInt(computed.marginTop) || 0;
    const mr = parseInt(computed.marginRight) || 0;
    const mb = parseInt(computed.marginBottom) || 0;
    const ml = parseInt(computed.marginLeft) || 0;

    const pt = parseInt(computed.paddingTop) || 0;
    const pright = parseInt(computed.paddingRight) || 0;
    const pb = parseInt(computed.paddingBottom) || 0;
    const pl = parseInt(computed.paddingLeft) || 0;

    const marginStr = (mt === mr && mr === mb && mb === ml)
      ? `${mt}px` : `${mt} ${mr} ${mb} ${ml}`;
    const paddingStr = (pt === pright && pright === pb && pb === pl)
      ? `${pt}px` : `${pt} ${pright} ${pb} ${pl}`;

    inspectorTooltip.innerHTML = `
      <div class="tag">${escapeHtml(selector.substring(0, 60))}</div>
      <div class="dim">${convertUnit(w)} × ${convertUnit(h)}</div>
      <div class="divider"></div>
      <div class="margin-info">margin: ${marginStr}</div>
      <div class="padding-info">padding: ${paddingStr}</div>
      <div class="pos-info">top: ${Math.round(rect.top + window.scrollY)}  left: ${Math.round(rect.left + window.scrollX)}</div>
    `;

    // Position tooltip near cursor, keep on screen
    let tx = mx + 16;
    let ty = my + 16;
    inspectorTooltip.style.display = 'block';
    const tw = inspectorTooltip.offsetWidth;
    const th = inspectorTooltip.offsetHeight;
    if (tx + tw > window.innerWidth - 8) tx = mx - tw - 16;
    if (ty + th > window.innerHeight - 8) ty = my - th - 16;
    inspectorTooltip.style.left = tx + 'px';
    inspectorTooltip.style.top = ty + 'px';
  }

  function clearHighlights() {
    shadow.querySelectorAll('.pr-highlight').forEach(el => el.remove());
  }

  /* ---------------------------------------------------------------- */
  /*  Grid Overlay                                                     */
  /* ---------------------------------------------------------------- */
  function drawGrid() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const spacing = settings.gridSpacing || 8;
    const color = settings.gridColor || '#4F46E5';
    const opacity = settings.gridOpacity || 0.15;

    gridCtx.clearRect(0, 0, w, h);

    // Parse hex color to rgb
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);

    // Minor grid lines
    gridCtx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${opacity * 0.5})`;
    gridCtx.lineWidth = 0.5;
    gridCtx.beginPath();
    for (let x = 0; x <= w; x += spacing) {
      gridCtx.moveTo(x + 0.5, 0);
      gridCtx.lineTo(x + 0.5, h);
    }
    for (let y = 0; y <= h; y += spacing) {
      gridCtx.moveTo(0, y + 0.5);
      gridCtx.lineTo(w, y + 0.5);
    }
    gridCtx.stroke();

    // Major grid lines (every 4th)
    const majorSpacing = spacing * 4;
    gridCtx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${opacity})`;
    gridCtx.lineWidth = 1;
    gridCtx.beginPath();
    for (let x = 0; x <= w; x += majorSpacing) {
      gridCtx.moveTo(x + 0.5, 0);
      gridCtx.lineTo(x + 0.5, h);
    }
    for (let y = 0; y <= h; y += majorSpacing) {
      gridCtx.moveTo(0, y + 0.5);
      gridCtx.lineTo(w, y + 0.5);
    }
    gridCtx.stroke();

    // Column grid if enabled
    if (settings.gridColumns > 0) {
      const colW = w / settings.gridColumns;
      gridCtx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${opacity * 2})`;
      gridCtx.lineWidth = 1;
      gridCtx.setLineDash([4, 4]);
      gridCtx.beginPath();
      for (let i = 1; i < settings.gridColumns; i++) {
        const x = Math.round(colW * i);
        gridCtx.moveTo(x + 0.5, 0);
        gridCtx.lineTo(x + 0.5, h);
      }
      gridCtx.stroke();
      gridCtx.setLineDash([]);
    }
  }

  function toggleGrid() {
    gridVisible = !gridVisible;
    if (gridVisible) {
      gridCanvas.classList.add('visible');
      drawGrid();
    } else {
      gridCanvas.classList.remove('visible');
      gridCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('toggle_grid').catch(() => {});
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Guides                                                           */
  /* ---------------------------------------------------------------- */
  function placeGuide(x, y, orientation) {
    const id = ++guideIdCounter;
    const dir = orientation || (activeMode === 'guides' ? 'vertical' : 'horizontal');

    const guideEl = document.createElement('div');
    guideEl.className = `pr-guide ${dir}`;
    guideEl.dataset.guideId = id;
    guideEl.style.setProperty('--guide-color', settings.guideColor);
    guideEl.style.background = settings.guideColor;

    if (dir === 'horizontal') {
      guideEl.style.top = y + 'px';
    } else {
      guideEl.style.left = x + 'px';
    }

    const label = document.createElement('div');
    label.className = 'pr-guide-label';
    label.textContent = dir === 'horizontal' ? `y: ${Math.round(y)}` : `x: ${Math.round(x)}`;
    guideEl.appendChild(label);

    // Drag to reposition
    let dragging = false;
    label.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      dragging = true;
      label.style.cursor = 'grabbing';

      const onMove = (ev) => {
        if (!dragging) return;
        if (dir === 'horizontal') {
          guideEl.style.top = ev.clientY + 'px';
          label.textContent = `y: ${Math.round(ev.clientY)}`;
          guide.position = ev.clientY;
        } else {
          guideEl.style.left = ev.clientX + 'px';
          label.textContent = `x: ${Math.round(ev.clientX)}`;
          guide.position = ev.clientX;
        }
      };

      const onUp = () => {
        dragging = false;
        label.style.cursor = 'grab';
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    // Double-click to remove
    label.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      guideEl.remove();
      const idx = guides.findIndex(g => g.id === id);
      if (idx !== -1) guides.splice(idx, 1);
      chrome.runtime.sendMessage({ type: 'GUIDE_REMOVED', guideId: id }).catch(() => {});
    });

    shadow.appendChild(guideEl);

    const guide = {
      id,
      direction: dir,
      position: dir === 'horizontal' ? y : x,
      element: guideEl
    };
    guides.push(guide);

    chrome.runtime.sendMessage({
      type: 'GUIDE_PLACED',
      guide: { id, direction: dir, position: guide.position }
    }).catch(() => {});

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('place_guide').catch(() => {});
    }

    return guide;
  }

  function onGuidesClick(e) {
    // Determine orientation: Shift+click = horizontal, regular click = vertical
    const dir = e.shiftKey ? 'horizontal' : 'vertical';
    placeGuide(e.clientX, e.clientY, dir);
  }

  /* ---------------------------------------------------------------- */
  /*  Spacing Mode                                                     */
  /* ---------------------------------------------------------------- */
  function onSpacingClick(e) {
    overlay.style.pointerEvents = 'none';
    const el = document.elementFromPoint(e.clientX, e.clientY);
    overlay.style.pointerEvents = 'auto';

    if (!el || el === host || host.contains(el)) return;

    if (!spacingFirst) {
      spacingFirst = el;
      showElementHighlight(el);
      return;
    }

    const el1 = spacingFirst;
    const el2 = el;
    spacingFirst = null;
    clearHighlights();

    const r1 = el1.getBoundingClientRect();
    const r2 = el2.getBoundingClientRect();

    // Calculate horizontal gap
    const hGap = Math.abs(
      r1.right <= r2.left ? r2.left - r1.right :
      r2.right <= r1.left ? r1.left - r2.right : 0
    );

    // Calculate vertical gap
    const vGap = Math.abs(
      r1.bottom <= r2.top ? r2.top - r1.bottom :
      r2.bottom <= r1.top ? r1.top - r2.bottom : 0
    );

    const gap = Math.max(hGap, vGap);
    if (gap < 1) return;

    const id = ++measurementIdCounter;
    const isHorizontal = hGap >= vGap;

    let lineX1, lineY1, lineX2, lineY2;
    if (isHorizontal) {
      const y = Math.max(r1.top, r2.top) + Math.min(r1.height, r2.height) / 2;
      lineX1 = Math.min(r1.right, r2.right);
      lineX2 = Math.max(r1.left, r2.left);
      if (r1.right <= r2.left) { lineX1 = r1.right; lineX2 = r2.left; }
      else { lineX1 = r2.right; lineX2 = r1.left; }
      lineY1 = y;
      lineY2 = y;
    } else {
      const x = Math.max(r1.left, r2.left) + Math.min(r1.width, r2.width) / 2;
      if (r1.bottom <= r2.top) { lineY1 = r1.bottom; lineY2 = r2.top; }
      else { lineY1 = r2.bottom; lineY2 = r1.top; }
      lineX1 = x;
      lineX2 = x;
    }

    const m = {
      id,
      type: 'spacing',
      x1: lineX1, y1: lineY1,
      x2: lineX2, y2: lineY2,
      distance: gap,
      label: convertUnit(gap),
      timestamp: Date.now(),
      page: window.location.hostname
    };
    measurements.push(m);
    redrawMeasurements();

    chrome.runtime.sendMessage({
      type: 'MEASUREMENT_ADDED',
      measurement: m
    }).catch(() => {});

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('spacing_measure').catch(() => {});
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Drawing Helpers                                                  */
  /* ---------------------------------------------------------------- */
  function drawEndpoint(context, x, y, r) {
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function roundRect(context, x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + w - r, y);
    context.quadraticCurveTo(x + w, y, x + w, y + r);
    context.lineTo(x + w, y + h - r);
    context.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    context.lineTo(x + r, y + h);
    context.quadraticCurveTo(x, y + h, x, y + h - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function redrawMeasurements() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Remove old labels
    shadow.querySelectorAll('.pr-measure-label, .pr-spacing-line').forEach(el => el.remove());

    measurements.forEach(m => {
      if (m.type === 'ruler') {
        drawRulerMeasurement(m);
      } else if (m.type === 'spacing') {
        drawSpacingMeasurement(m);
      }
    });
  }

  function drawRulerMeasurement(m) {
    ctx.save();
    ctx.strokeStyle = '#4F46E5';
    ctx.fillStyle = '#4F46E5';
    ctx.lineWidth = 2;

    // Line
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();

    // Endpoints
    drawEndpoint(ctx, m.x1, m.y1, 4);
    drawEndpoint(ctx, m.x2, m.y2, 4);

    // Dotted guide lines from endpoints to edges
    ctx.strokeStyle = 'rgba(79, 70, 229, 0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);

    // Horizontal guides from endpoints
    ctx.beginPath();
    ctx.moveTo(0, m.y1);
    ctx.lineTo(m.x1, m.y1);
    ctx.moveTo(0, m.y2);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();

    // Vertical guides from endpoints
    ctx.beginPath();
    ctx.moveTo(m.x1, 0);
    ctx.lineTo(m.x1, m.y1);
    ctx.moveTo(m.x2, 0);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();

    // HTML label (clickable)
    const mx = (m.x1 + m.x2) / 2;
    const my = (m.y1 + m.y2) / 2;
    const label = document.createElement('div');
    label.className = 'pr-measure-label';
    label.textContent = m.label;
    label.style.left = (mx - 30) + 'px';
    label.style.top = (my - 10) + 'px';
    label.dataset.measureId = m.id;
    label.title = 'Click to copy • Right-click to delete';

    label.addEventListener('click', (e) => {
      e.stopPropagation();
      navigator.clipboard.writeText(m.label).then(() => {
        label.textContent = '✓ Copied';
        setTimeout(() => { label.textContent = m.label; }, 1000);
      }).catch(() => {});
      if (typeof EngagementTracker !== 'undefined') {
        EngagementTracker.trackFeature('copy_value').catch(() => {});
      }
    });

    label.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      removeMeasurement(m.id);
    });

    shadow.appendChild(label);
  }

  function drawSpacingMeasurement(m) {
    // Draw line
    const line = document.createElement('div');
    line.className = 'pr-spacing-line';

    const isHorizontal = Math.abs(m.y2 - m.y1) < 2;
    if (isHorizontal) {
      const left = Math.min(m.x1, m.x2);
      const width = Math.abs(m.x2 - m.x1);
      line.style.cssText = `
        left: ${left}px; top: ${m.y1 - 1}px;
        width: ${width}px; height: 2px;
      `;
    } else {
      const top = Math.min(m.y1, m.y2);
      const height = Math.abs(m.y2 - m.y1);
      line.style.cssText = `
        left: ${m.x1 - 1}px; top: ${top}px;
        width: 2px; height: ${height}px;
      `;
    }
    shadow.appendChild(line);

    // Label
    const mx = (m.x1 + m.x2) / 2;
    const my = (m.y1 + m.y2) / 2;
    const label = document.createElement('div');
    label.className = 'pr-measure-label spacing';
    label.textContent = m.label;
    label.style.left = (mx - 25) + 'px';
    label.style.top = (my - 10) + 'px';
    label.dataset.measureId = m.id;
    label.title = 'Click to copy • Right-click to delete';

    label.addEventListener('click', (e) => {
      e.stopPropagation();
      navigator.clipboard.writeText(m.label).then(() => {
        label.textContent = '✓ Copied';
        setTimeout(() => { label.textContent = m.label; }, 1000);
      }).catch(() => {});
    });

    label.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      removeMeasurement(m.id);
    });

    shadow.appendChild(label);
  }

  function removeMeasurement(id) {
    const idx = measurements.findIndex(m => m.id === id);
    if (idx !== -1) measurements.splice(idx, 1);
    redrawMeasurements();
    chrome.runtime.sendMessage({ type: 'MEASUREMENT_REMOVED', measurementId: id }).catch(() => {});
  }

  /* ---------------------------------------------------------------- */
  /*  Event Routing                                                    */
  /* ---------------------------------------------------------------- */
  overlay.addEventListener('mousedown', (e) => {
    if (activeMode === 'ruler') onRulerMouseDown(e);
  });

  overlay.addEventListener('mousemove', (e) => {
    // Update crosshair
    if (activeMode === 'ruler' || activeMode === 'guides') {
      crosshairH.style.top = e.clientY + 'px';
      crosshairV.style.left = e.clientX + 'px';
      cursorPos.style.left = (e.clientX + 14) + 'px';
      cursorPos.style.top = (e.clientY + 14) + 'px';
      cursorPos.textContent = `${e.clientX}, ${e.clientY}`;
    }

    if (activeMode === 'ruler') onRulerMouseMove(e);
    else if (activeMode === 'inspector' || activeMode === 'spacing') onInspectorMouseMove(e);
  });

  overlay.addEventListener('mouseup', (e) => {
    if (activeMode === 'ruler') onRulerMouseUp(e);
  });

  overlay.addEventListener('click', (e) => {
    if (activeMode === 'inspector') onInspectorClick(e);
    else if (activeMode === 'guides') onGuidesClick(e);
    else if (activeMode === 'spacing') onSpacingClick(e);
  });

  // ESC to deactivate
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeMode) {
      setMode(null);
      chrome.runtime.sendMessage({ type: 'MODE_CHANGED', mode: null }).catch(() => {});
    }
  });

  /* ---------------------------------------------------------------- */
  /*  Viewport Info                                                    */
  /* ---------------------------------------------------------------- */
  function sendViewportUpdate() {
    chrome.runtime.sendMessage({
      type: 'VIEWPORT_UPDATE',
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: window.devicePixelRatio || 1,
        scrollX: window.scrollX,
        scrollY: window.scrollY
      }
    }).catch(() => {});
  }

  window.addEventListener('scroll', () => {
    sendViewportUpdate();
  });

  // Initial viewport update
  sendViewportUpdate();

  /* ---------------------------------------------------------------- */
  /*  Message Handler                                                  */
  /* ---------------------------------------------------------------- */
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    try {
      switch (message.type) {
        case 'SET_MODE':
          setMode(message.mode);
          sendResponse({ ok: true });
          break;

        case 'TOGGLE_GRID':
          toggleGrid();
          sendResponse({ ok: true, visible: gridVisible });
          break;

        case 'UPDATE_SETTINGS':
          Object.assign(settings, message.settings);
          if (gridVisible) drawGrid();
          // Update guide colors
          guides.forEach(g => {
            g.element.style.setProperty('--guide-color', settings.guideColor);
            g.element.style.background = settings.guideColor;
          });
          // Recalculate measurement labels if unit changed
          measurements.forEach(m => {
            if (m.distance !== undefined) {
              m.label = convertUnit(m.distance);
            }
          });
          redrawMeasurements();
          sendResponse({ ok: true });
          break;

        case 'CLEAR_ALL':
          measurements.length = 0;
          redrawMeasurements();
          sendResponse({ ok: true });
          break;

        case 'CLEAR_GUIDES':
          guides.forEach(g => g.element.remove());
          guides.length = 0;
          sendResponse({ ok: true });
          break;

        case 'REMOVE_MEASUREMENT':
          removeMeasurement(message.measurementId);
          sendResponse({ ok: true });
          break;

        case 'HIGHLIGHT_MEASUREMENT':
          const m = measurements.find(x => x.id === message.measurementId);
          if (m && (m.type === 'ruler' || m.type === 'spacing')) {
            // Flash the label
            const label = shadow.querySelector(`[data-measure-id="${m.id}"]`);
            if (label) {
              label.style.transform = 'scale(1.3)';
              label.style.transition = 'transform 0.2s';
              setTimeout(() => {
                label.style.transform = 'scale(1)';
              }, 300);
            }
          }
          sendResponse({ ok: true });
          break;

        case 'PLACE_GUIDE':
          placeGuide(message.x, message.y, message.orientation || 'vertical');
          sendResponse({ ok: true });
          break;

        default:
          sendResponse({ ok: false });
      }
    } catch (err) {
      console.warn('[PixelRuler] Content message error:', err);
      sendResponse({ error: err.message });
    }
    return true;
  });

  /* ---------------------------------------------------------------- */
  /*  Utility                                                          */
  /* ---------------------------------------------------------------- */
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

})();
