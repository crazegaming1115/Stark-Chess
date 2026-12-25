# Stark Chess

Stark Chess is a practice board for iPhone and desktop with local Stockfish 18 Lite analysis. Use it for solo practice, postgame study or a lesson where everyone agrees to use an engine. Ask permission before starting a camera.

**[Bluetooth testing with a free Apple account](Bluetooth-Setup.md)** · [Wi-Fi and TestFlight](iPhone-Setup.md) · [Cloud build status](https://github.com/crazegaming1115/Stark-Chess/actions) · [Third-party credits](Web/credits.txt)

## First practice session

1. Put all 32 pieces in their starting positions. Open **Stark Chess BT**. If you have moves from an earlier game, choose **New game → Start game**.
2. In iPhone Control Center, select your glasses for media playback. In the app, tap **Voice off**. Check the output name and volume, then tap **Use this device**. Start low. Only the best move is spoken.
3. Open **Camera → Connect glasses**. Leave **My side · Auto** and **Auto-confirm clear moves** selected. With your head steady, look at the whole board until you see **Tracking**. Check that the near side and green outline are correct.
4. Play one move at a time and take your hand away. The app checks the move against the rules and searches when it is your turn. You can select **White**, **Black**, **Both sides** or **Only when I ask** instead.
5. If you turn away, show the whole board again. The app searches for the grid while retaining the last position. **New game** can reset the board without closing the stream. **Board** ends capture.

The live preview requests 15 fps. The badge shows frames actually rendered. Bluetooth, lighting and device load can affect performance. The app checks three matching scans for a clear move and four when recovering a change of viewpoint. Keep the app open in the foreground.

### If the board looks wrong

- **No outline** — use diffuse light, show all four edges, and move a little higher above the board. **Find board** lets you inspect the grid. With **Set corners**, mark the outside of the playing squares clockwise from the upper left, then tap **Use reference**.
- **Wrong move** — tap the previous move arrow, put the pieces back, then tap **Resume**. If needed, stop, correct the digital board and reconnect. Confirm uncertain moves and choose the piece on promotion.
- **Different starting position** — use the pencil to load FEN or PGN and match the board to it. Tracking uses the known position, side to move and legal changes. It cannot identify every piece from an arbitrary picture. Passing hands, glare, shadows, tall pieces or several moves during a look away can confuse it.

### Audio and privacy

Voice starts off each time the app launches. The default speech level is 12% of the synthesizer volume. The media volume also affects loudness. The iPhone app checks the selected output again before speaking and disables voice when the route changes. Open-ear glasses can be heard nearby. Use headphones if privacy is essential.

Frames are processed in memory. The game and settings stay on this device. No camera images are saved in the game library. The browser can use a webcam or photos. Live Meta capture and audio route checks require the native iPhone app.

### Practice and review

Use the bookmark to keep up to 40 games in **Library**. Replay individual moves, branch from a position or copy a game as PGN. **Practice** includes ten mate-in-one puzzles and eight opening lines. The digital board can show up to three Stockfish lines under **Compare moves**. Live analysis searches for one move. **Quick** allows 0.35 seconds for the search, **Balanced** 0.85 and **Deep** 2.5. Those budgets do not include camera or speech latency.

## Development

The cloud build fetches the pinned Stockfish package and verifies the archive before bundling its worker for local use. The generated file is intentionally excluded from the repository. The web code can also run from an HTTPS origin after generating the engine.

```sh
node Scripts/engine.cjs
node Tests/moves.cjs Web/vision.js Web/rules.js
node Tests/tracking.cjs
node Tests/handsfree.cjs
node Tests/studio.cjs
node Tests/engine.cjs
node Tests/bridge.cjs
python3 Tests/personal.py
bash Scripts/cloud-build.sh check
```

The last command requires macOS, Xcode and XcodeGen. The cloud workflow provisions the build tools. The camera tests use synthetic boards and changes in viewpoint. The bridge test runs the actual JavaScript controller and Stockfish worker with simulated WebKit messages. It checks confirmed moves, cancellation, speech requests and stopping capture. Testing the glasses and the sound still requires an iPhone. The signed workflow runs manually and targets internal TestFlight. Never commit keys or profiles to this repository.

## Components

- Stockfish.js 18.0.0 lite single, GPLv3. [Upstream source and build scripts](https://github.com/nmrugg/stockfish.js/tree/v18.0.0). Scripts/engine.cjs embeds the binary and adapts the loader for local WebKit.
- Chess.js 1.4.0, Manrope, Lucide and recolored Wikimedia pieces packaged by cm-chessboard. See [license notices](Web/credits.txt).
- [Meta Wearables iOS SDK](https://github.com/meta/meta-wearables-dat-ios) via Swift Package Manager. Your use is subject to Meta's applicable developer terms.
