import test from "node:test";
import assert from "node:assert/strict";
import { createProject, createTrack, createClip, createTextClip, projectDuration, splitClip, trimClip, moveClip, setKeyframe, animatedValue, propertyAt, activeClipsAt, addEffect } from "../src/engine.js";
import { validatePlugin, EFFECTS, filterForEffects } from "../src/effects.js";
import { setEffectKeyframe } from "../src/engine.js";

function fixture() {
  const project = createProject("Test");
  const track = project.tracks[1];
  const clip = createClip({ id: "asset-1", name: "sample.mp4", type: "video", duration: 12 }, track.id, 2);
  project.clips.push(clip);
  return { project, track, clip };
}

test("split preserves exact source continuity", () => {
  const { project, clip } = fixture();
  const right = splitClip(project, clip.id, 7);
  assert.ok(right);
  assert.equal(clip.duration, 5);
  assert.equal(right.start, 7);
  assert.equal(right.sourceStart, 5);
  assert.equal(right.duration, 7);
});

test("trim start advances source time and retains end", () => {
  const { project, clip } = fixture();
  assert.equal(trimClip(project, clip.id, "start", 5), true);
  assert.equal(clip.start, 5);
  assert.equal(clip.sourceStart, 3);
  assert.equal(clip.duration, 9);
});

test("locked tracks reject clip moves", () => {
  const { project, track, clip } = fixture();
  track.locked = true;
  assert.equal(moveClip(project, clip.id, 8), false);
  assert.equal(clip.start, 2);
});

test("keyframes interpolate linear and eased values", () => {
  const { clip } = fixture();
  setKeyframe(clip, "opacity", 2, 0);
  setKeyframe(clip, "opacity", 6, 1);
  assert.equal(propertyAt(clip, "opacity", 4), 0.5);
  assert.equal(animatedValue([{ time: 0, value: 0, easing: "ease-in" }, { time: 2, value: 1 }], 1, 0), 0.25);
});

test("hidden tracks do not contribute to the composition", () => {
  const { project, track, clip } = fixture();
  assert.deepEqual(activeClipsAt(project, 3).map(item => item.id), [clip.id]);
  track.hidden = true;
  assert.deepEqual(activeClipsAt(project, 3), []);
});

test("effect registry applies real canvas filters", () => {
  const { clip } = fixture();
  const definition = EFFECTS.find(item => item.type === "blur");
  addEffect(clip, definition);
  clip.effects[0].parameters.amount = 4;
  assert.equal(filterForEffects(clip.effects), "blur(4px)");
});

test("plugin importer accepts bounded declarative effects only", () => {
  const plugin = validatePlugin({ id: "studio.glow", name: "Studio Glow", version: "1.0.0", apiVersion: 1, effect: { type: "blur", parameters: { amount: 4 } } });
  assert.equal(plugin.effect.defaults.amount, 4);
  assert.throws(() => validatePlugin({ id: "unsafe", name: "Unsafe", apiVersion: 1, effect: { type: "script", parameters: {} } }));
});

test("effect parameters can be animated on a clip", () => {
  const { clip } = fixture();
  const blur = addEffect(clip, EFFECTS.find(item => item.type === "blur"));
  setEffectKeyframe(blur, "amount", 0, 0);
  setEffectKeyframe(blur, "amount", 4, 12);
  assert.equal(filterForEffects(clip.effects, 2), "blur(6px)");
});

test("splitting a clip rebases keyframes to keep animation continuous", () => {
  const { project, clip } = fixture();
  setKeyframe(clip, "opacity", 2, 0);
  setKeyframe(clip, "opacity", 10, 1);
  const right = splitClip(project, clip.id, 6);
  assert.ok(right);
  assert.equal(propertyAt(right, "opacity", 6), 0.5);
  assert.equal(propertyAt(right, "opacity", 7), 0.625);
  assert.equal(clip.keyframes.opacity.at(-1).time, 4);
});

test("trimming a clip start shifts keyframes without changing current animation value", () => {
  const { project, clip } = fixture();
  setKeyframe(clip, "opacity", 2, 0);
  setKeyframe(clip, "opacity", 10, 1);
  assert.equal(trimClip(project, clip.id, "start", 5), true);
  assert.equal(propertyAt(clip, "opacity", 5), 0.375);
  assert.equal(propertyAt(clip, "opacity", 7), 0.625);
  assert.equal(clip.keyframes.opacity[0].time, 0);
});

test("text clips are regular timeline layers with persisted formatting", () => {
  const { project, track } = fixture();
  const text = createTextClip(track.id, 3, "Hello\nMotion");
  project.clips.push(text);
  assert.equal(text.type, "text");
  assert.equal(text.start, 3);
  assert.equal(text.duration, 4);
  assert.equal(text.text.content, "Hello\nMotion");
  assert.equal(projectDuration(project), 14);
});