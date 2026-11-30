# Project PAB

Project PAB is a mobile companion app and browser coding workspace.

## What's in this repository

- `index.html` — the current connected web session page.
- `apps/mobile/` — the Android companion app source, built with **bare React Native CLI (not Expo)**.
- `.github/workflows/android-apk.yml` — builds a debug APK in GitHub Actions.
- `supabase/` — database migration and Edge Functions.

## Android app

The mobile app can create a PAB session and open the web workspace. It also includes a photo-selection example using `react-native-image-picker`, which opens Android's system photo picker instead of requesting broad storage permission.

The native Android project is generated during the GitHub Actions build. This keeps Android Studio off the user's device while still producing a native APK.

### Get the APK

1. Open the repository's **Actions** tab.
2. Open the latest **Build PAB Android APK** run.
3. Download the `pab-android-debug` artifact.

To publish an APK under **Releases**, create and push a version tag such as `v0.1.0`. The workflow attaches the APK to that GitHub Release.

## Web app

The root `index.html` is currently a connected session page. The full React/Vite code editor source from the starter archive has not yet been migrated into this repository, so this is not yet the complete browser IDE.

## Supabase backend

The Supabase database schema and both Edge Functions are deployed to project `nvyookkankqhazmdkvuh`.

- Project URL: `https://nvyookkankqhazmdkvuh.supabase.co`
- Edge Functions: `create-session`, `join-session`

Use only the public publishable key in client apps. Never put a service-role key in browser or Android app code.

## Remaining release checks

- Confirm Anonymous Sign-Ins are enabled in Supabase Authentication.
- Add rate limiting to session-code joining before public launch.
- Run and inspect the first Android APK build in GitHub Actions.
- Migrate and deploy the full React/Vite browser editor.
