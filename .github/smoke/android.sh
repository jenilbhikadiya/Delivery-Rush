#!/usr/bin/env bash
# Start the release app on the emulator, take the first order, ride, press back, and check it is still alive.
set -euo pipefail
PKG=com.jenilbhikadiya.deliveryrush
shot() { adb exec-out screencap -p > "$1.png"; convert "$1.png" -resize 300x -quality 60 "$1.jpg"; echo "BEGIN $1"; base64 -w 0 "$1.jpg"; echo; echo "END $1"; }
command -v convert >/dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq imagemagick >/dev/null; }
adb install android/app/build/outputs/apk/release/app-release.apk
# Everything is drawn by the CPU here, so use a smaller screen of the same shape.
adb shell wm size 540x1200; adb shell wm density 210; sleep 3
trap 'echo "--- host"; free -m; pgrep -a qemu | cut -c1-80 || echo "the emulator itself is gone"; sudo dmesg | grep -iE "oom|killed|segfault|qemu" | tail -5 || true' ERR
adb logcat -c
# The "Viewing full screen" tip of a fresh device covers the game and eats the first tap.
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell am start -W -n $PKG/.MainActivity
sleep 45; shot a1_menu
read -r W H < <(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr 'x' ' ')
adb shell input tap $((W / 2)) $((H * 58 / 100)); sleep 40; shot a2_after_ride_tap
adb forward tcp:9222 "localabstract:webview_devtools_remote_$(adb shell pidof $PKG | tr -d '\r')"
DRAWN=0; node .github/smoke/inspect.js || DRAWN=1
adb shell input keyevent KEYCODE_BACK; sleep 12; shot a3_after_back
adb shell pidof $PKG
adb shell dumpsys activity activities | grep -m1 -E 'ResumedActivity' || true
adb logcat -d | grep -E "FATAL EXCEPTION|chromium.*(Uncaught|ERROR:CONSOLE)|Render process.*(crash|gone)" | tee bad.txt | head -40 || true
if [ -s bad.txt ]; then echo "Errors in logcat"; exit 1; fi
if [ "$DRAWN" != 0 ]; then echo "The picture is wrong, see above"; exit 1; fi
