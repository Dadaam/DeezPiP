/**
 * inject.js — DeezPiP v4.4.1 — Runs in Deezer's page context
 *
 * Uses dzPlayer global API for seek/volume (updates both audio AND UI).
 * Falls back to captured audio element if dzPlayer unavailable.
 */
(function () {
  "use strict";

  if (!window.__deezpip) window.__deezpip = { audio: null, patched: false };
  var dp = window.__deezpip;

  if (!dp.patched) {
    dp.patched = true;
    var origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLAudioElement) dp.audio = this;
      return origPlay.apply(this, arguments);
    };
    var vd = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "volume");
    if (vd && vd.set) {
      var origVS = vd.set;
      Object.defineProperty(HTMLMediaElement.prototype, "volume", {
        set: function (v) { if (this instanceof HTMLAudioElement) dp.audio = this; return origVS.call(this, v); },
        get: vd.get, configurable: true,
      });
    }
  }

  if (dp._observer) dp._observer.disconnect();

  function getDuration() {
    // Try dzPlayer first
    if (window.dzPlayer && isFinite(window.dzPlayer.duration)) return window.dzPlayer.duration;
    if (dp.audio && isFinite(dp.audio.duration) && dp.audio.duration > 0) return dp.audio.duration;
    var bar = document.querySelector('[data-testid="progress_bar"]');
    if (bar) { var m = parseFloat(bar.getAttribute("aria-valuemax")); if (isFinite(m) && m > 0) return m; }
    return NaN;
  }

  dp._observer = new MutationObserver(function () {
    var raw = document.documentElement.dataset.deezpipCmd;
    if (!raw) return;
    delete document.documentElement.dataset.deezpipCmd;

    try {
      var cmd = JSON.parse(raw);

      if (cmd.type === "seek" && typeof cmd.percent === "number") {
        var dur = getDuration();
        if (!isFinite(dur) || dur <= 0) return;
        var t = (cmd.percent / 100) * dur;

        // Prefer dzPlayer — it syncs both audio and UI
        if (window.dzPlayer) {
          // Try various known dzPlayer seek methods
          if (typeof dzPlayer.seek === "function") {
            dzPlayer.seek(cmd.percent / 100);
            console.log("[DeezPiP-inject] seek via dzPlayer.seek(" + (cmd.percent / 100).toFixed(3) + ")");
            return;
          }
          if (typeof dzPlayer.setPosition === "function") {
            dzPlayer.setPosition(t);
            console.log("[DeezPiP-inject] seek via dzPlayer.setPosition(" + t.toFixed(1) + "s)");
            return;
          }
          if (dzPlayer.control && typeof dzPlayer.control.seek === "function") {
            dzPlayer.control.seek(cmd.percent / 100);
            console.log("[DeezPiP-inject] seek via dzPlayer.control.seek(" + (cmd.percent / 100).toFixed(3) + ")");
            return;
          }
          // Try setting position directly
          if ("position" in dzPlayer) {
            dzPlayer.position = cmd.percent / 100;
            console.log("[DeezPiP-inject] seek via dzPlayer.position = " + (cmd.percent / 100).toFixed(3));
          }
        }

        // Fallback: direct audio.currentTime
        if (dp.audio) {
          dp.audio.currentTime = t;
          console.log("[DeezPiP-inject] seek via audio.currentTime = " + t.toFixed(1) + "s");
        }
      }

      if (cmd.type === "volume" && typeof cmd.volume === "number") {
        var v = Math.max(0, Math.min(1, cmd.volume / 100));
        if (window.dzPlayer) {
          if (typeof dzPlayer.setVolume === "function") {
            dzPlayer.setVolume(v);
            console.log("[DeezPiP-inject] volume via dzPlayer.setVolume(" + v.toFixed(2) + ")");
            return;
          }
          if ("volume" in dzPlayer) {
            dzPlayer.volume = v;
            console.log("[DeezPiP-inject] volume via dzPlayer.volume = " + v.toFixed(2));
          }
        }
        if (dp.audio) dp.audio.volume = v;
      }
    } catch (e) { console.log("[DeezPiP-inject] error:", e); }
  });

  dp._observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-deezpip-cmd"] });
  console.log("[DeezPiP-inject] v4.4.1 ready, dzPlayer:", !!window.dzPlayer, "audio:", !!dp.audio);
})();
