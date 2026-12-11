# Delivery Rush

A 3D food-delivery bike game: accept an order, ride to the restaurant, deliver before the timer runs out.
Hand-written WebGL 1, no libraries, no outside assets. Packaged for Android and iOS with [Capacitor](https://capacitorjs.com).

## Layout

| Path | What it is |
| --- | --- |
| `www/` | The game itself (web files). This is Capacitor's `webDir`, so every mode (bike today, truck next) lives here. |
| `android/` | Native Android project (portrait, immersive fullscreen, screen kept awake). |
| `ios/` | Native iOS project (portrait, status bar hidden, screen kept awake, Swift Package Manager, no CocoaPods). |
| `capacitor.config.json` | App id `com.jenilbhikadiya.deliveryrush`, name, web dir. |
| `index.html`, `.nojekyll` | GitHub Pages entry (branch deploy from `main`): redirects to `www/`. |
| `.github/workflows/pages.yml` | Optional Actions-based Pages deploy of `www/` (manual run). |
| `.github/workflows/mobile-build.yml` | CI: builds a debug APK and an unsigned iOS Simulator app on every push. |

## Play in a browser

```sh
npm run serve        # http://localhost:8080   (?demo=1 runs the autopilot demo)
```

## Install on iPhone or Android without building (web app)

The game is also an installable, offline web app (PWA). GitHub Pages serves the `main` branch; the root `index.html` sends visitors to `www/`.
Open https://jenilbhikadiya.github.io/Delivery-Rush/www/ :

- **iPhone / iPad:** open the link in **Safari**, tap **Share**, then **Add to Home Screen**. Launch it from the new icon; it runs fullscreen and works offline after the first load.
- **Android:** open the link in Chrome, tap the menu, then **Install app** (or **Add to Home screen**).

After changing files in `www/`, bump `VERSION` in `www/sw.js` so installed copies pick up the update.

## Get the Android APK without building

Open the repo's **Actions** tab, pick the latest **Mobile builds** run, and download the
`DeliveryRush-debug-apk` artifact. Unzip it and install `app-debug.apk` on your phone
(allow "install unknown apps" for your browser or file manager).

## Build locally

Needs Node.js 24+.

```sh
npm install
npx cap sync          # copies www/ into the native projects; run after every web change
```

### Android

Needs JDK 21 and the Android SDK (Android Studio installs both).

```sh
npm run android:debug                       # -> android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
# or: npx cap open android   and press Run in Android Studio
```

### iOS

Needs a Mac with a current Xcode (see the Capacitor docs for the minimum version) and an Apple ID.

```sh
npx cap open ios
```

In Xcode: select the **App** target, open **Signing & Capabilities**, choose your Team
(a free Apple ID works for your own device), plug in your iPhone, and press Run.
For the App Store / TestFlight you need a paid Apple Developer account: Product > Archive, then Distribute.

## Mobile notes

- The HUD respects notches and the home bar through `env(safe-area-inset-*)`.
- Each control button captures its own pointer, so gas and steering work at the same time.
- Page scroll, pinch-zoom and long-press menus are blocked so the game never moves under your thumbs.
- Render resolution is capped at 2x device pixel ratio and the shadow map at 2048 px, which stays within iOS WebGL limits.
- If the OS drops the WebGL context while the app is in the background, the game reloads when it returns.
- The game has no sound yet. When sound is added, start or resume the `AudioContext` inside the first tap (TAP TO RIDE), because iOS keeps audio locked until a user gesture.
