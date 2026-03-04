# DeezPiP — Feature Documentation

Detailed documentation for every feature of the DeezPiP popup window.

---

## Popup Layout

The popup is a 380×610px (lyrics mode) or 380×340px (compact mode) floating window with the following sections from top to bottom:

1. **Header** — drag handle, settings button, close button
2. **Playing From** — clickable source context
3. **Track** — cover art, title, artist, action buttons
4. **Controls** — previous, play/pause, next
5. **Progress bar** — seekable, with elapsed and remaining time
6. **Lyrics toggle** — Lyrics pill button + reload button
7. **Lyrics panel** — synchronized scrolling lyrics

---

## Playback Controls

### Play / Pause
The center button in the controls row. Toggles playback by clicking Deezer's native `play_button_play` / `play_button_pause` elements. Keyboard shortcut: **Space** (when the popup body is focused).

### Previous / Next
Skip buttons that trigger Deezer's `previous_track_button` and `next_track_button`.

### Shuffle
Located in the track actions row (next to the heart and + buttons). Toggles Deezer's shuffle mode by clicking `shuffle_play_button_off` / `shuffle_play_button_on`. Lights up in accent color when active.

---

## Progress Bar (Seek)

Click anywhere on the progress bar to jump to that position in the track. The bar expands from 5px to 7px on hover for easier targeting.

### Technical implementation

This was the hardest feature to implement due to Deezer's architecture:

1. **Deezer creates its `<audio>` element off-DOM** — `new Audio()` is called in JavaScript but the element is never appended to `document`. This means `document.querySelector("audio")` returns `null`.

2. **React's controlled inputs ignore programmatic changes** — Deezer's progress bar `<input type="range">` is a React controlled component. Setting `.value` and dispatching `input`/`change` events has no effect because React's internal `_valueTracker` detects no change.

3. **Content scripts run in an isolated world** — Firefox wraps DOM elements in Xray wrappers, making React internals (`_valueTracker`, `__reactFiber`) inaccessible from content scripts.

The solution uses a three-layer architecture:

- **`content.js`** receives the seek command from the popup and dispatches a `CustomEvent("deezpip-seek")` with `cloneInto()` to make the detail accessible across security boundaries.
- **`inject.js`** is loaded via `<script src>` injection and runs in Deezer's page context. On load, it monkey-patches `HTMLMediaElement.prototype.play` to capture the off-DOM audio element when Deezer calls `.play()`.
- When a seek event arrives, `inject.js` simply sets `capturedAudio.currentTime = (percent / 100) * duration`.

---

## Volume Control

A speaker icon in the track actions row. Click to toggle a floating slider popup.

- **Compact mode** (cover small): horizontal slider appears below the button
- **Expanded mode** (cover large): vertical slider appears to the left of the button

The popup uses `position: fixed` with coordinates calculated from `getBoundingClientRect()` to escape the parent's `overflow: hidden`. The slider fill track is rendered via `::moz-range-progress` (Firefox) and a dynamic JS gradient (WebKit fallback).

### Technical implementation

Volume uses the same `inject.js` → captured `<audio>` approach as seek. Setting `audio.volume` (0.0–1.0) directly changes Deezer's playback volume. Deezer's UI slider updates reactively through its own `volumechange` event listener.

---

## Favorite (Heart)

Toggles the current track as a favorite by clicking Deezer's `add_to_favorite_button_off` / `add_to_favorite_button_on`. The heart icon fills red when active.

---

## Add to Playlist

Click the **+** button to open a full-screen overlay with a searchable list of playlists.

### How it works

1. The overlay displays playlists scraped from Deezer's sidebar (`a.playlist-item` elements), showing cover art and name for each.
2. A search bar filters playlists in real-time by name.
3. Clicking a playlist triggers the following automation on the Deezer page:
   - Clicks Deezer's native `+` button (`[data-testid="add_to_playlist_button"]`)
   - Waits for the dropdown to appear and locates the search input with `placeholder="Rechercher"` (exact match — important because the page may have multiple searchboxes)
   - Types the playlist name into the dropdown's search input
   - Finds and clicks the matching result element
   - Closes the dropdown
4. Visual feedback: the playlist item turns green with "Added!", the + button does a 180° spin animation, and the overlay closes after 800ms.

---

## Source Picker (Playing From)

Click on the **"PLAYING FROM"** banner at the top to open an overlay listing available playlists. Click any playlist to navigate to it and start playback.

### How it works

- Uses the same overlay component as Add to Playlist, but in "source" mode
- Clicking a playlist finds the matching sidebar link and triggers a click (SPA navigation)
- After navigation, retries clicking `[data-testid="playlist-play_small-button"]` up to 5 times with increasing delays (800ms–3200ms) to handle page load time

---

## Lyrics

### Synchronized display
Lyrics are scraped from Deezer's lyrics panel (`.player-lyrics-full`) every 350ms. The active line is detected by finding the CSS class transition between past and future lines, or by detecting mixed word-level span classes.

### Auto-scroll
The lyrics panel automatically scrolls to keep the active line in the upper third of the view. Scrolling is disabled during interludes to prevent jitter.

### Interlude animation
When no line is active (instrumental sections), bouncing dots appear at the estimated position in the lyrics. The dot position is frozen on interlude entry to prevent DOM moves and CSS animation restarts.

### Karaoke mode (beta)
Enable in settings. Increases the poll rate from 350ms to 150ms and highlights individual words as they're sung, using Deezer's per-word `<span>` elements. Not all tracks support word-level data.

### Reload button
The circular arrow next to the Lyrics pill. Clicking it explicitly opens Deezer's lyrics panel if it was closed, triggering a fresh lyrics load. Useful when lyrics fail to appear after a track change.

### Toggle
The Lyrics pill button shows/hides the lyrics panel in the popup. When auto-resize is enabled, the popup window resizes between 610px (lyrics) and 340px (compact).

---

## Cover Art

Click the album cover to toggle between compact (50×50px inline) and expanded (180×180px centered) modes. In expanded mode, the action buttons (heart, +, shuffle, volume) stack vertically on the right side.

---

## Dynamic Accent Color

The popup's accent color is extracted from the album cover art.

### Algorithm
1. Album cover is drawn to a 32×32 `<canvas>`
2. Each pixel is converted to HSL. Pixels with low saturation (<0.15) or extreme lightness (<0.06 or >0.94) are discarded
3. Remaining pixels vote for their hue, weighted by saturation × distance from mid-lightness
4. Hue histogram is smoothed (±8° window) and the peak is selected
5. If fewer than 3 pixels pass the filter (e.g. B&W covers), a default purple accent (`hsl(263, 70%, 68%)`) is applied

The accent color is applied to progress bar gradients, active lyrics glow, button highlights, and the Lyrics pill.

---

## Background

The album cover is displayed full-bleed behind the UI with `blur(50px) brightness(0.28) saturate(1.8)`, overlaid with a vertical gradient for readability. Background opacity is adjustable in settings (30%–100%).

---

## Settings

Open via the three-dot menu button in the header. A bottom sheet slides up with:

- **Background opacity** — Slider (30%–100%)
- **Auto-resize window** — Checkbox. When on, toggling lyrics resizes the popup height
- **Lyrics enabled by default** — Checkbox. Sets whether lyrics are shown when the popup opens
- **Karaoke mode (beta)** — Checkbox. Enables per-word highlighting

Settings persist via `browser.storage.local`.

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Play / Pause |
| `Escape` | Close overlay → close settings → close popup |
| `Alt+P` | Toggle popup open/close (from Deezer tab) |

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Deezer tab                       │
│                                                     │
│  ┌──────────┐    CustomEvent     ┌──────────────┐  │
│  │content.js│ ──────────────────►│  inject.js   │  │
│  │(isolated) │   cloneInto()     │(page context)│  │
│  │          │◄── DOM scraping ──►│ audio.* APIs │  │
│  └────┬─────┘                    └──────────────┘  │
│       │                                             │
└───────┼─────────────────────────────────────────────┘
        │ browser.runtime.sendMessage
        ▼
┌──────────────┐
│background.js │  message relay + window management
└──────┬───────┘
       │ browser.runtime.sendMessage
       ▼
┌──────────────┐
│   pip.js     │  popup UI rendering
│   pip.html   │
│   pip.css    │
└──────────────┘
```

### File roles

| File | Context | Role |
|---|---|---|
| `content.js` | Deezer tab (isolated) | Scrapes DOM, relays commands, polls every 350ms |
| `inject.js` | Deezer tab (page) | Captures off-DOM audio, handles seek/volume |
| `background.js` | Extension background | Routes messages, manages popup window |
| `pip.js` | Popup window | Renders UI, handles user interaction |
| `pip.html` | Popup window | Markup |
| `pip.css` | Popup window | Styles |
| `icons.js` | Popup window | SVG icon library |

### Security boundaries crossed

1. **Content script isolation** — Firefox runs content scripts in a separate JS world with Xray wrappers on DOM elements
2. **Xray wrappers** — React's `_valueTracker` and `__reactFiber` properties are invisible to content scripts
3. **CustomEvent detail** — Objects passed from content script to page context are wrapped; `cloneInto(obj, window)` is required
4. **Off-DOM audio capture** — Deezer's `<audio>` element is created with `new Audio()` and never inserted into the DOM, requiring a `HTMLMediaElement.prototype.play` monkey-patch to obtain a reference

---

## Stability

### Track-change cooldown
When a new track is detected, `content.js` enters a 1.5s cooldown during which lyrics scraping returns empty data. This prevents reading Deezer's DOM while React is mid-render (which previously caused `TypeError: can't access property "words"` crashes in Deezer's `route-naboo` bundle).

### Debounced MutationObserver
The lyrics panel `MutationObserver` is debounced at 50ms (300ms during cooldown) to prevent cascading `sendData()` calls when Deezer makes multiple rapid DOM mutations.

### Safe DOM access
All DOM queries in `content.js` are wrapped in a `safe()` helper (or `try/catch`) to prevent content script crashes from cascading into Deezer.
