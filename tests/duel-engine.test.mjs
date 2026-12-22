import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generateOrders,
  runDuel,
  isValidBid,
  hashDuelLog,
} from '../game/src/sealedBidDuelEngine.js';
import {
  REFERENCE_BOTS,
  botById,
} from '../game/src/referenceBots.js';
import {
  runRoundRobinLeague,
  compareBotVersions,
  exportDuelLogJSON,
  importDuelLogJSON,
  flattenDuelRows,
} from '../game/src/replayLeaderboardCompare.js';

test('1. generateOrders deterministic & correct', () => {
  const orders1 = generateOrders('arena-42');
  const orders2 = generateOrders('arena-42');
  const orders3 = generateOrders('arena-43');

  assert.equal(orders1.length, 30);
  for (const o of orders1) {
    assert.ok(o.index >= 0 && o.index < 30);
    assert.ok(o.size >= 1 && o.size <= 5);
    assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
  }
  assert.deepEqual(orders1, orders2);
  assert.notDeepEqual(orders1, orders3);
});

test('2. runDuel deterministic & hash matches', () => {
  const botA = botById('taktik-v2');
  const botB = botById('sprint');
  const log1 = runDuel(botA, botB, 'arena-42');
  const log2 = runDuel(botA, botB, 'arena-42');

  assert.equal(log1.hash, log2.hash);
  assert.deepEqual(log1.totals, log2.totals);
  assert.equal(log1.hash, hashDuelLog(log1));
});

test('3. isValidBid rules', () => {
  const order = { size: 2, ceiling: 20 };
  // cost is size * 3 = 6. valid bid must be > cost (i.e. >= 7) and <= ceiling
  assert.equal(isValidBid(6, order, 24), false);
  assert.equal(isValidBid(7, order, 24), true);
  assert.equal(isValidBid(20, order, 24), true);
  assert.equal(isValidBid(21, order, 24), false);
  assert.equal(isValidBid(null, order, 24), false);
  assert.equal(isValidBid(10, order, 1), false);
});

test('4. capacity constraints are respected', () => {
  const log = runDuel(botById('marge'), botById('sparfuchs'), 'arena-42');
  for (const p of log.playings) {
    assert.ok(p.seatCapacityLeft[0] >= 0);
    assert.ok(p.seatCapacityLeft[1] >= 0);
    for (const r of p.rows) {
      assert.ok(r.capacityAfter[0] >= 0 && r.capacityAfter[0] <= 24);
      assert.ok(r.capacityAfter[1] >= 0 && r.capacityAfter[1] <= 24);
    }
  }
});

test('5. totals match sum of profits for winnerBotId', () => {
  const log = runDuel(botById('sprint'), botById('zufall-fix'), 'arena-42');
  let sumA = 0;
  let sumB = 0;
  for (const p of log.playings) {
    for (const r of p.rows) {
      if (r.winnerBotId === log.botAId) {
        sumA += r.profit;
      } else if (r.winnerBotId === log.botBId) {
        sumB += r.profit;
      }
    }
  }
  assert.equal(log.totals.a, sumA);
  assert.equal(log.totals.b, sumB);
});

test('6. tie bot behavior and seat switching', () => {
  const tieABase = {
    id: 'tie-a',
    name: 'Tie A',
    version: '1',
    tagline: '',
    strategy: '',
    bid(state) {
      return state.ceiling > state.cost && state.capacityLeft >= state.size ? state.cost + 2 : null;
    }
  };
  const tieBBase = {
    id: 'tie-b',
    name: 'Tie B',
    version: '1',
    tagline: '',
    strategy: '',
    bid(state) {
      return state.ceiling > state.cost && state.capacityLeft >= state.size ? state.cost + 2 : null;
    }
  };

  const log = runDuel(tieABase, tieBBase, 'tie-seed');
  // In playing 0, seat 0 is tie-a, seat 1 is tie-b. Equal bids -> tie-break goes to seat 0 (tie-a).
  for (const r of log.playings[0].rows) {
    if (r.bids[0] !== null && r.bids[1] !== null && r.valid[0] && r.valid[1] && r.bids[0] === r.bids[1]) {
      assert.equal(r.winnerSeat, 0);
    }
  }
  // In playing 1, seat 0 is tie-b, seat 1 is tie-a. Equal bids -> seat 0 wins, which is tie-b (botId 'tie-b').
  for (const r of log.playings[1].rows) {
    if (r.winnerSeat !== null && r.winnerSeat === 0) {
      assert.equal(r.winnerBotId, 'tie-b');
    }
  }
});

test('7. pass bot always null vs sprint', () => {
  const passBot = {
    id: 'pass-bot',
    name: 'Pass',
    version: '1',
    tagline: '',
    strategy: '',
    bid() { return null; }
  };
  const log = runDuel(passBot, botById('sprint'), 'arena-42');
  for (const p of log.playings) {
    for (const r of p.rows) {
      assert.notEqual(r.winnerBotId, 'pass-bot');
    }
  }
});

test('8. seatBotIds correct across playings', () => {
  const botA = botById('marge');
  const botB = botById('sparfuchs');
  const log = runDuel(botA, botB, 'arena-42');

  assert.deepEqual(log.playings[0].seatBotIds, [botA.id, botB.id]);
  assert.deepEqual(log.playings[1].seatBotIds, [botB.id, botA.id]);
});

test('9. valid flag matches non-null bids for reference bots', () => {
  for (const bot of REFERENCE_BOTS) {
    const log = runDuel(bot, botById('sprint'), 'check-1');
    for (const p of log.playings) {
      for (const r of p.rows) {
        for (let seat = 0; seat < 2; seat++) {
          if (r.bids[seat] !== null) {
            assert.equal(r.valid[seat], true);
          }
        }
      }
    }
  }
});

test('10. runRoundRobinLeague structure and correctness', () => {
  const league = runRoundRobinLeague(REFERENCE_BOTS, ['s1', 's2']);
  assert.equal(league.rows.length, 6);
  for (const row of league.rows) {
    assert.equal(row.leaguePoints, 3 * row.wins + row.draws);
    assert.equal(row.played, 10);
    assert.ok(row.ordersWon > 0);
  }
  const pts = league.rows.map(r => r.leaguePoints);
  for (let i = 0; i < pts.length - 1; i++) {
    assert.ok(pts[i] >= pts[i + 1]);
  }
});

test('11. compareBotVersions structure', () => {
  const opponents = [botById('sprint'), botById('marge'), botById('zufall-fix')];
  const comp = compareBotVersions(botById('taktik-v1'), botById('taktik-v2'), opponents, ['s1', 's2']);

  assert.equal(comp.summary.delta, comp.summary.yTotal - comp.summary.xTotal);
  assert.ok(Array.isArray(comp.changedOrders));
  assert.equal(comp.perOpponent.length, 6);
});

test('12. export and importDuelLogJSON roundtrip', () => {
  const log = runDuel(botById('sprint'), botById('taktik-v1'), 'arena-42');
  const jsonText = exportDuelLogJSON(log);
  const imported = importDuelLogJSON(jsonText);

  assert.equal(imported.hashMatches, true);
  assert.equal(imported.hash, log.hash);
});

test('13. flattenDuelRows produces 60 rows with correct totalsAfter', () => {
  const log = runDuel(botById('sprint'), botById('taktik-v2'), 'arena-42');
  const flat = flattenDuelRows(log);

  assert.equal(flat.length, 60);
  const lastRow = flat[flat.length - 1];
  assert.deepEqual(lastRow.totalsAfter, log.totals);
});
