export function reportCardPositions(cards: Array<{ id: string; average: number }>) {
  const sorted = [...cards].sort((left, right) => right.average - left.average || left.id.localeCompare(right.id));
  const positions = new Map<string, number>();
  let previousAverage: number | undefined;
  let position = 0;
  sorted.forEach((card, index) => {
    if (previousAverage === undefined || card.average !== previousAverage) position = index + 1;
    positions.set(card.id, position);
    previousAverage = card.average;
  });
  return positions;
}
