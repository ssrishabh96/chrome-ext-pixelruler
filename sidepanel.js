/**
 * PixelRuler — Side Panel Logic
 * Controls tool modes, displays measurements, manages settings,
 * and communicates with the background/content scripts.
 */

(() => {
  /* ---------------------------------------------------------------- */
  /*  DOM References                                                   */
  /* ---------------------------------------------------------------- */
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const toolBtns = $$('.tool-btn');
  const toolHint = $('#tool-hint');
  const themeToggle = $('#theme-toggle');
  const themeIcon = $('#theme-icon');

  // Settings
  const unitSelect = $('#unit-select');
  const rootFontSize = $('#root-font-size');
  const gridSpacing = $('#grid-spacing');
  const gridColumns = $('#grid-columns');
  const gridColor = $('#grid-color');
  const guideColor = $('#guide-color');
  const snapToggle = $('#snap-toggle');

  // Inspector
  const inspectorPanel = $('#inspector-panel');
  const inspectorBody = $('#inspector-body');

  // Measurements
  const measurementsList = $('#measurements-list');
  const emptyMeasurements = $('#empty-measurements');
  const exportBtn = $('#export-btn');
  const copyAllBtn = $('#copy-all-btn');
  const clearBtn = $('#clear-btn');

  // Guides
  const guidesList = $('#guides-list');
  const emptyGuides = $('#empty-guides');
  const guidesCount = $('#guides-count');
  const clearGuidesBtn = $('#clear-guides-btn');

  // Viewport
  const vpWidth = $('#vp-width');
  const vpHeight = $('#vp-height');
  const vpDpr = $('#vp-dpr');
  const vpScroll = $('#vp-scroll');

  // Status
  const statusDot = $('#status-dot');
  const statusText = $('#status-text');

  /* ---------------------------------------------------------------- */
  /*  State                                                            */
  /* ---------------------------------------------------------------- */
  let activeMode = null;
  let localMeasurements = [];
  let localGuides = [];
  let gridVisible = false;

  const TOOL_HINTS = {
    ruler: 'Click and drag to measure distances. Right-click labels to delete.',
    inspector: 'Hover elements to inspect. Click to pin.',
    grid: 'Grid overlay active. Use settings to configure.',
    guides: 'Click to place vertical guides. Shift+click for horizontal. Double-click guide label to remove.',
    spacing: 'Click first element, then second to measure the gap between them.'
  };

  /* ---------------------------------------------------------------- */
  /*  Initialization                                                   */
  /* ---------------------------------------------------------------- */
  async function init() {
    // Load saved settings
    const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
    if (response?.settings) {
      applySettings(response.settings);
    }

    // Load saved measurements
    const measResponse = await chrome.runtime.sendMessage({ type: 'GET_MEASUREMENTS' });
    if (measResponse?.measurements) {
      localMeasurements = measResponse.measurements;
      renderMeasurements();
    }

    // Detect system dark mode
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.body.classList.add('dark');
      themeIcon.textContent = '☀️';
    }

    // Track open
    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackOpen().catch(() => {});
    }

    setStatus('Ready', false);
  }

  function applySettings(s) {
    if (s.unit) unitSelect.value = s.unit;
    if (s.rootFontSize) rootFontSize.value = s.rootFontSize;
    if (s.gridSpacing) gridSpacing.value = s.gridSpacing;
    if (s.gridColumns !== undefined) gridColumns.value = s.gridColumns;
    if (s.gridColor) gridColor.value = s.gridColor;
    if (s.guideColor) guideColor.value = s.guideColor;
    if (s.snapToGrid !== undefined) snapToggle.checked = s.snapToGrid;
    if (s.activeMode) {
      activeMode = s.activeMode;
      updateToolUI(activeMode);
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Tool Mode Switching                                              */
  /* ---------------------------------------------------------------- */
  toolBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;

      if (mode === 'grid') {
        // Grid is a toggle, not a mode
        gridVisible = !gridVisible;
        chrome.runtime.sendMessage({ type: 'TOGGLE_GRID' });
        btn.classList.toggle('active', gridVisible);
        toolHint.textContent = gridVisible ? TOOL_HINTS.grid : 'Grid overlay hidden';
        setStatus(gridVisible ? 'Grid visible' : 'Grid hidden', false);

        if (typeof EngagementTracker !== 'undefined') {
          EngagementTracker.trackFeature('toggle_grid').catch(() => {});
        }
        return;
      }

      const newMode = (activeMode === mode) ? null : mode;
      activeMode = newMode;

      chrome.runtime.sendMessage({ type: 'SET_MODE', mode: newMode });
      updateToolUI(newMode);
    });
  });

  function updateToolUI(mode) {
    toolBtns.forEach(btn => {
      if (btn.dataset.mode !== 'grid') {
        btn.classList.toggle('active', btn.dataset.mode === mode);
      }
    });

    toolHint.textContent = mode ? TOOL_HINTS[mode] : 'Select a tool to start measuring';

    // Show/hide inspector panel
    inspectorPanel.style.display = (mode === 'inspector' || mode === 'spacing') ? 'block' : 'none';

    // Status
    if (mode) {
      const labels = { ruler: 'Ruler', inspector: 'Inspector', guides: 'Guides', spacing: 'Spacing' };
      setStatus(`${labels[mode] || mode} active`, true);
    } else {
      setStatus('Ready', false);
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Theme Toggle                                                     */
  /* ---------------------------------------------------------------- */
  themeToggle.addEventListener('click', () => {
    document.body.classList.toggle('dark');
    const isDark = document.body.classList.contains('dark');
    themeIcon.textContent = isDark ? '☀️' : '🌙';

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('toggle_dark_mode').catch(() => {});
    }
  });

  /* ---------------------------------------------------------------- */
  /*  Settings Handlers                                                */
  /* ---------------------------------------------------------------- */
  function sendSettings() {
    const s = {
      unit: unitSelect.value,
      rootFontSize: parseInt(rootFontSize.value) || 16,
      gridSpacing: parseInt(gridSpacing.value) || 8,
      gridColumns: parseInt(gridColumns.value) || 12,
      gridColor: gridColor.value,
      guideColor: guideColor.value,
      snapToGrid: snapToggle.checked
    };
    chrome.runtime.sendMessage({ type: 'UPDATE_SETTINGS', settings: s });

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('change_settings').catch(() => {});
    }
  }

  unitSelect.addEventListener('change', () => {
    sendSettings();
    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('change_unit').catch(() => {});
    }
  });

  [rootFontSize, gridSpacing, gridColumns].forEach(input => {
    input.addEventListener('change', sendSettings);
  });

  [gridColor, guideColor].forEach(input => {
    input.addEventListener('input', sendSettings);
  });

  snapToggle.addEventListener('change', sendSettings);

  /* ---------------------------------------------------------------- */
  /*  Measurements Rendering                                           */
  /* ---------------------------------------------------------------- */
  function renderMeasurements() {
    if (localMeasurements.length === 0) {
      measurementsList.innerHTML = '';
      measurementsList.appendChild(emptyMeasurements);
      emptyMeasurements.style.display = 'block';
      return;
    }

    emptyMeasurements.style.display = 'none';
    measurementsList.innerHTML = '';

    // Show most recent first
    const reversed = [...localMeasurements].reverse();
    reversed.forEach(m => {
      const item = document.createElement('div');
      item.className = 'measurement-item';
      item.setAttribute('role', 'listitem');
      item.tabIndex = 0;

      const typeEmoji = {
        ruler: '📏',
        inspect: '🔍',
        spacing: '↔️'
      };

      const meta = m.page || '';
      const time = new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      item.innerHTML = `
        <div class="measurement-left">
          <span class="measurement-type">${typeEmoji[m.type] || '📏'}</span>
          <div>
            <div class="measurement-value">${escapeHtml(m.label)}</div>
            <div class="measurement-meta">${escapeHtml(meta)} · ${time}</div>
          </div>
        </div>
        <button class="measurement-delete" title="Delete" aria-label="Delete measurement">✕</button>
      `;

      // Click to highlight on page
      item.addEventListener('click', (e) => {
        if (e.target.classList.contains('measurement-delete')) return;
        chrome.runtime.sendMessage({ type: 'HIGHLIGHT_MEASUREMENT', measurementId: m.id });
      });

      // Delete button
      item.querySelector('.measurement-delete').addEventListener('click', (e) => {
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: 'REMOVE_MEASUREMENT', measurementId: m.id });
        localMeasurements = localMeasurements.filter(x => x.id !== m.id);
        renderMeasurements();

        if (typeof EngagementTracker !== 'undefined') {
          EngagementTracker.trackFeature('remove_measurement').catch(() => {});
        }
      });

      // Keyboard support
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          chrome.runtime.sendMessage({ type: 'HIGHLIGHT_MEASUREMENT', measurementId: m.id });
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          chrome.runtime.sendMessage({ type: 'REMOVE_MEASUREMENT', measurementId: m.id });
          localMeasurements = localMeasurements.filter(x => x.id !== m.id);
          renderMeasurements();
        }
      });

      measurementsList.appendChild(item);
    });
  }

  /* ---------------------------------------------------------------- */
  /*  Guides Rendering                                                 */
  /* ---------------------------------------------------------------- */
  function renderGuides() {
    guidesCount.textContent = localGuides.length;

    if (localGuides.length === 0) {
      guidesList.innerHTML = '';
      guidesList.appendChild(emptyGuides);
      emptyGuides.style.display = 'block';
      return;
    }

    emptyGuides.style.display = 'none';
    guidesList.innerHTML = '';

    localGuides.forEach(g => {
      const item = document.createElement('div');
      item.className = 'guide-item';
      item.setAttribute('role', 'listitem');

      const dirLabel = g.direction === 'horizontal' ? 'H' : 'V';
      const posLabel = g.direction === 'horizontal' ? `y: ${Math.round(g.position)}` : `x: ${Math.round(g.position)}`;

      item.innerHTML = `
        <div class="guide-info">
          <span class="guide-dir">${dirLabel}</span>
          <span class="guide-pos">${posLabel}</span>
        </div>
      `;

      guidesList.appendChild(item);
    });
  }

  /* ---------------------------------------------------------------- */
  /*  Action Buttons                                                   */
  /* ---------------------------------------------------------------- */
  exportBtn.addEventListener('click', () => {
    if (localMeasurements.length === 0) return;

    const data = JSON.stringify(localMeasurements, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `pixelruler-measurements-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);

    setStatus('Measurements exported', false);

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('export_measurements').catch(() => {});
    }
  });

  copyAllBtn.addEventListener('click', () => {
    if (localMeasurements.length === 0) return;

    const text = localMeasurements
      .map(m => `${m.type}: ${m.label} (${m.page || 'unknown'})`)
      .join('\n');

    navigator.clipboard.writeText(text).then(() => {
      copyAllBtn.textContent = '✓';
      setTimeout(() => { copyAllBtn.textContent = '📋'; }, 1500);
      setStatus('All measurements copied', false);
    }).catch(() => {});

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('copy_value').catch(() => {});
    }
  });

  clearBtn.addEventListener('click', () => {
    if (localMeasurements.length === 0) return;
    localMeasurements = [];
    renderMeasurements();
    chrome.runtime.sendMessage({ type: 'CLEAR_ALL' });
    chrome.runtime.sendMessage({ type: 'CLEAR_STORED_MEASUREMENTS' });
    setStatus('All measurements cleared', false);

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('clear_all').catch(() => {});
    }
  });

  clearGuidesBtn.addEventListener('click', () => {
    localGuides = [];
    renderGuides();
    chrome.runtime.sendMessage({ type: 'CLEAR_GUIDES' });
    setStatus('All guides cleared', false);

    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.trackFeature('clear_guides').catch(() => {});
    }
  });

  /* ---------------------------------------------------------------- */
  /*  Message Listener (from Background / Content)                     */
  /* ---------------------------------------------------------------- */
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message._fromBackground) return;

    switch (message.type) {
      case 'MEASUREMENT_ADDED':
        localMeasurements.push(message.measurement);
        renderMeasurements();
        break;

      case 'MEASUREMENTS_CLEARED':
        localMeasurements = [];
        renderMeasurements();
        break;

      case 'MODE_CHANGED':
        activeMode = message.mode;
        updateToolUI(message.mode);
        break;

      case 'ELEMENT_INSPECTED':
        renderInspectorInfo(message.element);
        break;

      case 'VIEWPORT_UPDATE':
        updateViewport(message.viewport);
        break;

      case 'GUIDE_PLACED':
        localGuides.push(message.guide);
        renderGuides();
        break;

      case 'GUIDE_REMOVED':
        localGuides = localGuides.filter(g => g.id !== message.guideId);
        renderGuides();
        break;
    }
  });

  /* ---------------------------------------------------------------- */
  /*  Inspector Info Rendering                                         */
  /* ---------------------------------------------------------------- */
  function renderInspectorInfo(el) {
    if (!el) {
      inspectorBody.innerHTML = '<p class="empty-state">Hover over an element to inspect it</p>';
      return;
    }

    const selector = `${el.tag}${el.id ? '#' + el.id : ''}${el.classes ? '.' + el.classes : ''}`;
    const marginStr = formatBoxModel(el.margin);
    const paddingStr = formatBoxModel(el.padding);
    const borderStr = formatBoxModel(el.border);

    inspectorBody.innerHTML = `
      <div class="inspector-info">
        <div class="tag-name">${escapeHtml(selector.substring(0, 50))}</div>
        <div class="dim-value">${el.width} × ${el.height} px</div>
        <div class="margin-value">margin: ${marginStr}</div>
        <div class="padding-value">padding: ${paddingStr}</div>
        <div class="position-value">top: ${el.position.top}  left: ${el.position.left}</div>
      </div>
    `;
  }

  function formatBoxModel(box) {
    if (!box) return '0';
    const { top, right, bottom, left } = box;
    if (top === right && right === bottom && bottom === left) return `${top}px`;
    if (top === bottom && left === right) return `${top}px ${right}px`;
    return `${top} ${right} ${bottom} ${left}`;
  }

  /* ---------------------------------------------------------------- */
  /*  Viewport Update                                                  */
  /* ---------------------------------------------------------------- */
  function updateViewport(vp) {
    if (!vp) return;
    vpWidth.textContent = `${vp.width}px`;
    vpHeight.textContent = `${vp.height}px`;
    vpDpr.textContent = `${vp.dpr}x`;
    vpScroll.textContent = `${Math.round(vp.scrollX)}, ${Math.round(vp.scrollY)}`;
  }

  /* ---------------------------------------------------------------- */
  /*  Status Bar                                                       */
  /* ---------------------------------------------------------------- */
  function setStatus(text, isActive) {
    statusText.textContent = text;
    statusDot.classList.toggle('active', isActive);
  }

  /* ---------------------------------------------------------------- */
  /*  Utility                                                          */
  /* ---------------------------------------------------------------- */
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  /* ---------------------------------------------------------------- */
  /*  Start                                                            */
  /* ---------------------------------------------------------------- */
  init();
})();
