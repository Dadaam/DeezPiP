# DeezPiP

A Firefox extension that creates a floating popup window for Deezer with synchronized lyrics, full playback controls, and dynamic album-art theming.

## What it does

DeezPiP gives you a compact, always-accessible mini-player for Deezer. It sits on top of your other windows (via your OS window manager) and lets you control your music without switching tabs.

**Playback** — play/pause, skip, shuffle, seekable progress bar, volume slider

**Lyrics** — real-time synchronized lyrics with active line highlighting, interlude animations, and an experimental karaoke mode with per-word highlighting

**Library** — favorite tracks, add to any playlist (with search), switch between playlists via the source picker

**Theming** — accent color dynamically extracted from album art, blurred cover background, adjustable opacity

## Install

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on** and select `manifest.json`
3. Open Deezer, play a track, click the toolbar icon (or press `Alt+P`)

## Quick Reference

| Action | How |
|---|---|
| Play / Pause | Center button or `Space` |
| Seek | Click anywhere on the progress bar |
| Volume | Click speaker icon → adjust slider |
| Favorite | Click heart icon |
| Add to playlist | Click `+` → search → click playlist |
| Switch source | Click "Playing From" banner |
| Toggle lyrics | Click "Lyrics" pill |
| Reload lyrics | Click ↻ next to Lyrics pill |
| Expand cover | Click album art |
| Settings | Click `⋯` in header |
| Close | Click `✕` or `Escape` |

## Documentation

See **[docs/FEATURES.md](docs/FEATURES.md)** for detailed documentation of every feature, including technical implementation details and the security boundaries crossed to make seek and volume work.

## Architecture

```
┌──────────── Deezer tab ────────────┐
│  content.js ──CustomEvent──► inject.js
│  (isolated)    cloneInto()   (page ctx)
│  DOM scraping                audio.* APIs
└──────────┬─────────────────────────┘
           │ messages
    background.js  (relay)
           │ messages
    pip.js / pip.html / pip.css  (popup)
```

DeezPiP uses four layers to bridge Firefox's content script isolation and Deezer's architecture:

- **content.js** scrapes Deezer's DOM for track info, lyrics, and player state
- **inject.js** runs in Deezer's page context, captures the off-DOM `<audio>` element via a `HTMLMediaElement.prototype.play` monkey-patch, and handles seek/volume
- **background.js** relays messages between content and popup, manages the popup window
- **pip.js** renders the UI and handles user interactions

## Notable Challenges

Deezer creates its audio element with `new Audio()` without ever inserting it into the DOM, making it invisible to `document.querySelector`. The seek feature required monkey-patching `HTMLMediaElement.prototype.play` to capture a reference to this off-DOM audio element — effectively a prototype pollution → object leak → state manipulation chain, all running in the page's JavaScript context via an injected script.

See [docs/FEATURES.md § Progress Bar](docs/FEATURES.md#progress-bar-seek) for the full technical breakdown.

## License

MIT
