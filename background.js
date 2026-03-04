/**
 * background.js — DeezPiP v4.0 — Window manager + message relay
 */
const DEFAULTS = { autoResize: true, lyricsDefault: true, opacity: 100, karaoke: false };
const WIN_W = 380, WIN_H_L = 610, WIN_H_C = 340;

let pipWinId = null, dzTabId = null, latest = null, settings = { ...DEFAULTS };

async function loadS() { try { const s = await browser.storage.local.get("dp_s"); if (s.dp_s) Object.assign(settings, s.dp_s); } catch (_) {} }
async function saveS(p) { Object.assign(settings, p); await browser.storage.local.set({ dp_s: settings }); }
loadS();

async function openWin() {
  if (pipWinId) { try { await browser.windows.remove(pipWinId); } catch (_) {} pipWinId = null; }
  const w = await browser.windows.create({ url: browser.runtime.getURL("pip.html"), type: "popup", width: WIN_W, height: settings.lyricsDefault ? WIN_H_L : WIN_H_C });
  pipWinId = w.id;
}
async function closeWin() { if (pipWinId) { try { await browser.windows.remove(pipWinId); } catch (_) {} pipWinId = null; } }
async function resizeWin(lyr) { if (!pipWinId || !settings.autoResize) return; try { await browser.windows.update(pipWinId, { height: lyr ? WIN_H_L : WIN_H_C }); } catch (_) {} }

browser.windows.onRemoved.addListener(id => { if (id === pipWinId) { pipWinId = null; latest = null; } });

browser.browserAction.onClicked.addListener(async tab => {
  if (pipWinId) { closeWin(); return; }
  if (tab.url && tab.url.includes("deezer.com")) dzTabId = tab.id;
  await findDz();
  if (dzTabId) openWin();
});

async function findDz() {
  if (dzTabId) { try { const t = await browser.tabs.get(dzTabId); if (t.url && t.url.includes("deezer.com")) return; } catch (_) {} }
  const t = await browser.tabs.query({ url: "*://*.deezer.com/*" });
  dzTabId = t.length ? t[0].id : null;
}

function toC(m) { if (dzTabId) browser.tabs.sendMessage(dzTabId, m).catch(() => {}); }
function toP(m) { browser.runtime.sendMessage(m).catch(() => {}); }

browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === "player-data") { latest = msg.data; if (sender.tab) dzTabId = sender.tab.id; if (pipWinId) toP(msg); return; }
  if (msg.type === "playlist-list" || msg.type === "playlist-add-result") { toP(msg); return; }
  if (msg.type === "pip-ready") {
    if (latest) toP({ type: "player-data", data: latest });
    toP({ type: "settings", settings });
    toC({ type: "pip-opened" });
    toC({ type: "set-poll-rate", rate: settings.karaoke ? 150 : 350, karaoke: settings.karaoke });
    return;
  }
  if (msg.type === "command") { toC(msg); return; }
  if (msg.type === "resize") { resizeWin(msg.withLyrics); return; }
  if (msg.type === "save-settings") {
    saveS(msg.patch);
    if ("karaoke" in msg.patch) toC({ type: "set-poll-rate", rate: msg.patch.karaoke ? 150 : 350, karaoke: msg.patch.karaoke });
    return;
  }
  if (msg.type === "get-settings") return Promise.resolve(settings);
  if (msg.type === "toggle-pip") { if (pipWinId) closeWin(); else { if (sender.tab) dzTabId = sender.tab.id; openWin(); } }
});
