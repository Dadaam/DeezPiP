/**
 * content.js — DeezPiP v4.1.1 — Deezer DOM scraper + controller
 *
 * v4: seek, volume, shuffle, playlist dropdown search, source navigation
 */

(() => {
  "use strict";

  const SEL = {
    player:       "#page_player",
    title:        '#page_player [data-testid="item_title"] a',
    artist:       '#page_player [data-testid="item_subtitle"] a',
    coverSmall:   '#page_player [data-testid="item_cover"] img',
    lyricsPanel:  ".player-lyrics-full",
    lyricsCover:  ".player-lyrics-full img.chakra-image",
    lyricsGroup:  '.player-lyrics-full [role="group"]',
    progressBar:  '[data-testid="progress_bar"]',
    elapsed:      '[data-testid="elapsed_time"]',
    remaining:    '[data-testid="remaining_time"]',
    btnNext:      '[data-testid="next_track_button"]',
    btnPrev:      '[data-testid="previous_track_button"]',
    btnPlay:      '[data-testid="play_button_play"]',
    btnPause:     '[data-testid="play_button_pause"]',
    btnFavOff:    '[data-testid="add_to_favorite_button_off"]',
    btnFavOn:     '#page_player [data-testid="HeartFilledIcon"]',
    btnLyrics:    '[data-testid="lyrics_button"]',
    btnAddPl:     '[data-testid="add_to_playlist_button"] button',
    btnShuffle:   '[data-testid*="shuffle_play_button"]',
    volumeInput:  '[data-testid="volume_menu_bar"]',
    volumeBtn:    '[data-testid="volume_button_default"], [data-testid*="volume_button"]',
    sidebarPl:    'a.playlist-item',
  };

  let pipOpen = false, pollTimer = null, observer = null;
  let lastTrackKey = "", pollRate = 350, karaokeMode = false;
  let debounceTimer = null;
  let trackCooldown = false; // Don't read lyrics during Deezer re-render

  /* ── Page-context bridge (inject.js) ──────────────────────── */

  // Content scripts run in an isolated world — no access to React internals.
  // inject.js runs in Deezer's page context and watches DOM attributes for commands.

  function injectPageScript() {
    try {
      const s = document.createElement("script");
      s.src = browser.runtime.getURL("inject.js");
      s.onload = () => s.remove();
      (document.head || document.documentElement).appendChild(s);
      console.log("[DeezPiP] inject.js loaded");
    } catch (e) {
      console.log("[DeezPiP] inject.js failed:", e);
    }
  }

  function seekTo(percent) {
    document.documentElement.dataset.deezpipCmd = JSON.stringify({ type: "seek", percent });
  }

  function setVolumeTo(volume) {
    document.documentElement.dataset.deezpipCmd = JSON.stringify({ type: "volume", volume });
  }

  const safe = (fn, fallback) => { try { return fn(); } catch (_) { return fallback; } };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function text(sel) {
    return safe(() => {
      const el = document.querySelector(sel);
      return el ? el.textContent.trim() : "";
    }, "");
  }

  function coverUrl() {
    return safe(() => {
      const img = document.querySelector(SEL.lyricsCover) || document.querySelector(SEL.coverSmall);
      return (img && img.src) ? img.src.replace(/\d+x\d+/, "500x500") : "";
    }, "");
  }

  function setNativeValue(el, val) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(el, val);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /* ── State readers ─────────────────────────────── */

  const isFavorited    = () => safe(() => !!document.querySelector(SEL.btnFavOn), false);
  const isPlaying      = () => safe(() => !!document.querySelector(SEL.btnPause), false);
  const isLyricsOpen   = () => safe(() => !!document.querySelector(SEL.lyricsPanel), false);
  const isShuffleOn    = () => safe(() => {
    const btn = document.querySelector(SEL.btnShuffle);
    return btn ? btn.getAttribute("data-testid") === "shuffle_play_button_on" : false;
  }, false);

  function getVolume() {
    return safe(() => {
      const inp = document.querySelector(SEL.volumeInput);
      return inp ? parseInt(inp.value) || 0 : -1;
    }, -1);
  }

  function getPlayingFrom() {
    return safe(() => text(SEL.artist) || "", "");
  }

  /* ── Playlist scraping (sidebar) ───────────────── */

  function scrapePlaylists() {
    return safe(() => {
      const items = document.querySelectorAll(SEL.sidebarPl);
      const list = [];
      items.forEach(el => {
        const href = el.getAttribute("href") || "";
        const nameEl = el.querySelector("p");
        const name = nameEl ? nameEl.textContent.trim() : "";
        const imgEl = el.querySelector("img");
        const img = imgEl ? imgEl.src : "";
        if (name && href) list.push({ name, href, img });
      });
      return list;
    }, []);
  }

  /* ── Add to playlist via dropdown search ───────── */

  async function doPlaylistSearch(searchInput, playlistName, addBtn) {
    // Type the playlist name
    searchInput.focus();
    setNativeValue(searchInput, "");
    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(150);
    setNativeValue(searchInput, playlistName);
    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(1000);

    // Walk up 5 levels from searchbox to the container
    let container = searchInput;
    for (let i = 0; i < 5; i++) {
      if (container.parentElement) container = container.parentElement;
    }
    console.log("[DeezPiP] playlist container:", container.tagName, container.className?.substring(0, 40), "kids:", container.children.length);

    const searchLower = playlistName.toLowerCase();
    let matched = null;

    // Strategy 1: direct children
    for (const kid of container.children) {
      if (kid.contains(searchInput)) continue;
      const txt = kid.textContent.trim();
      if (txt.toLowerCase().includes(searchLower) && txt.length < searchLower.length + 80) {
        matched = kid;
        console.log("[DeezPiP] playlist matched direct:", kid.tagName, kid.className?.substring(0, 30), txt.substring(0, 40));
        break;
      }
    }

    // Strategy 2: wildcard div scan
    if (!matched) {
      const allDivs = container.querySelectorAll("div");
      let bestMatch = null, bestLen = Infinity;
      for (const div of allDivs) {
        if (div.contains(searchInput) || searchInput.contains(div)) continue;
        const txt = div.textContent.trim();
        if (txt.toLowerCase().includes(searchLower) && txt.length < bestLen && txt.length > searchLower.length - 5) {
          bestMatch = div;
          bestLen = txt.length;
        }
      }
      if (bestMatch) {
        matched = bestMatch;
        console.log("[DeezPiP] playlist matched div:", matched.className?.substring(0, 30), matched.textContent.substring(0, 40));
      }
    }

    // Strategy 3: via play button
    if (!matched) {
      const playBtns = container.querySelectorAll('[data-testid="playlist-play_small-button"], button[aria-label*="couter"]');
      for (const btn of playBtns) {
        const parent = btn.closest("div");
        if (parent && parent.textContent.toLowerCase().includes(searchLower)) {
          matched = parent;
          console.log("[DeezPiP] playlist matched via play btn");
          break;
        }
      }
    }

    if (matched) {
      const clickTarget = matched.querySelector('button, a, [role="button"]') || matched;
      console.log("[DeezPiP] playlist clicking:", clickTarget.tagName, clickTarget.textContent?.substring(0, 30));
      clickTarget.click();
      await sleep(500);
      pressEscape();
      await sleep(150);
      const btn2 = document.querySelector(SEL.btnAddPl);
      if (btn2 && (btn2.getAttribute("data-active") !== null || btn2.classList.contains("is-active"))) btn2.click();
      return { ok: true };
    }

    console.log("[DeezPiP] playlist: no match for '" + playlistName + "'");
    addBtn.click();
    await sleep(100);
    return { ok: false, error: "Playlist non trouvée" };
  }

  async function addToPlaylist(playlistName) {
    try {
      // 1. Click Deezer's + button to open the dropdown
      const addBtn = document.querySelector(SEL.btnAddPl);
      if (!addBtn) return { ok: false, error: "Bouton + introuvable" };

      // If dropdown is already open (from a previous failed attempt), close it first
      const wasActive = addBtn.getAttribute("data-active") !== null || addBtn.classList.contains("is-active");
      if (wasActive) {
        addBtn.click();
        await sleep(300);
      }
      addBtn.click();
      await sleep(500);

      // 2. Find the DROPDOWN search input (not the playlist page searchbox!)
      // Dropdown searchbox has exact placeholder="Rechercher"
      // Playlist page has "Rechercher parmi les titres" — must NOT match that one
      const searchInput = await waitForEl('input[placeholder="Rechercher"], input[placeholder="Search"]', 3000);
      if (!searchInput) {
        // Fallback: find the last searchbox (dropdown is usually appended last)
        const allSB = document.querySelectorAll('input[role="searchbox"]');
        const lastSB = allSB.length > 0 ? allSB[allSB.length - 1] : null;
        if (!lastSB) {
          addBtn.click();
          return { ok: false, error: "Dropdown non trouvé" };
        }
        console.log("[DeezPiP] playlist: using last searchbox fallback:", lastSB.placeholder);
        return await doPlaylistSearch(lastSB, playlistName, addBtn);
      }
      console.log("[DeezPiP] playlist: found searchbox:", searchInput.placeholder);
      return await doPlaylistSearch(searchInput, playlistName, addBtn);

    } catch (e) {
      // Always try to close the dropdown
      safe(() => { const btn = document.querySelector(SEL.btnAddPl); if (btn) btn.click(); });
      return { ok: false, error: e.message || "Erreur" };
    }
  }

  function pressEscape() {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  }

  function waitForEl(selector, timeout = 2000) {
    return new Promise(resolve => {
      const el = document.querySelector(selector);
      if (el) return resolve(el);
      const obs = new MutationObserver(() => {
        const el = document.querySelector(selector);
        if (el) { obs.disconnect(); resolve(el); }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => { obs.disconnect(); resolve(null); }, timeout);
    });
  }

  /* ── Navigate to source ────────────────────────── */

  function navigateToSource(href) {
    safe(() => {
      const links = document.querySelectorAll(SEL.sidebarPl);
      for (const link of links) {
        if (link.getAttribute("href") === href) {
          link.click();
          // Re-inject after SPA navigation (page context may reset)
          setTimeout(injectPageScript, 500);
          // Retry clicking play button with increasing delays
          const tryPlay = (attempt) => {
            if (attempt > 5) return;
            setTimeout(() => {
              injectPageScript(); // re-inject at every retry to be safe
              const playBtn = document.querySelector('[data-testid="playlist-play_small-button"]');
              if (playBtn) {
                playBtn.click();
                setTimeout(() => { injectPageScript(); sendData(); }, 500);
              } else {
                tryPlay(attempt + 1);
              }
            }, 800 + attempt * 600);
          };
          tryPlay(0);
          return;
        }
      }
      // Fallback: direct nav
      window.location.href = href;
    });
  }

  /* ── Lyrics extraction ─────────────────────────── */

  function scrapeLyrics() {
    return safe(() => {
      const groups = document.querySelectorAll(SEL.lyricsGroup);
      const lyricGroups = Array.from(groups).filter(g => g.querySelector("p"));
      const panelOpen = isLyricsOpen();

      if (!lyricGroups.length) {
        return { lines: [], words: [], activeIndex: -1, available: panelOpen, interlude: false, interludePosition: -1 };
      }

      const lines = [], wordData = [];
      lyricGroups.forEach(group => {
        const p = group.querySelector("p");
        if (!p) return;
        const spans = p.querySelectorAll("span");
        const lineWords = [];
        let lineText;
        if (spans.length > 0) {
          lineText = Array.from(spans).map(s => s.textContent).join("").trim();
          spans.forEach(s => lineWords.push({ text: s.textContent, cls: s.className }));
        } else {
          lineText = p.textContent.trim();
        }
        if (!lineText) return;
        lines.push({ text: lineText, cls: group.className });
        wordData.push(lineWords);
      });

      if (!lines.length) return { lines: [], words: [], activeIndex: -1, available: true, interlude: false, interludePosition: -1 };

      let activeIndex = -1;
      if (!allSameClass(lines)) activeIndex = classTransition(lines);
      else activeIndex = wordHighlight(lyricGroups);

      const isInterlude = activeIndex < 0;
      let interludePosition = -1;
      if (isInterlude) {
        const prog = scrapeProgress();
        interludePosition = Math.max(0, Math.min(Math.floor((prog.percent / 100) * lines.length), lines.length));
      }

      let karaokeWords = [];
      if (karaokeMode && wordData.length > 0) karaokeWords = buildKaraoke(wordData, activeIndex, lines);

      return { lines: lines.map(l => l.text), words: karaokeWords, activeIndex, available: true, interlude: isInterlude, interludePosition };
    }, { lines: [], words: [], activeIndex: -1, available: false, interlude: false, interludePosition: -1 });
  }

  function buildKaraoke(wordData, activeIndex, lines) {
    const result = [];
    if (activeIndex < 0) {
      wordData.forEach(lw => result.push(lw.map(w => ({ text: w.text, sung: false }))));
      return result;
    }
    let sungCls = null;
    for (let i = 0; i <= activeIndex && i < wordData.length; i++) {
      if (wordData[i].length > 0) { sungCls = wordData[i][0].cls; break; }
    }
    wordData.forEach((lw, li) => {
      if (!lw.length) { result.push([{ text: lines[li]?.text || "", sung: li <= activeIndex }]); return; }
      result.push(lw.map(w => ({ text: w.text, sung: sungCls ? w.cls === sungCls : li <= activeIndex })));
    });
    return result;
  }

  function allSameClass(lines) { return lines.length < 2 || lines.every(l => l.cls === lines[0].cls); }

  function classTransition(lines) {
    if (lines.length < 2) return lines.length ? 0 : -1;
    const f = lines[0].cls;
    for (let i = 1; i < lines.length; i++) { if (lines[i].cls !== f) return i - 1; }
    return -1;
  }

  function wordHighlight(groups) {
    let hasSpans = false;
    const allCls = new Set();
    for (let i = groups.length - 1; i >= 0; i--) {
      const spans = groups[i].querySelectorAll("span");
      if (!spans.length) continue;
      hasSpans = true;
      const lc = new Set();
      spans.forEach(s => { lc.add(s.className); allCls.add(s.className); });
      if (lc.size > 1) return i;
    }
    if (!hasSpans || allCls.size < 2) return -1;
    const ref = groups[0].querySelector("span");
    if (!ref) return -1;
    const sung = ref.className;
    for (let i = groups.length - 1; i >= 0; i--) {
      const s = groups[i].querySelector("span");
      if (s && s.className === sung) return i;
    }
    return -1;
  }

  /* ── Progress ──────────────────────────────────── */

  function scrapeProgress() {
    return safe(() => {
      const bar = document.querySelector(SEL.progressBar);
      const now = bar ? parseFloat(bar.getAttribute("aria-valuenow")) || 0 : 0;
      const max = bar ? parseFloat(bar.getAttribute("aria-valuemax")) || 1 : 1;
      return { percent: (now / max) * 100, elapsed: text(SEL.elapsed) || "0:00", remaining: text(SEL.remaining) || "0:00" };
    }, { percent: 0, elapsed: "0:00", remaining: "0:00" });
  }

  /* ── Snapshot ──────────────────────────────────── */

  function buildSnapshot() {
    const title = text(SEL.title) || "\u2014";
    const artist = text(SEL.artist) || "\u2014";
    const cover = coverUrl();
    const lyrics = scrapeLyrics();
    const progress = scrapeProgress();
    const playing = isPlaying();
    const favorited = isFavorited();
    const playingFrom = getPlayingFrom();
    const volume = getVolume();
    const shuffled = isShuffleOn();

    const trackKey = `${title}|${artist}`;
    const trackChanged = trackKey !== lastTrackKey;

    if (trackChanged) {
      // Cooldown: don't read lyrics for 1.5s after track change
      trackCooldown = true;
      setTimeout(() => { trackCooldown = false; }, 1500);

      // Disconnect observer during transition
      if (observer) { observer.disconnect(); observer = null; }

      // Re-inject page script to re-capture new audio element
      injectPageScript();

      if (!isLyricsOpen()) {
        safe(() => { const btn = document.querySelector(SEL.btnLyrics); if (btn) { btn.click(); setTimeout(() => { setupObserver(); sendData(); }, 2000); } });
      } else {
        setTimeout(() => { setupObserver(); sendData(); }, 1500);
      }
    }
    lastTrackKey = trackKey;

    // During cooldown, send empty lyrics to avoid reading unstable DOM
    const safeLyrics = trackCooldown
      ? { lines: [], words: [], activeIndex: -1, available: true, interlude: false, interludePosition: -1 }
      : lyrics;

    return { title, artist, cover, lyrics: safeLyrics, progress, playing, favorited, playingFrom, volume, shuffled, trackChanged };
  }

  /* ── Broadcasting ──────────────────────────────── */

  function sendData() {
    if (!pipOpen) return;
    safe(() => browser.runtime.sendMessage({ type: "player-data", data: buildSnapshot() }).catch(() => {}));
  }

  function debouncedSend() {
    if (debounceTimer) clearTimeout(debounceTimer);
    // Longer debounce during track transitions to avoid hammering unstable DOM
    const delay = trackCooldown ? 300 : 50;
    debounceTimer = setTimeout(sendData, delay);
  }

  function startPolling() {
    stopPolling();
    sendData();
    pollTimer = setInterval(sendData, pollRate);
    setupObserver();
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (observer) { observer.disconnect(); observer = null; }
  }

  function setupObserver() {
    safe(() => {
      if (observer) observer.disconnect();
      const panel = document.querySelector(SEL.lyricsPanel);
      if (!panel) return;
      observer = new MutationObserver(debouncedSend);
      observer.observe(panel, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    });
  }

  /* ── Commands ──────────────────────────────────── */

  async function executeCommand(action, payload) {
    try {
      switch (action) {
        case "playpause": {
          const btn = document.querySelector(SEL.btnPause) || document.querySelector(SEL.btnPlay);
          if (btn) btn.click();
          setTimeout(sendData, 200);
          break;
        }
        case "next": case "prev": {
          const sel = action === "next" ? SEL.btnNext : SEL.btnPrev;
          const btn = document.querySelector(sel);
          if (btn) btn.click();
          setTimeout(sendData, 300);
          break;
        }
        case "favorite": {
          const btn = document.querySelector('[data-testid="add_to_favorite_button_off"], [data-testid="add_to_favorite_button_on"]');
          if (btn) btn.click();
          setTimeout(sendData, 300);
          break;
        }
        case "shuffle": {
          const btn = document.querySelector(SEL.btnShuffle);
          if (btn) btn.click();
          setTimeout(sendData, 200);
          break;
        }
        case "open-lyrics": {
          injectPageScript(); // re-inject to ensure audio capture
          if (!isLyricsOpen()) {
            const btn = document.querySelector(SEL.btnLyrics);
            if (btn) btn.click();
            setTimeout(() => { setupObserver(); sendData(); }, 500);
          } else sendData();
          break;
        }
        case "seek": {
          if (payload && typeof payload.percent === "number") {
            console.log("[DeezPiP] seek:", payload.percent.toFixed(1) + "%");
            seekTo(payload.percent);
            setTimeout(sendData, 300);
          }
          break;
        }
        case "set-volume": {
          if (payload && typeof payload.volume === "number") {
            console.log("[DeezPiP] set-volume:", payload.volume);

            let inp = document.querySelector(SEL.volumeInput);

            if (!inp) {
              // Tooltip renders lazily — hover to make it appear
              const vBtn = document.querySelector(SEL.volumeBtn);
              if (vBtn) {
                const r = vBtn.getBoundingClientRect();
                const o = { bubbles: true, cancelable: true, clientX: r.left + r.width/2, clientY: r.top + r.height/2 };
                vBtn.dispatchEvent(new PointerEvent("pointerenter", o));
                vBtn.dispatchEvent(new MouseEvent("mouseenter", o));
                vBtn.dispatchEvent(new MouseEvent("mouseover", o));
                await sleep(500);
                inp = document.querySelector(SEL.volumeInput);
              }
              if (!inp) {
                const sec = document.querySelector('[data-testid="volume_menu"]');
                if (sec) { sec.style.opacity = "1"; sec.style.visibility = "visible"; sec.style.transform = "none"; await sleep(100); inp = document.querySelector(SEL.volumeInput); }
              }
            }

            if (inp) {
              setVolumeTo(payload.volume); // → inject.js handles _valueTracker
              setTimeout(() => {
                const vBtn2 = document.querySelector(SEL.volumeBtn);
                if (vBtn2) { vBtn2.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true })); vBtn2.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true })); }
                const sec = document.querySelector('[data-testid="volume_menu"]');
                if (sec) { sec.style.opacity = "0"; sec.style.visibility = "hidden"; }
              }, 200);
              setTimeout(sendData, 300);
            } else { console.log("[DeezPiP] volume: input NOT found"); }
          }
          break;
        }
        case "get-playlists": {
          const playlists = scrapePlaylists();
          browser.runtime.sendMessage({ type: "playlist-list", playlists }).catch(() => {});
          break;
        }
        case "add-to-playlist": {
          if (payload && payload.name) {
            addToPlaylist(payload.name).then(result => {
              browser.runtime.sendMessage({ type: "playlist-add-result", result }).catch(() => {});
            });
          }
          break;
        }
        case "play-source": {
          if (payload && payload.href) navigateToSource(payload.href);
          break;
        }
      }
    } catch (e) { console.log("[DeezPiP] command error:", action, e); }
  }

  /* ── Messages ──────────────────────────────────── */

  browser.runtime.onMessage.addListener(msg => {
    if (msg.type === "pip-opened") { pipOpen = true; startPolling(); }
    else if (msg.type === "command") executeCommand(msg.action, msg.payload);
    else if (msg.type === "set-poll-rate") {
      pollRate = msg.rate; karaokeMode = msg.karaoke || false;
      if (pipOpen) startPolling();
    }
  });

  document.addEventListener("keydown", e => {
    if (e.altKey && e.key === "p") {
      e.preventDefault();
      safe(() => browser.runtime.sendMessage({ type: "toggle-pip" }).catch(() => {}));
    }
  });

  /* ── Init ──────────────────────────────────────── */

  (function wait() {
    const check = setInterval(() => {
      safe(() => {
        if (document.querySelector(SEL.player)) {
          clearInterval(check);
          injectPageScript();
          pipOpen = true;
          startPolling();
          // Re-inject every 30s as safety net (idempotent)
          setInterval(injectPageScript, 30000);
          console.log("[DeezPiP] v4.4.2 ready");
        }
      });
    }, 1000);
  })();
})();
