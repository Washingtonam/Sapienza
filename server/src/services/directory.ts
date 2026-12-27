import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  configureSchools,
  originalSchool,
  provisionScope,
  schoolConnection,
} from '../config/school.js';
import { Role, syncDefaultRoles } from '../models/Role.js';
import { SchoolSettings } from '../models/SchoolSettings.js';
import { User } from '../models/User.js';

type Entry = {
  id: string;
  code: string;
  database: string;
  name: string;
  active: boolean;
  epoch: number;
  pending: boolean;
  updatedAt: Date;
};
type Directory = { _id: string; version: number; entries: Entry[] };
const collection = () =>
  mongoose.connection.db!.collection<Directory>('smsPlatformDirectory');
const key = 'schools';
let version = -1;
let entries: Entry[] = [];
let fixed: Pick<Entry, 'id' | 'code' | 'database' | 'active'>[] = [];
let enabled = false;

export async function startDirectory() {
  fixed = JSON.parse(process.env.SMS_SCHOOLS ?? '[]');
  enabled = true;
  version = -1;
  await refreshDirectory();
}
export async function refreshDirectory() {
  if (!enabled) return;
  const data = await collection().findOne({ _id: key });
  const revision = data?.version ?? 0;
  if (revision <= version) return;
  const next = data?.entries ?? [];
  const mappings = next
    .filter((e) => !e.pending)
    .map(({ id, code, database, active, epoch }) => ({
      id,
      code,
      database,
      active,
      epoch,
    }));
  configureSchools(JSON.stringify([...fixed, ...mappings]));
  entries = next;
  version = revision;
}
export function managedSchools() {
  return entries.filter((e) => !e.pending);
}
export const registration = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{3,16}$/),
    name: z.string().trim().min(2).max(120),
    firstName: z.string().trim().min(1).max(60),
    lastName: z.string().trim().min(1).max(60),
    email: z.string().trim().toLowerCase().email().max(254),
    password: z
      .string()
      .min(12)
      .max(72)
      .refine((p) => Buffer.byteLength(p) <= 72 && p.trim().length >= 12),
  })
  .strict();

export async function registerSchool(input: z.infer<typeof registration>) {
  if (!enabled) throw new Error('Directory unavailable');
  const { name, code, email, firstName, lastName, password } = input;
  if (
    code === originalSchool.code ||
    fixed.some((e) => e.code.trim().toUpperCase() === code)
  )
    return false;
  const suffix = new mongoose.Types.ObjectId().toString();
  const entry: Entry = {
    id: 'school-' + suffix,
    database: 'sms_' + suffix,
    name,
    code,
    active: false,
    pending: true,
    epoch: 0,
    updatedAt: new Date(),
  };
  if (
    entry.database === mongoose.connection.name.toLowerCase() ||
    fixed.some((e) => e.database === entry.database || e.id === entry.id)
  )
    return false;
  await collection().updateOne(
    { _id: key },
    { $setOnInsert: { version: 0, entries: [] } },
    { upsert: true },
  );
  const reserved = await collection().updateOne(
    {
      _id: key,
      'entries.code': { $ne: code },
      $expr: { $lt: [{ $size: '$entries' }, 50 - fixed.length] },
    },
    { $push: { entries: entry }, $inc: { version: 1 } },
  );
  if (!reserved.modifiedCount) return false;
  try {
    await provisionScope(entry, async () => {
      await Promise.all(
        Object.values(schoolConnection().models).map((m) => m.init()),
      );
      await syncDefaultRoles();
      const role = await Role.findOne({ name: 'super_admin' }).orFail();
      await SchoolSettings.create({ schoolName: name, status: 'published' });
      await User.create({
        email,
        firstName,
        lastName,
        passwordHash: await bcrypt.hash(password, 12),
        mustChangePassword: true,
        roleIds: [role._id],
      });
    });
  } catch (error) {
    await collection().updateOne(
      { _id: key },
      {
        $pull: { entries: { id: entry.id, pending: true } },
        $inc: { version: 1 },
      },
    );
    throw error;
  }
  const result = await collection().updateOne(
    { _id: key, 'entries.id': entry.id },
    {
      $set: { 'entries.$.pending': false, 'entries.$.active': true },
      $inc: { version: 1 },
    },
  );
  await refreshDirectory();
  return result.modifiedCount === 1;
}
export async function changeStatus(code: string, active: boolean) {
  const result = await collection().updateOne(
    {
      _id: key,
      entries: { $elemMatch: { code, pending: false, active: !active } },
    },
    {
      $set: { 'entries.$.active': active, 'entries.$.updatedAt': new Date() },
      $inc: { 'entries.$.epoch': 1, version: 1 },
    },
  );
  await refreshDirectory();
  return result.modifiedCount === 1;
}
