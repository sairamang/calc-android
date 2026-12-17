# Calculator PWA

A fast, offline-first calculator progressive web app. No frameworks, no build step, no accounts, no tracking.

## Features

- Basic arithmetic with standard operator precedence (`2 + 3 × 4 = 14`)
- Smart parentheses button (opens or closes based on context), explicit keyboard parentheses
- Contextual percent (`200 + 10% = 220`, `50% = 0.5`)
- Sign toggle (`±`), decimal input, chained calculations from results
- Live result preview while typing, with readable error messages (e.g. division by zero)
- Persistent calculation history (localStorage, capped at 50 items)
- Light/dark theme following the system, with a manual toggle
- Full physical keyboard support
- Installable (web app manifest) and works fully offline (service worker cache)
- Mobile-first layout with safe-area support and accessible labels

## Run locally

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080`. Use a server (not `file://`) so the service worker and ES modules work.

If you want to test on your phone over the local network, serve and open `http://<computer-ip>:8080`. Note that service workers require HTTPS or `localhost`, so for phone testing either deploy to an HTTPS host or use a tunnel such as `cloudflared` / `ngrok`.

## Test

```bash
npm test        # node --test tests/ (engine + input logic)
npm run icons   # regenerate PNG icons in icons/
```

## Deploy

Any static host with HTTPS works, for example GitHub Pages, Netlify, Cloudflare Pages, or Vercel. Upload the contents of this folder as-is. No build command, output directory is the project root.

- **GitHub Pages:** push to a repo, then Settings → Pages → deploy from branch root.
- After deploying, open the URL in Chrome on Android → menu → **Install app** / **Add to Home screen**.

## Install on a phone

- **Android (Chrome/Edge):** open the site → menu (⋮) → **Install app** (or the install icon in the address bar).
- **iOS (Safari):** open the site → Share → **Add to Home Screen**.

## Android app (TWA)

The same calculator is also packaged as an Android Trusted Web Activity in `android/`, wrapping the hosted PWA full-screen using Chrome Custom Tabs.

- **Download signed APK:** https://github.com/sairamang/calc-android/releases/download/android-latest/app-release.apk
- **Package:** `com.sairamang.calculator` · min Android 8.0 (API 26) · target API 35
- **Builds automatically:** `.github/workflows/android.yml` builds the signed release APK + AAB on every push touching `android/` (or manual "Run workflow"), uploads both as workflow artifacts, and refreshes the `android-latest` GitHub Release with the APK.
- **Install on phone:** open the APK link on the phone, download, then allow "Install unknown apps" for the browser when prompted. Chrome must be installed for TWA mode.
- **Digital Asset Links:** hosted at https://sairamang.github.io/.well-known/assetlinks.json (from the separate `sairamang/sairamang.github.io` repo) so the app opens without a browser bar.
- **Signing:** the release keystore lives in GitHub Actions secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`); a backup copy is kept outside the repo. Keep the same keystore to ship future updates.
- **Play Store:** upload the `.aab` artifact from the workflow run; the TWA is Play-compliant and no separate native code is needed.

### Updating the Android wrapper

- Change app name/colors/icon/version in `android/app/src/main/res/` and `android/app/build.gradle`, bump `versionCode`/`versionName`, push to `main`.
- Any update to the PWA itself (root files) goes live instantly in the Android app too, since the TWA loads the hosted site.

## Project structure

```
index.html               app shell
manifest.webmanifest     PWA metadata + icons
sw.js                    service worker (offline cache)
css/styles.css           theming and layout
js/engine.js             tokenizer, parser, evaluator, formatter (pure)
js/input.js              keypad state machine (pure)
js/app.js                DOM wiring, history, theme, keyboard, service worker registration
icons/                   generated PNG icons (192, 512, maskable, apple-touch)
scripts/make-icons.mjs   dependency-free PNG icon generator (+ Android mipmaps)
android/                 Trusted Web Activity Android project (Gradle)
.github/workflows/       CI: builds signed Android APK/AAB and publishes APK release
tests/                   node:test suites for engine and input logic
```

## Updating the app

When you change any cached asset, bump `CACHE_NAME` in `sw.js` (e.g. `calculator-shell-v2`) so installed clients pick up the new version.

## Behavior notes

- `%` is contextual: standalone it divides by 100; after `+`/`-` it means "percent of the left value".
- Unary minus is supported: `−5 + 2 = −3`, `5 × −3 = −15`.
- `2(3+4)` and `(1+2)(3+4)` imply multiplication.
- Results are rounded to 12 significant digits to avoid floating-point artifacts (`0.1 + 0.2 = 0.3`).
- Very large (≥ 1e12) or tiny (< 1e-9) results display in exponential notation.
- `AC` clears everything; backspace edits the result right after `=`.
