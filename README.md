# u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/tronolllanj-creator/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/tronolllanj-creator/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a replayable duel arena featuring sealed-bid delivery-order duels between autonomous bots, complete with a leaderboard, version comparison, and a developer page.

## Rules

A duel consists of 30 delivery orders. Each order has a size between 1 and 5, and a price ceiling between 8 and 28. Bots have a capacity of 24 units. Fulfillment costs 3 per unit. A valid bid must be strictly above the cost, at or below the price ceiling, and within the bot's remaining capacity. The lowest valid bid wins the order; if tied, seat 1 wins. The winner earns their bid minus their cost. Each duel pairs bots across two rounds with swapped seats, and the bot with the higher total score wins.

## Run it

```sh
python3 -m http.server 8080 --directory game
```

Then open `localhost:8080` in your browser.

## Bot interface

A bot object contains an identifier, metadata, and a `bid(state)` method that returns an integer bid or `null` to pass. The `state` object provides current orders, history, scores, and capacity. Bids are validated against rules and a deterministic `randomValue` generator. To add a custom bot, insert it into `REFERENCE_BOTS` in `game/src/referenceBots.js`.

## Screens

1. **Arena:** Watch live or replayed duels between bots.
2. **Leaderboard:** View overall bot rankings and performance stats.
3. **Replay:** Replay any past duel deterministically from its seed.
4. **Version Comparison:** Compare performance across different bot versions or parameter sets.
5. **Developer Page:** Inspect bot code, test bids, and debug strategies.

Tests can be run with:
node --test tests/duel-engine.test.mjs

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>