# Project PAB

PAB is a browser coding workspace with an Android companion app and Supabase-backed shared sessions.

## Web workspace

The root `index.html` is the deployed single-file web workspace. It includes:
- HTML, CSS and JavaScript editors powered by CodeMirror
- Live preview in a sandboxed frame
- Local draft saving
- Create/join session flow
- Cloud file sync through Supabase when connected

## PAB Motion video editor

The repository also includes **PAB Motion**, a mobile-first browser video editor at `/video-editor/`.

- Import video, image and audio into local projects.
- Arrange clips on multiple tracks, move and trim clips, split, duplicate and delete.
- Keyframe clip transforms and effect parameters.
- Apply live canvas filters and export through browser MediaRecorder when supported.
- Projects and imported media are stored in local IndexedDB on the device.

The Android companion opens PAB Motion inside a native WebView. The editor is a separate app experience, so the existing coding workspace and Supabase shared-session flow remain intact.

See [video-editor/README.md](video-editor/README.md) for current capabilities, compatibility limits, and planned next phases. After Pages is enabled and the deployment succeeds, the editor is available at `https://bestwebbuilder123.github.io/PAB/video-editor/`.

## Android companion

The Android app is **bare React Native CLI — not Expo**.

- Create a shared PAB session and get a join code.
- View saved sessions.
- Open the web workspace for the selected session.
- Choose a project image using Android's system photo picker through `react-native-image-picker`; broad storage access is not requested.

The native Android project is generated on GitHub's build runner, so Android Studio is not required on the user's phone.

### Get the APK

1. Open the repository's **Actions** tab.
2. Select **Build PAB Android APK**.
3. Download the `pab-android-debug` artifact from a successful run.

A version tag such as `v0.1.0` also publishes the APK to GitHub Releases.

## Supabase

The database schema and Edge Functions are deployed to project `nvyookkankqhazmdkvuh`.

- Project URL: `https://nvyookkankqhazmdkvuh.supabase.co`
- Functions: `create-session`, `join-session`
- Public client key is embedded in the web and Android clients. No service-role key is included in client code.

Enable **Anonymous Sign-Ins** in Supabase Authentication for the session flow to work.

## Deployment notes

- GitHub Pages workflow: `.github/workflows/pages.yml`
- Android APK workflow: `.github/workflows/android-apk.yml`
- If the Pages workflow reports that no Pages site exists, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**, then rerun the Pages workflow.
- Session-code joining still needs server-side rate limiting before a public launch.
