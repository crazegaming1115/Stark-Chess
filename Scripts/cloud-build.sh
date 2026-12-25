#!/bin/bash
# Run from the directory containing project.yml. No Apple keys go in source.
set -euo pipefail
mode="$1"
if [ ! -s Web/engine.js ]; then
    node Scripts/engine.cjs
fi
node --check Web/coach.js
node --check Web/camera.js
node Tests/moves.cjs Web/vision.js Web/rules.js
node Tests/engine.cjs
python3 Scripts/prepare.py "$mode"
xcodebuild -version
if ! command -v xcodegen >/dev/null; then
    HOMEBREW_NO_AUTO_UPDATE=1 brew install xcodegen
fi
xcodegen generate --spec .stark-spec.yml
if [ "$mode" = check ]; then
    xcodebuild -project StarkChess.xcodeproj -scheme StarkChess -configuration Release \
        -destination 'generic/platform=iOS' -derivedDataPath build/DerivedData \
        CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
    test -s build/DerivedData/Build/Products/Release-iphoneos/StarkChess.app/Web/index.html
    echo 'Unsigned device build complete. A private TestFlight build still requires signing.'
else
    xcode-project use-profiles --custom-export-options='{"testFlightInternalTestingOnly": true}'
    xcode-project build-ipa --project StarkChess.xcodeproj --scheme StarkChess
fi
