import type { Response } from 'express';
import { z } from 'zod';
import { Notice } from '../models/Notice.js';

const limit = 3 * 1024 * 1024;
const formats: Record<string, [string, string]> = {
  pdf: ['application/pdf', '255044462d'],
  jpg: ['image/jpeg', 'ffd8ff'],
  jpeg: ['image/jpeg', 'ffd8ff'],
  png: ['image/png', '89504e470d0a1a0a'],
  txt: ['text/plain', ''],
};

export const uploads = z
  .array(
    z.object({
      name: z
        .string()
        .trim()
        .min(1)
        .max(150)
        .regex(/^[^/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+$/),
      data: z
        .string()
        .min(1)
        .max((limit * 4) / 3),
    }),
  )
  .max(3)
  .transform((items, ctx) => {
    const fileBytes: Buffer[] = [];
    let total = 0;
    const files = items.map(({ name, data }) => {
      const bytes = Buffer.from(data, 'base64');
      const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
      const [mime, signature] = Object.hasOwn(formats, ext)
        ? formats[ext]
        : ['', ''];
      total += bytes.length;
      if (
        !mime ||
        !name.includes('.') ||
        !bytes.length ||
        total > limit ||
        bytes.toString('base64') !== data ||
        !bytes.subarray(0, 8).toString('hex').startsWith(signature) ||
        (ext === 'txt' &&
          (bytes.includes(0) || !Buffer.from(bytes.toString()).equals(bytes)))
      ) {
        ctx.addIssue({ code: 'custom', message: 'Invalid file or size' });
      }
      fileBytes.push(bytes);
      return { name, mime, size: bytes.length };
    });
    return { files, fileBytes };
  });

export async function downloadNotice(
  res: Response,
  filter: object,
  key: string,
  index: string,
) {
  if (/^[a-f0-9]{24}$/.test(key) && /^[012]$/.test(index)) {
    const notice = await Notice.findOne({ ...filter, _id: key }).select(
      'files +fileBytes',
    );
    const file = notice?.files[Number(index)];
    const bytes = notice?.fileBytes?.[Number(index)];
    if (file && bytes) {
      res.set('Cache-Control', 'private, no-store');
      res.set('X-Content-Type-Options', 'nosniff');
      res.attachment(file.name).type(file.mime).send(bytes);
      return;
    }
  }
  res.status(404).json({ error: 'This attachment is unavailable.' });
}
