import 'dotenv/config';
import { z } from 'zod';

export const clientOrigins = z.string()
  .transform(value => value.split(',').map(item => item.trim()))
  .pipe(z.array(z.string().url().refine(value => {
    let url: URL;
    try { url = new URL(value); } catch { return false; }
    return ['https:', 'http:'].includes(url.protocol) &&
      !url.username && !url.password && url.pathname === '/' &&
      !url.search && !url.hash;
  }, 'Expected an HTTP or HTTPS origin without a path').transform(value => new URL(value).origin)).nonempty());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('7d'),
  INITIAL_ADMIN_SETUP_KEY: z.string().min(32).optional(),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173').pipe(clientOrigins),
  PAYMENT_WEBHOOK_SECRET: z.string().min(32),
  PAYSTACK_SECRET_KEY: z.string().optional(),
  PAYSTACK_PUBLIC_KEY: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  ABSENCE_EMAIL_WEBHOOK_URL: z.string().url().optional(),
  ABSENCE_EMAIL_WEBHOOK_TOKEN: z.string().optional(),
  ABSENCE_SMS_WEBHOOK_URL: z.string().url().optional(),
  ABSENCE_SMS_WEBHOOK_TOKEN: z.string().optional(),
  HELP_AI_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  HELP_AI_PROVIDER: z.enum(['openai']).default('openai'),
  HELP_AI_API_KEY: z.string().optional(),
  HELP_AI_MODEL: z.string().trim().min(1).optional(),
  HELP_AI_DEPLOYMENT_ID: z.string().trim().min(3).optional(),
  HELP_AI_MONTHLY_BUDGET_USD: z.preprocess((value) => value === '' ? undefined : value, z.coerce.number().positive().optional()),
  HELP_AI_MONTHLY_REQUEST_LIMIT: z.preprocess((value) => value === '' ? undefined : value, z.coerce.number().int().positive().optional()),
  HELP_AI_DAILY_USER_REQUEST_LIMIT: z.preprocess((value) => value === '' ? undefined : value, z.coerce.number().int().positive().optional()),
  HELP_AI_MAX_CONCURRENT_REQUESTS: z.coerce.number().int().min(1).max(100).default(2),
  HELP_AI_INPUT_USD_PER_MILLION_TOKENS: z.preprocess((value) => value === '' ? undefined : value, z.coerce.number().positive().optional()),
  HELP_AI_OUTPUT_USD_PER_MILLION_TOKENS: z.preprocess((value) => value === '' ? undefined : value, z.coerce.number().positive().optional()),
  HELP_AI_PRICING_VERSION: z.string().trim().min(1).optional(),
  HELP_AI_MAX_INPUT_TOKENS: z.coerce.number().int().min(100).max(10_000).default(1200),
  HELP_AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(1).max(1000).default(80),
  HELP_AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30_000).default(10_000),
  STAFF_NIN_ENCRYPTION_KEY: z.string().regex(/^[\da-f]{64}$/i).optional()
});

export const env = envSchema.parse(process.env);
