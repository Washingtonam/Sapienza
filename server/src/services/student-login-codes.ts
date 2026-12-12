import { randomInt } from 'node:crypto';

const genericBrandValues = new Set(['school name', 'tagline']);
const ignoredWords = new Set(['and', 'of', 'the']);

export function createSchoolCodePrefix(schoolName?: string, tagline?: string) {
  const words = [schoolName, tagline]
    .filter((value): value is string => Boolean(value?.trim()) && !genericBrandValues.has(value!.trim().toLowerCase()))
    .flatMap((value) => value.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['’]s\b/gi, '')
      .match(/[a-z\d]+/gi) ?? [])
    .filter((word) => !ignoredWords.has(word.toLowerCase()));
  return words.length ? words.map((word) => word[0]).join('').toUpperCase().slice(0, 6) : 'SCH';
}

export async function createStudentLoginCode(
  codeExists: (code: string) => Promise<boolean>,
  prefix = 'SCH',
  nextNumber: () => number = () => randomInt(10000000, 100000000)
) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = `${prefix}${String(nextNumber()).padStart(8, '0')}`;
    if (!await codeExists(code)) return code;
  }
  return null;
}