# btc-race-24h-20261202

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/intemu2/btc-race-24h-20261202/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/intemu2/btc-race-24h-20261202/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

Paper-trading bot for the [make.fun](https://make.fun/bounty/btc-race-24h-20261201-1800) BTC race (1-minute bars, cbBTC/USDC,
$1,000 starting capital, 24-hour window). Deterministic, standard library
only, no network, no wall clock, no file I/O.

## Strategy

- Watch: wait until the close falls 0.30% below the highest close of the
  last 180 bars AND the close is above its 200-bar SMA (trend filter;
  pass-through before 200 bars), then buy $1,000 in 5 slices of $200,
  one slice per bar (or force-buy at bar 1200 if no entry ever happened).
- Hold: keep the position until the close rises 1.50% above the average
  buy price, then sell in 5 slices; if the take-profit never hits, sell
  in 5 slices over the last 5 bars instead.
- Re-entry: after a full exit, the bot may enter again on the next dip
  (cooldown 0 bars), at most 2 round trips per window. The second trip
  added +$18.75 in dev vs the single-trip variant (+$22.82) at T=2.00%;
  at this variant's T=1.50% the two trips together make +$27.55.
- Selection: this is the ROBUST variant (D=0.30%/T=1.50%), chosen by Firt
  on 2 Dec 2026 over the dev winner D=0.40%/T=2.00% (dev +$41.57, 20 trades,
  DD 1.26%) because the winner failed the standalone second-half check
  (S1b -$2.57). This variant: dev +$27.55, 20 trades, DD 1.40%; standalone
  halves S1a +$27.55 / S1b +$5.41; rolling 720-bar windows 7/7 positive
  (median +$27.55). It beats buy-and-hold (+$25.26) and Kala Senja (+$20.68)
  on dev while passing every self-test.

## Layout

- `main.ts` — entrypoint (`node /bot/main.ts`); wires the kit SDK to the engine.
- `src/engine.ts` — the decision state machine.
- `src/params.ts` — all constants.
- `vendor/makefun-bars.ts` — byte-identical copy of the kit SDK.

## Local grading

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

Dev window (1,440 bars): net PnL +$27.55, 20 trades, max drawdown 1.40%.
Grade-local run twice, byte-identical; simulator agrees exactly.
