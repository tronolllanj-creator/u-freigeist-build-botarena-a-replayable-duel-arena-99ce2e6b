export const REFERENCE_BOTS = [
  {
    id: 'sprint',
    name: 'Sprint',
    version: '1.0.0',
    tagline: 'Fast volume hunter',
    strategy: 'Aggressively bids just above cost to secure high volume and maintain constant utilization.',
    bid(state) {
      if (state.capacityLeft < state.size || state.ceiling <= state.cost) return null;
      const margin = state.randomValue < 0.5 ? 1 : 2;
      const val = state.cost + margin;
      return val <= state.ceiling ? val : null;
    }
  },
  {
    id: 'marge',
    name: 'Marge',
    version: '1.0.0',
    tagline: 'High margin seeker',
    strategy: 'Focuses strictly on profit by bidding near the ceiling and passing on thin-margin orders.',
    bid(state) {
      if (state.capacityLeft < state.size || state.ceiling <= state.cost) return null;
      const val = state.ceiling - 1;
      return val > state.cost ? val : null;
    }
  },
  {
    id: 'taktik-v1',
    name: 'Taktik v1',
    version: '1.0.0',
    tagline: 'Capacity pacing',
    strategy: 'Scales its bid margin up dynamically as remaining capacity grows scarce relative to orders left.',
    bid(state) {
      if (state.capacityLeft < state.size || state.ceiling <= state.cost) return null;
      const scarcity = 1 - (state.capacityLeft / Math.max(1, state.size * state.ordersLeft));
      const range = state.ceiling - state.cost;
      const margin = Math.max(1, Math.floor(range * scarcity));
      const val = state.cost + margin;
      return val <= state.ceiling ? val : null;
    }
  },
  {
    id: 'taktik-v2',
    name: 'Taktik v2',
    version: '1.1.0',
    tagline: 'Endgame value optimizer',
    strategy: 'Evaluates value density and urgency, dumping leftover capacity aggressively in the endgame.',
    bid(state) {
      if (state.capacityLeft < state.size || state.ceiling <= state.cost) return null;
      const density = state.ceiling / state.size;
      const urgency = state.ordersLeft <= 3 ? 0.2 : 0.6;
      if (density < 1.5 && urgency > 0.5) return null;
      const val = Math.floor(state.cost + (state.ceiling - state.cost) * urgency);
      return val > state.cost && val <= state.ceiling ? val : state.cost + 1;
    }
  },
  {
    id: 'zufall-fix',
    name: 'Zufall-fix',
    version: '1.0.0',
    tagline: 'Seeded random tactician',
    strategy: 'Picks a deterministic pseudo-random valid bid across the entire allowed price range.',
    bid(state) {
      if (state.capacityLeft < state.size || state.ceiling <= state.cost) return null;
      if (state.randomValue < 0.15) return null;
      const range = state.ceiling - state.cost - 1;
      const offset = Math.floor(state.randomValue * (range + 1));
      const val = state.cost + 1 + offset;
      return val <= state.ceiling ? val : state.ceiling;
    }
  },
  {
    id: 'sparfuchs',
    name: 'Sparfuchs',
    version: '1.0.0',
    tagline: 'Ultra selective miser',
    strategy: 'Passes almost everything unless the ceiling is at least double the cost, then bids conservatively.',
    bid(state) {
      if (state.capacityLeft < state.size || state.ceiling <= state.cost) return null;
      if (state.ceiling < state.cost * 2) return null;
      const val = state.cost + Math.max(1, Math.floor((state.ceiling - state.cost) * 0.2));
      return val <= state.ceiling ? val : null;
    }
  }
];

export function botById(id) {
  return REFERENCE_BOTS.find(bot => bot.id === id);
}
