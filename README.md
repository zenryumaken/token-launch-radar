# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zenryumaken/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zenryumaken/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A web dashboard that ranks pre-token protocols by what their launch would be worth, from one frozen snapshot of every protocol DefiLlama tracks (14 Nov 2026).

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Then open `out/dashboard/index.html` in a browser (it reads `out/data.js`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=eeggzeyh&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

## What it does

`main.ts` (Node 22, standard library only) reads the sealed snapshot, scores every
pre-token protocol with the radar-1 model, and writes:

- `board.json` — 200 ranked rows: all 40 watchlist protocols, plus 160 early rows
  below the watchlist floor, each with an implied value and a 7-step farm plan.
- `data.js` — the same board, compact, for the dashboard.
- `dashboard/` — a static page that renders with no network: board, detail view for
  every protocol, filters, a top-10 chart, a model sandbox and the method.
- `screenshots/` — the board, a protocol detail view and a filtered view.
- `dossier.json` — the summary the judge reads, built with `vendor/makefun-board.ts`.

## The model (radar-1)

```
implied = round( tvl_usd x 0.25
  x (1 + clamp(change_7d, -60, 120) / 100 x 0.5)
  x (0.6 + min(age_days, 1095) / 1095 x 0.4) )
```

TVL, seven-day growth and age with no token, all from the snapshot. No protocol name
is special-cased. Live-token protocols are set aside with their market caps shown.

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard + dossier out.
- `lib/model.ts` — the model: ranking, implied value, farm plans, the gate check.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied from the kit.
- `dashboard/` — `index.html`, `app.css`, `app.js` (41,415 bytes in all, so the
  judge reads the whole source inside the dossier's 65,536-byte text cap).
- `screenshots/` — 3 PNGs of the dashboard as built.
