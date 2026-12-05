import { propertyAt, setKeyframe } from "./engine.js";

export const ANIMATABLE_PROPERTIES = ["x", "y", "scaleX", "scaleY", "rotation", "opacity", "volume"];

export function evaluateTransform(clip, timelineTime) {
  return {
    x: propertyAt(clip, "x", timelineTime),
    y: propertyAt(clip, "y", timelineTime),
    scaleX: propertyAt(clip, "scaleX", timelineTime),
    scaleY: propertyAt(clip, "scaleY", timelineTime),
    rotation: propertyAt(clip, "rotation", timelineTime),
    opacity: Math.max(0, Math.min(1, propertyAt(clip, "opacity", timelineTime)))
  };
}

export function keyframeCurrentValue(clip, property, timelineTime, value) {
  return setKeyframe(clip, property, timelineTime, value);
}