// Sealed-bid duel engine ES module (pure, deterministic, no DOM/network)

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY_LABEL = "Seat 1 wins ties";

// Simple string hash for seed generation and state hashing
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

// Mulberry32 PRNG
function mulberry32(a) {
  return function() {
    let t = a += 0x6d2b79f5;
    Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Generate 30 orders deterministically from seed string
export function generateOrders(seedStr) {
  const seedNum = cyrb53(seedStr);
  const rng = mulberry32(seedNum);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    // size 1-5, ceiling 8-28
    const size = Math.floor(rng() * 5) + 1;
    const ceiling = Math.floor(rng() * 21) + 8;
    orders.push({ index: i, size, ceiling });
  }
  return orders;
}

// Rule: valid if integer, > cost, <= ceiling, capacityLeft >= size
export function isValidBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined || typeof bid !== 'number' || !Number.isInteger(bid)) {
    return false;
  }
  const cost = order.size * COST_PER_UNIT;
  if (bid <= cost) return false;
  if (bid > order.ceiling) return false;
  if (capacityLeft < order.size) return false;
  return true;
}

// Generate deterministic random value for a bot state
function getBotRandom(seedStr, botId, playing, orderIndex) {
  const combined = `${seedStr}:${botId}:${playing}:${orderIndex}`;
  const num = cyrb53(combined);
  const rng = mulberry32(num);
  return rng();
}

// Run one playing (30 orders)
export function runPlaying(orders, seatBots, playingIndex, seedStr) {
  let seatCapacities = Array.from({ length: 2 }, () => START_CAPACITY);
  let seatScores = [0, 0];
  const rows = [];

  for (let i = 0; i < orders.length; i++) {
    const order = orders[i];
    const cost = order.size * COST_PER_UNIT;
    const bids = [null, null];
    const valid = [false, false];
    const reasons = [];

    // Collect bids from both seats
    for (let seat = 0; seat < 2; seat++) {
      const bot = seatBots[seat];
      const randVal = getBotRandom(seedStr, bot.id, playingIndex, i);
      const state = {
        seed: seedStr,
        playing: playingIndex,
        orderIndex: i,
        ordersTotal: orders.length,
        ordersLeft: orders.length - i,
        size: order.size,
        ceiling: order.ceiling,
        costPerUnit: COST_PER_UNIT,
        cost,
        capacityLeft: seatCapacities[seat],
        myScore: seatScores[seat],
        randomValue: randVal
      };

      let rawBid = null;
      try {
        rawBid = bot.bid(state);
      } catch (e) {
        rawBid = null;
      }

      bids[seat] = rawBid;
      const ok = isValidBid(rawBid, order, seatCapacities[seat]);
      valid[seat] = ok;

      // Determine reason for validity / invalidity
      if (rawBid === null || rawBid === undefined) {
        reasons.push(`Seat ${seat + 1} (${bot.name}) passed.`);
      } else if (!Number.isInteger(rawBid)) {
        reasons.push(`Seat ${seat + 1} (${bot.name}) bid non-integer (${rawBid}).`);
      } else if (rawBid <= cost) {
        reasons.push(`Seat ${seat + 1} (${bot.name}) bid ${rawBid} at or below cost (${cost}).`);
      } else if (rawBid > order.ceiling) {
        reasons.push(`Seat ${seat + 1} (${bot.name}) bid ${rawBid} above ceiling (${order.ceiling}).`);
      } else if (seatCapacities[seat] < order.size) {
        reasons.push(`Seat ${seat + 1} (${bot.name}) lacked capacity (${seatCapacities[seat]} < ${order.size}).`);
      } else {
        reasons.push(`Seat ${seat + 1} (${bot.name}) bid ${rawBid} is valid.`);
      }
    }

    // Determine winner: lowest valid bid; tie goes to Seat 1 (index 0)
    let winnerSeat = null;
    let winnerBotId = null;
    let profit = 0;
    let orderReason = "";

    const v0 = valid[0];
    const v1 = valid[1];

    if (!v0 && !v1) {
      orderReason = `No valid bids. Reasons: ${reasons.join(' ')}`;
    } else if (v0 && !v1) {
      winnerSeat = 0;
    } else if (!v0 && v1) {
      winnerSeat = 1;
    } else {
      // Both valid
      const b0 = bids[0];
      const b1 = bids[1];
      if (b0 < b1) {
        winnerSeat = 0;
      } else if (b1 < b0) {
        winnerSeat = 1;
      } else {
        winnerSeat = 0; // Seat 1 priority tie-break
      }
    }

    if (winnerSeat !== null) {
      winnerBotId = seatBots[winnerSeat].id;
      const winningBid = bids[winnerSeat];
      profit = winningBid - cost;
      seatCapacities[winnerSeat] -= order.size;
      seatScores[winnerSeat] += profit;

      if (v0 && v1 && bids[0] === bids[1]) {
        orderReason = `Both made valid bid ${bids[0]}; Seat 1 wins tie-break.`;
      } else if (v0 && v1 && bids[winnerSeat] < bids[1 - winnerSeat]) {
        orderReason = `Both valid, Seat ${winnerSeat + 1} won with lower bid ${bids[winnerSeat]} vs ${bids[1 - winnerSeat]}.`;
      } else {
        orderReason = `Seat ${winnerSeat + 1} won with valid bid ${bids[winnerSeat]}.`;
      }
    }

    rows.push({
      playing: playingIndex,
      orderIndex: i,
      size: order.size,
      ceiling: order.ceiling,
      cost,
      bids,
      valid,
      winnerSeat,
      winnerBotId,
      profit,
      capacityAfter: [...seatCapacities],
      scoreAfter: [...seatScores],
      reason: orderReason
    });
  }

  return {
    playing: playingIndex,
    seatBotIds: [seatBots[0].id, seatBots[1].id],
    rows,
    seatTotals: [...seatScores],
    seatCapacityLeft: [...seatCapacities]
  };
}

// Run full duel (2 playings with swapped seats)
export function runDuel(botA, botB, seedStr) {
  const orders = generateOrders(seedStr);

  // Playing 1: A on seat 1, B on seat 2
  const p1 = runPlaying(orders, [botA, botB], 1, seedStr);
  // Playing 2: B on seat 1, A on seat 2
  const p2 = runPlaying(orders, [botB, botA], 2, seedStr);

  // Aggregate totals across both playings for Bot A and Bot B
  // p1: seat 0 is botA, seat 1 is botB
  // p2: seat 0 is botB, seat 1 is botA
  const scoreA = p1.seatTotals[0] + p2.seatTotals[1];
  const scoreB = p1.seatTotals[1] + p2.seatTotals[0];

  let winnerId = 'draw';
  if (scoreA > scoreB) winnerId = botA.id;
  else if (scoreB > scoreA) winnerId = botB.id;

  const logWithoutHash = {
    app: "sealed-bid-duel",
    version: "1.0.0",
    seed: seedStr,
    botAId: botA.id,
    botBId: botB.id,
    botAName: botA.name,
    botBName: botB.name,
    seatPriority: SEAT_PRIORITY_LABEL,
    orders,
    playings: [p1, p2],
    totals: { a: scoreA, b: scoreB },
    winnerId
  };

  const hash = hashDuelLog(logWithoutHash);

  return {
    ...logWithoutHash,
    hash
  };
}

// Stable stringify for hashing and stable text
export function stableLogText(log) {
  // Create clean clone without hash field if present
  const clean = { ...log };
  delete clean.hash;
  return JSON.stringify(clean);
}

// Hash duel log to 10+ lowercase hex chars
export function hashDuelLog(log) {
  const text = stableLogText(log);
  const hashVal = cyrb53(text);
  return hashVal.toString(16).padStart(12, '0');
}

// Explain an order row in one clear sentence
export function explainOrderRow(row, seatNames) {
  const name1 = seatNames[0];
  const name2 = seatNames[1];
  if (row.winnerSeat === null) {
    return `Order ${row.orderIndex + 1} (size ${row.size}, ceiling ${row.ceiling}) went to nobody as no valid bids were cast.`;
  } else {
    const winnerName = row.winnerSeat === 0 ? name1 : name2;
    const winningBid = row.bids[row.winnerSeat];
    return `Order ${row.orderIndex + 1} (size ${row.size}, ceiling ${row.ceiling}) was won by ${winnerName} (Seat ${row.winnerSeat + 1}) with a bid of ${winningBid}, making a profit of ${row.profit}.`;
  }
}
