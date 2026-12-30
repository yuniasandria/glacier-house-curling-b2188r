# glacier-house-curling-b2188r

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/yuniasandria/glacier-house-curling-b2188r/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/yuniasandria/glacier-house-curling-b2188r/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

Sheet Masters Curling — a complete top-down curling match in the browser: you (red) against Glacier AI (yellow) over 3 ends, 4 stones each per end, hammer to the last throw. Aim with the mouse or arrow keys, hold Space or the mouse to charge power, release to throw, choose in-turn or out-turn curl with Q/E, then sweep with Space/S/mouse to stretch the stone — sweeping cuts friction and straightens the curl, with a visible brush trail and two sweepers working the ice. Real curling scoring: only stones in the house count, and the team closest to the button scores one per stone inside the opponent's best. The AI draws to the button and plays takeouts when you sit shot. Static files, no network, no libraries.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` directly in desktop Chrome. Tests: `node tests/test.mjs`. Entry program: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

Controls: mouse / ← → aim · hold Space or mouse to charge, release to throw · Q/E curl direction · Space / S / mouse sweep while sliding · P pause · R restart · M mute.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
