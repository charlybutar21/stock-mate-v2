import type { Context } from 'hono';
import type { z } from 'zod';
import type { AppEnv } from '../types';
import {
  payloadTooLargeError,
  validationError,
  zodToValidationError,
} from './problem';

export const MAX_JSON_BODY_BYTES = 64 * 1024; // 64 KB

/**
 * Reads a request body stream up to `maxBytes`, aborting early if a chunked
 * payload exceeds the limit so malicious clients cannot exhaust Worker memory.
 */
async function readBoundedBytes(c: Context<AppEnv>, maxBytes: number): Promise<Uint8Array> {
  const body = c.req.raw.body;
  if (!body) {
    const buf = await c.req.arrayBuffer();
    if (buf.byteLength > maxBytes) {
      throw payloadTooLargeError();
    }
    return new Uint8Array(buf);
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancel errors on already-closed streams
        }
        throw payloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Safely reads and validates a JSON request body with streaming byte-length enforcement,
 * preventing chunked/missing Content-Length DoS bypasses before JSON parsing.
 */
export async function parseJsonBody<T extends z.ZodType>(
  c: Context<AppEnv>,
  schema: T,
  maxBytes: number = MAX_JSON_BODY_BYTES,
): Promise<z.infer<T>> {
  let bytes: Uint8Array;
  try {
    bytes = await readBoundedBytes(c, maxBytes);
  } catch (err) {
    if (err instanceof Error && err.name === 'AppError') {
      throw err;
    }
    throw validationError('Unable to read request body.');
  }

  let rawBody: unknown;
  try {
    const text = new TextDecoder().decode(bytes);
    rawBody = JSON.parse(text);
  } catch {
    throw validationError('Request body must be valid JSON.');
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    throw zodToValidationError(parsed.error);
  }

  return parsed.data;
}
