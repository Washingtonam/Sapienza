import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const reportCardSchema = new Schema(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    classId: { type: Schema.Types.ObjectId, ref: 'Class' },
    schoolYearId: {
      type: Schema.Types.ObjectId,
      ref: 'SchoolYear',
      required: true,
    },
    term: { type: String, required: true, trim: true },
    gradingBands: {
      type: [
        new Schema(
          { minimum: Number, grade: String, remark: String },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    weights: {
      type: new Schema(
        { test: Number, assignment: Number, project: Number, exam: Number },
        { _id: false },
      ),
      default: undefined,
    },
    subjects: [
      {
        cbt: {
          type: [
            new Schema(
              { title: String, score: Number, maxScore: Number, type: String },
              { _id: false },
            ),
          ],
          default: undefined,
        },
        components: {
          type: [
            new Schema(
              { type: String, weight: Number, earned: Number },
              { _id: false },
            ),
          ],
          default: undefined,
        },
        subjectId: { type: Schema.Types.ObjectId, ref: 'Subject' },
        subjectName: String,
        average: Number,
        grade: String,
        gradeRemark: String,
      },
    ],
    average: { type: Number, required: true },
    position: Number,
    teacherComment: String,
    principalComment: String,
    publishedAt: Date,
    publishedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

reportCardSchema.index(
  { studentId: 1, schoolYearId: 1, term: 1 },
  { unique: true },
);
export const ReportCard = model('ReportCard', reportCardSchema);
