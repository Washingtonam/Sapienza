import { Schema } from 'mongoose';
import { z } from 'zod';
import { model } from '../config/school.js';
import { SchoolClass } from '../models/Class.js';

export const bandsSchema = z
  .array(
    z.object({
      minimum: z.number().int().min(0).max(100),
      grade: z.string().trim().min(1).max(32),
      remark: z.string().trim().max(100),
    }),
  )
  .min(2)
  .max(15)
  .refine(
    (rows) =>
      rows[rows.length - 1]?.minimum === 0 &&
      rows.every((row, i) => !i || row.minimum < rows[i - 1].minimum),
    'Enter minimum scores in descending order, ending at zero.',
  )
  .refine(
    (rows) =>
      new Set(rows.map((row) => row.grade.toLowerCase())).size === rows.length,
    'Use distinct grade names.',
  );
export type Bands = z.infer<typeof bandsSchema>;
export const defaults: Bands = [
  { minimum: 70, grade: 'A', remark: 'Excellent' },
  { minimum: 60, grade: 'B', remark: 'Very good' },
  { minimum: 50, grade: 'C', remark: 'Good' },
  { minimum: 40, grade: 'D', remark: 'Pass' },
  { minimum: 0, grade: 'F', remark: 'Fail' },
];
export function evaluate(bands: Bands, percentage: number) {
  const match = bands.find((b) => percentage >= b.minimum);
  if (!match || percentage > 100) throw new Error('Invalid percentage');
  return { grade: match.grade, gradeRemark: match.remark };
}
export const Scale = model(
  'GradingScale',
  new Schema(
    {
      _id: { type: String, required: true },
      revision: { type: Number, required: true },
      weights: {
        type: new Schema(
          {
            test: { type: Number, required: true },
            assignment: { type: Number, required: true },
            project: { type: Number, required: true },
            exam: { type: Number, required: true },
          },
          { _id: false },
        ),
        default: undefined,
      },
      bands: {
        type: [
          new Schema(
            {
              minimum: { type: Number, required: true },
              grade: { type: String, required: true },
              remark: { type: String, default: '' },
            },
            { _id: false },
          ),
        ],
        default: undefined,
      },
    },
    { timestamps: true },
  ),
);
export async function scaleFor(classId: unknown) {
  const group = await SchoolClass.findById(classId).select('section').lean();
  const section = group?.section;
  const rows = await Scale.find({
    _id: { $in: section ? [section, 'school'] : ['school'] },
  }).lean();
  return (
    rows.find((r) => r._id === section)?.bands ??
    rows.find((r) => r._id === 'school')?.bands ??
    defaults
  );
}
