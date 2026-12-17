import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('7d'),
  INITIAL_ADMIN_SETUP_KEY: z.string().min(32).optional(),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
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
  HELP_CHAT_API_URL: z.preprocess((value) => value === '' ? undefined : value, z.string().url().optional()),
  HELP_CHAT_MODEL: z.preprocess((value) => value === '' ? undefined : value, z.string().trim().min(1).optional()),
  HELP_CHAT_API_KEY: z.string().optional(),
  STAFF_NIN_ENCRYPTION_KEY: z.string().regex(/^[\da-f]{64}$/i).optional()
});

export const env = envSchema.parse(process.env);
