import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose, { type Connection } from 'mongoose';
import { z } from 'zod';

export const originalSchool = Object.freeze({
  id: 'school-0001',
  code: 'STP001',
});
type School = Readonly<{ id: string; code: string; epoch?: number }>;
type Scope = { school: School; connection: Connection };
const context = new AsyncLocalStorage<Scope>();
const primary = { school: originalSchool, connection: mongoose.connection };
let scopes: Scope[] = [primary];

const registry = z
  .array(
    z
      .object({
        id: z.string().regex(/^school-[a-z0-9]{4,24}$/),
        code: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9]{3,16}$/),
        database: z.string().regex(/^sms_[a-z0-9_]{1,48}$/),
        active: z.boolean(),
        epoch: z.number().int().nonnegative().optional(),
      })
      .strict(),
  )
  .max(50);

export function configureSchools(raw: string) {
  const entries = registry.parse(JSON.parse(raw));
  const names = [
    mongoose.connection.name.toLowerCase(),
    ...entries.map((e) => e.database),
  ];
  const schools = [originalSchool, ...entries];
  for (const values of [
    names,
    schools.map((s) => s.id),
    schools.map((s) => s.code),
  ]) {
    if (new Set(values).size !== values.length)
      throw new Error('Duplicate school mapping');
  }
  const additional = entries.filter((e) => e.active).map(buildScope);
  requireCode = entries.length > 0;
  scopes = [primary, ...additional];
}

let requireCode = false;
function buildScope({
  id,
  code,
  database,
  epoch,
}: School & { database: string }) {
  const connection = mongoose.connection.useDb(database, {
    useCache: true,
  });
  for (const model of Object.values(mongoose.models)) {
    if (!connection.models[model.modelName])
      connection.model(model.modelName, model.schema, model.collection.name);
  }
  return { school: Object.freeze({ id, code, epoch }), connection };
}
export function provisionScope<T>(
  entry: School & { database: string },
  work: () => T,
) {
  return context.run(buildScope(entry), work);
}
export function schoolEpoch(s: School) {
  return s.epoch ?? 0;
}
export function schools() {
  return scopes.map((s) => s.school);
}
export function multipleSchools() {
  return requireCode;
}
export function resolveSchool(code?: string) {
  const normalized = code?.trim().toUpperCase();
  if (!normalized && !multipleSchools()) return originalSchool;
  return schools().find((s) => s.code === normalized) ?? null;
}

function scope() {
  const current = context.getStore();
  if (!current && multipleSchools()) throw new Error('Missing school context');
  return current ?? primary;
}
export function currentSchool() {
  return scope().school;
}
export function schoolConnection() {
  return scope().connection;
}
export function withSchool<T>(id: string, work: () => T): T {
  const selected = scopes.find((s) => s.school.id === id);
  if (!selected) throw new Error('Invalid school');
  return context.run(selected, work);
}

// Bind static methods to the actual connection's model so queries, documents
// and populate() retain it even after asynchronous work changes context.
export const model: typeof mongoose.model = ((
  name: string,
  schema: mongoose.Schema,
) => {
  const base = mongoose.model(name, schema);
  function selected() {
    return schoolConnection().model(name);
  }
  return new Proxy(base, {
    get(_, key) {
      const target = selected();
      const value = Reflect.get(target, key);
      return typeof value === 'function' &&
        typeof key === 'string' &&
        !['base', 'model', 'constructor'].includes(key)
        ? value.bind(target)
        : value;
    },
    construct(_, args) {
      return Reflect.construct(selected(), args);
    },
    apply(_, receiver, args) {
      return Reflect.apply(selected(), receiver, args);
    },
  });
}) as typeof mongoose.model;
