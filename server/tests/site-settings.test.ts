import { describe, expect, it } from 'vitest';
import { defaultSchoolSettings, resolveSchoolSettings, themePresets } from '../src/models/SchoolSettings.js';

describe('school settings defaults', () => {
  it('uses the light sacred-ivory palette as the default school theme', () => {
    expect(defaultSchoolSettings.themePreset).toBe('sacred-ivory-emerald');
    expect(defaultSchoolSettings.palette.primary).toBe('#14532D');
    expect(defaultSchoolSettings.palette.secondary).toBe('#FFFFFF');
    expect(defaultSchoolSettings.palette.accent).toBe('#92400E');
    expect(defaultSchoolSettings.palette.background).toBe('#F8F9F7');
    expect(themePresets['sacred-ivory-emerald'].name).toBe('Sacred Ivory & Emerald');
    expect(Object.keys(themePresets)).toHaveLength(3);
    expect(defaultSchoolSettings.schoolName).toBe('School Name');
    expect(defaultSchoolSettings.tagline).toBe('Tagline');
  });

  it('maps saved legacy theme presets onto the new light themes', () => {
    expect(resolveSchoolSettings({ themePreset: 'forest-gold', palette: { primary: '#173C35' } })).toMatchObject({
      themePreset: 'sacred-ivory-emerald',
      palette: { primary: '#14532D', background: '#F8F9F7' }
    });
  });

  it('replaces the former product name but preserves explicitly configured taglines', () => {
    expect(resolveSchoolSettings({ schoolName: 'SAPIENZA', tagline: 'Catholic School' })).toMatchObject({
      schoolName: 'School Name',
      tagline: 'Catholic School'
    });
    expect(resolveSchoolSettings({ schoolName: 'Northfield Academy', tagline: 'Learn with purpose' })).toMatchObject({
      schoolName: 'Northfield Academy',
      tagline: 'Learn with purpose'
    });
  });
});
