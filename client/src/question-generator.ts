export type Starter = {
  level: string;
  early: boolean;
  numeric: string[];
  packs: { topic: string; pairs: string[][] }[];
};
export type Draft = {
  questionText: string;
  type: 'multiple_choice' | 'short_answer';
  correctAnswer: string;
  options: string[];
  points: number;
  difficulty: string;
  topic: string;
};
export function shuffle<T>(items: T[]) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
const roll = (n: number) => 1 + Math.floor(Math.random() * n);
export function calculate(
  topic: string,
  level: string,
  early: boolean,
  difficulty: string,
): [string, number] {
  const scale = difficulty === 'Easy' ? 1 : difficulty === 'Medium' ? 2 : 3;
  const year = Number(level.match(/\d+/)?.[0] ?? 1);
  const limit = early
    ? 2 + scale
    : year === 1
      ? 5 * scale
      : year === 2
        ? 15 * scale
        : year * 20 * scale;
  const a = roll(limit),
    b = roll(limit),
    x = roll(5 * scale),
    y = roll(4 * scale),
    z = roll(6 * scale);
  switch (topic) {
    case 'Addition':
      return [
        early
          ? 'What is ' + a + ' + ' + b + '?'
          : 'A shop sold ' +
            a +
            ' pencils on Monday and ' +
            b +
            ' on Tuesday. How many pencils were sold altogether?',
        a + b,
      ];
    case 'Subtraction':
      return [
        'What is ' + Math.max(a, b) + ' − ' + Math.min(a, b) + '?',
        Math.abs(a - b),
      ];
    case 'Multiplication':
      return [
        'There are ' +
          (x + 1) +
          ' bags with ' +
          (y + 1) +
          ' oranges each. How many oranges are there?',
        (x + 1) * (y + 1),
      ];
    case 'Division':
      return [
        'Share ' +
          (x + 1) * (y + 1) +
          ' oranges equally among ' +
          (y + 1) +
          ' pupils. How many does each receive?',
        x + 1,
      ];
    case 'Area':
      return [
        'A rectangular garden measures ' +
          (x + 2) +
          ' m by ' +
          (y + 1) +
          ' m. What is its area in square metres?',
        (x + 2) * (y + 1),
      ];
    case 'Ratios':
      return [
        'Share ₦' +
          (x + y) * z * 100 +
          ' in the ratio ' +
          x +
          ' to ' +
          y +
          '. How many naira are in the first share?',
        x * z * 100,
      ];
    case 'Percentages':
      return ['What is ' + x * 5 + '% of ' + y * 20 + '?', x * y];
    case 'Linear equations':
      return [
        'Solve for x if ' +
          (y + 1) +
          'x + ' +
          z +
          ' = ' +
          ((y + 1) * x + z) +
          '.',
        x,
      ];
    case 'Sequences':
      return [
        'Find term ' +
          (z + 4) +
          ' of this arithmetic sequence. ' +
          x +
          ', ' +
          (x + y) +
          ', ' +
          (x + 2 * y) +
          ', …',
        x + (z + 3) * y,
      ];
    case 'Quadratic roots':
      return [
        'Find the larger root of x² − ' +
          (2 * x + y) +
          'x + ' +
          x * (x + y) +
          ' = 0.',
        x + y,
      ];
    case 'Determinants':
      return [
        'Find the determinant of the matrix with first row (' +
          x +
          ', ' +
          y +
          ') and second row (' +
          z +
          ', ' +
          (x + 1) +
          ').',
        x * (x + 1) - y * z,
      ];
    default:
      throw Error('Choose an available topic.');
  }
}
const stems: Record<string, string> = {
  'First letters': 'Which letter starts the word',
  'Beginning sounds': 'Which word starts with the same sound as',
  Rhymes: 'Which word rhymes with',
  Opposites: 'Which word means the opposite of',
  'Irregular plurals': 'What is the plural of',
  'Kind words': 'What could you say when',
  'Nigeria through time': 'In which year did this happen',
  'Element symbols': 'What is the chemical symbol for',
  'SI units': 'Which SI unit is used for',
};
export function generate(
  starter: Starter,
  topic: string,
  difficulty: string,
  limit: number,
  exclude: string[] = [],
): Draft[] {
  const used = new Set(exclude.map((t) => t.trim().toLowerCase()));
  const output: Draft[] = [];
  const tier = () =>
    difficulty || ['Easy', 'Medium', 'Hard'][output.length % 3];
  function add(
    name: string,
    text: string,
    answer: string,
    pool: string[],
    d: string,
  ) {
    const key = text.toLowerCase();
    if (used.has(key) || output.length >= limit) return;
    used.add(key);
    const short = d === 'Hard' && starter.numeric.includes(name);
    const choices = shuffle(
      [...new Set(pool)].filter((v) => v !== answer),
    ).slice(0, d === 'Easy' ? 2 : 3);
    output.push({
      topic: name,
      questionText: text,
      correctAnswer: answer,
      type: short ? 'short_answer' : 'multiple_choice',
      options: short ? [] : shuffle([answer, ...choices]),
      points: 1,
      difficulty: d,
    });
  }
  const numeric = starter.numeric.filter((t) => !topic || t === topic);
  for (
    let i = 0;
    numeric.length && i < limit * 25 && output.length < limit;
    i++
  ) {
    const name = numeric[i % numeric.length],
      d = tier();
    const [text, answer] = calculate(name, starter.level, starter.early, d);
    const step = name === 'Ratios' ? 100 : 1;
    add(
      name,
      text + (d === 'Hard' ? ' Enter the number only.' : ''),
      String(answer),
      [-2, -1, 1, 2, 3, 4]
        .map((v) => answer + v * step)
        .filter((n) => n >= 0 || answer < 0)
        .map(String),
      d,
    );
  }
  const pool = shuffle(
    starter.packs
      .filter((p) => !topic || p.topic === topic)
      .flatMap((p) => p.pairs.map((pair) => ({ p, pair }))),
  );
  for (const {
    p,
    pair: [word, clue],
  } of pool) {
    const d = tier();
    const reverse = d === 'Hard' && !starter.early;
    const stem =
      stems[p.topic] ??
      (p.topic.endsWith(' vocabulary')
        ? 'Which ' + p.topic.split(' ')[0] + ' word means'
        : 'Which option matches this clue');
    const question = reverse
      ? 'In ' + p.topic.toLowerCase() + ', which option matches “' + word + '”?'
      : stem + ' “' + clue + '”?';
    add(
      p.topic,
      question,
      reverse ? clue : word,
      p.pairs.map((r) => r[reverse ? 1 : 0]),
      d,
    );
  }
  return output;
}
