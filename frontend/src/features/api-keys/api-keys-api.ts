import type { ApiKeyDto, CreatedApiKeyDto } from '@jotia/shared';
import { api } from '../../lib/api';

// Calls to /api/api-keys (one small function per route).

export const API_KEYS_KEY = ['api-keys'] as const;

export const fetchApiKeys = async () => (await api<{ items: ApiKeyDto[] }>('/api-keys')).items;

export const createApiKeyRequest = (name: string) =>
  api<CreatedApiKeyDto>('/api-keys', { method: 'POST', body: { name } });

export const revokeApiKeyRequest = (id: string) =>
  api<void>(`/api-keys/${id}`, { method: 'DELETE' });
