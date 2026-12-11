const $ = (id) => document.getElementById(id);
let previewMode = false;
let saveTimer = null;
let pendingSave = null; // { noteId, body }
let isWritingLocally = false;
let lastKnownClipAt = 0;

let toastTimer = null;
function toast(m) {
  const t = $("toast");
  t.textContent = m;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function evalSimpleMath(expr) {
  const clean = expr.replace(/\s+/g, "");
  if (!/^[+\-]?\d+(?:\.\d+)?(?:[+\-*\/][+\-]?\d+(?:\.\d+)?)*$/.test(clean)) return null;
  const tokens = clean.match(/[+\-*\/]|(?:\d+(?:\.\d+)?)/g);
  if (!tokens) return null;
  // Build numbers with unary sign
  const nums = [];
  const ops = [];
  let expectNum = true;
  let sign = 1;
  for (const tok of tokens) {
    if (expectNum && (tok === "+" || tok === "-")) {
      if (tok === "-") sign *= -1;
      continue;
    }
    if (/^\d/.test(tok)) {
      nums.push(sign * parseFloat(tok));
      sign = 1;
      expectNum = false;
    } else {
      ops.push(tok);
      expectNum = true;
    }
  }
  if (nums.length !== ops.length + 1) return null;
  // Pass 1: * and /
  const n2 = [nums[0]];
  const o2 = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i] === "*" || ops[i] === "/") {
      const a = n2.pop();
      const b = nums[i + 1];
      if (ops[i] === "/" && b === 0) return null;
      n2.push(ops[i] === "*" ? a * b : a / b);
    } else {
      o2.push(ops[i]);
      n2.push(nums[i + 1]);
    }
  }
  // Pass 2: + and -
  let acc = n2[0];
  for (let i = 0; i < o2.length; i++) {
    acc = o2[i] === "+" ? acc + n2[i + 1] : acc - n2[i + 1];
  }
  return Number.isFinite(acc) ? acc : null;
}

function extractLineValue(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  if (/^#+\s/.test(trimmed) || trimmed.startsWith(">")) return null;
  if (/https?:\/\/|www\.|\]\(/i.test(trimmed)) return null;
  const pureMath = evalSimpleMath(trimmed);
  if (pureMath !== null) return pureMath;
  const m = trimmed.match(/^(?:[-*]\s+)?[a-zA-Z][a-zA-Z0-9\s/_-]*?[:\s]+(-?\d+(?:\.\d+)?)\s*$/);
  if (m) return parseFloat(m[1]);
  return null;
}

function formatInlineMd(escapedLine) {
  let out = escapedLine;
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
  out = out.replace(/(^|[^_])_([^_]+)_/g, "$1<em>$2</em>");
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--primary)">$1</a>');
  return out;
}

function renderSafeMarkdown(raw) {
  const lines = String(raw || "").split("\n");
  let running = [];
  const resolved = lines.map((line) => {
    if (line.trim().toLowerCase() === "=sum") {
      const total = running.reduce((a, b) => a + b, 0);
      running = [];
      return `**= ${Number(total.toFixed(2))}**`;
    }
    const v = extractLineValue(line);
    if (v !== null) running.push(v);
    return line;
  });

  const out = [];
  let inCode = false;
  let codeBuf = [];
  let listType = null;

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const line of resolved) {
    if (line.trim().startsWith("```")) {
      closeList();
      if (!inCode) {
        inCode = true;
        codeBuf = [];
      } else {
        inCode = false;
        out.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const esc = escapeHtml(line);
    if (/^### (.+)$/.test(esc)) {
      closeList();
      out.push(`<h3>${formatInlineMd(esc.slice(4))}</h3>`);
    } else if (/^## (.+)$/.test(esc)) {
      closeList();
      out.push(`<h2>${formatInlineMd(esc.slice(3))}</h2>`);
    } else if (/^# (.+)$/.test(esc)) {
      closeList();
      out.push(`<h1>${formatInlineMd(esc.slice(2))}</h1>`);
    } else if (/^&gt; (.+)$/.test(esc)) {
      closeList();
      out.push(`<blockquote>${formatInlineMd(esc.slice(5))}</blockquote>`);
    } else if (/^- \[x\] (.+)$/i.test(esc)) {
      closeList();
      out.push(`<div>☑ <del>${formatInlineMd(esc.slice(6))}</del></div>`);
    } else if (/^- \[ \] (.+)$/i.test(esc)) {
      closeList();
      out.push(`<div>☐ ${formatInlineMd(esc.slice(6))}</div>`);
    } else if (/^[-*] (.+)$/.test(esc)) {
      if (listType !== "ul") {
        closeList();
        listType = "ul";
        out.push("<ul>");
      }
      out.push(`<li>${formatInlineMd(esc.slice(2))}</li>`);
    } else if (/^\d+\. (.+)$/.test(esc)) {
      if (listType !== "ol") {
        closeList();
        listType = "ol";
        out.push("<ol>");
      }
      out.push(`<li>${formatInlineMd(esc.replace(/^\d+\. /, ""))}</li>`);
    } else {
      closeList();
      out.push(esc === "" ? "<br>" : `<div>${formatInlineMd(esc)}</div>`);
    }
  }
  if (inCode) out.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
  closeList();
  return out.join("");
}

function makeDefaultNote() {
  return { id: "n1", title: "Daily Scratchpad", body: "", pinnedDomain: "", updatedAt: Date.now() };
}

async function getStore() {
  const res = await chrome.storage.local.get(["mpNotes", "mpActive", "mpAutoSwitch", "mpLastClipAt"]);
  const notes = Array.isArray(res.mpNotes) && res.mpNotes.length
    ? res.mpNotes
    : [makeDefaultNote()];
  const activeId = notes.some((n) => n.id === res.mpActive) ? res.mpActive : notes[0].id;
  const autoSwitch = res.mpAutoSwitch !== false;
  if (res.mpLastClipAt) lastKnownClipAt = res.mpLastClipAt;
  return { notes, activeId, autoSwitch };
}

async function flushPendingSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!pendingSave) return;
  const { noteId, body } = pendingSave;
  pendingSave = null;
  isWritingLocally = true;
  try {
    const { notes } = await getStore();
    const target = notes.find((n) => n.id === noteId);
    if (target) {
      target.body = body;
      target.updatedAt = Date.now();
      await chrome.storage.local.set({ mpNotes: notes });
    }
    $("saveStatus").textContent = "Saved locally";
  } finally {
    isWritingLocally = false;
  }
}

function hostOf(url = "") {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

let matchedPinnedNoteId = null;
async function checkActiveTabPin(allowAutoSwitch = true) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const host = hostOf(tab?.url || "");
    const { notes, activeId, autoSwitch } = await getStore();
    const matched = host
      ? notes.find((n) => n.pinnedDomain && (host === n.pinnedDomain || host.endsWith("." + n.pinnedDomain)))
      : null;

    if (matched && matched.id !== activeId) {
      if (allowAutoSwitch && autoSwitch) {
        await flushPendingSave();
        await chrome.storage.local.set({ mpActive: matched.id });
        toast(`Switched to pinned note: ${matched.title}`);
        await render(true);
        $("pinnedBanner").style.display = "none";
        return;
      }
      matchedPinnedNoteId = matched.id;
      $("pinnedBannerTxt").textContent = `📌 Pinned to ${matched.pinnedDomain}: ${matched.title}`;
      $("pinnedBanner").style.display = "flex";
    } else {
      matchedPinnedNoteId = null;
      $("pinnedBanner").style.display = "none";
    }
  } catch {}
}

async function render(forceEditorSync = false) {
  const { notes, activeId, autoSwitch } = await getStore();
  $("autoSwitchChk").checked = autoSwitch;
  const q = $("noteSearchInp").value.trim().toLowerCase();
  const filtered = q
    ? notes.filter((n) => n.title.toLowerCase().includes(q) || (n.body || "").toLowerCase().includes(q) || (n.pinnedDomain || "").toLowerCase().includes(q))
    : notes;

  const sel = $("noteSelect");
  sel.textContent = "";
  const listToRender = filtered.length ? filtered : notes;
  listToRender.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n.id;
    opt.textContent = (n.pinnedDomain ? `📌 ${n.pinnedDomain} · ` : "") + n.title;
    if (n.id === activeId) opt.selected = true;
    sel.appendChild(opt);
  });

  const cur = notes.find((n) => n.id === activeId) || notes[0];
  $("pinSiteBtn").textContent = cur.pinnedDomain ? "Unpin" : "Pin";
  $("pinSiteBtn").title = cur.pinnedDomain ? `Pinned to ${cur.pinnedDomain} (click to unpin)` : "Pin note to current website";

  if (forceEditorSync || (!pendingSave && document.activeElement !== $("editor"))) {
    $("editor").value = cur.body || "";
  }
  const words = ($("editor").value || "").trim().split(/\s+/).filter(Boolean).length;
  $("wordMeta").textContent = `${words} word${words === 1 ? "" : "s"}`;
  if (previewMode) $("preview").innerHTML = renderSafeMarkdown($("editor").value || "");
}

$("editor").addEventListener("input", async () => {
  $("saveStatus").textContent = "Saving...";
  const { activeId } = await getStore();
  pendingSave = { noteId: activeId, body: $("editor").value };
  const words = pendingSave.body.trim().split(/\s+/).filter(Boolean).length;
  $("wordMeta").textContent = `${words} word${words === 1 ? "" : "s"}`;
  if (previewMode) $("preview").innerHTML = renderSafeMarkdown(pendingSave.body);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { flushPendingSave(); }, 250);
});

$("noteSearchInp").addEventListener("input", () => render());

$("autoSwitchChk").addEventListener("change", async (e) => {
  await chrome.storage.local.set({ mpAutoSwitch: e.target.checked });
  checkActiveTabPin(true);
});

$("switchPinnedBtn").addEventListener("click", async () => {
  if (!matchedPinnedNoteId) return;
  await flushPendingSave();
  await chrome.storage.local.set({ mpActive: matchedPinnedNoteId });
  $("pinnedBanner").style.display = "none";
  await render(true);
});

$("noteSelect").addEventListener("change", async (e) => {
  await flushPendingSave();
  await chrome.storage.local.set({ mpActive: e.target.value });
  await render(true);
});

$("newBtn").addEventListener("click", () => {
  $("renameNoteBar").style.display = "none";
  $("newNoteBar").style.display = "flex";
  $("newNoteTitle").value = "";
  $("newNoteTitle").focus();
});

$("cancelNoteBtn").addEventListener("click", () => { $("newNoteBar").style.display = "none"; });

async function createNote() {
  await flushPendingSave();
  const title = $("newNoteTitle").value.trim() || `Note ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  const { notes } = await getStore();
  const id = "n_" + Date.now();
  notes.unshift({ id, title, body: `# ${title}\n\n`, pinnedDomain: "", updatedAt: Date.now() });
  await chrome.storage.local.set({ mpNotes: notes, mpActive: id });
  $("newNoteBar").style.display = "none";
  toast(`Created "${title}"`);
  await render(true);
  $("editor").focus();
}

$("createNoteBtn").addEventListener("click", createNote);
$("newNoteTitle").addEventListener("keydown", (e) => {
  if (e.key === "Enter") createNote();
  else if (e.key === "Escape") $("newNoteBar").style.display = "none";
});

$("renameBtn").addEventListener("click", async () => {
  $("newNoteBar").style.display = "none";
  const { notes, activeId } = await getStore();
  const cur = notes.find((n) => n.id === activeId) || notes[0];
  $("renameNoteInp").value = cur.title;
  $("renameNoteBar").style.display = "flex";
  $("renameNoteInp").focus();
  $("renameNoteInp").select();
});

$("cancelRenameBtn").addEventListener("click", () => { $("renameNoteBar").style.display = "none"; });

async function saveRename() {
  const newTitle = $("renameNoteInp").value.trim();
  if (!newTitle) return toast("Title cannot be empty");
  await flushPendingSave();
  const { notes, activeId } = await getStore();
  const cur = notes.find((n) => n.id === activeId) || notes[0];
  cur.title = newTitle;
  cur.updatedAt = Date.now();
  await chrome.storage.local.set({ mpNotes: notes });
  $("renameNoteBar").style.display = "none";
  toast(`Renamed to "${newTitle}"`);
  render();
}
$("saveRenameBtn").addEventListener("click", saveRename);
$("renameNoteInp").addEventListener("keydown", (e) => {
  if (e.key === "Enter") saveRename();
  else if (e.key === "Escape") $("renameNoteBar").style.display = "none";
});

$("delNoteBtn").addEventListener("click", async () => {
  await flushPendingSave();
  const { notes, activeId } = await getStore();
  if (notes.length <= 1) return toast("Keep at least 1 scratchpad");
  const next = notes.filter((n) => n.id !== activeId);
  await chrome.storage.local.set({ mpNotes: next, mpActive: next[0].id });
  toast("Note deleted");
  await render(true);
});

$("pinSiteBtn").addEventListener("click", async () => {
  await flushPendingSave();
  const { notes, activeId } = await getStore();
  const cur = notes.find((n) => n.id === activeId) || notes[0];
  if (cur.pinnedDomain) {
    cur.pinnedDomain = "";
    await chrome.storage.local.set({ mpNotes: notes });
    toast("Unpinned from site");
    render();
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = hostOf(tab?.url || "");
  if (!host) return toast("Only http/https sites can be pinned");
  cur.pinnedDomain = host;
  await chrome.storage.local.set({ mpNotes: notes });
  toast(`Pinned to ${host}`);
  render();
});

$("clipBtn").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url || !/^https?:/i.test(tab.url)) return toast("Open a web page to clip");
  const prefix = $("editor").value && !$("editor").value.endsWith("\n") ? "\n" : "";
  $("editor").value += `${prefix}- [${tab.title || tab.url}](${tab.url})`;
  $("editor").dispatchEvent(new Event("input"));
  toast("Clipped page link!");
});

$("modeBtn").addEventListener("click", () => {
  previewMode = !previewMode;
  $("editor").style.display = previewMode ? "none" : "block";
  $("preview").style.display = previewMode ? "block" : "none";
  $("modeBtn").textContent = previewMode ? "Edit" : "Preview";
  render();
});

$("copyBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("editor").value);
    toast("Copied Markdown!");
  } catch {
    toast("Clipboard blocked");
  }
});

$("dlBtn").addEventListener("click", async () => {
  await flushPendingSave();
  const { notes, activeId } = await getStore();
  const cur = notes.find((n) => n.id === activeId) || notes[0];
  const url = URL.createObjectURL(new Blob([cur.body || ""], { type: "text/markdown" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(cur.title || "note").replace(/[^a-z0-9_-]/gi, "_")}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Downloaded .md!");
});

$("exportJsonBtn").addEventListener("click", async () => {
  await flushPendingSave();
  const { notes } = await getStore();
  const url = URL.createObjectURL(new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), notes }, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `marginpad-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Exported JSON backup!");
});

$("importJsonBtn").addEventListener("click", () => $("importFileInp").click());
$("importFileInp").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const incoming = Array.isArray(parsed) ? parsed : parsed?.notes;
    if (!Array.isArray(incoming) || !incoming.length) return toast("Invalid backup JSON");
    await flushPendingSave();
    const { notes } = await getStore();
    const existingIds = new Set(notes.map((n) => n.id));
    let added = 0;
    for (const item of incoming) {
      if (!item || typeof item.title !== "string") continue;
      const id = existingIds.has(item.id) ? `n_${Date.now()}_${added}` : String(item.id || `n_${Date.now()}_${added}`);
      existingIds.add(id);
      notes.push({
        id,
        title: item.title,
        body: String(item.body || ""),
        pinnedDomain: String(item.pinnedDomain || ""),
        updatedAt: Number(item.updatedAt) || Date.now()
      });
      added++;
    }
    await chrome.storage.local.set({ mpNotes: notes });
    toast(`Imported ${added} note${added === 1 ? "" : "s"}`);
    render();
  } catch {
    toast("Could not parse JSON file");
  }
});

let clearNoteConfirm = false;
let clearNoteTimer = null;
$("clearNoteBtn").addEventListener("click", async () => {
  if (!clearNoteConfirm) {
    clearNoteConfirm = true;
    $("clearNoteBtn").textContent = "Confirm?";
    clearTimeout(clearNoteTimer);
    clearNoteTimer = setTimeout(() => {
      clearNoteConfirm = false;
      $("clearNoteBtn").textContent = "Clear Note";
    }, 3000);
    return;
  }
  clearNoteConfirm = false;
  clearTimeout(clearNoteTimer);
  $("clearNoteBtn").textContent = "Clear Note";
  $("editor").value = "";
  pendingSave = null;
  clearTimeout(saveTimer);
  saveTimer = null;
  const { notes, activeId } = await getStore();
  const cur = notes.find((n) => n.id === activeId) || notes[0];
  cur.body = "";
  cur.updatedAt = Date.now();
  await chrome.storage.local.set({ mpNotes: notes });
  toast("Current note cleared");
  render(true);
});

let clearAllConfirm = false;
let clearAllTimer = null;
$("clearAllBtn").addEventListener("click", async () => {
  if (!clearAllConfirm) {
    clearAllConfirm = true;
    $("clearAllBtn").textContent = "Confirm All?";
    clearTimeout(clearAllTimer);
    clearAllTimer = setTimeout(() => {
      clearAllConfirm = false;
      $("clearAllBtn").textContent = "Clear All";
    }, 3000);
    return;
  }
  clearAllConfirm = false;
  clearTimeout(clearAllTimer);
  $("clearAllBtn").textContent = "Clear All";
  pendingSave = null;
  clearTimeout(saveTimer);
  saveTimer = null;
  const fresh = makeDefaultNote();
  await chrome.storage.local.set({ mpNotes: [fresh], mpActive: fresh.id });
  toast("All notes cleared");
  render(true);
});

chrome.tabs.onActivated.addListener(() => checkActiveTabPin(true));
chrome.tabs.onUpdated.addListener((_id, info, tab) => {
  if (tab?.active && (info.url || info.status === "complete")) checkActiveTabPin(true);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (isWritingLocally) return;
  if (changes.mpLastClipAt && changes.mpLastClipAt.newValue !== lastKnownClipAt) {
    lastKnownClipAt = changes.mpLastClipAt.newValue;
    toast("Clipped selection added!");
    render(true);
    return;
  }
  if (changes.mpNotes || changes.mpActive) {
    render(Boolean(changes.mpNotes && !pendingSave));
  }
});

render(true).then(() => checkActiveTabPin(true));
