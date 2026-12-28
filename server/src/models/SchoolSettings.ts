import { Schema } from 'mongoose';
import { model } from '../config/school.js';

export const themePresets = {
  'sacred-ivory-emerald': {
    name: 'Sacred Ivory & Emerald',
    palette: {
      primary: '#14532D',
      secondary: '#FFFFFF',
      accent: '#92400E',
      background: '#F8F9F7',
      text: '#0F172A',
      muted: '#475569'
    }
  },
  'marthington-slate-indigo': {
    name: 'Marthington Slate & Indigo',
    palette: {
      primary: '#1E3A8A',
      secondary: '#FFFFFF',
      accent: '#2563EB',
      background: '#F8FAFC',
      text: '#0F172A',
      muted: '#64748B'
    }
  },
  'warm-parchment-burgundy': {
    name: 'Warm Parchment & Burgundy',
    palette: {
      primary: '#7F1D1D',
      secondary: '#FFFFFF',
      accent: '#9A3412',
      background: '#FAF7F5',
      text: '#1C1917',
      muted: '#57534E'
    }
  }
} as const;

export type ThemePresetId = keyof typeof themePresets;
const legacyThemePresets: Record<string, ThemePresetId> = {
  'wine-and-beige': 'warm-parchment-burgundy',
  'midnight-ivory': 'marthington-slate-indigo',
  'forest-gold': 'sacred-ivory-emerald',
  'sage-cream': 'sacred-ivory-emerald'
};

export type SchoolSettingsRecord = {
  themePreset: ThemePresetId;
  schoolName: string;
  tagline: string;
  bankName?: string;
  bankAccountName?: string;
  bankAccountNumber?: string;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    text: string;
    muted: string;
  };
};

export const defaultSchoolSettings: SchoolSettingsRecord = {
  themePreset: 'sacred-ivory-emerald',
  schoolName: 'School Name',
  tagline: 'Tagline',
  palette: { ...themePresets['sacred-ivory-emerald'].palette }
};

const paletteSchema = new Schema({
  primary: { type: String, required: true, trim: true },
  secondary: { type: String, required: true, trim: true },
  accent: { type: String, required: true, trim: true },
  background: { type: String, required: true, trim: true },
  text: { type: String, required: true, trim: true },
  muted: { type: String, required: true, trim: true }
}, { _id: false });

const schoolSettingsSchema = new Schema({
  brandLogo:{type:String,select:false}, reportSignature:{type:String,select:false}, reportStamp:{type:String,select:false},
  schoolType:String,contactEmail:String,contactPhone:String,address:String,
  themePreset: { type: String, enum: Object.keys(themePresets), default: defaultSchoolSettings.themePreset },
  schoolName: { type: String, default: defaultSchoolSettings.schoolName, trim: true },
  tagline: { type: String, default: defaultSchoolSettings.tagline, trim: true },
  bankName: { type: String, trim: true, maxlength: 120 },
  bankAccountName: { type: String, trim: true, maxlength: 120 },
  bankAccountNumber: { type: String, trim: true, maxlength: 34 },
  staffClockEnabled: { type: Boolean, default: true },
  staffClockAutoOutTime: { type: String, default: '18:00', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  staffClockTimeZone: { type: String, default: 'Africa/Lagos', trim: true },
  palette: { type: paletteSchema, default: defaultSchoolSettings.palette },
  status: { type: String, enum: ['draft', 'published'], default: 'published' }
}, { timestamps: true });

export const SchoolSettings = model('SchoolSettings', schoolSettingsSchema);

export function resolveSchoolSettings(input?: {
  themePreset?: string;
  schoolName?: string;
  tagline?: string;
  bankName?: string | null;
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
  palette?: Partial<SchoolSettingsRecord['palette']>;
} | null): SchoolSettingsRecord {
  const candidate = input?.themePreset;
  const legacyPreset = candidate ? legacyThemePresets[candidate] : undefined;
  const validThemeKey = candidate && candidate in themePresets ? candidate as ThemePresetId : legacyPreset ?? defaultSchoolSettings.themePreset;
  const basePalette = themePresets[validThemeKey].palette;
  return {
    themePreset: validThemeKey,
    schoolName: !input?.schoolName?.trim() || input.schoolName.trim().toLowerCase() === 'sapienza'
      ? defaultSchoolSettings.schoolName
      : input.schoolName.trim(),
    tagline: !input?.tagline?.trim()
      ? defaultSchoolSettings.tagline
      : input.tagline.trim(),
    ...(input && 'bankName' in input && typeof input.bankName === 'string' && input.bankName.trim() ? { bankName: input.bankName.trim() } : {}),
    ...(input && 'bankAccountName' in input && typeof input.bankAccountName === 'string' && input.bankAccountName.trim() ? { bankAccountName: input.bankAccountName.trim() } : {}),
    ...(input && 'bankAccountNumber' in input && typeof input.bankAccountNumber === 'string' && input.bankAccountNumber.trim() ? { bankAccountNumber: input.bankAccountNumber.trim() } : {}),
    palette: {
      ...basePalette,
      ...(!legacyPreset ? input?.palette : {})
    }
  };
}
