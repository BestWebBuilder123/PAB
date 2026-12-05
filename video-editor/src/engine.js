export const DEFAULT_FPS = 30;

export function makeId(prefix = "id") {
  return prefix + "-" + Math.random().toString(36).slice(2, 10);
}

export function createProject(name = "Untitled edit") {
  const videoTrack = createTrack("video", "V1");
  const overlayTrack = createTrack("video", "V2");
  const audioTrack = createTrack("audio", "A1");
  return {
    id: makeId("project"),
    name,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    settings: { width: 1920, height: 1080, fps: DEFAULT_FPS, background: "#080a10" },
    tracks: [overlayTrack, videoTrack, audioTrack],
    clips: [],
    assets: [],
    markers: [],
    version: 1
  };
}

export function createTrack(type = "video", name) {
  return {
    id: makeId("track"),
    type,
    name: name || (type === "audio" ? "A" : "V") + "1",
    hidden: false,
    muted: false,
    locked: false
  };
}

export function createClip(asset, trackId, start = 0) {
  const duration = Math.max(0.1, Number(asset.duration) || 5);
  return {
    id: makeId("clip"),
    assetId: asset.id,
    name: asset.name || "Media",
    type: asset.type,
    trackId,
    start: Math.max(0, start),
    sourceStart: 0,
    duration,
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1 },
    effects: [],
    keyframes: { x: [], y: [], scaleX: [], scaleY: [], rotation: [], opacity: [], volume: [] },
    selected: false
  };
}

export function createTextClip(trackId, start = 0, content = "Your text") {
  const clip = createClip({ id: makeId("text-asset"), name: "Text layer", type: "text", duration: 4 }, trackId, start);
  clip.text = {
    content,
    fontFamily: "Arial, sans-serif",
    fontSize: 96,
    fontWeight: 700,
    fill: "#ffffff",
    stroke: "#10131b",
    strokeWidth: 0,
    shadowBlur: 0,
    align: "center"
  };
  return clip;
}

export function projectDuration(project) {
  return project.clips.reduce((end, clip) => Math.max(end, clip.start + clip.duration), 0);
}

export function activeClipsAt(project, time) {
  const trackOrder = new Map(project.tracks.map((track, index) => [track.id, index]));
  return project.clips
    .filter(clip => time >= clip.start && time < clip.start + clip.duration)
    .filter(clip => {
      const track = project.tracks.find(item => item.id === clip.trackId);
      return track && !track.hidden;
    })
    .sort((a, b) => (trackOrder.get(b.trackId) || 0) - (trackOrder.get(a.trackId) || 0));
}

export function moveClip(project, clipId, start, trackId) {
  const clip = project.clips.find(item => item.id === clipId);
  if (!clip) return false;
  const track = project.tracks.find(item => item.id === (trackId || clip.trackId));
  if (!track || track.locked) return false;
  clip.start = Math.max(0, Number(start) || 0);
  if (trackId) clip.trackId = trackId;
  project.updatedAt = Date.now();
  return true;
}

function trimKeyframeMap(map, from, duration, fallback = {}) {
  const result = {};
  for (const [property, source] of Object.entries(map || {})) {
    const frames = (source || []).slice().sort((x, y) => x.time - y.time);
    if (!frames.length) continue;
    const easing = frames.filter(frame => frame.time <= from).at(-1)?.easing || "linear";
    const value = animatedValue(frames, from, fallback[property] ?? 0);
    result[property] = [{ time: 0, value, easing }, ...frames
      .filter(frame => frame.time > from && frame.time <= from + duration)
      .map(frame => ({ ...frame, time: frame.time - from }))];
  }
  return result;
}

function splitKeyframeMap(map, splitTime, fallback = {}) {
  const left = {};
  const right = {};
  for (const [property, source] of Object.entries(map || {})) {
    const frames = (source || []).slice().sort((x, y) => x.time - y.time);
    if (!frames.length) continue;
    const value = animatedValue(frames, splitTime, fallback[property] ?? 0);
    const easing = frames.filter(frame => frame.time <= splitTime).at(-1)?.easing || "linear";
    left[property] = frames.filter(frame => frame.time <= splitTime);
    if (!left[property].some(frame => Math.abs(frame.time - splitTime) < 0.0001)) {
      left[property].push({ time: splitTime, value, easing });
    }
    right[property] = [
      { time: 0, value, easing },
      ...frames.filter(frame => frame.time > splitTime).map(frame => ({ ...frame, time: frame.time - splitTime }))
    ];
  }
  return [left, right];
}

export function trimClip(project, clipId, edge, timelineTime, minDuration = 0.08) {
  const clip = project.clips.find(item => item.id === clipId);
  if (!clip) return false;
  const track = project.tracks.find(item => item.id === clip.trackId);
  if (track?.locked) return false;
  if (edge === "start") {
    const nextStart = Math.max(0, Math.min(Number(timelineTime), clip.start + clip.duration - minDuration));
    const delta = nextStart - clip.start;
    clip.start = nextStart;
    clip.sourceStart += delta;
    clip.duration -= delta;
    clip.keyframes = trimKeyframeMap(clip.keyframes, delta, clip.duration, clip.transform);
    clip.effects = clip.effects.map(effect => ({
      ...effect,
      keyframes: trimKeyframeMap(effect.keyframes, delta, clip.duration, effect.parameters)
    }));
  } else if (edge === "end") {
    const nextEnd = Math.max(clip.start + minDuration, Number(timelineTime));
    clip.duration = Math.max(minDuration, nextEnd - clip.start);
    for (const frames of Object.values(clip.keyframes || {})) {
      for (let i = frames.length - 1; i >= 0; i--) if (frames[i].time > clip.duration) frames.splice(i, 1);
    }
    clip.effects.forEach(effect => {
      for (const frames of Object.values(effect.keyframes || {})) {
        for (let i = frames.length - 1; i >= 0; i--) if (frames[i].time > clip.duration) frames.splice(i, 1);
      }
    });
  } else return false;
  project.updatedAt = Date.now();
  return true;
}

export function splitClip(project, clipId, timelineTime) {
  const index = project.clips.findIndex(item => item.id === clipId);
  if (index < 0) return null;
  const clip = project.clips[index];
  const track = project.tracks.find(item => item.id === clip.trackId);
  const cut = Number(timelineTime);
  if (track?.locked || !Number.isFinite(cut) || cut <= clip.start + 0.04 || cut >= clip.start + clip.duration - 0.04) return null;
  const leftDuration = cut - clip.start;
  const right = {
    ...structuredClone(clip),
    id: makeId("clip"),
    start: cut,
    sourceStart: clip.sourceStart + leftDuration,
    duration: clip.duration - leftDuration
  };
  const [leftKeys, rightKeys] = splitKeyframeMap(clip.keyframes, leftDuration, clip.transform);
  clip.keyframes = leftKeys;
  right.keyframes = rightKeys;
  const rightEffectKeyframes = [];
  clip.effects.forEach(effect => {
    const [leftEffectKeys, rightEffectKeys] = splitKeyframeMap(effect.keyframes, leftDuration, effect.parameters);
    effect.keyframes = leftEffectKeys;
    rightEffectKeyframes.push(rightEffectKeys);
  });
  right.effects = clip.effects.map((effect, index) => ({
    ...structuredClone(effect),
    keyframes: rightEffectKeyframes[index]
  }));
  clip.duration = leftDuration;
  project.clips.splice(index + 1, 0, right);
  project.updatedAt = Date.now();
  return right;
}

export function duplicateClip(project, clipId) {
  const clip = project.clips.find(item => item.id === clipId);
  if (!clip) return null;
  const duplicate = {
    ...structuredClone(clip),
    id: makeId("clip"),
    start: clip.start + clip.duration,
    keyframes: structuredClone(clip.keyframes),
    effects: structuredClone(clip.effects)
  };
  project.clips.push(duplicate);
  project.updatedAt = Date.now();
  return duplicate;
}

export function removeClip(project, clipId) {
  const index = project.clips.findIndex(item => item.id === clipId);
  if (index < 0) return false;
  const track = project.tracks.find(item => item.id === project.clips[index].trackId);
  if (track?.locked) return false;
  project.clips.splice(index, 1);
  project.updatedAt = Date.now();
  return true;
}

export function setKeyframe(clip, property, timelineTime, value, easing = "linear") {
  if (!clip.keyframes[property]) clip.keyframes[property] = [];
  const localTime = Math.max(0, timelineTime - clip.start);
  const frames = clip.keyframes[property];
  const existing = frames.findIndex(frame => Math.abs(frame.time - localTime) < 0.0001);
  const frame = { time: localTime, value: Number(value), easing };
  if (existing >= 0) frames[existing] = frame;
  else frames.push(frame);
  frames.sort((a, b) => a.time - b.time);
  return frame;
}

export function animatedValue(frames = [], time, fallback) {
  if (!frames.length) return fallback;
  const ordered = frames.slice().sort((a, b) => a.time - b.time);
  if (time <= ordered[0].time) return ordered[0].value;
  if (time >= ordered[ordered.length - 1].time) return ordered[ordered.length - 1].value;
  let left = ordered[0], right = ordered[1];
  for (let i = 1; i < ordered.length; i++) {
    if (time <= ordered[i].time) { left = ordered[i - 1]; right = ordered[i]; break; }
  }
  const span = Math.max(0.000001, right.time - left.time);
  let amount = (time - left.time) / span;
  const easing = left.easing || "linear";
  if (easing === "ease-in") amount *= amount;
  else if (easing === "ease-out") amount = 1 - Math.pow(1 - amount, 2);
  else if (easing === "ease-in-out") amount = amount < 0.5 ? 2 * amount * amount : 1 - Math.pow(-2 * amount + 2, 2) / 2;
  return left.value + (right.value - left.value) * amount;
}

export function propertyAt(clip, property, timelineTime) {
  const fallback = clip.transform?.[property] ?? (property === "volume" ? 1 : 0);
  return animatedValue(clip.keyframes?.[property] || [], timelineTime - clip.start, fallback);
}

export function addEffect(clip, effectDefinition) {
  const effect = {
    id: makeId("effect"),
    type: effectDefinition.type,
    name: effectDefinition.name,
    enabled: true,
    parameters: { ...effectDefinition.defaults },
    keyframes: {}
  };
  clip.effects.push(effect);
  return effect;
}


export function setEffectKeyframe(effect, property, clipLocalTime, value, easing = "linear") {
  if (!effect.keyframes) effect.keyframes = {};
  if (!effect.keyframes[property]) effect.keyframes[property] = [];
  const frames = effect.keyframes[property];
  const existing = frames.findIndex(frame => Math.abs(frame.time - clipLocalTime) < 0.0001);
  const frame = { time: Math.max(0, clipLocalTime), value: Number(value), easing };
  if (existing >= 0) frames[existing] = frame;
  else frames.push(frame);
  frames.sort((a, b) => a.time - b.time);
  return frame;
}

export function cloneProject(project) {
  return structuredClone(project);
}