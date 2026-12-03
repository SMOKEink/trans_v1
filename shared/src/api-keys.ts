import { z } from './zod';
import { text } from './common';

// API keys (design 01 "Public API", 02 §4/§5). The full secret exists in ONE place only: the
// answer to the creation request. The database keeps its SHA-256 hash and a short prefix.

export const API_KEY_PREFIX = 'jotia_';
export const API_KEY_NAME_MAX = 50;

// POST /api/api-keys
export const createApiKeySchema = z.strictObject({ name: text(1, API_KEY_NAME_MAX) });
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

// What the website sees for a key: never the hash, never the secret.
export interface ApiKeyDto {
  id: string;
  name: string;
  prefix: string; // first characters of the secret, to recognise the key
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

// The answer of the creation request: `key` is the full secret, shown ONCE.
export interface CreatedApiKeyDto {
  key: string;
  apiKey: ApiKeyDto;
}
