# Indian Election Simulator

A browser game that simulates Indian elections end to end. Pick a party, build an alliance, campaign
constituency by constituency, watch the counting, negotiate to form a government and allocate the cabinet.

Two elections are playable:

- **Lok Sabha** (543 seats): campaign, phased voting, counting, government formation and the Union
  council of ministers (Key, Big and Small cabinet posts, Ministers of State).
- **State Assemblies**: the same flow for each state, ending in the state council of ministers
  (35 Ministers and 7 Deputy Ministers, plus an optional Deputy Chief Minister).

All progress is saved in the browser (localStorage). There is no server or database.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/Radix UI, Recharts.

## Getting started

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm run start      # serve the production build
npm run lint
npm run format     # prettier --write
```

## Desktop and tablet layouts

The game has two layouts. A small script in `src/app/layout.tsx` sets `data-device="tablet"` or
`"desktop"` on `<html>`: a touch screen whose longer side is 1400px or less is a tablet. The Tailwind
variants `tablet:` and `desktop:` (defined in `src/app/globals.css`) key off that attribute.

- Tablet targets 10.1" landscape screens: 960×600 and 1280×800 (root font 14px, 44px touch targets).
- Use the Desktop/Tablet switch in the header to change layout, or add `?device=tablet` or
  `?device=desktop` to the URL. The choice is remembered (localStorage key `election-game-device`);
  the "Auto" link clears it.
- Light and dark themes have their own switch beside it.

## Tests and checks

Tests are plain `tsx` scripts. Run any of them with `npx tsx scripts/<file>.ts`.

| Script | What it covers |
| --- | --- |
| `npm run test:negotiation` | Negotiation rules, offers, counters, floor tests (Lok Sabha and state) |
| `npm run test:assembly` | State campaign engine |
| `npm run test:assembly-voting` | All 31 states: campaign, voting, government, cabinet |
| `npm run test:lok-sabha-cabinet` | Union cabinet allocation |
| `npm run test:golden` | Lok Sabha campaign against a stored reference (`scripts/golden`) |
| `npm run test:turnout` | Turnout model |
| `scripts/test-assembly-cabinet-posts.ts` | State cabinet honours negotiated Ministers and Deputies |
| `scripts/test-assembly-negotiation.ts` | Hung assemblies negotiated in every state |
| `scripts/test-counting-*.ts` | Counting engine, rounds and units |
| `scripts/test-assembly-alliance-name.ts` | Alliance naming |

Validate the JSON data files (parties, seats, regions, ministries, maps):

```bash
node scripts/validate-data.mjs
```

It exits with an error on the first problem it finds, so it is safe to run in CI.

## Project layout

```
src/app/            Pages (Home, setup, elections/lok-sabha, elections/assembly) and global CSS
src/components/     UI: game shell, map, counting board, campaign boards, government and cabinet pages
src/engine/         Game rules: campaign, voting, counting, negotiation, cabinet, seeded randomness
src/data/           Parties, constituencies, ministries, alliances, relationships, SVG map shapes
src/lib/            Helpers (saves, progress, party styling, counting rounds)
scripts/            Tests, data validation and data builders
```

Notable engine files:

- `lok-sabha-negotiation-engine.ts`: negotiation for both elections (`kind: "LOK_SABHA" | "ASSEMBLY"`).
- `lok-sabha-cabinet-engine.ts` and `assembly-cabinet-engine.ts`: cabinet allocation. In both,
  posts promised in negotiation are given first, exactly as offered; the rest are shared by seat share.
  Union Regular MoS and state Deputy Ministers are optional extras.
- `seeded-random.ts`: every game's randomness is seeded from its game ID, so a saved game replays the same way.

## Regenerating data

Run these only after changing the source data they read.

```bash
node scripts/build-lok-sabha-segments.mjs   # rebuilds src/data/lok-sabha-segments-2024.json
```

The map shapes in `src/data/maps` come from GeoJSON through the pure-Python scripts in `scripts/maps`
(`build_maps.py` plus the `run_*.py` drivers). Their input and output folders are hard-coded to the
original author's machine, so edit the paths at the top of each `run_*.py` before using them.
Run `node scripts/validate-data.mjs` afterwards.

## Credits and license

The device and theme switches are adapted from Uiverse.io by arghyaBiswasDev (MIT License).
This project is released under the MIT License (see `LICENSE`).
