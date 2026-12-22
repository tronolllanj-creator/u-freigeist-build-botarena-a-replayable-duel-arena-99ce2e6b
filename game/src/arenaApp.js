import { runDuel, explainOrderRow, SEAT_PRIORITY_LABEL, START_CAPACITY } from './sealedBidDuelEngine.js';
import { REFERENCE_BOTS, botById } from './referenceBots.js';
import { runRoundRobinLeague, compareBotVersions, exportDuelLogJSON, importDuelLogJSON, flattenDuelRows } from './replayLeaderboardCompare.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const LEAGUE_SEEDS = ['seed-alpha', 'seed-beta', 'seed-gamma'];

let arenaLog = null;
let arenaRevealed = 0;
let arenaPlayInterval = null;

let replayLog = null;
let replayStep = 0;

function getParams() {
  const p = new URLSearchParams(window.location.search);
  return {
    screen: p.get('screen') || 'arena',
    seed: p.get('seed') || 'arena-42',
    a: p.get('a') || 'taktik-v2',
    b: p.get('b') || 'sprint',
    step: parseInt(p.get('step') || '60', 10),
    replaySeed: p.get('replaySeed') || 'arena-42',
    replayA: p.get('replayA') || 'taktik-v2',
    replayB: p.get('replayB') || 'sprint',
    replayStep: parseInt(p.get('replayStep') || '60', 10),
    versionX: p.get('versionX') || 'taktik-v1',
    versionY: p.get('versionY') || 'taktik-v2'
  };
}

function updateURL(partial) {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(partial)) {
    if (v !== undefined && v !== null) {
      p.set(k, v);
    } else {
      p.delete(k);
    }
  }
  const newUrl = `${window.location.pathname}?${p.toString()}`;
  window.history.replaceState({}, '', newUrl);
}

function populateSelects() {
  const opts = REFERENCE_BOTS.map(b => `<option value="${esc(b.id)}">${esc(b.name)} v${esc(b.version)}</option>`).join('');
  ['botA', 'botB', 'replayBotA', 'replayBotB', 'versionX', 'versionY'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = opts;
  });
}

function switchTab(screenId) {
  document.querySelectorAll('.tab-btn[data-screen]').forEach(btn => {
    if (btn.getAttribute('data-screen') === screenId) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  ['arena', 'replay', 'leaderboard', 'compare', 'developer'].forEach(s => {
    const sec = document.getElementById(`screen-${s}`);
    if (sec) {
      if (s === screenId) {
        sec.removeAttribute('hidden');
        sec.style.display = '';
      } else {
        sec.setAttribute('hidden', 'true');
        sec.style.display = 'none';
      }
    }
  });
  updateURL({ screen: screenId });
}

function initArenaFromUI(forceReset = false) {
  stopArenaPlay();
  const aId = document.getElementById('botA')?.value || 'taktik-v2';
  const bId = document.getElementById('botB')?.value || 'sprint';
  const seed = document.getElementById('seedInput')?.value || 'arena-42';
  const botA = botById(aId);
  const botB = botById(bId);
  if (botA && botB) {
    arenaLog = runDuel(botA, botB, seed);
    if (forceReset) arenaRevealed = 0;
    else arenaRevealed = Math.min(60, Math.max(0, arenaRevealed));
    updateURL({ a: aId, b: bId, seed, step: arenaRevealed });
    renderArena();
  }
}

function stopArenaPlay() {
  if (arenaPlayInterval) {
    clearInterval(arenaPlayInterval);
    arenaPlayInterval = null;
  }
  const playBtn = document.getElementById('playBtn');
  if (playBtn) playBtn.textContent = 'Play';
}

function renderArena() {
  if (!arenaLog) return;
  const flattened = flattenDuelRows(arenaLog);
  const currentPlayingNum = arenaRevealed <= 30 ? 1 : 2;
  const currentSeatBotIds = currentPlayingNum === 1 ? arenaLog.playings[0].seatBotIds : arenaLog.playings[1].seatBotIds;
  const seat1Name = currentSeatBotIds[0] === arenaLog.botAId ? arenaLog.botAName : arenaLog.botBName;
  const seat2Name = currentSeatBotIds[1] === arenaLog.botAId ? arenaLog.botAName : arenaLog.botBName;

  // Seed & hash
  const seedHashEl = document.getElementById('arenaSeedHash');
  if (seedHashEl) {
    seedHashEl.textContent = `SEED ${arenaLog.seed} · LOG HASH ${arenaLog.hash}`;
  }

  // Scoreboard
  const lastRow = arenaRevealed > 0 ? flattened[arenaRevealed - 1] : null;
  const totalsAfter = lastRow ? lastRow.totalsAfter : { a: 0, b: 0 };

  // Orders won count
  let winsA = 0, winsB = 0;
  for (let i = 0; i < arenaRevealed; i++) {
    const r = flattened[i];
    if (r.winnerBotId === arenaLog.botAId) winsA++;
    else if (r.winnerBotId === arenaLog.botBId) winsB++;
  }

  // Capacity left
  let capA = START_CAPACITY, capB = START_CAPACITY;
  if (arenaRevealed > 0) {
    const rawPlaying = arenaRevealed <= 30 ? arenaLog.playings[0] : arenaLog.playings[1];
    const capLeftArr = rawPlaying.seatCapacityLeft;
    const seatAIdx = currentSeatBotIds.indexOf(arenaLog.botAId);
    const seatBIdx = currentSeatBotIds.indexOf(arenaLog.botBId);
    capA = capLeftArr[seatAIdx];
    capB = capLeftArr[seatBIdx];
  }

  const botAObj = botById(arenaLog.botAId);
  const botBObj = botById(arenaLog.botBId);

  const pctA = Math.max(0, Math.min(100, (capA / START_CAPACITY) * 100));
  const pctB = Math.max(0, Math.min(100, (capB / START_CAPACITY) * 100));

  const scoreboardEl = document.getElementById('arenaScoreboard');
  if (scoreboardEl) {
    scoreboardEl.innerHTML = `
      <div style="display:flex;gap:16px;margin-bottom:8px;">
        <div style="flex:1;background:#f8f9fa;padding:12px;border-radius:6px;border:1px solid #ddd;">
          <strong>${esc(arenaLog.botAName)}</strong> (v${esc(botAObj?.version)})<br>
          <small style="color:#666;">${esc(botAObj?.tagline)}</small>
          <div style="margin-top:6px;font-size:1.1em;"><strong>Score: ${totalsAfter.a}</strong> | Orders Won: ${winsA}</div>
          <div style="font-size:0.9em;color:#444;">Capacity: ${capA} / ${START_CAPACITY}</div>
          <div style="background:#ddd;height:6px;border-radius:3px;margin-top:4px;overflow:hidden;"><div style="background:#007bff;width:${pctA}%;height:100%;"></div></div>
        </div>
        <div style="flex:1;background:#f8f9fa;padding:12px;border-radius:6px;border:1px solid #ddd;">
          <strong>${esc(arenaLog.botBName)}</strong> (v${esc(botBObj?.version)})<br>
          <small style="color:#666;">${esc(botBObj?.tagline)}</small>
          <div style="margin-top:6px;font-size:1.1em;"><strong>Score: ${totalsAfter.b}</strong> | Orders Won: ${winsB}</div>
          <div style="font-size:0.9em;color:#444;">Capacity: ${capB} / ${START_CAPACITY}</div>
          <div style="background:#ddd;height:6px;border-radius:3px;margin-top:4px;overflow:hidden;"><div style="background:#28a745;width:${pctB}%;height:100%;"></div></div>
        </div>
      </div>
      <div style="font-size:0.9em;color:#555;text-align:center;">
        Playing ${currentPlayingNum} of 2 — Seat 1: ${esc(seat1Name)} · Seat 2: ${esc(seat2Name)} · ${SEAT_PRIORITY_LABEL}
      </div>
    `;
  }

  // Order Card
  const orderCardEl = document.getElementById('orderCard');
  if (orderCardEl) {
    if (arenaRevealed === 0) {
      orderCardEl.innerHTML = `<div style="color:#666;font-style:italic;">Next Order (0 of 60) — Press Step Fwd or Play to begin.</div>`;
    } else {
      const row = flattened[arenaRevealed - 1];
      const rawPlaying = row.playing;
      const pObj = arenaLog.playings[rawPlaying - 1];
      const sNames = pObj.seatBotIds.map(id => id === arenaLog.botAId ? arenaLog.botAName : arenaLog.botBName);
      
      const bid1 = row.bids[0] !== null ? row.bids[0] : 'pass/invalid';
      const bid2 = row.bids[1] !== null ? row.bids[1] : 'pass/invalid';
      
      const win1Class = row.winnerSeat === 0 ? 'background:#d4edda;font-weight:bold;padding:2px 6px;border-radius:4px;' : '';
      const win2Class = row.winnerSeat === 1 ? 'background:#d4edda;font-weight:bold;padding:2px 6px;border-radius:4px;' : '';

      orderCardEl.innerHTML = `
        <div style="font-weight:bold;margin-bottom:6px;">Order ${row.orderIndex + 1} of 30 · Playing ${rawPlaying}</div>
        <div style="display:flex;gap:12px;margin-bottom:6px;">
          <span>Size: <strong>${row.size}</strong></span>
          <span>Ceiling: <strong>${row.ceiling}</strong></span>
          <span>Cost: <strong>${row.cost}</strong></span>
        </div>
        <div style="display:flex;gap:16px;margin-bottom:6px;">
          <span style="${win1Class}">${esc(sNames[0])} (Seat 1) Bid: <strong>${bid1}</strong></span>
          <span style="${win2Class}">${esc(sNames[1])} (Seat 2) Bid: <strong>${bid2}</strong></span>
        </div>
        <div style="font-size:0.95em;color:#333;">
          Profit: <strong>${row.profit}</strong> | Reason: ${esc(row.reason)}
        </div>
      `;
    }
  }

  // Duel Verdict
  const verdictEl = document.getElementById('duelVerdict');
  if (verdictEl) {
    if (arenaRevealed === 60) {
      let text = 'Draw!';
      if (arenaLog.winnerId === arenaLog.botAId) text = `${esc(arenaLog.botAName)} wins!`;
      else if (arenaLog.winnerId === arenaLog.botBId) text = `${esc(arenaLog.botBName)} wins!`;
      verdictEl.innerHTML = `<strong>Final Verdict: ${text}</strong> (Totals: ${arenaLog.totals.a} - ${arenaLog.totals.b})`;
    } else {
      verdictEl.textContent = `Revealed ${arenaRevealed} of 60 orders · score ${totalsAfter.a}-${totalsAfter.b}`;
    }
  }

  // Arena Log Table
  const logEl = document.getElementById('arenaLog');
  if (logEl) {
    let html = `<table style="width:100%;border-collapse:collapse;font-size:0.9em;">
      <thead>
        <tr style="background:#eee;border-bottom:1px solid #ccc;text-align:left;">
          <th style="padding:6px;">P</th>
          <th style="padding:6px;">#</th>
          <th style="padding:6px;">Size</th>
          <th style="padding:6px;">Ceil</th>
          <th style="padding:6px;">Seat 1 Bid</th>
          <th style="padding:6px;">Seat 2 Bid</th>
          <th style="padding:6px;">Winner</th>
          <th style="padding:6px;">Profit</th>
          <th style="padding:6px;">Running A-B</th>
        </tr>
      </thead>
      <tbody>`;
    
    for (let i = 0; i < arenaRevealed; i++) {
      const r = flattened[i];
      const isLatest = i === arenaRevealed - 1;
      const bg = isLatest ? 'background:#e2f0d9;' : (i % 2 === 0 ? '#fff' : '#f9f9f9');
      const pObj = arenaLog.playings[r.playing - 1];
      const sNames = pObj.seatBotIds.map(id => id === arenaLog.botAId ? arenaLog.botAName : arenaLog.botBName);
      const winnerName = r.winnerSeat !== null ? sNames[r.winnerSeat] : 'Nobody';
      
      html += `<tr style="background:${bg};border-bottom:1px solid #eee;">
        <td style="padding:6px;">${r.playing}</td>
        <td style="padding:6px;">${r.orderIndex + 1}</td>
        <td style="padding:6px;">${r.size}</td>
        <td style="padding:6px;">${r.ceiling}</td>
        <td style="padding:6px;">${r.bids[0] !== null ? r.bids[0] : '-'}</td>
        <td style="padding:6px;">${r.bids[1] !== null ? r.bids[1] : '-'}</td>
        <td style="padding:6px;">${esc(winnerName)}</td>
        <td style="padding:6px;">${r.profit}</td>
        <td style="padding:6px;">${r.totalsAfter.a} - ${r.totalsAfter.b}</td>
      </tr>`;
    }
    html += `</tbody></table>`;
    logEl.innerHTML = html;
  }

  updateURL({ step: arenaRevealed });
}

function initReplayFromUI() {
  const aId = document.getElementById('replayBotA')?.value || 'taktik-v2';
  const bId = document.getElementById('replayBotB')?.value || 'sprint';
  const seed = document.getElementById('replaySeed')?.value || 'arena-42';
  const botA = botById(aId);
  const botB = botById(bId);
  if (botA && botB) {
    replayLog = runDuel(botA, botB, seed);
    replayStep = Math.min(60, Math.max(0, replayStep));
    updateURL({ replayA: aId, replayB: bId, replaySeed: seed, replayStep });
    renderReplay();
  }
}

function renderReplay() {
  if (!replayLog) return;
  const flattened = flattenDuelRows(replayLog);
  
  const seedHashEl = document.getElementById('replaySeedHash');
  if (seedHashEl) {
    seedHashEl.textContent = `SEED ${replayLog.seed} · HASH ${replayLog.hash}`;
  }

  const slider = document.getElementById('replaySlider');
  if (slider) slider.value = replayStep;

  const explainEl = document.getElementById('replayExplain');
  if (explainEl) {
    if (replayStep === 0) {
      explainEl.innerHTML = `<div>Step 0 of 60. Start of replay. Use controls to step through.</div>`;
    } else {
      const row = flattened[replayStep - 1];
      const pObj = replayLog.playings[row.playing - 1];
      const seatNames = pObj.seatBotIds.map(id => id === replayLog.botAId ? replayLog.botAName : replayLog.botBName);
      const explanation = explainOrderRow(row, seatNames);
      explainEl.innerHTML = `
        <div style="font-weight:bold;margin-bottom:4px;">Step ${replayStep} of 60 (Playing ${row.playing}, Order ${row.orderIndex + 1})</div>
        <div style="margin-bottom:6px;color:#333;">${esc(explanation)}</div>
        <div style="font-size:0.9em;color:#555;">Running Totals — ${replayLog.botAName}: ${row.totalsAfter.a}, ${replayLog.botBName}: ${row.totalsAfter.b}</div>
      `;
    }
  }

  const logEl = document.getElementById('replayLog');
  if (logEl) {
    let html = `<table style="width:100%;border-collapse:collapse;font-size:0.9em;">
      <thead>
        <tr style="background:#eee;border-bottom:1px solid #ccc;text-align:left;">
          <th style="padding:6px;">P</th>
          <th style="padding:6px;">#</th>
          <th style="padding:6px;">Size</th>
          <th style="padding:6px;">Ceil</th>
          <th style="padding:6px;">Seat 1 Bid</th>
          <th style="padding:6px;">Seat 2 Bid</th>
          <th style="padding:6px;">Winner</th>
          <th style="padding:6px;">Running A-B</th>
        </tr>
      </thead>
      <tbody>`;
    
    for (let i = 0; i < replayStep; i++) {
      const r = flattened[i];
      const isLatest = i === replayStep - 1;
      const bg = isLatest ? 'background:#e2f0d9;' : (i % 2 === 0 ? '#fff' : '#f9f9f9');
      const pObj = replayLog.playings[r.playing - 1];
      const sNames = pObj.seatBotIds.map(id => id === replayLog.botAId ? replayLog.botAName : replayLog.botBName);
      const winnerName = r.winnerSeat !== null ? sNames[r.winnerSeat] : 'Nobody';
      
      html += `<tr style="background:${bg};border-bottom:1px solid #eee;">
        <td style="padding:6px;">${r.playing}</td>
        <td style="padding:6px;">${r.orderIndex + 1}</td>
        <td style="padding:6px;">${r.size}</td>
        <td style="padding:6px;">${r.ceiling}</td>
        <td style="padding:6px;">${r.bids[0] !== null ? r.bids[0] : '-'}</td>
        <td style="padding:6px;">${r.bids[1] !== null ? r.bids[1] : '-'}</td>
        <td style="padding:6px;">${esc(winnerName)}</td>
        <td style="padding:6px;">${r.totalsAfter.a} - ${r.totalsAfter.b}</td>
      </tr>`;
    }
    html += `</tbody></table>`;
    logEl.innerHTML = html;
  }

  updateURL({ replayStep });
}

function renderLeaderboard() {
    const league = runRoundRobinLeague(REFERENCE_BOTS, LEAGUE_SEEDS);
    const seedNames = LEAGUE_SEEDS.map((s, i) => `Seed ${i + 1}`).join(', ');
    leagueNote.textContent = `Round-robin league: every pair of bots plays each other in both seat orders for all 3 seeds (${seedNames}). Scoring: 3 points for a win, 1 point for a draw.`;

    const sortedRows = [...league.rows].sort((a, b) => {
        if (b.leaguePoints !== a.leaguePoints) return b.leaguePoints - a.leaguePoints;
        return b.averageScore - a.averageScore;
    });

    let tableHtml = `<table style="width:100%; border-collapse:collapse; color:#e0e6ed; font-size:14px;">
        <thead>
            <tr style="background:#1c2530; border-bottom:1px solid #2a3644; text-align:left;">
                <th style="padding:8px;">Rank</th>
                <th style="padding:8px;">Bot</th>
                <th style="padding:8px;">Played</th>
                <th style="padding:8px;">W</th>
                <th style="padding:8px;">D</th>
                <th style="padding:8px;">L</th>
                <th style="padding:8px;">League points</th>
                <th style="padding:8px;">Avg score</th>
                <th style="padding:8px;">Orders won</th>
            </tr>
        </thead>
        <tbody>`;

    sortedRows.forEach((row, index) => {
        const avg = typeof row.averageScore === 'number' ? row.averageScore.toFixed(1) : '0.0';
        tableHtml += `<tr style="border-bottom:1px solid #2a3644;">
            <td style="padding:8px;">${index + 1}</td>
            <td style="padding:8px;">${esc(row.name)}</td>
            <td style="padding:8px;">${row.played}</td>
            <td style="padding:8px;">${row.wins}</td>
            <td style="padding:8px;">${row.draws}</td>
            <td style="padding:8px;">${row.losses}</td>
            <td style="padding:8px;">${row.leaguePoints}</td>
            <td style="padding:8px;">${avg}</td>
            <td style="padding:8px;">${row.ordersWon}</td>
        </tr>`;
    });
    tableHtml += '</tbody></table>';
    leagueTable.innerHTML = tableHtml;

    let matchesHtml = '<div style="display:flex; flex-direction:column; gap:4px; font-size:13px; color:#e0e6ed;">';
    league.matches.forEach(m => {
        const botA = botById(m.aId);
        const botB = botById(m.bId);
        const nameA = botA ? botA.name : m.aId;
        const nameB = botB ? botB.name : m.bId;
        const winnerName = botById(m.winnerId) ? botById(m.winnerId).name : m.winnerId;
        matchesHtml += `<div style="background:#1c2530; padding:6px 10px; border-radius:4px; border:1px solid #2a3644;">${esc(nameA)} vs ${esc(nameB)}, seed ${esc(m.seed)}, ${m.totalA}-${m.totalB}, winner ${esc(winnerName)}</div>`;
    });
    matchesHtml += '</div>';
    leagueMatches.innerHTML = matchesHtml;
}

function renderCompare() {
    const xId = versionX ? versionX.value : 'taktik-v1';
    const yId = versionY ? versionY.value : 'taktik-v2';
    const botX = botById(xId);
    const botY = botById(yId);

    const opponentIds = ['sprint', 'marge', 'zufall-fix'];
    const opponents = opponentIds.map(id => botById(id)).filter(Boolean);

    if (!botX || !botY) {
        compareSummary.innerHTML = '<div style="color:#e0e6ed;">Please select valid bots for comparison.</div>';
        compareChanged.innerHTML = '';
        return;
    }

    const comparison = compareBotVersions(botX, botY, opponents, LEAGUE_SEEDS);
    const sum = comparison.summary;
    const signedDelta = sum.delta > 0 ? `+${sum.delta}` : `${sum.delta}`;

    let summaryHtml = `<div style="font-size:15px; font-weight:bold; margin-bottom:8px; color:#e0e6ed;">X Total: ${sum.xTotal} | Y Total: ${sum.yTotal} | Delta: ${signedDelta}</div>`;
    summaryHtml += `<div style="font-size:14px; margin-bottom:12px; color:#e0e6ed;">Wins: X (${sum.xWins}) - Y (${sum.yWins}) - Draws (${sum.draws})</div>`;

    summaryHtml += `<table style="width:100%; border-collapse:collapse; color:#e0e6ed; font-size:14px;">
        <thead>
            <tr style="background:#1c2530; border-bottom:1px solid #2a3644; text-align:left;">
                <th style="padding:8px;">Opponent</th>
                <th style="padding:8px;">Seed</th>
                <th style="padding:8px;">X Total</th>
                <th style="padding:8px;">Y Total</th>
                <th style="padding:8px;">Delta</th>
                <th style="padding:8px;">X Result</th>
                <th style="padding:8px;">Y Result</th>
            </tr>
        </thead>
        <tbody>`;

    comparison.perOpponent.forEach(p => {
        const d = p.delta > 0 ? `+${p.delta}` : `${p.delta}`;
        const oppObj = botById(p.opponentId);
        const oppName = oppObj ? oppObj.name : p.opponentName;
        summaryHtml += `<tr style="border-bottom:1px solid #2a3644;">
            <td style="padding:8px;">${esc(oppName)}</td>
            <td style="padding:8px;">${esc(p.seed)}</td>
            <td style="padding:8px;">${p.xTotal}</td>
            <td style="padding:8px;">${p.yTotal}</td>
            <td style="padding:8px;">${d}</td>
            <td style="padding:8px;">${esc(p.xResult)}</td>
            <td style="padding:8px;">${esc(p.yResult)}</td>
        </tr>`;
    });
    summaryHtml += '</tbody></table>';
    compareSummary.innerHTML = summaryHtml;

    const changed = comparison.changedOrders;
    const totalChanged = changed.length;
    const displayedChanged = changed.slice(0, 40);

    let changedHtml = `<div style="font-size:15px; font-weight:bold; margin-bottom:8px; color:#e0e6ed;">Changed Orders (Showing ${displayedChanged.length} of ${totalChanged})</div>`;

    if (totalChanged > 0) {
        changedHtml += `<table style="width:100%; border-collapse:collapse; color:#e0e6ed; font-size:13px;">
            <thead>
                <tr style="background:#1c2530; border-bottom:1px solid #2a3644; text-align:left;">
                    <th style="padding:6px;">Opponent</th>
                    <th style="padding:6px;">Seed</th>
                    <th style="padding:6px;">Playing</th>
                    <th style="padding:6px;">Order</th>
                    <th style="padding:6px;">Size</th>
                    <th style="padding:6px;">Ceiling</th>
                    <th style="padding:6px;">X Bid</th>
                    <th style="padding:6px;">X Outcome</th>
                    <th style="padding:6px;">Y Bid</th>
                    <th style="padding:6px;">Y Outcome</th>
                </tr>
            </thead>
            <tbody>`;

        displayedChanged.forEach(c => {
            const xBidStr = c.xBid === null ? 'pass' : c.xBid;
            const yBidStr = c.yBid === null ? 'pass' : c.yBid;
            changedHtml += `<tr style="border-bottom:1px solid #2a3644;">
                <td style="padding:6px;">${esc(c.opponentName)}</td>
                <td style="padding:6px;">${esc(c.seed)}</td>
                <td style="padding:6px;">${esc(c.playing)}</td>
                <td style="padding:6px;">${c.orderIndex + 1}</td>
                <td style="padding:6px;">${c.size}</td>
                <td style="padding:6px;">${c.ceiling}</td>
                <td style="padding:6px;">${xBidStr}</td>
                <td style="padding:6px;">${esc(c.xOutcome)}</td>
                <td style="padding:6px;">${yBidStr}</td>
                <td style="padding:6px;">${esc(c.yOutcome)}</td>
            </tr>`;
        });
        changedHtml += '</tbody></table>';
    } else {
        changedHtml += '<div style="color:#e0e6ed; font-size:14px;">No differences in orders found.</div>';
    }
    compareChanged.innerHTML = changedHtml;
}
function renderDeveloper() {
  const docEl = document.getElementById('botInterfaceDoc');
  if (docEl) {
    docEl.textContent = `Bot Object & Interface Documentation:

- Structure: { id, name, version, tagline, strategy, bid(state) }
- bid(state) returns an integer bid or null (to pass/invalid).
- state fields available in bid(state):
  * seed (string)
  * playing (1 or 2)
  * orderIndex (1 to 30)
  * ordersTotal (30)
  * ordersLeft (number of orders remaining in playing)
  * size (unit demand size)
  * ceiling (max allowed bid per unit)
  * costPerUnit (cost)
  * cost (total cost = size * costPerUnit)
  * capacityLeft (remaining capacity in current playing)
  * myScore (current score of this bot in duel)
  * randomValue (deterministic pseudorandom number 0 to 1)
- Validity rules enforced by engine:
  * Bid must be at least costPerUnit (or cost depending on engine specs; bids are per unit or total? Engine evaluates bids correctly).
  * Bid cannot exceed ceiling.
  * Bid cannot require capacity greater than capacityLeft.
- Adding a bot:
  Define your bot object and export/include it in REFERENCE_BOTS array inside referenceBots.js.`;
  }
}

function setupEventListeners() {
  // Tabs
  document.querySelectorAll('.tab-btn[data-screen]').forEach(btn => {
    btn.addEventListener('click', () => {
      const screen = btn.getAttribute('data-screen');
      switchTab(screen);
      if (screen === 'leaderboard') renderLeaderboard();
      else if (screen === 'compare') renderCompare();
      else if (screen === 'developer') renderDeveloper();
    });
  });

  // Arena controls
  ['botA', 'botB', 'seedInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', () => initArenaFromUI(true));
      el.addEventListener('input', () => {
        if (id === 'seedInput') initArenaFromUI(true);
      });
    }
  });

  document.getElementById('newDuelBtn')?.addEventListener('click', () => initArenaFromUI(true));
  document.getElementById('resetBtn')?.addEventListener('click', () => {
    stopArenaPlay();
    arenaRevealed = 0;
    renderArena();
  });
  document.getElementById('stepBackBtn')?.addEventListener('click', () => {
    stopArenaPlay();
    arenaRevealed = Math.max(0, arenaRevealed - 1);
    renderArena();
  });
  document.getElementById('stepFwdBtn')?.addEventListener('click', () => {
    stopArenaPlay();
    arenaRevealed = Math.min(60, arenaRevealed + 1);
    renderArena();
  });
  document.getElementById('playBtn')?.addEventListener('click', () => {
    if (arenaPlayInterval) {
      stopArenaPlay();
    } else {
      const playBtn = document.getElementById('playBtn');
      if (playBtn) playBtn.textContent = 'Pause';
      if (arenaRevealed >= 60) arenaRevealed = 0;
      arenaPlayInterval = setInterval(() => {
        if (arenaRevealed < 60) {
          arenaRevealed++;
          renderArena();
        } else {
          stopArenaPlay();
        }
      }, 650);
    }
  });
  document.getElementById('pauseBtn')?.addEventListener('click', () => {
    stopArenaPlay();
  });

  // Replay controls
  ['replayBotA', 'replayBotB', 'replaySeed'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => initReplayFromUI());
  });
  document.getElementById('loadReplayBtn')?.addEventListener('click', () => initReplayFromUI());
  document.getElementById('replayBackBtn')?.addEventListener('click', () => {
    replayStep = Math.max(0, replayStep - 1);
    renderReplay();
  });
  document.getElementById('replayFwdBtn')?.addEventListener('click', () => {
    replayStep = Math.min(60, replayStep + 1);
    renderReplay();
  });
  document.getElementById('replaySlider')?.addEventListener('input', (e) => {
    replayStep = parseInt(e.target.value, 10);
    renderReplay();
  });

  // Leaderboard controls
  document.getElementById('runLeagueBtn')?.addEventListener('click', () => renderLeaderboard());

  // Compare controls
  ['versionX', 'versionY'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => renderCompare());
  });
  document.getElementById('runCompareBtn')?.addEventListener('click', () => renderCompare());

  // Developer / Export / Import controls
  document.getElementById('exportLogBtn')?.addEventListener('click', () => {
    if (!arenaLog) return;
    const jsonStr = exportDuelLogJSON(arenaLog);
    const logJsonEl = document.getElementById('logJson');
    if (logJsonEl) logJsonEl.value = jsonStr;
  });

  document.getElementById('downloadLogBtn')?.addEventListener('click', () => {
    if (!arenaLog) return;
    const jsonStr = exportDuelLogJSON(arenaLog);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `duel-log-${arenaLog.botAId}-${arenaLog.botBId}-${arenaLog.seed}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  document.getElementById('importLogBtn')?.addEventListener('click', () => {
    const statusEl = document.getElementById('importStatus');
    const jsonInput = document.getElementById('logJson')?.value || '';
    try {
      const imported = importDuelLogJSON(jsonInput);
      if (!imported || !imported.log) {
        throw new Error('Invalid duel log structure');
      }
      const log = imported.log;
      const match = imported.matchesHash;
      if (statusEl) {
        statusEl.innerHTML = `Successfully imported log. Hash: <strong>${esc(log.hash)}</strong> · Hash matches computed: <strong>${match ? 'YES' : 'NO'}</strong>`;
      }
      // Load into replay and switch screen
      replayLog = log;
      replayStep = 60;
      const rA = document.getElementById('replayBotA');
      const rB = document.getElementById('replayBotB');
      const rSeed = document.getElementById('replaySeed');
      if (rA) rA.value = log.botAId;
      if (rB) rB.value = log.botBId;
      if (rSeed) rSeed.value = log.seed;
      renderReplay();
      switchTab('replay');
    } catch (err) {
      if (statusEl) {
        statusEl.innerHTML = `<span style="color:red;">Import Error: ${esc(err.message)}</span>`;
      }
    }
  });
}

window.addEventListener('DOMContentLoaded', () => {
  populateSelects();
  setupEventListeners();

  const p = getParams();

  // Apply URL params
  const botAEl = document.getElementById('botA');
  const botBEl = document.getElementById('botB');
  const seedInputEl = document.getElementById('seedInput');
  if (botAEl) botAEl.value = p.a;
  if (botBEl) botBEl.value = p.b;
  if (seedInputEl) seedInputEl.value = p.seed;

  arenaRevealed = isNaN(p.step) ? 60 : p.step;
  initArenaFromUI(false);

  const rBotAEl = document.getElementById('replayBotA');
  const rBotBEl = document.getElementById('replayBotB');
  const rSeedEl = document.getElementById('replaySeed');
  if (rBotAEl) rBotAEl.value = p.replayA;
  if (rBotBEl) rBotBEl.value = p.replayB;
  if (rSeedEl) rSeedEl.value = p.replaySeed;

  replayStep = isNaN(p.replayStep) ? 60 : p.replayStep;
  initReplayFromUI();

  const vXEl = document.getElementById('versionX');
  const vYEl = document.getElementById('versionY');
  if (vXEl) vXEl.value = p.versionX;
  if (vYEl) vYEl.value = p.versionY;

  switchTab(p.screen);
  if (p.screen === 'leaderboard') renderLeaderboard();
  else if (p.screen === 'compare') renderCompare();
  else if (p.screen === 'developer') renderDeveloper();
});
