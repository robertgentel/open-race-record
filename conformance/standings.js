"use strict";

// Independent calculation for the normalized season-points-v1 fixture.
function calculateStandings(profile, {points}, {rounds}) {
  if (profile !== "season-points-v1") throw Error("Unsupported conformance standings profile");
  const totals = new Map();
  for (const {order, weight = 1} of rounds) {
    if (new Set(order).size !== order.length) throw Error("A round repeats a participant");
    for (const [index, id] of order.entries()) {
      const award = points.by_position[index] ?? points.beyond;
      const total = (totals.get(id) ?? 0) + award * weight;
      if (!Number.isSafeInteger(total)) throw Error("Standings total exceeds the safe integer range");
      totals.set(id, total);
    }
  }
  const sorted = [...totals].sort((a, b) => b[1] - a[1]);
  let position = 0;
  return {standings:sorted.map(([participant, points], index) => {
    if (points !== sorted[index - 1]?.[1]) position = index + 1;
    return {participant, position, points};
  })};
}

module.exports = {calculateStandings};
