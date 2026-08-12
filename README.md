# PixelRuler: Screen Measure & Design Spacing Tool

📏 Pixel-perfect measurement tools for Chrome. Measure distances, inspect element dimensions, overlay alignment grids, and place Photoshop-style guides — all directly on any webpage.

## Features

### 📏 Ruler Mode
- Click and drag to draw persistent measurement lines on any webpage
- Pixel-perfect crosshair cursor with guide lines extending to page edges
- Snap-to-grid alignment (multiples of 4px/8px)
- Color-coded lines with interactive dimension labels
- Click any measurement label to copy the value to clipboard
- Right-click labels to delete individual measurements

### 🔍 Element Inspector
- Hover any element to see its complete box model visualization
- Displays: width × height, margins (orange), padding (green), borders (yellow)
- Element tag, class, and ID shown in a tooltip
- Click to pin an inspection so it stays visible
- Position (top/left from viewport) included

### 📐 Grid Overlay
- Configurable pixel grid overlay on any page
- Adjustable spacing: 8px, 16px, 24px, 32px, or any custom value
- Column grid mode (12 or 16 columns)
- Customizable color and opacity
- Major/minor grid line distinction

### 📌 Guide Lines
- Place horizontal (Shift+click) and vertical (click) guides
- Drag guide labels to reposition
- Position labels displayed on each guide
- Double-click label to remove a guide
- Customizable guide color

### ↔️ Spacing Tool
- Click first element, then second to measure the gap between them
- Displays horizontal or vertical spacing as a red connecting line
- Perfect for verifying margin/padding consistency across elements

### 🔄 Unit Switching
- Toggle between px, rem, %, vw, and vh
- Configurable root font size for accurate rem calculations
- All measurements update instantly when switching units

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+Shift+M` (`Cmd+Shift+M` on Mac) | Open PixelRuler side panel |
| `Alt+R` | Toggle ruler mode |
| `Alt+I` | Toggle element inspector |
| `Alt+G` | Toggle grid overlay |
| `Esc` | Deactivate current tool |

## Side Panel

The side panel provides:
- **Tool controls** — switch between measurement modes
- **Settings** — configure units, grid spacing, colors, snap-to-grid
- **Measurement history** — all measurements with timestamps and source pages
- **Guide management** — track and manage placed guides
- **Viewport info** — live viewport dimensions, DPR, and scroll position
- **Export** — download measurements as JSON or copy to clipboard

## Installation

### From Chrome Web Store
1. Visit the [Chrome Web Store listing](#)
2. Click "Add to Chrome"
3. Complete the quick onboarding tour

### Developer Mode
1. Download or clone this repository
2. Open `chrome://extensions/`
3. Enable "Developer mode" (top-right toggle)
4. Click "Load unpacked" and select the `pixelruler/` folder
5. Pin the extension to your toolbar

## Privacy

PixelRuler makes **zero external network requests**. All measurements and settings are stored locally using Chrome's `chrome.storage.local` API. No data is ever collected, transmitted, or shared. See [PRIVACY.md](PRIVACY.md) for details.

## Technology

- **Manifest V3** — latest Chrome extension architecture
- **Shadow DOM** — overlay isolation prevents style conflicts with page content
- **Canvas API** — high-performance measurement rendering
- **Side Panel API** — persistent tool UI alongside the page
- **Zero dependencies** — no external libraries or frameworks

## License

MIT License. See repository for details.
