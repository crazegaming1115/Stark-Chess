#!/bin/bash
# Run from the directory containing project.yml. No Apple keys go in source.
set -euo pipefail
mode="$1"
if [ ! -s Web/engine.js ]; then
    node Scripts/engine.cjs
fi
node --check Web/coach.js
node --check Web/camera.js
node --check Web/sessions.js
node Tests/moves.cjs Web/vision.js Web/rules.js
node Tests/tracking.cjs
node Tests/handsfree.cjs
node Tests/studio.cjs
node Tests/engine.cjs
node Tests/bridge.cjs
python3 Scripts/prepare.py "$mode"
xcodebuild -version
if ! command -v xcodegen >/dev/null; then
    HOMEBREW_NO_AUTO_UPDATE=1 brew install xcodegen
fi
xcodegen generate --spec .stark-spec.yml
if [ "$mode" = check ] || [ "$mode" = bluetooth ]; then
    xcodebuild -project StarkChess.xcodeproj -scheme StarkChess -configuration Release \
        -destination 'generic/platform=iOS' -derivedDataPath build/DerivedData \
        CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
    app=build/DerivedData/Build/Products/Release-iphoneos/StarkChess.app
    test -s "$app/Web/index.html"
    test -s "$app/Web/engine.js"
    test -s "$app/Web/sight.js"
    if [ "$mode" = bluetooth ]; then
        python3 Scripts/package_bluetooth.py "$app"
    else
        echo 'Unsigned device build complete. A private TestFlight build still requires signing.'
    fi
else
    xcode-project use-profiles --custom-export-options='{"testFlightInternalTestingOnly": true}'
    xcode-project build-ipa --project StarkChess.xcodeproj --scheme StarkChess
fi
