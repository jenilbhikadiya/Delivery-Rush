#!/usr/bin/env bash
# Start the app on an iPhone simulator and check it draws and stays alive.
set -euo pipefail
APP=build/ios/Build/Products/Release-iphonesimulator/App.app
ID=com.jenilbhikadiya.deliveryrush
DEV=$(xcrun simctl list devices available -j | python3 -c 'import json,sys;d=json.load(sys.stdin)["devices"];print([x["udid"] for k in sorted(d) if "iOS" in k for x in d[k] if x["name"].startswith("iPhone")][-1])')
xcrun simctl boot "$DEV"; xcrun simctl bootstatus "$DEV" -b >/dev/null
xcrun simctl install "$DEV" "$APP"
PID=$(xcrun simctl launch "$DEV" $ID | awk '{print $2}'); echo "pid $PID"
shot() { xcrun simctl io "$DEV" screenshot "$1.png" >/dev/null 2>&1; sips -Z 600 -s format jpeg -s formatOptions 60 "$1.png" --out "$1.jpg" >/dev/null; echo "BEGIN $1"; base64 -i "$1.jpg" | tr -d '\n'; echo; echo "END $1"; }
sleep 40; shot i1_menu
kill -0 "$PID" && echo "still running"
