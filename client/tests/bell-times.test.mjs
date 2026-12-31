import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periods, presets } from '../src/bell-times.ts';

test('presets respect closing time, breaks and full periods', () => {
  for (const [i, preset] of presets.entries()) {
    const { blocks, error } = periods({ ...preset, skip: [] });
    assert.equal(error, '');
    assert.equal(
      blocks.filter((b) => b.kind === 'lesson').length,
      [6, 9, 10][i],
    );
    assert.equal(blocks.at(-1).end, preset.close);
    assert.equal(blocks[0].start, preset.start);
    assert.ok(blocks.every((b, j) => !j || blocks[j - 1].end === b.start));
    assert.deepEqual(
      blocks.find((b) => b.kind === 'break'),
      { kind: 'break', start: preset.pause, end: preset.pause + preset.rest },
    );
  }
});
test('invalid breaks and skipping every lesson prevent generation', () => {
  const b = { ...presets[1], skip: [] };
  assert.ok(periods({ ...b, close: 730 }).error);
  assert.ok(
    periods({ ...b, skip: periods(b).blocks.map((p) => p.start) }).error,
  );
  assert.equal(periods({ ...b, rest: 0, minutes: 30 }).blocks.length, 14);
});
