# Stark Chess

A chess practice board for iPhone with local Stockfish 18 Lite analysis, spoken hints and experimental camera tracking. Use it for solo practice, postgame study or coaching sessions where everyone agrees to use an engine.

**[Windows and iPhone with a free Apple account](Bluetooth-Setup.md)** · [Wi-Fi and TestFlight](iPhone-Setup.md) · [Cloud build status](https://github.com/crazegaming1115/Stark-Chess/actions) · [Third-party credits](Web/credits.txt)

The iOS app can request a direct video feed from paired Ray-Ban Meta glasses via Meta’s Device Access Toolkit. The web version can use a phone camera or imported photos. Safari does not connect directly to the glasses camera. The physical camera integration needs testing on your devices.

For personal Bluetooth testing, choose **3 - Bluetooth personal test** in Codemagic. The unsigned IPA requires local signing and a compatible computer. The first workflow only checks compilation. The second is for paid Apple Developer teams using Wi-Fi and TestFlight.

## First practice session

1. Match the real board to the screen. Start in the usual position or use the pencil to load FEN or PGN. Tap Flip if Black sits nearest the camera.
2. Turn **Voice on**. For automatic hints, open the coach settings and choose your side. Choose your glasses in Control Center to hear the audio through them.
3. In **Camera**, start the phone camera or choose **Connect glasses** in the native app. Use only with permission from everyone in view.
4. Keep all 64 squares visible. Tap **Set corners**, then mark the outside of the playable grid from the top left clockwise. Check the outline and tap **Use reference**.
5. Make one move, clear your hand, and confirm the detected move. Tap **Show hint** to request analysis. Tap **Board** to end capture and see the arrow.

The detector compares the squares that changed against all legal moves in the current position. It needs a known starting position and cannot identify an arbitrary setup from a single picture. Tall pieces, reflections, hidden corners and head movement can confuse it. If the view moves, restore the last accepted position and recalibrate. Use Undo and enter the move manually if needed. Optional auto-accept waits for repeated matching frames. Promotions are always confirmed.

The coach keeps a game and preferences in local storage. It analyzes frames in memory and does not send them to a chess service. The native app must stay in the foreground. For setup or pairing questions, see the [guide](iPhone-Setup.md).

## Development

The cloud build fetches the pinned Stockfish package and verifies the archive before bundling its worker for local use. The generated file is intentionally excluded from the repository. The web code can also run from an HTTPS origin after generating the engine.

```sh
node Scripts/engine.cjs
node Tests/moves.cjs Web/vision.js Web/rules.js
node Tests/engine.cjs
bash Scripts/cloud-build.sh check
```

The last command requires macOS, Xcode and XcodeGen. The cloud workflow provisions the build tools. The camera tests use synthetic boards and changes in viewpoint. They do not reproduce real glasses footage. The signed workflow runs manually and targets internal TestFlight. Never commit keys or profiles to this repository.

## Components

- Stockfish.js 18.0.0 lite single, GPLv3. [Upstream source and build scripts](https://github.com/nmrugg/stockfish.js/tree/v18.0.0). Scripts/engine.cjs embeds the binary and adapts the loader for local WebKit.
- Chess.js 1.4.0, Manrope, Lucide and recolored Wikimedia pieces packaged by cm-chessboard. See [license notices](Web/credits.txt).
- [Meta Wearables iOS SDK](https://github.com/meta/meta-wearables-dat-ios) via Swift Package Manager. Your use is subject to Meta's applicable developer terms.
