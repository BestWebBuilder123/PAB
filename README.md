# PAB Motion

**PAB is now focused on PAB Motion**, the mobile-first video editing experience. The old HTML/CSS/JavaScript coding workspace is no longer the public homepage or the Android app's opening screen.

## Open PAB Motion

After GitHub Pages deployment succeeds:

- Website: https://bestwebbuilder123.github.io/PAB/
- Direct editor: https://bestwebbuilder123.github.io/PAB/video-editor/

The repository root redirects directly to the video editor.

## Current editor capabilities

- Import video, image and audio into local projects.
- Arrange clips on multiple tracks, move and trim clips, split, duplicate and delete.
- Keyframe clip transforms and effect parameters.
- Apply live canvas filters and export through browser MediaRecorder when supported.
- Projects and imported media are stored locally in IndexedDB on the device.
- Import validated declarative `.pabfx` effect packages.

See [video-editor/README.md](video-editor/README.md) for compatibility limits and planned improvements.

## Android APK

The Android companion is **bare React Native CLI — not Expo** and opens PAB Motion directly in its native WebView. APK builds run through GitHub Actions:

1. Open the repository's **Actions** tab.
2. Select **Build PAB Android APK**.
3. Download the APK artifact from a successful run.

## Deployment

- GitHub Pages workflow: `.github/workflows/pages.yml`
- Android APK workflow: `.github/workflows/android-apk.yml`
- In **Settings → Pages**, set **Build and deployment → Source** to **GitHub Actions**.

## Supabase

The existing Supabase configuration remains in the repository for any future collaboration features. The video editor currently stores projects and imported media locally on the device.
