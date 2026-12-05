import {
  createProject, createTrack, createClip, createTextClip, projectDuration, splitClip, trimClip,
  moveClip, duplicateClip, removeClip, setKeyframe, setEffectKeyframe, propertyAt, addEffect, cloneProject, makeId
} from "./engine.js";
import { ProjectStore } from "./storage.js";
import { CompositionRenderer, createMediaElement, formatTime, formatShortTime } from "./render-engine.js";
import { EFFECTS, validatePlugin, effectParameterAt } from "./effects.js";
import { evaluateTransform } from "./animation.js";

const $ = id => document.getElementById(id);
const state = {
  project: null, selectedClipId: null, playhead: 0, zoom: 58, playing: false,
  raf: 0, lastTick: 0, assets: new Map(), history: [], future: [], panel: "media",
  snap: true, dragging: null, renderer: null, saveTimer: 0, exportRecorder: null,
  exportRaf: 0, exportStarted: 0, audioContext: null, audioDestination: null,
  audioNodes: new Map(), exporting: false
};

function toast(message, error = false) {
  const node = document.createElement("div");
  node.className = "toast" + (error ? " error" : "");
  node.textContent = message;
  $("toastHost").append(node);
  setTimeout(() => node.remove(), 2900);
}

function currentProject() { return state.project; }

function watchMediaElement(element, type) {
  const events = type === "image" ? ["load"] : ["loadeddata", "seeked", "timeupdate"];
  events.forEach(name => element.addEventListener(name, renderFrame));
}
function selectedClip() { return state.project?.clips.find(clip => clip.id === state.selectedClipId) || null; }
function selectedTrack() { const clip = selectedClip(); return clip ? state.project.tracks.find(track => track.id === clip.trackId) : null; }
function frameStep() { return 1 / (state.project?.settings.fps || 30); }
function snapTime(time) { return state.snap ? Math.round(time / frameStep()) * frameStep() : time; }

function remember() {
  if (!state.project) return;
  state.history.push(cloneProject(state.project));
  if (state.history.length > 60) state.history.shift();
  state.future = [];
  updateUndoButtons();
}

function updateUndoButtons() {
  $("undoBtn").disabled = !state.history.length;
  $("redoBtn").disabled = !state.future.length;
}

function restoreSnapshot(snapshot) {
  state.project = cloneProject(snapshot);
  if (state.selectedClipId && !selectedClip()) state.selectedClipId = null;
  renderAll();
  scheduleSave();
  updateUndoButtons();
}

function undo() {
  if (!state.history.length) return;
  state.future.push(cloneProject(state.project));
  restoreSnapshot(state.history.pop());
  toast("Undo");
}

function redo() {
  if (!state.future.length) return;
  state.history.push(cloneProject(state.project));
  restoreSnapshot(state.future.pop());
  toast("Redo");
}

async function saveNow() {
  if (!state.project) return;
  state.project.updatedAt = Date.now();
  $("saveIndicator").textContent = "SAVING…";
  try {
    await ProjectStore.saveProject(state.project);
    $("saveIndicator").textContent = "SAVED LOCALLY";
  } catch (error) {
    $("saveIndicator").textContent = "SAVE FAILED";
    console.error(error);
    toast("Project save failed. Check available device storage.", true);
  }
}

function scheduleSave() {
  if (!state.project) return;
  $("saveIndicator").textContent = "UNSAVED CHANGES";
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(saveNow, 500);
}

function releaseAssets() {
  for (const [id, asset] of state.assets) {
    try { asset.element.pause?.(); } catch {}
    if (asset.url) URL.revokeObjectURL(asset.url);
  }
  state.assets.clear();
  state.audioNodes.clear();
  state.audioContext?.close?.().catch(() => {});
  state.audioContext = null;
  state.audioDestination = null;
}

async function hydrateAssets(project) {
  releaseAssets();
  const restored = [];
  for (const metadata of project.assets || []) {
    const stored = await ProjectStore.getAsset(metadata.id);
    if (!stored?.file) continue;
    const url = URL.createObjectURL(stored.file);
    const media = createMediaElement(metadata, url);
    state.assets.set(metadata.id, { ...metadata, ...media, file: stored.file });
    watchMediaElement(media.element, metadata.type);
    restored.push(metadata.id);
  }
  if (restored.length !== (project.assets || []).length) {
    const missing = (project.assets || []).length - restored.length;
    toast(missing + " media file(s) missing. Re-import them to restore the project.", true);
  }
}

async function openProject(project) {
  pausePlayback();
  state.project = project;
  state.selectedClipId = null;
  state.playhead = 0;
  state.history = [];
  state.future = [];
  if (!state.project.plugins) state.project.plugins = [];
  await hydrateAssets(project);
  $("homeView").classList.add("hidden");
  $("editorView").classList.remove("hidden");
  $("projectName").value = project.name;
  state.renderer = new CompositionRenderer($("previewCanvas"), state.assets, currentProject);
  renderAll();
  renderFrame();
  updateUndoButtons();
}

async function startNewProject(name = "Untitled edit") {
  const project = createProject(name);
  project.plugins = [];
  await ProjectStore.saveProject(project);
  await openProject(project);
}

function showHome() {
  pausePlayback();
  releaseAssets();
  state.project = null;
  $("editorView").classList.add("hidden");
  $("homeView").classList.remove("hidden");
  renderProjectGrid();
}

async function renderProjectGrid() {
  try {
    const projects = await ProjectStore.listProjects();
    $("projectCount").textContent = projects.length + (projects.length === 1 ? " PROJECT" : " PROJECTS");
    const grid = $("projectGrid");
    grid.replaceChildren();
    if (!projects.length) {
      const empty = document.createElement("div");
      empty.className = "empty-projects";
      empty.innerHTML = '<div class="empty-icon">＋</div><strong>Your next edit starts here</strong><span>Create a project or import a clip to get started.</span>';
      grid.append(empty);
      return;
    }
    for (const project of projects) {
      const card = document.createElement("button");
      card.className = "project-card";
      const thumb = document.createElement("div");
      thumb.className = "project-thumb";
      thumb.textContent = "▶";
      const details = document.createElement("div");
      details.className = "project-info";
      const name = document.createElement("strong");
      name.textContent = project.name;
      const date = document.createElement("span");
      date.textContent = new Date(project.updatedAt).toLocaleString();
      details.append(name, date);
      card.append(thumb, details);
      card.addEventListener("click", async () => {
        try { await openProject(project); } catch (error) { toast(error.message, true); }
      });
      grid.append(card);
    }
  } catch (error) {
    console.error(error);
    toast("Could not load local projects.", true);
  }
}

function mediaType(file) {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("video/")) return "video";
  return null;
}

function waitForMedia(element, type) {
  return new Promise(resolve => {
    const finish = () => resolve(type === "image" ? 5 : Number(element.duration) || 5);
    if (type === "image") {
      if (element.complete && element.naturalWidth) finish();
      else { element.onload = finish; element.onerror = () => resolve(5); }
    } else {
      if (Number.isFinite(element.duration) && element.duration > 0) finish();
      else {
        element.addEventListener("loadedmetadata", finish, { once: true });
        element.addEventListener("error", () => resolve(5), { once: true });
        setTimeout(() => resolve(5), 8000);
      }
    }
  });
}

async function importFiles(fileList) {
  const files = Array.from(fileList || []).filter(file => mediaType(file));
  if (!files.length) { toast("Choose a video, image or audio file.", true); return; }
  if (!state.project) await startNewProject(files[0].name.replace(/\.[^.]+$/, ""));
  for (const file of files) {
    const type = mediaType(file);
    const id = makeId("asset");
    const descriptor = { id, name: file.name, type, duration: 5, size: file.size, mime: file.type };
    const url = URL.createObjectURL(file);
    const media = createMediaElement(descriptor, url);
    const duration = await waitForMedia(media.element, type);
    descriptor.duration = Math.max(0.1, duration || 5);
    state.assets.set(id, { ...descriptor, ...media, file });
    watchMediaElement(media.element, type);
    state.project.assets.push(descriptor);
    await ProjectStore.saveAsset({ id, projectId: state.project.id, file, name: file.name, type, duration: descriptor.duration });
    const track = findDefaultTrack(type);
    const end = state.project.clips.filter(clip => clip.trackId === track.id).reduce((value, clip) => Math.max(value, clip.start + clip.duration), 0);
    const clip = createClip(descriptor, track.id, end);
    state.project.clips.push(clip);
    state.selectedClipId = clip.id;
    state.playhead = clip.start;
  }
  remember();
  renderAll();
  renderFrame();
  scheduleSave();
  toast(files.length + " media file" + (files.length === 1 ? "" : "s") + " imported");
}

function findDefaultTrack(type) {
  const trackType = type === "audio" ? "audio" : "video";
  let track = state.project.tracks.find(item => item.type === trackType && !item.locked);
  if (!track) {
    track = createTrack(trackType, (trackType === "audio" ? "A" : "V") + (state.project.tracks.filter(item => item.type === trackType).length + 1));
    state.project.tracks.unshift(track);
  }
  return track;
}

function addAssetToTimeline(assetId) {
  const descriptor = state.project.assets.find(item => item.id === assetId);
  if (!descriptor) return;
  remember();
  const track = findDefaultTrack(descriptor.type);
  const start = state.project.clips.filter(clip => clip.trackId === track.id).reduce((end, clip) => Math.max(end, clip.start + clip.duration), 0);
  const clip = createClip(descriptor, track.id, start);
  state.project.clips.push(clip);
  state.selectedClipId = clip.id;
  state.playhead = start;
  renderAll();
  renderFrame();
  scheduleSave();
}

function renderAssets() {
  const list = $("assetList");
  list.replaceChildren();
  $("mediaCount").textContent = String(state.project.assets.length);
  if (!state.project.assets.length) {
    const hint = document.createElement("span");
    hint.className = "muted-help";
    hint.textContent = "Imported video, image and audio files will appear here.";
    list.append(hint);
    return;
  }
  for (const asset of state.project.assets) {
    const button = document.createElement("button");
    button.className = "asset-item";
    const thumb = document.createElement("span");
    thumb.className = "asset-thumb";
    const loaded = state.assets.get(asset.id);
    if (asset.type === "image" && loaded?.url) {
      const image = document.createElement("img");
      image.src = loaded.url;
      image.alt = "";
      thumb.append(image);
    } else thumb.textContent = asset.type === "audio" ? "♫" : "▶";
    const copy = document.createElement("span");
    copy.className = "asset-copy";
    const name = document.createElement("strong");
    name.textContent = asset.name;
    const meta = document.createElement("span");
    meta.textContent = asset.type.toUpperCase() + " · " + formatShortTime(asset.duration);
    copy.append(name, meta);
    button.append(thumb, copy);
    button.title = "Add another instance to the timeline";
    button.addEventListener("click", () => addAssetToTimeline(asset.id));
    list.append(button);
  }
}

function renderPanel() {
  document.querySelectorAll(".workspace-tab").forEach(button => button.classList.toggle("active", button.dataset.panel === state.panel));
  const list = $("assetList");
  $("assetPanelTitle").textContent = state.panel === "media" ? "PROJECT MEDIA" : state.panel === "effects" ? "EFFECT LIBRARY" : "PLUGIN MANAGER";
  $("panelImportBtn").textContent = state.panel === "plugins" ? "Import .pabfx ＋" : state.panel === "effects" ? "Browse effects" : "Import files ＋";
  if (state.panel === "media") { renderAssets(); return; }
  list.replaceChildren();
  if (state.panel === "effects") {
    for (const effect of EFFECTS) {
      const button = document.createElement("button");
      button.className = "asset-item";
      button.innerHTML = '<span class="asset-thumb">✦</span><span class="asset-copy"><strong></strong><span></span></span>';
      button.querySelector("strong").textContent = effect.name;
      button.querySelector("span.asset-copy span").textContent = effect.category.toUpperCase();
      button.addEventListener("click", () => applyEffect(effect));
      list.append(button);
    }
    return;
  }
  const plugins = state.project.plugins || [];
  const pluginLabel = document.createElement("span");
  pluginLabel.className = "muted-help";
  pluginLabel.textContent = plugins.length ? plugins.length + " installed effect package(s)." : "No custom packages installed. Import a validated .pabfx JSON package.";
  list.append(pluginLabel);
  for (const plugin of plugins) {
    const tag = document.createElement("button");
    tag.className = "asset-item";
    tag.innerHTML = '<span class="asset-thumb">◇</span><span class="asset-copy"><strong></strong><span></span></span>';
    tag.querySelector("strong").textContent = plugin.name;
    tag.querySelector("span.asset-copy span").textContent = "v" + plugin.version + (plugin.enabled ? " · ENABLED" : " · DISABLED");
    tag.addEventListener("click", () => {
      if (!selectedClip()) { toast("Select a clip first.", true); return; }
      applyEffect(plugin.effect);
    });
    list.append(tag);
  }
}

function selectClip(clipId) {
  state.selectedClipId = clipId;
  renderTimeline();
  renderInspector();
  renderFrame();
}

function renderTimeline() {
  const project = state.project;
  if (!project) return;
  const trackLabels = $("trackLabels");
  const tracksArea = $("tracksArea");
  const ruler = $("timelineRuler");
  const scrollArea = $("timelineScrollArea");
  const scrollLeft = scrollArea.scrollLeft;
  const duration = Math.max(8, projectDuration(project) + 3);
  const width = Math.ceil(duration * state.zoom + 160);
  tracksArea.style.width = width + "px";
  ruler.style.width = width + "px";
  tracksArea.replaceChildren();
  trackLabels.replaceChildren();
  const gutter = document.createElement("div");
  gutter.className = "ruler-gutter";
  trackLabels.append(gutter);
  project.tracks.forEach((track, index) => {
    const label = document.createElement("div");
    label.className = "track-label";
    const name = document.createElement("span");
    name.textContent = track.name;
    name.style.flex = "1";
    const visibility = document.createElement("button");
    visibility.textContent = track.hidden ? "○" : "◉";
    visibility.title = track.hidden ? "Show track" : "Hide track";
    visibility.addEventListener("click", () => { track.hidden = !track.hidden; renderAll(); renderFrame(); scheduleSave(); });
    const lock = document.createElement("button");
    lock.textContent = track.locked ? "▣" : "□";
    lock.title = track.locked ? "Unlock track" : "Lock track";
    lock.addEventListener("click", () => { track.locked = !track.locked; renderTimeline(); renderInspector(); scheduleSave(); });
    label.append(name, visibility, lock);
    trackLabels.append(label);
    const lane = document.createElement("div");
    lane.className = "track-lane";
    lane.dataset.trackId = track.id;
    lane.dataset.trackIndex = String(index);
    lane.style.width = width + "px";
    for (const clip of project.clips.filter(item => item.trackId === track.id)) {
      const block = document.createElement("div");
      block.className = "timeline-clip" + (clip.id === state.selectedClipId ? " selected" : "") + (clip.type === "audio" ? " audio-clip" : clip.type === "image" ? " image-clip" : "");
      block.style.left = (clip.start * state.zoom) + "px";
      block.style.width = Math.max(10, clip.duration * state.zoom) + "px";
      block.dataset.clipId = clip.id;
      const left = document.createElement("span");
      left.className = "clip-handle";
      left.dataset.edge = "start";
      const labelText = document.createElement("span");
      labelText.className = "clip-name";
      labelText.textContent = clip.name;
      labelText.style.flex = "1";
      const right = document.createElement("span");
      right.className = "clip-handle";
      right.dataset.edge = "end";
      block.append(left, labelText, right);
      block.addEventListener("pointerdown", startClipDrag);
      block.addEventListener("click", event => { event.stopPropagation(); selectClip(clip.id); });
      lane.append(block);
    }
    tracksArea.append(lane);
  });
  ruler.replaceChildren();
  const majorStep = state.zoom < 34 ? 5 : state.zoom < 70 ? 2 : 1;
  for (let second = 0; second <= duration; second += majorStep) {
    const mark = document.createElement("span");
    mark.className = "ruler-mark";
    mark.style.left = (second * state.zoom) + "px";
    mark.textContent = formatShortTime(second);
    ruler.append(mark);
  }
  scrollArea.scrollLeft = Math.min(scrollLeft, Math.max(0, width - scrollArea.clientWidth));
  updatePlayheadPosition();
  $("timelineDuration").textContent = formatShortTime(projectDuration(project));
  $("timelineZoomLabel").textContent = Math.round(state.zoom) + " PX/S";
  $("snapState").textContent = state.snap ? "ON" : "OFF";
  $("snapToggle").classList.toggle("active", state.snap);
}

function startClipDrag(event) {
  event.stopPropagation();
  const element = event.currentTarget;
  const clipId = element.dataset.clipId;
  const clip = state.project.clips.find(item => item.id === clipId);
  if (!clip) return;
  state.selectedClipId = clipId;
  renderInspector();
  document.querySelectorAll(".timeline-clip").forEach(node => node.classList.toggle("selected", node.dataset.clipId === clipId));
  renderFrame();
  const track = state.project.tracks.find(item => item.id === clip.trackId);
  if (track?.locked) { toast("This track is locked.", true); return; }
  const edge = event.target.dataset.edge;
  const mode = edge === "start" ? "trim-start" : edge === "end" ? "trim-end" : "move";
  remember();
  state.dragging = { clipId, mode, startX: event.clientX, startY: event.clientY, base: structuredClone(clip), element };
  element.setPointerCapture?.(event.pointerId);
  event.preventDefault();
}

function updateDrag(event) {
  const drag = state.dragging;
  if (!drag) return;
  const clip = state.project.clips.find(item => item.id === drag.clipId);
  if (!clip) return;
  const delta = snapTime((event.clientX - drag.startX) / state.zoom);
  Object.assign(clip, structuredClone(drag.base));
  if (drag.mode === "move") {
    const laneHeight = 43;
    const areaRect = $("tracksArea").getBoundingClientRect();
    const targetIndex = Math.max(0, Math.min(state.project.tracks.length - 1, Math.floor((event.clientY - areaRect.top) / laneHeight)));
    const targetTrack = state.project.tracks[targetIndex];
    moveClip(state.project, clip.id, Math.max(0, snapTime(drag.base.start + delta)), targetTrack?.type === clip.type || (clip.type === "image" && targetTrack?.type === "video") ? targetTrack.id : drag.base.trackId);
    drag.element.style.left = (clip.start * state.zoom) + "px";
    drag.element.style.top = Math.max(0, (targetIndex - state.project.tracks.findIndex(track => track.id === drag.base.trackId)) * laneHeight) + "px";
  } else if (drag.mode === "trim-start") {
    trimClip(state.project, clip.id, "start", Math.max(0, snapTime(drag.base.start + delta)));
    drag.element.style.left = (clip.start * state.zoom) + "px";
    drag.element.style.width = Math.max(10, clip.duration * state.zoom) + "px";
  } else {
    trimClip(state.project, clip.id, "end", Math.max(clip.start + 0.08, snapTime(drag.base.start + drag.base.duration + delta)));
    drag.element.style.width = Math.max(10, clip.duration * state.zoom) + "px";
  }
  state.playhead = Math.min(state.playhead, projectDuration(state.project));
  renderFrame();
}

function finishDrag() {
  if (!state.dragging) return;
  state.dragging = null;
  renderTimeline();
  renderInspector();
  renderFrame();
  scheduleSave();
}

function updatePlayheadPosition() {
  const playhead = $("playhead");
  playhead.style.left = (state.playhead * state.zoom) + "px";
  playhead.style.transform = "none";
  $("currentTimeLabel").textContent = formatTime(state.playhead, state.project?.settings.fps || 30);
  $("durationLabel").textContent = formatTime(projectDuration(state.project), state.project?.settings.fps || 30);
}

function setPlayhead(time, updateMedia = true) {
  state.playhead = Math.max(0, Math.min(projectDuration(state.project), time));
  updatePlayheadPosition();
  renderInspector();
  if (updateMedia) {
    syncMedia(state.playhead, false);
    renderFrame();
  }
}

function syncMedia(time, play) {
  if (!state.project) return;
  const active = state.project.clips.filter(clip => time >= clip.start && time < clip.start + clip.duration);
  const activeAssetIds = new Set(active.map(clip => clip.assetId));
  for (const clip of state.project.clips) {
    const asset = state.assets.get(clip.assetId);
    if (!asset || (clip.type !== "video" && clip.type !== "audio")) continue;
    const media = asset.element;
    const isActive = activeAssetIds.has(clip.assetId);
    if (!isActive || !play || clip.type === "audio" && state.project.tracks.find(track => track.id === clip.trackId)?.muted) {
      if (!media.paused) media.pause();
      continue;
    }
    const expected = clip.sourceStart + (time - clip.start);
    if (Math.abs(media.currentTime - expected) > (state.exporting ? 0.55 : 0.3)) {
      try { media.currentTime = Math.max(0, expected); } catch {}
    }
    if (clip.type === "audio") {
      const node = state.audioNodes.get(clip.assetId);
      if (node) node.gain.gain.value = Math.max(0, Math.min(2, propertyAt(clip, "volume", time)));
    }
    if (media.paused) media.play().catch(() => {});
  }
  for (const [assetId, asset] of state.assets) {
    if (!activeAssetIds.has(assetId) && (asset.type === "audio" || asset.type === "video") && !asset.element.paused) asset.element.pause();
  }
}

function ensureAudioGraph() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  if (!state.audioContext) {
    state.audioContext = new Context();
    state.audioDestination = state.audioContext.createMediaStreamDestination();
  }
  for (const [assetId, asset] of state.assets) {
    if ((asset.type !== "audio" && asset.type !== "video") || state.audioNodes.has(assetId)) continue;
    try {
      const source = state.audioContext.createMediaElementSource(asset.element);
      const gain = state.audioContext.createGain();
      source.connect(gain);
      gain.connect(state.audioContext.destination);
      gain.connect(state.audioDestination);
      state.audioNodes.set(assetId, { source, gain });
    } catch (error) {
      console.warn("Audio graph setup skipped for", assetId, error);
    }
  }
}

function renderFrame() {
  if (!state.renderer || !state.project) return;
  state.renderer.render(state.playhead);
  $("previewEmpty").classList.toggle("hidden", state.project.clips.some(clip => clip.type !== "audio"));
}

function tick(timestamp) {
  if (!state.playing || !state.project) return;
  if (!state.lastTick) state.lastTick = timestamp;
  const elapsed = Math.min(0.1, (timestamp - state.lastTick) / 1000);
  state.lastTick = timestamp;
  const duration = projectDuration(state.project);
  if (duration > 0) {
    state.playhead += elapsed;
    if (state.playhead >= duration) state.playhead = 0;
  }
  updatePlayheadPosition();
  syncMedia(state.playhead, true);
  renderFrame();
  state.raf = requestAnimationFrame(tick);
}

function playPlayback() {
  if (!state.project || !projectDuration(state.project)) { toast("Add media to the timeline first.", true); return; }
  if (state.playing) { pausePlayback(); return; }
  ensureAudioGraph();
  state.audioContext?.resume?.();
  if (state.playhead >= projectDuration(state.project)) state.playhead = 0;
  state.playing = true;
  $("playBtn").innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 5h3v14H8zM14 5h3v14h-3z"/></svg>';
  state.lastTick = 0;
  state.raf = requestAnimationFrame(tick);
  syncMedia(state.playhead, true);
}

function pausePlayback() {
  state.playing = false;
  cancelAnimationFrame(state.raf);
  $("playBtn").innerHTML = '<svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7z"/></svg>';
  for (const asset of state.assets.values()) {
    if (asset.type === "video" || asset.type === "audio") asset.element.pause();
  }
  renderFrame();
}

function renderInspector() {
  const clip = selectedClip();
  $("editorView").classList.toggle("has-selection", Boolean(clip));
  const container = $("inspectorContent");
  container.replaceChildren();
  if (!clip) {
    $("selectionType").textContent = "NO SELECTION";
    const empty = document.createElement("div");
    empty.className = "inspector-empty";
    empty.innerHTML = '<div class="inspector-empty-icon">⌖</div><strong>Select a clip</strong><span>Clip controls, effects and animation settings will appear here.</span>';
    container.append(empty);
    return;
  }
  $("selectionType").textContent = clip.type.toUpperCase() + " CLIP";
  const props = clip.type === "audio" ? [["volume", "Volume", 0, 2, 0.01]] : [
    ["x", "Position X", -960, 960, 1], ["y", "Position Y", -540, 540, 1],
    ["scaleX", "Scale X", 0.1, 4, 0.01], ["scaleY", "Scale Y", 0.1, 4, 0.01],
    ["rotation", "Rotation", -180, 180, 1], ["opacity", "Opacity", 0, 1, 0.01]
  ];
  if (clip.type === "text") {
    const textSection = document.createElement("section");
    textSection.className = "inspector-section";
    const textTitle = document.createElement("h3");
    textTitle.className = "inspector-section-title";
    textTitle.textContent = "TEXT CONTENT";
    const content = document.createElement("textarea");
    content.className = "inspector-textarea";
    content.value = clip.text?.content || "";
    content.rows = 3;
    content.maxLength = 500;
    content.addEventListener("focus", remember);
    content.addEventListener("input", () => { clip.text.content = content.value; renderFrame(); scheduleSave(); });
    textSection.append(textTitle, content);

    const styleGrid = document.createElement("div");
    styleGrid.className = "text-style-grid";
    const colorLabel = document.createElement("label");
    colorLabel.textContent = "Fill";
    const fill = document.createElement("input");
    fill.type = "color";
    fill.value = clip.text?.fill || "#ffffff";
    fill.addEventListener("focus", remember);
    fill.addEventListener("input", () => { clip.text.fill = fill.value; renderFrame(); scheduleSave(); });
    colorLabel.append(fill);

    const strokeLabel = document.createElement("label");
    strokeLabel.textContent = "Stroke";
    const stroke = document.createElement("input");
    stroke.type = "color";
    stroke.value = clip.text?.stroke || "#10131b";
    stroke.addEventListener("focus", remember);
    stroke.addEventListener("input", () => { clip.text.stroke = stroke.value; renderFrame(); scheduleSave(); });
    strokeLabel.append(stroke);

    const fontSelect = document.createElement("select");
    fontSelect.className = "inspector-select";
    [["Arial, sans-serif","Arial"],["Georgia, serif","Georgia"],["Impact, sans-serif","Impact"],["'Courier New', monospace","Courier New"]].forEach(([value,label]) => {
      const option = document.createElement("option"); option.value = value; option.textContent = label; fontSelect.append(option);
    });
    fontSelect.value = clip.text?.fontFamily || "Arial, sans-serif";
    fontSelect.addEventListener("change", () => { remember(); clip.text.fontFamily = fontSelect.value; renderFrame(); scheduleSave(); });
    const alignSelect = document.createElement("select");
    alignSelect.className = "inspector-select";
    [["left","Left"],["center","Center"],["right","Right"]].forEach(([value,label]) => {
      const option = document.createElement("option"); option.value = value; option.textContent = label; alignSelect.append(option);
    });
    alignSelect.value = clip.text?.align || "center";
    alignSelect.addEventListener("change", () => { remember(); clip.text.align = alignSelect.value; renderFrame(); scheduleSave(); });
    styleGrid.append(colorLabel, strokeLabel, fontSelect, alignSelect);
    textSection.append(styleGrid);
    const fontRow = document.createElement("div");
    fontRow.className = "property-row";
    const fontLabel = document.createElement("label"); fontLabel.textContent = "Font size";
    const fontSize = document.createElement("input");
    fontSize.type = "range"; fontSize.min = "12"; fontSize.max = "260"; fontSize.value = clip.text?.fontSize || 96;
    const fontValue = document.createElement("input");
    fontValue.type = "number"; fontValue.min = "12"; fontValue.max = "260"; fontValue.value = fontSize.value;
    const updateFontSize = value => { const n = Math.max(12, Math.min(260, Number(value) || 96)); clip.text.fontSize = n; fontSize.value = String(n); fontValue.value = String(n); renderFrame(); scheduleSave(); };
    fontSize.addEventListener("pointerdown", remember);
    fontSize.addEventListener("input", () => { updateFontSize(fontSize.value); });
    fontValue.addEventListener("focus", remember);
    fontValue.addEventListener("change", () => { updateFontSize(fontValue.value); });
    fontRow.append(fontLabel, fontSize, fontValue);
    textSection.append(fontRow);
    container.append(textSection);
  }
  const transformSection = document.createElement("section");
  transformSection.className = "inspector-section";
  const title = document.createElement("h3");
  title.className = "inspector-section-title";
  title.textContent = clip.type === "audio" ? "AUDIO LEVEL" : "TRANSFORM";
  transformSection.append(title);
  for (const [property, label, min, max, step] of props) {
    const row = document.createElement("div");
    row.className = "property-row";
    const labelWrap = document.createElement("div");
    labelWrap.className = "property-label";
    const name = document.createElement("label");
    name.textContent = label;
    const key = document.createElement("button");
    key.className = "key-button" + ((clip.keyframes?.[property] || []).some(frame => Math.abs(frame.time - (state.playhead - clip.start)) < 0.04) ? " keyed" : "");
    key.textContent = "◇";
    key.title = "Set keyframe at playhead";
    key.addEventListener("click", () => {
      remember();
      const value = Number(valueInput.value);
      setKeyframe(clip, property, state.playhead, value);
      renderInspector();
      scheduleSave();
      toast("Keyframe added");
    });
    labelWrap.append(name, key);
    const slider = document.createElement("input");
    slider.type = "range"; slider.min = min; slider.max = max; slider.step = step;
    slider.value = propertyAt(clip, property, state.playhead);
    const valueInput = document.createElement("input");
    valueInput.type = "number"; valueInput.min = min; valueInput.max = max; valueInput.step = step;
    valueInput.value = Number(slider.value).toFixed(step < 1 ? 2 : 0);
    let recorded = false;
    const update = value => {
      const numeric = Math.max(min, Math.min(max, Number(value)));
      valueInput.value = String(numeric);
      slider.value = String(numeric);
      const frames = clip.keyframes[property] || [];
      if (frames.length) setKeyframe(clip, property, state.playhead, numeric);
      else clip.transform[property] = numeric;
      renderFrame();
      if (!recorded) { scheduleSave(); }
    };
    slider.addEventListener("pointerdown", () => { if (!recorded) { remember(); recorded = true; } });
    slider.addEventListener("input", () => update(slider.value));
    slider.addEventListener("change", () => { renderInspector(); scheduleSave(); });
    valueInput.addEventListener("focus", () => { if (!recorded) { remember(); recorded = true; } });
    valueInput.addEventListener("change", () => { update(valueInput.value); renderInspector(); scheduleSave(); });
    row.append(labelWrap, slider, valueInput);
    transformSection.append(row);
  }
  container.append(transformSection);

  if (clip.type !== "audio") {
    const effectsSection = document.createElement("section");
    effectsSection.className = "inspector-section";
    const effectTitle = document.createElement("h3");
    effectTitle.className = "inspector-section-title";
    effectTitle.textContent = "EFFECT STACK";
    effectsSection.append(effectTitle);
    const select = document.createElement("select");
    select.className = "inspector-select";
    select.innerHTML = '<option value="">Add an effect…</option>';
    EFFECTS.forEach(effect => {
      const option = document.createElement("option");
      option.value = effect.type;
      option.textContent = effect.category + " / " + effect.name;
      select.append(option);
    });
    select.addEventListener("change", () => {
      const effect = EFFECTS.find(item => item.type === select.value);
      if (effect) applyEffect(effect);
    });
    effectsSection.append(select);
    for (const effect of clip.effects) {
      const definition = EFFECTS.find(item => item.type === effect.type);
      if (!definition) continue;
      const card = document.createElement("div");
      card.className = "effect-card";
      const head = document.createElement("div");
      head.className = "effect-card-head";
      const label = document.createElement("span");
      label.textContent = effect.name;
      const remove = document.createElement("button");
      remove.textContent = "×";
      remove.title = "Remove effect";
      remove.addEventListener("click", () => {
        remember();
        clip.effects = clip.effects.filter(item => item.id !== effect.id);
        renderInspector(); renderFrame(); scheduleSave();
      });
      head.append(label, remove);
      card.append(head);
      for (const control of definition.controls) {
        const line = document.createElement("div");
        line.className = "effect-control";
        const labelLine = document.createElement("label");
        const caption = document.createElement("span"); caption.textContent = control.label;
        const value = document.createElement("span"); value.textContent = Number(effectParameterAt(effect, control.key, Math.max(0, state.playhead - clip.start))).toFixed(control.step < 1 ? 1 : 0) + control.unit;
        const key = document.createElement("button");
        key.className = "key-button" + ((effect.keyframes?.[control.key] || []).some(frame => Math.abs(frame.time - (state.playhead - clip.start)) < 0.04) ? " keyed" : "");
        key.textContent = "◇";
        key.title = "Keyframe this effect parameter";
        key.addEventListener("click", () => {
          remember();
          setEffectKeyframe(effect, control.key, state.playhead - clip.start, Number(input.value));
          renderInspector(); renderFrame(); scheduleSave();
          toast("Effect keyframe added");
        });
        labelLine.append(caption, value, key);
        const input = document.createElement("input");
        input.type = "range"; input.min = control.min; input.max = control.max; input.step = control.step; input.value = effectParameterAt(effect, control.key, Math.max(0, state.playhead - clip.start));
        input.addEventListener("pointerdown", remember);
        input.addEventListener("pointerdown", remember);
        input.addEventListener("input", () => {
          const numeric = Number(input.value);
          const frames = effect.keyframes?.[control.key] || [];
          if (frames.length) setEffectKeyframe(effect, control.key, state.playhead - clip.start, numeric);
          else effect.parameters[control.key] = numeric;
          value.textContent = numeric.toFixed(control.step < 1 ? 1 : 0) + control.unit;
          renderFrame(); scheduleSave();
        });
        line.append(labelLine, input);
        card.append(line);
      }
      effectsSection.append(card);
    }
    container.append(effectsSection);
  }
  const clipSection = document.createElement("section");
  clipSection.className = "inspector-section";
  const clipTitle = document.createElement("h3");
  clipTitle.className = "inspector-section-title";
  clipTitle.textContent = "CLIP TIMING";
  const info = document.createElement("div");
  info.style.cssText = "font:9px var(--mono);color:#8c98aa;line-height:1.9";
  info.textContent = "Start " + formatShortTime(clip.start) + "   Duration " + formatShortTime(clip.duration) + "   Source in " + formatShortTime(clip.sourceStart);
  clipSection.append(clipTitle, info);
  container.append(clipSection);
}

function applyEffect(definition) {
  const clip = selectedClip();
  if (!clip) { toast("Select a video or image clip first.", true); return; }
  remember();
  addEffect(clip, definition);
  renderInspector();
  renderFrame();
  scheduleSave();
  toast(definition.name + " added");
}

function renderAll() {
  if (!state.project) return;
  $("projectName").value = state.project.name;
  $("previewResolution").textContent = state.project.settings.width + " × " + state.project.settings.height;
  $("fpsReadout").textContent = state.project.settings.fps + " FPS";
  renderPanel();
  renderTimeline();
  renderInspector();
  updatePlayheadPosition();
  updateUndoButtons();
}

function openImport() { $("mediaInput").click(); }

async function installPluginFile(file) {
  try {
    const parsed = JSON.parse(await file.text());
    const plugin = validatePlugin(parsed);
    const existing = (state.project.plugins || []).findIndex(item => item.id === plugin.id);
    remember();
    if (existing >= 0) state.project.plugins[existing] = plugin;
    else state.project.plugins.push(plugin);
    state.panel = "plugins";
    renderPanel();
    scheduleSave();
    toast("Installed " + plugin.name);
  } catch (error) {
    toast("Plugin rejected: " + error.message, true);
  }
}

function addTextLayer() {
  if (!state.project) return;
  remember();
  let track = state.project.tracks.find(item => item.type === "video" && !item.locked);
  if (!track) {
    track = createTrack("video", "V" + (state.project.tracks.length + 1));
    state.project.tracks.unshift(track);
  }
  const clip = createTextClip(track.id, snapTime(state.playhead), "Your text");
  state.project.clips.push(clip);
  state.selectedClipId = clip.id;
  renderAll();
  renderFrame();
  scheduleSave();
  toast("Text layer added");
}

function updateTrackCount() {
  const videoCount = state.project.tracks.filter(track => track.type === "video").length;
  const audioCount = state.project.tracks.filter(track => track.type === "audio").length;
  const type = audioCount < 2 && videoCount >= 4 ? "audio" : "video";
  const count = state.project.tracks.filter(track => track.type === type).length + 1;
  remember();
  state.project.tracks.unshift(createTrack(type, (type === "audio" ? "A" : "V") + count));
  renderTimeline();
  scheduleSave();
}

function splitSelected() {
  const clip = selectedClip();
  if (!clip) { toast("Select a clip to split.", true); return; }
  remember();
  const next = splitClip(state.project, clip.id, state.playhead);
  if (!next) { state.history.pop(); updateUndoButtons(); toast("Move the playhead inside the selected clip to split it.", true); return; }
  state.selectedClipId = next.id;
  renderAll(); renderFrame(); scheduleSave();
}

function duplicateSelected() {
  const clip = selectedClip();
  if (!clip) { toast("Select a clip to duplicate.", true); return; }
  remember();
  const next = duplicateClip(state.project, clip.id);
  state.selectedClipId = next?.id || null;
  renderAll(); scheduleSave(); toast("Clip duplicated");
}

function deleteSelected() {
  const clip = selectedClip();
  if (!clip) { toast("Select a clip to delete.", true); return; }
  remember();
  if (!removeClip(state.project, clip.id)) { state.history.pop(); updateUndoButtons(); toast("This track is locked.", true); return; }
  state.selectedClipId = null;
  renderAll(); renderFrame(); scheduleSave();
}

function setupMediaListeners() {
  for (const asset of state.assets.values()) {
    if (asset.type === "image") continue;
    asset.element.addEventListener("timeupdate", () => {
      if (state.playing || state.exporting) return;
      renderFrame();
    });
  }
}

function choosePanel(panel) {
  state.panel = panel;
  renderPanel();
}

function updateProjectName() {
  if (!state.project) return;
  const name = $("projectName").value.trim() || "Untitled edit";
  state.project.name = name;
  scheduleSave();
}

function startScrub(event) {
  if (event.target.closest(".timeline-clip")) return;
  if (state.playing) pausePlayback();
  const rect = $("timelineScrollArea").getBoundingClientRect();
  const x = event.clientX - rect.left + $("timelineScrollArea").scrollLeft;
  setPlayhead(snapTime(x / state.zoom));
}

function startExport() {
  if (!state.project || !projectDuration(state.project)) { toast("Add clips to the timeline before exporting.", true); return; }
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    $("exportFormatNote").textContent = "This browser does not support canvas recording. Open the editor in a current Chromium-based browser.";
    toast("Video export is not supported in this browser.", true);
    return;
  }
  if (state.exporting) { cancelExport(); return; }
  const canvas = $("previewCanvas");
  const fps = Number($("exportFps").value) || 30;
  const [width, height] = $("exportSize").value.split("x").map(Number);
  const codecs = [
    ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "mp4"],
    ["video/webm;codecs=vp9,opus", "webm"],
    ["video/webm;codecs=vp8,opus", "webm"],
    ["video/webm", "webm"]
  ];
  const choice = codecs.find(([mime]) => MediaRecorder.isTypeSupported(mime));
  if (!choice) { toast("No supported recording codec was found.", true); return; }
  pausePlayback();
  ensureAudioGraph();
  state.audioContext?.resume?.();
  state.renderer.resize(width, height);
  const videoStream = canvas.captureStream(fps);
  const tracks = [...videoStream.getVideoTracks()];
  if (state.audioDestination) tracks.push(...state.audioDestination.stream.getAudioTracks());
  const stream = new MediaStream(tracks);
  const chunks = [];
  try {
    const recorder = new MediaRecorder(stream, { mimeType: choice[0], videoBitsPerSecond: width >= 1920 ? 12000000 : 6500000 });
    state.exportRecorder = recorder;
    state.exporting = true;
    state.exportStarted = performance.now();
    state.exportChunks = chunks;
    state.exportCancelled = false;
    state.exportStream = stream;
    recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
    recorder.onerror = event => { toast("Export failed: " + (event.error?.message || "recording error"), true); finishExportUi(); };
    recorder.onstop = () => {
      if (!state.exportCancelled && chunks.length) {
        const blob = new Blob(chunks, { type: choice[0] });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = (state.project.name || "pab-motion").replace(/[^a-z0-9-_]+/gi, "-") + "." + choice[1];
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast("Export finished");
      } else if (state.exportCancelled) {
        toast("Export cancelled");
      }
      finishExportUi();
    };
    $("exportProgressWrap").classList.remove("hidden");
    $("startExportBtn").textContent = "Cancel export";
    $("exportFormatNote").textContent = "Recording " + choice[1].toUpperCase() + " at " + width + " × " + height + " / " + fps + " FPS. Keep this screen open until export completes.";
    state.playhead = 0;
    recorder.start(500);
    exportFrame();
  } catch (error) {
    state.exporting = false;
    state.renderer.resize(1280, 720);
    toast("Could not start export: " + error.message, true);
  }
}

function exportFrame() {
  if (!state.exporting) return;
  const elapsed = (performance.now() - state.exportStarted) / 1000;
  const duration = projectDuration(state.project);
  state.playhead = Math.min(duration, elapsed);
  updatePlayheadPosition();
  syncMedia(state.playhead, true);
  renderFrame();
  const percent = duration ? Math.min(100, elapsed / duration * 100) : 100;
  $("exportProgressBar").style.width = percent + "%";
  $("exportProgressText").textContent = Math.round(percent) + "% · " + formatShortTime(Math.min(duration, elapsed)) + " / " + formatShortTime(duration);
  if (elapsed >= duration) {
    state.exportRecorder?.stop();
    return;
  }
  state.exportRaf = requestAnimationFrame(exportFrame);
}

function finishExportUi() {
  cancelAnimationFrame(state.exportRaf);
  state.exporting = false;
  state.exportRecorder = null;
  state.exportStream?.getTracks?.().forEach(track => track.stop());
  state.exportStream = null;
  const fullPreview = $("qualityBtn").textContent === "FULL";
  state.renderer?.resize(fullPreview ? 1280 : 640, fullPreview ? 720 : 360);
  state.playhead = 0;
  updatePlayheadPosition();
  syncMedia(0, false);
  renderFrame();
  $("startExportBtn").textContent = "Start export";
  $("exportProgressWrap").classList.add("hidden");
  $("exportProgressBar").style.width = "0%";
}

function cancelExport() {
  state.exportCancelled = true;
  if (state.exportRecorder?.state === "recording") state.exportRecorder.stop();
  else finishExportUi();
  $("exportFormatNote").textContent = "Export cancelled.";
}

async function exportProjectFile() {
  const exportData = { ...state.project, exportedAt: new Date().toISOString(), format: "pabproj" };
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = (state.project.name || "pab-project") + ".pabproj";
  anchor.click();
  URL.revokeObjectURL(url);
  toast("Project file saved. Media files remain stored separately on this device.");
}

function bindEvents() {
  $("dockMedia").addEventListener("click", openImport);
  $("dockText").addEventListener("click", addTextLayer);
  for (const id of ["dock3d","dockSolid","dockAdjustment","dockNull","dockShape","dockVector"]) {
    $(id).addEventListener("click", () => toast("This layer type is not implemented in this build yet.", true));
  }
  $("newProjectBtn").addEventListener("click", () => startNewProject().catch(error => toast(error.message, true)));
  $("homeImportBtn").addEventListener("click", openImport);
  $("addMediaBtn").addEventListener("click", openImport);
  $("panelImportBtn").addEventListener("click", () => {
    if (state.panel === "plugins") $("pluginInput").click();
    else if (state.panel === "effects") toast("Choose an effect from the library to add it to the selected clip.");
    else openImport();
  });
  $("mediaInput").addEventListener("change", event => {
    importFiles(event.target.files).catch(error => toast(error.message, true));
    event.target.value = "";
  });
  $("pluginInput").addEventListener("change", event => {
    const file = event.target.files?.[0];
    if (file && state.project) installPluginFile(file);
    event.target.value = "";
  });
  $("backHome").addEventListener("click", async () => { await saveNow(); showHome(); });
  $("projectName").addEventListener("change", updateProjectName);
  $("undoBtn").addEventListener("click", undo);
  $("redoBtn").addEventListener("click", redo);
  $("playBtn").addEventListener("click", playPlayback);
  $("jumpStartBtn").addEventListener("click", () => { pausePlayback(); setPlayhead(0); });
  $("jumpEndBtn").addEventListener("click", () => { pausePlayback(); setPlayhead(projectDuration(state.project)); });
  $("splitBtn").addEventListener("click", splitSelected);
  $("duplicateBtn").addEventListener("click", duplicateSelected);
  $("deleteBtn").addEventListener("click", deleteSelected);
  $("addTrackBtn").addEventListener("click", updateTrackCount);
  $("addTextBtn").addEventListener("click", addTextLayer);
  $("zoomRange").addEventListener("input", event => {
    state.zoom = Number(event.target.value);
    renderTimeline();
  });
  $("snapToggle").addEventListener("click", () => {
    state.snap = !state.snap;
    $("snapToggle").classList.toggle("active", state.snap);
    $("snapState").textContent = state.snap ? "ON" : "OFF";
  });
  $("timelineRuler").addEventListener("pointerdown", startScrub);
  $("tracksArea").addEventListener("pointerdown", startScrub);
  window.addEventListener("pointermove", updateDrag);
  window.addEventListener("pointerup", finishDrag);
  document.querySelectorAll(".workspace-tab").forEach(button => button.addEventListener("click", () => choosePanel(button.dataset.panel)));
  $("exportBtn").addEventListener("click", () => {
    $("exportDialog").classList.remove("hidden");
    const supported = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find(type => window.MediaRecorder?.isTypeSupported(type));
    $("exportFormatNote").textContent = supported ? "Available format: " + (supported.includes("mp4") ? "MP4" : "WebM") + ". The editor uses the browser's actual encoder support." : "This browser does not report a supported MediaRecorder codec.";
  });
  $("startExportBtn").addEventListener("click", startExport);
  $("qualityBtn").addEventListener("click", () => {
    const full = $("qualityBtn").textContent === "DRAFT";
    $("qualityBtn").textContent = full ? "FULL" : "DRAFT";
    state.renderer?.resize(full ? 1280 : 640, full ? 720 : 360);
    renderFrame();
  });
  $("fullscreenBtn").addEventListener("click", () => {
    const stage = document.querySelector(".preview-mat");
    if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
  });
  $("homeSettings").addEventListener("click", () => $("infoDialog").classList.remove("hidden"));
  document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => $(button.dataset.close).classList.add("hidden")));
  document.querySelectorAll(".modal").forEach(modal => modal.addEventListener("click", event => {
    if (event.target === modal && !state.exporting) modal.classList.add("hidden");
  }));
  window.addEventListener("beforeunload", () => {
    if (state.project) ProjectStore.saveProject(state.project);
  });
  $("exportDialog").addEventListener("keydown", event => { if (event.key === "Escape" && !state.exporting) $("exportDialog").classList.add("hidden"); });
}

async function init() {
  bindEvents();
  await renderProjectGrid();
  const params = new URLSearchParams(location.search);
  const projectId = params.get("project");
  if (projectId) {
    const project = await ProjectStore.getProject(projectId);
    if (project) await openProject(project);
  }
}
init().catch(error => { console.error(error); toast("Editor startup failed: " + error.message, true); });
