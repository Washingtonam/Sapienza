import { topics } from './preset-topics.js';
import { library } from '../routes/subject-library.js';
const aliases: Record<string, string> = {
  math: 'MTH',
  maths: 'MTH',
  english: 'ENS',
  biology: 'BIO',
  physics: 'PHY',
  chemistry: 'CHE',
  computerscience: 'DGT',
  computerstudies: 'BDL',
  ict: 'DGT',
  socialstudies: 'SCS',
  civiceducation: 'CHS',
  agriculturalscience: 'AGR',
  furthermaths: 'FMT',
  basicscience: 'BSC',
  history: 'NHI',
};
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const names = new Map(
  library.flatMap((l) =>
    Object.values(l.groups).flatMap((g) =>
      Object.entries(g).map(([code, name]) => [normalize(name), code] as const),
    ),
  ),
);
export function presets(name: string, level: string) {
  const key = normalize(name);
  const code = names.get(key) ?? aliases[key] ?? '';
  const secondary = /^(JSS|SSS|Junior|Senior)/i.test(level);
  const senior = /^(SSS|Senior)/i.test(level);
  const extra: Record<string, string[]> = {
    BST: ['BSC', 'PVS'],
    ISC: ['BST'],
    ENG: ['ENS'],
    ENS: secondary ? ['ENG'] : [],
    PHE: secondary ? ['HE', 'PE'] : [],
    DGT: senior ? ['GSM'] : ['BDL'],
    LIE: ['ENG'],
    CHS: ['GOV'],
    AGR: ['HCP', 'LSF'],
    BSC: secondary ? ['ISC'] : [],
  };
  const packs = [code, ...(extra[code] ?? [])]
    .flatMap((k) => topics[k] ?? [])
    .map((line) => {
      const [topic, ...pairs] = line.split('|');
      return { topic, pairs: pairs.map((pair) => pair.split('=')) };
    });
  const math = ['NUM', 'MTH', 'GMA', 'FMT'].includes(code);
  const early = code === 'NUM' || /nursery|^KG|daycare/i.test(level);
  const year = Number(level.match(/\d+/)?.[0] ?? 1);
  const numeric = !math
    ? []
    : code === 'FMT'
      ? ['Quadratic roots', 'Sequences', 'Determinants']
      : senior
        ? ['Linear equations', 'Percentages', 'Quadratic roots', 'Sequences']
        : secondary
          ? ['Linear equations', 'Percentages', 'Area', 'Ratios']
          : early || year < 3
            ? ['Addition', 'Subtraction']
            : [
                'Addition',
                'Subtraction',
                'Multiplication',
                'Division',
                'Area',
                ...(year >= 5 ? ['Percentages'] : []),
              ];
  return { packs, numeric, level, early };
}
