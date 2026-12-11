import { describe, expect, it } from 'vitest';
import { reportCardPositions } from '../src/services/report-card-ranking.js';

describe('report card positions', () => {
  it('orders by average and assigns standard competition ranks to ties', () => {
    const positions = reportCardPositions([
      { id: 'student-c', average: 80 },
      { id: 'student-a', average: 95 },
      { id: 'student-d', average: 80 },
      { id: 'student-b', average: 90 }
    ]);

    expect(positions.get('student-a')).toBe(1);
    expect(positions.get('student-b')).toBe(2);
    expect(positions.get('student-c')).toBe(3);
    expect(positions.get('student-d')).toBe(3);
  });
});
