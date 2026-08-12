/**
 * PixelRuler — Background Service Worker
 * Manages extension lifecycle, side panel, context menus, message relay,
 * keyboard commands, and state coordination.
 */

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */
const MODES = ['ruler', 'inspector', 'grid', 'guides', 'spacing'];
const DEFAULT_SETTINGS = {
  unit: 'px',
  rootFontSize: 16,
  gridSpacing: 8,
  gridColumns: 12,
  gridColor: '#4F46E5',
  gridOpacity: 0.15,
  snapToGrid: true,
  showMagnifier: true,
  guideColor: '#EF4444',
  activeMode: null,
  darkMode: false
};

/* ------------------------------------------------------------------ */
/*  Installation & Onboarding                                          */
/* ------------------------------------------------------------------ */
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
    chrome.storage.local.set({
      pixelruler_settings: DEFAULT_SETTINGS,
      pixelruler_measurements: [],
      pixelruler_installed: Date.now()
    });
  }

  // Create context menus
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'pixelruler-measure',
      title: 'Measure element',
      contexts: ['all']
    });
    chrome.contextMenus.create({
      id: 'pixelruler-grid',
      title: 'Toggle grid',
      contexts: ['all']
    });
    chrome.contextMenus.create({
      id: 'pixelruler-guide',
      title: 'Place guide here',
      contexts: ['all']
    });
    chrome.contextMenus.create({
      id: 'pixelruler-separator',
      type: 'separator',
      contexts: ['all']
    });
    chrome.contextMenus.create({
      id: 'pixelruler-clear',
      title: 'Clear all measurements',
      contexts: ['all']
    });
  });
});

/* ------------------------------------------------------------------ */
/*  Action Click → Open Side Panel                                     */
/* ------------------------------------------------------------------ */
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (err) {
    console.warn('[PixelRuler] Could not open side panel:', err.message);
  }
});

/* ------------------------------------------------------------------ */
/*  Context Menus                                                      */
/* ------------------------------------------------------------------ */
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  try {
    switch (info.menuItemId) {
      case 'pixelruler-measure':
        await sendToContent(tab.id, { type: 'SET_MODE', mode: 'inspector' });
        await sendToSidePanel(tab.id, { type: 'MODE_CHANGED', mode: 'inspector' });
        break;
      case 'pixelruler-grid':
        await sendToContent(tab.id, { type: 'TOGGLE_GRID' });
        break;
      case 'pixelruler-guide':
        await sendToContent(tab.id, {
          type: 'PLACE_GUIDE',
          x: info.pageX || 0,
          y: info.pageY || 0
        });
        break;
      case 'pixelruler-clear':
        await sendToContent(tab.id, { type: 'CLEAR_ALL' });
        await sendToSidePanel(tab.id, { type: 'MEASUREMENTS_CLEARED' });
        break;
    }
  } catch (err) {
    console.warn('[PixelRuler] Context menu action failed:', err.message);
  }
});

/* ------------------------------------------------------------------ */
/*  Keyboard Commands                                                  */
/* ------------------------------------------------------------------ */
chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  const modeMap = {
    'toggle-ruler': 'ruler',
    'toggle-inspector': 'inspector',
    'toggle-grid': 'grid'
  };

  const mode = modeMap[command];
  if (!mode) return;

  try {
    if (mode === 'grid') {
      await sendToContent(tab.id, { type: 'TOGGLE_GRID' });
    } else {
      const { pixelruler_settings: settings } = await chrome.storage.local.get('pixelruler_settings');
      const newMode = (settings?.activeMode === mode) ? null : mode;
      await sendToContent(tab.id, { type: 'SET_MODE', mode: newMode });
      await sendToSidePanel(tab.id, { type: 'MODE_CHANGED', mode: newMode });
      await chrome.storage.local.set({
        pixelruler_settings: { ...(settings || DEFAULT_SETTINGS), activeMode: newMode }
      });
    }
  } catch (err) {
    console.warn('[PixelRuler] Command handler error:', err.message);
  }
});

/* ------------------------------------------------------------------ */
/*  Message Relay — Content ↔ Side Panel                               */
/* ------------------------------------------------------------------ */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch((err) => {
    console.warn('[PixelRuler] Message handler error:', err.message);
    sendResponse({ error: err.message });
  });
  return true; // keep async channel open
});

async function handleMessage(message, sender) {
  const { type } = message;

  switch (type) {
    /* ---------- From Side Panel → Content Script ---------- */
    case 'SET_MODE': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        await sendToContent(tab.id, message);
        const { pixelruler_settings: s } = await chrome.storage.local.get('pixelruler_settings');
        await chrome.storage.local.set({
          pixelruler_settings: { ...(s || DEFAULT_SETTINGS), activeMode: message.mode }
        });
      }
      return { ok: true };
    }

    case 'UPDATE_SETTINGS': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) await sendToContent(tab.id, message);
      const { pixelruler_settings: s } = await chrome.storage.local.get('pixelruler_settings');
      await chrome.storage.local.set({
        pixelruler_settings: { ...(s || DEFAULT_SETTINGS), ...message.settings }
      });
      return { ok: true };
    }

    case 'TOGGLE_GRID':
    case 'CLEAR_ALL':
    case 'CLEAR_GUIDES':
    case 'REMOVE_MEASUREMENT':
    case 'HIGHLIGHT_MEASUREMENT':
    case 'PLACE_GUIDE': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) await sendToContent(tab.id, message);
      return { ok: true };
    }

    case 'GET_SETTINGS': {
      const { pixelruler_settings } = await chrome.storage.local.get('pixelruler_settings');
      return { settings: pixelruler_settings || DEFAULT_SETTINGS };
    }

    case 'GET_MEASUREMENTS': {
      const { pixelruler_measurements } = await chrome.storage.local.get('pixelruler_measurements');
      return { measurements: pixelruler_measurements || [] };
    }

    /* ---------- From Content Script → Side Panel ---------- */
    case 'MEASUREMENT_ADDED': {
      const { pixelruler_measurements: list } = await chrome.storage.local.get('pixelruler_measurements');
      const measurements = list || [];
      measurements.push(message.measurement);
      // Keep last 500 measurements
      if (measurements.length > 500) measurements.splice(0, measurements.length - 500);
      await chrome.storage.local.set({ pixelruler_measurements: measurements });

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        await sendToSidePanel(tab.id, {
          type: 'MEASUREMENT_ADDED',
          measurement: message.measurement
        });
      }
      return { ok: true };
    }

    case 'VIEWPORT_UPDATE':
    case 'ELEMENT_INSPECTED':
    case 'MODE_CHANGED':
    case 'GUIDE_PLACED':
    case 'GUIDE_REMOVED': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) await sendToSidePanel(tab.id, message);
      return { ok: true };
    }

    case 'CLEAR_STORED_MEASUREMENTS': {
      await chrome.storage.local.set({ pixelruler_measurements: [] });
      return { ok: true };
    }

    default:
      return { ok: false, reason: 'unknown message type' };
  }
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
async function sendToContent(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    // Content script may not be loaded yet
    console.debug('[PixelRuler] sendToContent:', err.message);
  }
}

async function sendToSidePanel(tabId, message) {
  try {
    // Side panel listens via runtime.onMessage
    // We broadcast and let the side panel filter
    await chrome.runtime.sendMessage({ ...message, _fromBackground: true });
  } catch (err) {
    // Side panel may not be open
    console.debug('[PixelRuler] sendToSidePanel:', err.message);
  }
}
