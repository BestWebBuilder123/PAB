import { activeClipsAt } from "./engine.js";
import { evaluateTransform } from "./animation.js";
import { filterForEffects } from "./effects.js";

export class CompositionRenderer {
  constructor(canvas, assets, projectRef) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.assets = assets;
    this.projectRef = projectRef;
  }

  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  render(time) {
    const project = this.projectRef();
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = project.settings.background || "#080a10";
    ctx.fillRect(0, 0, width, height);
    const clips = activeClipsAt(project, time);
    for (const clip of clips) {
      if (clip.type === "audio") continue;
      if (clip.type === "text") {
        const transform = evaluateTransform(clip, time);
        const style = clip.text || {};
        const scale = height / project.settings.height;
        ctx.save();
        ctx.translate(width / 2 + transform.x * (width / project.settings.width), height / 2 + transform.y * scale);
        ctx.rotate(transform.rotation * Math.PI / 180);
        ctx.scale(transform.scaleX, transform.scaleY);
        ctx.globalAlpha = transform.opacity;
        ctx.filter = filterForEffects(clip.effects, time - clip.start);
        ctx.font = String(style.fontWeight || 700) + " " + Math.max(1, (Number(style.fontSize) || 96) * scale) + "px " + (style.fontFamily || "Arial, sans-serif");
        ctx.textAlign = style.align || "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        const lines = String(style.content || "").split("\\n");
        const lineHeight = Math.max(1, (Number(style.fontSize) || 96) * scale * 1.18);
        const firstY = -((lines.length - 1) * lineHeight) / 2;
        if (Number(style.shadowBlur) > 0) {
          ctx.shadowColor = "rgba(0,0,0,.8)";
          ctx.shadowBlur = Number(style.shadowBlur) * scale;
        }
        lines.forEach((line, index) => {
          const y = firstY + index * lineHeight;
          if (Number(style.strokeWidth) > 0) {
            ctx.strokeStyle = style.stroke || "#10131b";
            ctx.lineWidth = Number(style.strokeWidth) * scale;
            ctx.strokeText(line, 0, y);
          }
          ctx.fillStyle = style.fill || "#ffffff";
          ctx.fillText(line, 0, y);
        });
        ctx.restore();
        continue;
      }
      const asset = this.assets.get(clip.assetId);
      const source = asset?.element;
      if (!source) continue;
      const ready = clip.type === "image" ? source.complete && source.naturalWidth > 0 : source.readyState >= 2;
      if (!ready) continue;
      if (clip.type === "video" && source.paused) {
        const target = clip.sourceStart + time - clip.start;
        if (Math.abs(source.currentTime - target) > 0.08) {
          try { source.currentTime = target; } catch {}
        }
      }
      const sourceWidth = source.videoWidth || source.naturalWidth || width;
      const sourceHeight = source.videoHeight || source.naturalHeight || height;
      const fitScale = Math.min(width / sourceWidth, height / sourceHeight);
      const transform = evaluateTransform(clip, time);
      const drawWidth = sourceWidth * fitScale * transform.scaleX;
      const drawHeight = sourceHeight * fitScale * transform.scaleY;
      ctx.save();
      ctx.translate(width / 2 + transform.x * (width / project.settings.width), height / 2 + transform.y * (height / project.settings.height));
      ctx.rotate(transform.rotation * Math.PI / 180);
      ctx.globalAlpha = transform.opacity;
      ctx.filter = filterForEffects(clip.effects, time - clip.start);
      ctx.drawImage(source, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
      ctx.restore();
    }
    ctx.restore();
  }
}

export function createMediaElement(asset, url) {
  if (asset.type === "image") {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    return { element: image, url };
  }
  if (asset.type === "audio") {
    const audio = new Audio();
    audio.preload = "auto";
    audio.src = url;
    return { element: audio, url };
  }
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = false;
  video.playsInline = true;
  video.src = url;
  return { element: video, url };
}

export function formatTime(seconds, fps = 30) {
  const safe = Math.max(0, seconds || 0);
  const totalFrames = Math.floor(safe * fps + 0.0001);
  const frame = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const s = totalSeconds % 60;
  const m = Math.floor(totalSeconds / 60) % 60;
  const h = Math.floor(totalSeconds / 3600);
  return [h, m, s, frame].map(value => String(value).padStart(2, "0")).join(":");
}

export function formatShortTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(s / 60);
  return String(minutes).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}