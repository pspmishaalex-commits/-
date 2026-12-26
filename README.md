# TETRA//NOVA — Neon Block Puzzle

A Tetris-style game in plain HTML, CSS and JavaScript (Canvas). No libraries, no build step.

## How to run
Double-click `index.html`, or serve the folder locally:

```
python -m http.server 8765
```
then open http://localhost:8765

## Modes
- **Classic** — 10×20 board, SRS rotation with wall kicks, 7-bag randomiser, hold, 5-piece preview, ghost, lock delay, combos, back-to-back Tetris, perfect clears.
- **Sand Tetris** — pieces shatter into 6×6 grains per block and are simulated as falling sand (gravity, diagonal sliding, piling). Particle types: sand, heavy (sinks), ice (rigid, melts), explosive (blasts a crater). Connect one colour from the left wall to the right wall to clear it. 10 clears = victory.
- **Time Attack** — 2 minutes; line clears add +1/+3/+5/+8 s.
- **Survival** — speed rises every 30 s and garbage rows rise from below.
- **Versus (2 players)** — two boards on one screen. Player 1: W A S D (Q rotate back, Space hard drop, E hold). Player 2: arrows (/ rotate back, Enter hard drop, Right Shift hold). Clearing 2/3/4 lines sends 1/2/4 garbage rows to the opponent; last one standing wins.

## Files
| File | Purpose |
|---|---|
| `js/storage.js` | Save data in localStorage (settings, stats, records, achievements) |
| `js/themes.js` | Colour themes (unlocked by player level) |
| `js/audio.js` | Synthesised sound effects + procedural music (Web Audio API) |
| `js/fx.js` | Particles, floating text, screen shake, cached neon block sprites |
| `js/pieces.js` | Tetromino shapes, SRS kicks, 7-bag |
| `js/classic.js` | Engine for Classic / Time Attack / Survival |
| `js/sand.js` | Falling-sand engine for Sand Tetris |
| `js/versus.js` | Local 2-player Versus mode |
| `js/progress.js` | XP, levels, records, achievements |
| `js/background.js` | Animated synthwave background |
| `js/main.js` | Screens, input (DAS/ARR), HUD, game flow |

## Controls
← → move · ↓ soft drop · ↑ / X rotate · Z rotate back · Space hard drop · C / Shift hold · P / Esc pause · M music
