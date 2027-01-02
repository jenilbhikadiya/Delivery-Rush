# Delivery Rush

A planet-wide 3D delivery career game. Ride a cycle, scooter, motorbike, cargo van or heavy truck through 12 procedurally
generated cities (India, UAE, Japan, Norway, Brazil, UK, USA, Kenya, France, Canada, Australia and a future city), and fly
a cargo plane between their airports. Endless career: 100+ ranks, contracts, upgrades, achievements and a local save.

Custom WebGL 2 engine with no libraries and no outside assets: HDR rendering, physically based lighting, soft PCF shadows,
planar wet-road reflections, SSAO, bloom, ACES tone mapping, a day/night cycle with analytic street lighting, rain, storms
and lightning, GPU rain particles, traffic, pedestrians and street obstacles. All audio is synthesized with WebAudio.
Quality tiers (Low/Medium/High/Ultra) plus dynamic resolution keep it smooth on Android and iOS.

### On foot

Stop and tap **HOP OFF** / **GET OUT** (or press `F`) to leave your vehicle; it stays parked where you left it (blue pin on the minimap).
On foot, use the joystick (push to the edge to run) or `WASD` + `Shift`, and drag the screen to look around. Walk up to any parked
scooter, cycle, motorbike or car and tap **RIDE** / **DRIVE**: your own vehicles are free, share rides cost a small one-time fee per city.
Food and parcels up to 15 kg can be carried to the door on foot for a +12% doorstep tip; heavier loads need a vehicle.

### Code map (`www/js/`)

| File | What it does |
| --- | --- |
| `core.js` | Math, WebGL 2 context, shader/FBO helpers, save storage |
| `shaders.js` | All GLSL: PBR world shader, sky, rain, particles, bloom, SSAO, composite |
| `world.js` | Geometry builder, city and vehicle definitions, procedural city generator, meshes |
| `sim.js` | Time of day, weather, traffic, vehicle and flight physics, particles |
| `props.js` | Roadworks, parked cars, speed pads, coins, cows |
| `humans.js` | Skinned human characters (13-bone skeleton, GPU skinning, IK rider), pedestrians, restaurant staff, diners, customers |
| `foot.js` | On-foot mode: walk/run with a joystick, walk up to any parked ride (your own, share scooters/cycles, share cars), hop on/climb in with a blended mount animation, hop off; doorstep deliveries |
| `guide.js` | First-ride coach, turn-by-turn arrow, slide steering, delivery receipt, order cancel, help panel, vibration |
| `economy.js` | Daily reward ladder, city depots (pay bonus and offline income) |
| `thrills.js` | Style tips, rush hour, city medals and the next-goal card. |
| `music.js` | Generated background music |
| `render.js` | Render passes, quality tiers, dynamic resolution, camera |
| `audio.js` | Synthesized engine, rain, thunder, horns and UI sounds |
| `game.js` | Career, orders, contracts, garage, world map, HUD, input, main loop, `?demo=1` |

Debug URL options: `?demo=1` autopilot, `?q=0..3` quality, `?time=dawn|noon|sunset|night`, `?weather=clear|rain|storm`,
`?city=sakura`, `?veh=moto`, `?flight=1`, `?foot` (start on foot), `?fps`. Packaged for Android and iOS with [Capacitor](https://capacitorjs.com).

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
npm test             # plays the game in headless Chromium (needs Playwright); also runs in CI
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
