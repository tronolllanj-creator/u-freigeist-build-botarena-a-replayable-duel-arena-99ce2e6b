import { runDuel, hashDuelLog } from './sealedBidDuelEngine.js';

export function runRoundRobinLeague(bots, seeds) {
  const table = {};
  for (const b of bots) {
    table[b.id] = {
      botId: b.id,
      name: b.name,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      leaguePoints: 0,
      totalScore: 0,
      averageScore: 0,
      ordersWon: 0
    };
  }

  const matches = [];

  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const botA = bots[i];
      const botB = bots[j];

      for (const seed of seeds) {
        const log = runDuel(botA, botB, seed);
        matches.push({
          aId: botA.id,
          bId: botB.id,
          seed,
          totalA: log.totals.a,
          totalB: log.totals.b,
          winnerId: log.winnerId,
          hash: log.hash
        });

        const entryA = table[botA.id];
        const entryB = table[botB.id];

        entryA.played++;
        entryB.played++;

        entryA.totalScore += log.totals.a;
        entryB.totalScore += log.totals.b;

        if (log.winnerId === botA.id) {
          entryA.wins++;
          entryA.leaguePoints += 3;
          entryB.losses++;
        } else if (log.winnerId === botB.id) {
          entryB.wins++;
          entryB.leaguePoints += 3;
          entryA.losses++;
        } else {
          entryA.draws++;
          entryB.draws++;
          entryA.leaguePoints += 1;
          entryB.leaguePoints += 1;
        }

        for (const p of log.playings) {
          for (const r of p.rows) {
            if (r.winnerBotId === botA.id) {
              entryA.ordersWon++;
            } else if (r.winnerBotId === botB.id) {
              entryB.ordersWon++;
            }
          }
        }
      }
    }
  }

  const rows = Object.values(table);
  for (const r of rows) {
    r.averageScore = r.played > 0 ? Number((r.totalScore / r.played).toFixed(1)) : 0;
  }

  rows.sort((u, v) => {
    if (v.leaguePoints !== u.leaguePoints) {
      return v.leaguePoints - u.leaguePoints;
    }
    return v.averageScore - u.averageScore;
  });

  return { rows, matches };
}

export function compareBotVersions(botX, botY, opponents, seeds) {
  const perOpponent = [];
  let xTotalSum = 0;
  let yTotalSum = 0;
  let xWins = 0;
  let yWins = 0;
  let draws = 0;
  const changedOrders = [];

  for (const opp of opponents) {
    for (const seed of seeds) {
      const logX = runDuel(botX, opp, seed);
      const logY = runDuel(botY, opp, seed);

      xTotalSum += logX.totals.a;
      yTotalSum += logY.totals.a;

      let xResult = 'loss';
      if (logX.totals.a > logX.totals.b) {
        xResult = 'win';
        xWins++;
      } else if (logX.totals.a === logX.totals.b) {
        xResult = 'draw';
        draws++;
      }

      let yResult = 'loss';
      if (logY.totals.a > logY.totals.b) {
        yResult = 'win';
        yWins++;
      } else if (logY.totals.a === logY.totals.b) {
        yResult = 'draw';
        draws++;
      }

      perOpponent.push({
        opponentId: opp.id,
        opponentName: opp.name,
        seed,
        xTotal: logX.totals.a,
        yTotal: logY.totals.a,
        delta: logY.totals.a - logX.totals.a,
        xResult,
        yResult
      });

      for (let pIdx = 0; pIdx < 2; pIdx++) {
        const pX = logX.playings[pIdx];
        const pY = logY.playings[pIdx];

        for (let rIdx = 0; rIdx < 30; rIdx++) {
          const rx = pX.rows[rIdx];
          const ry = pY.rows[rIdx];

          const getOutcome = (row, playingObj, botId) => {
            if (row.winnerBotId === botId) {
              return 'won +' + row.profit;
            } else if (row.winnerBotId && row.winnerBotId !== botId) {
              return 'lost';
            } else {
              return 'nobody';
            }
          };

          const getBid = (row, playingObj, botId) => {
            const seatIdx = playingObj.seatBotIds.indexOf(botId);
            if (seatIdx === -1) return null;
            return row.bids[seatIdx];
          };

          const xOutcome = getOutcome(rx, pX, botX.id);
          const yOutcome = getOutcome(ry, pY, botY.id);

          if (xOutcome !== yOutcome) {
            const xBid = getBid(rx, pX, botX.id);
            const yBid = getBid(ry, pY, botY.id);
            changedOrders.push({
              opponentName: opp.name,
              seed,
              playing: pX.playing,
              orderIndex: rx.orderIndex,
              size: rx.size,
              ceiling: rx.ceiling,
              xBid,
              yBid,
              xOutcome,
              yOutcome
            });
          }
        }
      }
    }
  }

  const summary = {
    xTotal: xTotalSum,
    yTotal: yTotalSum,
    delta: yTotalSum - xTotalSum,
    xWins,
    yWins,
    draws
  };

  return {
    botXId: botX.id,
    botYId: botY.id,
    perOpponent,
    summary,
    changedOrders
  };
}

export function exportDuelLogJSON(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJSON(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch (e) {
    throw new Error('Invalid JSON format: ' + e.message);
  }

  if (typeof log !== 'object' || log === null) {
    throw new Error('Log must be a non-null object');
  }
  if (typeof log.app !== 'string') {
    throw new Error('Missing or invalid app field');
  }
  if (typeof log.seed !== 'string') {
    throw new Error('Missing or invalid seed field');
  }
  if (!Array.isArray(log.orders) || log.orders.length !== 30) {
    throw new Error('Orders must be an array of length 30');
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2) {
    throw new Error('Playings must be an array of length 2');
  }
  if (!log.totals || typeof log.totals.a !== 'number' || typeof log.totals.b !== 'number') {
    throw new Error('Totals must contain numeric a and b fields');
  }

  const computedHash = hashDuelLog(log);
  const hashMatches = log.hash === computedHash;

  return {
    log,
    hash: computedHash,
    hashMatches
  };
}

export function flattenDuelRows(log) {
  const flattened = [];
  let cumulativeA = 0;
  let cumulativeB = 0;

  for (const playingObj of log.playings) {
    const seatBotIds = playingObj.seatBotIds;
    const botAId = log.botAId;
    const botBId = log.botBId;

    for (const row of playingObj.rows) {
      if (row.winnerBotId) {
        if (row.winnerBotId === botAId) {
          cumulativeA += row.profit;
        } else if (row.winnerBotId === botBId) {
          cumulativeB += row.profit;
        }
      }

      flattened.push({
        ...row,
        totalsAfter: {
          a: cumulativeA,
          b: cumulativeB
        }
      });
    }
  }

  return flattened;
}
