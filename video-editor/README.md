# PAB Motion — Video Editor

PAB Motion is a modular browser-based video editor served from the GitHub Pages route `/video-editor/` and opened inside the bare React Native PAB app using Android WebView.

## Current implementation

- Local video, image and audio import through the system file picker.
- IndexedDB project and media storage.
- Multitrack timeline with clip placement, selection, moving, edge trimming, splitting, duplication and deletion.
- Frame-based playhead display and timeline zoom.
- Canvas composition preview with layered image/video drawing.
- Built-in GPU/browser canvas-filter effects: blur, exposure, contrast, saturation, hue, grayscale and sepia.
- Transform properties and per-property keyframes for position, scale, rotation, opacity and volume, with linear and easing interpolation.
- Validated declarative `.pabfx` effect packages restricted to supported built-in effect types.
- Browser MediaRecorder export to a supported recording container (normally WebM).

## Development and tests

Run the pure engine tests with Node 22 or newer:

```sh
cd video-editor
npm test
```

No bundler is required. The web app uses native ES modules and browser APIs.

## Compatibility limits

This is not a native After Effects runtime. Adobe `.ffx` files and native AE plugins are not executed. The plugin importer validates a JSON package and maps it to a supported built-in effect. Arbitrary plugin JavaScript is intentionally not evaluated.

Export uses the MediaRecorder codecs reported by the current browser. MP4/H.264 is only available if the browser explicitly reports support; otherwise the editor exports WebM. High-resolution real-time export can be limited by device memory, thermal state and encoder support.

## Next engineering phases

1. Audio mixing and waveform display.
2. More advanced compositing, masks and blend modes.
3. LUT and preset interchange.
4. Proxy generation, frame cache and export queue.
5. Native rendering path for Android-specific acceleration.
