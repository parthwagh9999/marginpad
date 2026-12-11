# MarginPad — Persistent Side-Panel Markdown Scratchpad

> An instant, auto-saving Markdown notebook in Chrome's Side Panel with site-pinned notes, right-click clipping, and =sum math.

**Manifest V3 (`v1.0.0`)** · Local-First · Zero Login · Zero Tracking

![MarginPad Preview](docs/preview.png)

## Overview
Persistent auto-saving Markdown scratchpad in Chrome's Side Panel with page clipping and site-pinned notes. Built using `Chrome Side Panel, Background Service Worker` with `chrome.storage.local` persistence and zero external dependencies.

## Features
- Persistent Chrome Side Panel across every tab with note search & rename
- Multiple local notes with race-free auto-save and XSS-safe Markdown preview (headings, lists, code blocks, italics, checklists)
- Site-Linked Notes with automatic pinned-note switching & toolbar badge indicator
- Right-click any selected text on the web -> Send to MarginPad (with badge feedback)
- Smart inline `=sum` math helper + `.md` and JSON backup export/import + Clear Note / Clear All controls

## Reset & Data Controls
Dedicated recovery and reset actions are built into the UI so you can clear state cleanly at any point:

- `Clear Note`
- `Clear All`

## Permissions & Privacy
**Permissions declared in `manifest.json`:** `sidePanel, storage, activeTab, contextMenus, tabs`

- **`sidePanel`**: Hosts the extension workspace inside Chrome's native Side Panel.
- **`storage`**: Persists user preferences, rules, and local data inside `chrome.storage` without external servers.
- **`activeTab`**: Grants temporary access to the currently active tab solely upon explicit toolbar or shortcut invocation.
- **`contextMenus`**: Adds right-click browser context menu actions for quick workflows.
- **`tabs`**: Reads/manages open browser tabs, URLs, or titles only when performing user-initiated tab actions.

All data stays inside your browser profile. See [PRIVACY.md](PRIVACY.md).

## Install Locally (Developer Mode)
1. Clone or download this repository:
   ```bash
   git clone https://github.com/parthwagh9999/marginpad.git
   ```
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the cloned `marginpad` folder.

## Project Structure
```text
marginpad/
.gitignore
LICENSE.md
PRIVACY.md
README.md
background.js
manifest.json
docs/
  preview.png
icons/
  icon128.png
  icon16.png
  icon48.png
sidepanel/
  sidepanel.css
  sidepanel.html
  sidepanel.js
```

## License
Source-Available for **Personal, Non-Commercial Use Only**. See [LICENSE.md](LICENSE.md).
