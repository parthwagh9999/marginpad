// MarginPad — Side Panel, Pinned-Site Indicator & Right-Click Silent Clip
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

function hostOf(url = "") {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

async function updatePinBadge(tabOpt = null) {
  try {
    let tab = tabOpt;
    if (!tab) {
      const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      tab = active;
    }
    const host = hostOf(tab?.url || "");
    const { mpNotes = [] } = await chrome.storage.local.get("mpNotes");
    const matched = host && mpNotes.some((n) => n.pinnedDomain && (host === n.pinnedDomain || host.endsWith("." + n.pinnedDomain)));
    if (matched) {
      await chrome.action.setBadgeText({ text: "PIN" });
      await chrome.action.setBadgeBackgroundColor({ color: "#EA580C" });
    } else {
      await chrome.action.setBadgeText({ text: "" });
    }
  } catch {}
}

function ensureContextMenu() {
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: "mp_clip",
        title: "Send selection to MarginPad",
        contexts: ["selection"]
      });
    });
  } catch {}
}

chrome.runtime.onInstalled.addListener(() => {
  ensureContextMenu();
  updatePinBadge();
});

chrome.runtime.onStartup.addListener(() => {
  ensureContextMenu();
  updatePinBadge();
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    updatePinBadge(tab);
  } catch {}
});

chrome.tabs.onUpdated.addListener((_tabId, info, tab) => {
  if (info.url || info.status === "complete") {
    if (tab?.active) updatePinBadge(tab);
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.mpNotes) updatePinBadge();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "mp_clip" || !info.selectionText) return;
  const res = await chrome.storage.local.get(["mpNotes", "mpActive"]);
  const mpNotes = Array.isArray(res.mpNotes) && res.mpNotes.length
    ? res.mpNotes
    : [{ id: "n1", title: "Daily Scratchpad", body: "", pinnedDomain: "", updatedAt: Date.now() }];
  const mpActive = res.mpActive || mpNotes[0].id;
  const note = mpNotes.find((n) => n.id === mpActive) || mpNotes[0];
  const prefix = note.body && !note.body.endsWith("\n") ? "\n\n" : (note.body ? "\n" : "");
  note.body = `${note.body || ""}${prefix}> ${info.selectionText.trim()}\n— [${tab?.title || "Source"}](${tab?.url || ""})`;
  note.updatedAt = Date.now();
  await chrome.storage.local.set({ mpNotes, mpActive: note.id, mpLastClipAt: Date.now() });

  await chrome.action.setBadgeText({ text: "+1" });
  await chrome.action.setBadgeBackgroundColor({ color: "#0D9488" });
  setTimeout(() => updatePinBadge(), 2500);
});
