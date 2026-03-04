/**
 * pip.js — DeezPiP v4.0
 *
 * v4: seek, volume, shuffle, source picker, improved playlist add
 */

(() => {
  "use strict";

  const $ = sel => document.querySelector(sel);
  const dom = {
    pip: $("#pip"), bgLayer: $("#bg-layer"), bgImg: $("#bg-img"),
    coverWrap: $("#cover-wrap"), coverImg: $("#cover-img"),
    trackSection: $("#track-section"), trackActions: $("#track-actions"),
    title: $("#track-title"), artist: $("#track-artist"),
    contextArea: $("#context-area"), contextName: $("#context-name"),
    elapsed: $("#elapsed"), remaining: $("#remaining"),
    progressBar: $("#progress-bar"), progressFill: $("#progress-fill"),
    lyricsWrap: $("#lyrics-wrap"),
    // Buttons
    btnPrev: $("#btn-prev"), btnPlayPause: $("#btn-playpause"), btnNext: $("#btn-next"),
    btnShuffle: $("#btn-shuffle"),
    btnHeart: $("#btn-heart"), btnAdd: $("#btn-add-playlist"),
    btnVolume: $("#btn-volume"), volPopup: $("#vol-popup"), volSlider: $("#vol-slider"),
    btnLyrics: $("#btn-lyrics"), btnReload: $("#btn-reload"),
    btnSettings: $("#btn-settings"), btnClose: $("#btn-close"),
    // Overlay
    overlay: $("#overlay"), overlayTitle: $("#overlay-title"),
    overlayList: $("#overlay-list"), overlaySearch: $("#overlay-search"),
    overlaySearchIcon: $("#overlay-search-icon"), btnCloseOverlay: $("#btn-close-overlay"),
    // Settings
    settingsPanel: $("#settings-panel"), opacitySlider: $("#opacity-slider"),
    chkAutoResize: $("#chk-auto-resize"), chkLyricsDefault: $("#chk-lyrics-default"), chkKaraoke: $("#chk-karaoke"),
    dragDots: $("#drag-dots"), colorCanvas: $("#color-canvas"),
  };

  /* ═══════ State ═══════ */

  const state = {
    lyricsVisible: true, coverExpanded: false, settingsOpen: false,
    lastTrackKey: "", playing: false, favorited: false, shuffled: false,
    volume: 50, volOpen: false,
    lastCoverUrl: "",
    wasInterlude: false, frozenInterludePos: -1,
    overlayOpen: false, overlayMode: null, // "playlist" | "source"
    playlists: [],
    settings: { autoResize: true, lyricsDefault: true, opacity: 100, karaoke: false },
  };

  const DEFAULT_ACCENT = { h: 263, s: 70, l: 68 };

  /* ═══════ Icons ═══════ */

  function injectIcons() {
    dom.dragDots.innerHTML     = Icons.grip();
    dom.btnSettings.innerHTML  = Icons.moreH();
    dom.btnClose.innerHTML     = Icons.x();
    dom.btnPrev.innerHTML      = Icons.skipBack();
    dom.btnNext.innerHTML      = Icons.skipForward();
    dom.btnPlayPause.innerHTML = Icons.play();
    dom.btnHeart.innerHTML     = Icons.heartOutline();
    dom.btnAdd.innerHTML       = Icons.plus();
    dom.btnShuffle.innerHTML   = Icons.shuffle();
    dom.btnVolume.innerHTML    = Icons.volume();
    dom.btnReload.innerHTML    = Icons.reload();
    dom.overlaySearchIcon.innerHTML = Icons.search();
    dom.btnCloseOverlay.innerHTML   = Icons.x();
  }

  /* ═══════ Events ═══════ */

  function bindEvents() {
    // Transport
    dom.btnPrev.addEventListener("click", () => cmd("prev"));
    dom.btnPlayPause.addEventListener("click", () => cmd("playpause"));
    dom.btnNext.addEventListener("click", () => cmd("next"));
    dom.btnShuffle.addEventListener("click", () => cmd("shuffle"));
    dom.btnHeart.addEventListener("click", () => cmd("favorite"));
    dom.btnReload.addEventListener("click", () => cmd("open-lyrics"));
    dom.btnLyrics.addEventListener("click", toggleLyrics);
    dom.coverWrap.addEventListener("click", toggleCoverSize);
    dom.btnSettings.addEventListener("click", () => toggleSettings());
    dom.btnClose.addEventListener("click", () => window.close());

    // Seek: click on progress bar
    dom.progressBar.addEventListener("click", e => {
      const rect = dom.progressBar.getBoundingClientRect();
      const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      dom.progressFill.style.width = pct + "%"; // instant visual
      sendCmd("seek", { percent: pct });
    });

    // Volume - position popup with JS (position:fixed escapes overflow:hidden)
    dom.btnVolume.addEventListener("click", e => {
      e.stopPropagation();
      e.preventDefault();
      state.volOpen = !state.volOpen;

      if (state.volOpen) {
        const rect = dom.btnVolume.getBoundingClientRect();
        const isExpanded = state.coverExpanded;

        if (isExpanded) {
          // Vertical: popup to the left of the button
          dom.volPopup.classList.add("pip__vol-popup--vertical");
          dom.volPopup.style.top = (rect.top - 30) + "px";
          dom.volPopup.style.left = (rect.left - 40) + "px";
        } else {
          // Horizontal: popup below the button
          dom.volPopup.classList.remove("pip__vol-popup--vertical");
          dom.volPopup.style.top = (rect.bottom + 6) + "px";
          dom.volPopup.style.left = Math.max(8, rect.right - 128) + "px";
        }
        updateVolSliderFill();
      }

      dom.volPopup.classList.toggle("pip__vol-popup--open", state.volOpen);
    });
    dom.volPopup.addEventListener("click", e => e.stopPropagation());
    dom.volPopup.addEventListener("mousedown", e => e.stopPropagation());
    dom.volPopup.addEventListener("pointerdown", e => e.stopPropagation());
    dom.volSlider.addEventListener("input", e => {
      e.stopPropagation();
      state.volume = parseInt(e.target.value);
      sendCmd("set-volume", { volume: state.volume });
      updateVolumeIcon();
      updateVolSliderFill();
    });
    dom.volSlider.addEventListener("change", e => e.stopPropagation());
    dom.volSlider.addEventListener("click", e => e.stopPropagation());
    dom.volSlider.addEventListener("mousedown", e => e.stopPropagation());
    dom.volSlider.addEventListener("pointerdown", e => e.stopPropagation());

    // Playlist add
    dom.btnAdd.addEventListener("click", () => openOverlay("playlist"));

    // Source picker
    dom.contextArea.addEventListener("click", () => openOverlay("source"));

    // Overlay
    dom.btnCloseOverlay.addEventListener("click", closeOverlay);
    dom.overlay.addEventListener("click", e => { if (e.target === dom.overlay) closeOverlay(); });
    dom.overlaySearch.addEventListener("input", filterOverlayList);

    // Settings
    dom.opacitySlider.addEventListener("input", e => {
      dom.bgLayer.style.opacity = e.target.value / 100;
      saveSetting({ opacity: parseInt(e.target.value) });
    });
    dom.chkAutoResize.addEventListener("change", e => saveSetting({ autoResize: e.target.checked }));
    dom.chkLyricsDefault.addEventListener("change", e => saveSetting({ lyricsDefault: e.target.checked }));
    dom.chkKaraoke.addEventListener("change", e => { saveSetting({ karaoke: e.target.checked }); state.settings.karaoke = e.target.checked; });

    // Click outside to close things
    dom.pip.addEventListener("click", e => {
      if (state.settingsOpen && !dom.settingsPanel.contains(e.target) && !dom.btnSettings.contains(e.target)) toggleSettings(false);
      if (state.volOpen && !dom.volPopup.contains(e.target) && !dom.btnVolume.contains(e.target)) { state.volOpen = false; dom.volPopup.classList.remove("pip__vol-popup--open"); }
    });

    document.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        if (state.overlayOpen) closeOverlay();
        else if (state.settingsOpen) toggleSettings(false);
        else if (state.volOpen) { state.volOpen = false; dom.volPopup.classList.remove("pip__vol-popup--open"); }
        else window.close();
      }
      if (e.key === " " && e.target === document.body) { e.preventDefault(); cmd("playpause"); }
    });
  }

  /* ═══════ Toggles ═══════ */

  function toggleLyrics() {
    state.lyricsVisible = !state.lyricsVisible;
    dom.lyricsWrap.classList.toggle("pip__lyrics--collapsed", !state.lyricsVisible);
    dom.btnLyrics.classList.toggle("pip__pill--active", state.lyricsVisible);
    browser.runtime.sendMessage({ type: "resize", withLyrics: state.lyricsVisible });
  }

  function toggleCoverSize() {
    state.coverExpanded = !state.coverExpanded;
    dom.trackSection.classList.toggle("pip__track--expanded", state.coverExpanded);
  }

  function toggleSettings(force) {
    state.settingsOpen = typeof force === "boolean" ? force : !state.settingsOpen;
    dom.settingsPanel.classList.toggle("pip__settings--open", state.settingsOpen);
  }

  /* ═══════ Volume icon ═══════ */

  function updateVolumeIcon() {
    dom.btnVolume.innerHTML = state.volume === 0 ? Icons.volumeMute() : Icons.volume();
  }

  function updateVolSliderFill() {
    const pct = state.volume;
    dom.volSlider.style.background = `linear-gradient(to right, var(--accent) ${pct}%, rgba(255,255,255,0.12) ${pct}%)`;
  }

  /* ═══════ Overlay (playlist / source) ═══════ */

  function openOverlay(mode) {
    state.overlayMode = mode;
    state.overlayOpen = true;
    dom.overlay.classList.add("pip__overlay--open");
    dom.overlaySearch.value = "";
    dom.overlayList.innerHTML = '<div class="pip__overlay-loading">Loading...</div>';
    dom.overlayTitle.textContent = mode === "playlist" ? "Add to playlist" : "Play from...";
    dom.overlaySearch.placeholder = mode === "playlist" ? "Search playlists..." : "Search sources...";
    dom.overlaySearch.focus();
    cmd("get-playlists");
  }

  function closeOverlay() {
    state.overlayOpen = false;
    dom.overlay.classList.remove("pip__overlay--open");
  }

  function renderOverlayList(playlists) {
    state.playlists = playlists;
    if (!playlists.length) { dom.overlayList.innerHTML = '<div class="pip__overlay-loading">No playlists found</div>'; return; }
    buildOverlayItems(playlists);
  }

  function buildOverlayItems(list) {
    const frag = document.createDocumentFragment();
    list.forEach((pl, i) => {
      const item = document.createElement("div");
      item.className = "pip__ol-item";
      item.dataset.idx = i;
      item.dataset.name = pl.name;

      const img = document.createElement(pl.img ? "img" : "div");
      img.className = "pip__ol-item-img";
      if (pl.img) { img.src = pl.img; img.alt = ""; img.loading = "lazy"; }
      item.appendChild(img);

      const name = document.createElement("span");
      name.className = "pip__ol-item-name";
      name.textContent = pl.name;
      item.appendChild(name);

      if (state.overlayMode === "source") {
        const icon = document.createElement("span");
        icon.className = "pip__ol-item-icon";
        icon.innerHTML = Icons.play();
        item.appendChild(icon);
      }

      item.addEventListener("click", () => {
        if (state.overlayMode === "playlist") onAddToPlaylist(pl.name, item);
        else onPlaySource(pl.href);
      });
      frag.appendChild(item);
    });
    dom.overlayList.innerHTML = "";
    dom.overlayList.appendChild(frag);
  }

  function filterOverlayList() {
    const q = dom.overlaySearch.value.toLowerCase().trim();
    if (!q) { buildOverlayItems(state.playlists); return; }
    buildOverlayItems(state.playlists.filter(pl => pl.name.toLowerCase().includes(q)));
  }

  function onAddToPlaylist(name, itemEl) {
    sendCmd("add-to-playlist", { name });
    itemEl.classList.add("pip__ol-item--added");
    const nameEl = itemEl.querySelector(".pip__ol-item-name");
    const orig = nameEl.textContent;
    nameEl.textContent = "Adding...";
    state._pendingAdd = { itemEl, nameEl, orig };
  }

  function onPlaySource(href) {
    sendCmd("play-source", { href });
    closeOverlay();
  }

  function handlePlaylistResult(result) {
    const p = state._pendingAdd;
    if (!p) return;
    if (result.ok) {
      p.nameEl.textContent = "Added!";
      dom.btnAdd.classList.add("pip__action-btn--spin");
      setTimeout(() => { dom.btnAdd.classList.remove("pip__action-btn--spin"); dom.btnAdd.innerHTML = Icons.plus(); }, 600);
      setTimeout(() => { closeOverlay(); p.nameEl.textContent = p.orig; p.itemEl.classList.remove("pip__ol-item--added"); }, 800);
    } else {
      p.nameEl.textContent = result.error || "Failed";
      p.itemEl.classList.remove("pip__ol-item--added");
      setTimeout(() => { p.nameEl.textContent = p.orig; }, 1500);
    }
    state._pendingAdd = null;
  }

  /* ═══════ Color ═══════ */

  function extractColor(url) {
    if (!url || url === state.lastCoverUrl) return;
    state.lastCoverUrl = url;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = dom.colorCanvas, ctx = c.getContext("2d", { willReadFrequently: true });
      c.width = 32; c.height = 32; ctx.drawImage(img, 0, 0, 32, 32);
      try { applyAccent(dominantHSL(ctx.getImageData(0, 0, 32, 32).data) || DEFAULT_ACCENT); }
      catch (_) { applyAccent(DEFAULT_ACCENT); }
    };
    img.onerror = () => applyAccent(DEFAULT_ACCENT);
    img.src = url;
  }

  function dominantHSL(data) {
    const v = new Float32Array(360); let tS = 0, tL = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]/255, g = data[i+1]/255, b = data[i+2]/255;
      const mx = Math.max(r,g,b), mn = Math.min(r,g,b), l = (mx+mn)/2, d = mx-mn;
      if (d < 0.06) continue;
      const s = d / (1 - Math.abs(2*l - 1));
      if (s < 0.15 || l < 0.06 || l > 0.94) continue;
      let h; if (mx === r) h = ((g-b)/d + (g<b?6:0))*60; else if (mx === g) h = ((b-r)/d + 2)*60; else h = ((r-g)/d + 4)*60;
      h = Math.round(h) % 360;
      v[h] += s * (0.5 + Math.abs(l - 0.5)); tS += s; tL += l; n++;
    }
    if (n < 3) return null;
    let bH = 0, bV = 0;
    for (let h = 0; h < 360; h++) { let s = 0; for (let d = -8; d <= 8; d++) s += v[(h+d+360)%360]; if (s > bV) { bV = s; bH = h; } }
    return { h: bH, s: Math.min(90, Math.max(50, (tS/n)*100)), l: Math.min(73, Math.max(55, (tL/n)*100)) };
  }

  function applyAccent(h) {
    const r = document.documentElement;
    r.style.setProperty("--accent-h", h.h); r.style.setProperty("--accent-s", h.s+"%"); r.style.setProperty("--accent-l", h.l+"%");
  }

  /* ═══════ Render — track ═══════ */

  function renderTrack(d) {
    const k = `${d.title}|${d.artist}`, ch = k !== state.lastTrackKey;
    state.lastTrackKey = k;
    dom.title.textContent = d.title; dom.artist.textContent = d.artist;
    if (d.cover && (ch || !dom.coverImg.src.includes(d.cover))) {
      dom.coverImg.src = d.cover; dom.bgImg.src = d.cover; extractColor(d.cover);
    }
    if (d.playingFrom) dom.contextName.textContent = d.playingFrom;
    if (ch) { state.wasInterlude = false; state.frozenInterludePos = -1; }
  }

  function renderPlayState(p) { if (p !== state.playing) { state.playing = p; dom.btnPlayPause.innerHTML = p ? Icons.pause() : Icons.play(); } }

  function renderFavorite(f) { if (f !== state.favorited) { state.favorited = f; dom.btnHeart.innerHTML = f ? Icons.heartFilled() : Icons.heartOutline(); dom.btnHeart.classList.toggle("pip__action-btn--active", f); } }

  function renderShuffle(s) { if (s !== state.shuffled) { state.shuffled = s; dom.btnShuffle.classList.toggle("pip__action-btn--shuffle-on", s); } }

  function renderVolume(v) { if (v >= 0 && v !== state.volume && !state.volOpen) { state.volume = v; dom.volSlider.value = v; updateVolumeIcon(); updateVolSliderFill(); } }

  function renderProgress(p) {
    dom.elapsed.textContent = p.elapsed; dom.remaining.textContent = p.remaining;
    dom.progressFill.style.width = p.percent + "%";
  }

  /* ═══════ Render — lyrics ═══════ */

  function renderLyrics(ly) {
    if (!ly.available || !ly.lines.length) {
      dom.lyricsWrap.innerHTML = '<div class="pip__no-lyrics">No lyrics detected.<br><span class="pip__no-lyrics-hint">Click reload or open lyrics on Deezer.</span></div>';
      return;
    }
    let iPos = -1;
    if (ly.interlude) { if (!state.wasInterlude) { state.frozenInterludePos = ly.interludePosition; state.wasInterlude = true; } iPos = state.frozenInterludePos; }
    else { state.wasInterlude = false; state.frozenInterludePos = -1; }

    const ex = dom.lyricsWrap.querySelectorAll(".pip-line"), hasDots = !!dom.lyricsWrap.querySelector(".pip-interlude-dots");
    const isK = state.settings.karaoke && ly.words && ly.words.length > 0;
    const rebuild = ex.length !== ly.lines.length || Array.from(ex).some((el, i) => el.textContent !== ly.lines[i]) || (ly.interlude !== hasDots);

    if (rebuild) buildLyricsDOM(ly, iPos, isK);
    else if (isK && ly.words.length) { updateKaraoke(ly); updateHL(ex, ly.activeIndex); }
    else updateHL(ex, ly.activeIndex);

    if (!ly.interlude) scrollToActive();
  }

  function buildLyricsDOM(ly, iPos, isK) {
    const f = document.createDocumentFragment(); let d = false;
    ly.lines.forEach((t, i) => {
      if (ly.interlude && !d && iPos >= 0 && i >= iPos) { f.appendChild(makeDots()); d = true; }
      const div = document.createElement("div"); div.className = "pip-line " + lc(i, ly.activeIndex); div.dataset.idx = i;
      if (isK && ly.words[i] && ly.words[i].length) ly.words[i].forEach(w => { const s = document.createElement("span"); s.className = "pip-word " + (w.sung ? "pip-word--sung" : "pip-word--unsung"); s.textContent = w.text; div.appendChild(s); });
      else div.textContent = t;
      f.appendChild(div);
    });
    if (ly.interlude && !d) f.appendChild(makeDots());
    dom.lyricsWrap.innerHTML = ""; dom.lyricsWrap.appendChild(f);
  }

  function updateKaraoke(ly) {
    dom.lyricsWrap.querySelectorAll(".pip-line").forEach((el, i) => {
      if (!ly.words[i] || !ly.words[i].length) return;
      const sp = el.querySelectorAll(".pip-word"); if (sp.length !== ly.words[i].length) return;
      ly.words[i].forEach((w, j) => { const c = "pip-word " + (w.sung ? "pip-word--sung" : "pip-word--unsung"); if (sp[j].className !== c) sp[j].className = c; });
    });
  }

  function makeDots() { const w = document.createElement("div"); w.className = "pip-interlude-dots"; for (let i = 0; i < 3; i++) { const d = document.createElement("span"); d.className = "pip-interlude-dot"; w.appendChild(d); } return w; }
  function updateHL(els, idx) { els.forEach((el, i) => { const c = "pip-line " + lc(i, idx); if (el.className !== c) el.className = c; }); }
  function lc(i, a) { return a < 0 ? "pip-line--future" : i < a ? "pip-line--past" : i === a ? "pip-line--active" : "pip-line--future"; }
  function scrollToActive() { const t = dom.lyricsWrap.querySelector(".pip-line--active"); if (!t) return; requestAnimationFrame(() => { const wr = dom.lyricsWrap.getBoundingClientRect(), tr = t.getBoundingClientRect(); dom.lyricsWrap.scrollTop += tr.top - wr.top - wr.height / 3; }); }

  /* ═══════ Settings ═══════ */

  function applySettings(s) {
    Object.assign(state.settings, s);
    dom.opacitySlider.value = s.opacity; dom.bgLayer.style.opacity = s.opacity / 100;
    dom.chkAutoResize.checked = s.autoResize; dom.chkLyricsDefault.checked = s.lyricsDefault;
    dom.chkKaraoke.checked = s.karaoke || false;
    if (!s.lyricsDefault && state.lyricsVisible) { state.lyricsVisible = false; dom.lyricsWrap.classList.add("pip__lyrics--collapsed"); dom.btnLyrics.classList.remove("pip__pill--active"); }
  }

  function saveSetting(p) { Object.assign(state.settings, p); browser.runtime.sendMessage({ type: "save-settings", patch: p }); }

  /* ═══════ Messaging ═══════ */

  function cmd(action) { browser.runtime.sendMessage({ type: "command", action }); }
  function sendCmd(action, payload) { browser.runtime.sendMessage({ type: "command", action, payload }); }

  browser.runtime.onMessage.addListener(msg => {
    if (msg.type === "player-data" && msg.data) {
      const d = msg.data;
      renderTrack(d); renderPlayState(d.playing); renderFavorite(d.favorited);
      renderShuffle(d.shuffled); renderVolume(d.volume);
      renderProgress(d.progress); renderLyrics(d.lyrics);
    }
    if (msg.type === "settings") applySettings(msg.settings);
    if (msg.type === "playlist-list") renderOverlayList(msg.playlists);
    if (msg.type === "playlist-add-result") handlePlaylistResult(msg.result);
  });

  /* ═══════ Init ═══════ */

  function init() {
    injectIcons();
    bindEvents();
    dom.btnLyrics.classList.add("pip__pill--active");
    browser.runtime.sendMessage({ type: "pip-ready" });
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();
})();
