export const presets = [
  { start: 480, close: 750, minutes: 40, pause: 600, rest: 30 },
  { start: 480, close: 900, minutes: 40, pause: 720, rest: 60 },
  { start: 480, close: 960, minutes: 40, pause: 720, rest: 60 },
];
export type Bells = (typeof presets)[number] & { skip: number[] };
export function clock(n: number) {
  return (
    String(Math.floor(n / 60)).padStart(2, '0') +
    ':' +
    String(n % 60).padStart(2, '0')
  );
}
export function label(n: number) {
  return (
    (Math.floor(n / 60) % 12 || 12) +
    ':' +
    clock(n).slice(3) +
    (n < 720 ? ' am' : ' pm')
  );
}
export function periods(b: Bells) {
  const { start, close, minutes, pause, rest } = b;
  const blocks: {
    start: number;
    end: number;
    kind: 'lesson' | 'break' | 'free';
  }[] = [];
  if (
    ![start, close, minutes, pause, rest].every(Number.isInteger) ||
    start < 0 ||
    close >= 1440 ||
    minutes < 10 ||
    rest < 0 ||
    start >= close
  )
    return { blocks, error: 'Choose a closing time after school starts.' };
  if (rest && (pause < start || pause + rest > close))
    return {
      blocks,
      error: 'Move the break inside school hours or select No break.',
    };
  function fill(from: number, to: number) {
    let t = from;
    for (; t + minutes <= to; t += minutes)
      blocks.push({ start: t, end: t + minutes, kind: 'lesson' });
    if (t < to) blocks.push({ start: t, end: to, kind: 'free' });
  }
  if (rest) {
    fill(start, pause);
    blocks.push({ start: pause, end: pause + rest, kind: 'break' });
    fill(pause + rest, close);
  } else fill(start, close);
  return {
    blocks,
    error: blocks.some((p) => p.kind === 'lesson' && !b.skip.includes(p.start))
      ? ''
      : 'Select at least one full lesson period.',
  };
}
