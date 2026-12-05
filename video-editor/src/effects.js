export const EFFECTS = [
  { type: "blur", name: "Gaussian Blur", category: "Blur", defaults: { amount: 0 }, controls: [{ key: "amount", label: "Radius", min: 0, max: 24, step: 0.5, unit: "px" }] },
  { type: "brightness", name: "Exposure", category: "Color", defaults: { amount: 100 }, controls: [{ key: "amount", label: "Exposure", min: 0, max: 200, step: 1, unit: "%" }] },
  { type: "contrast", name: "Contrast", category: "Color", defaults: { amount: 100 }, controls: [{ key: "amount", label: "Contrast", min: 0, max: 200, step: 1, unit: "%" }] },
  { type: "saturation", name: "Saturation", category: "Color", defaults: { amount: 100 }, controls: [{ key: "amount", label: "Saturation", min: 0, max: 200, step: 1, unit: "%" }] },
  { type: "hue", name: "Hue Shift", category: "Color", defaults: { amount: 0 }, controls: [{ key: "amount", label: "Hue", min: -180, max: 180, step: 1, unit: "°" }] },
  { type: "grayscale", name: "Black & White", category: "Stylize", defaults: { amount: 100 }, controls: [{ key: "amount", label: "Amount", min: 0, max: 100, step: 1, unit: "%" }] },
  { type: "sepia", name: "Sepia", category: "Stylize", defaults: { amount: 100 }, controls: [{ key: "amount", label: "Amount", min: 0, max: 100, step: 1, unit: "%" }] }
];

function animatedEffectParameter(effect, key, time) {
  const fallback = Number(effect.parameters?.[key] ?? 0);
  const frames = effect.keyframes?.[key] || [];
  if (!frames.length) return fallback;
  const ordered = frames.slice().sort((a, b) => a.time - b.time);
  if (time <= ordered[0].time) return ordered[0].value;
  if (time >= ordered[ordered.length - 1].time) return ordered[ordered.length - 1].value;
  for (let i = 1; i < ordered.length; i++) {
    if (time <= ordered[i].time) {
      const left = ordered[i - 1], right = ordered[i];
      const amount = (time - left.time) / Math.max(0.000001, right.time - left.time);
      let t = amount;
      if (left.easing === "ease-in") t *= t;
      else if (left.easing === "ease-out") t = 1 - (1 - t) * (1 - t);
      else if (left.easing === "ease-in-out") t = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      return left.value + (right.value - left.value) * t;
    }
  }
  return fallback;
}

export function filterForEffects(effects = [], time = 0) {
  const parts = [];
  for (const effect of effects) {
    if (!effect.enabled) continue;
    const amount = animatedEffectParameter(effect, "amount", time);
    if (effect.type === "blur" && amount > 0) parts.push("blur(" + amount + "px)");
    if (effect.type === "brightness") parts.push("brightness(" + amount + "%)");
    if (effect.type === "contrast") parts.push("contrast(" + amount + "%)");
    if (effect.type === "saturation") parts.push("saturate(" + amount + "%)");
    if (effect.type === "hue") parts.push("hue-rotate(" + amount + "deg)");
    if (effect.type === "grayscale") parts.push("grayscale(" + amount + "%)");
    if (effect.type === "sepia") parts.push("sepia(" + amount + "%)");
  }
  return parts.length ? parts.join(" ") : "none";
}

export function validatePlugin(plugin) {
  if (!plugin || typeof plugin !== "object") throw new Error("Plugin must be a JSON object.");
  if (!/^[a-z0-9][a-z0-9.-]{1,48}$/i.test(plugin.id || "")) throw new Error("Plugin ID is invalid.");
  if (typeof plugin.name !== "string" || plugin.name.length < 2 || plugin.name.length > 64) throw new Error("Plugin name is invalid.");
  if (plugin.apiVersion !== 1) throw new Error("This plugin targets an unsupported PAB Effects API.");
  const allowedTypes = new Set(EFFECTS.map(effect => effect.type));
  if (!allowedTypes.has(plugin.effect?.type)) throw new Error("This plugin uses an unsupported built-in effect type.");
  const builtIn = EFFECTS.find(effect => effect.type === plugin.effect.type);
  const parameters = plugin.effect.parameters || {};
  for (const control of builtIn.controls) {
    const value = Number(parameters[control.key] ?? builtIn.defaults[control.key]);
    if (!Number.isFinite(value) || value < control.min || value > control.max) throw new Error("Plugin parameter is outside the allowed range: " + control.key);
  }
  return {
    id: plugin.id,
    name: plugin.name,
    version: String(plugin.version || "1.0.0"),
    description: String(plugin.description || ""),
    effect: { ...builtIn, defaults: { ...builtIn.defaults, ...parameters } },
    enabled: true
  };
}