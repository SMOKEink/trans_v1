import type { StatusDto } from '@jotia/shared';
import { api } from '../../lib/api';

export const STATUS_KEY = ['status'] as const;
export const STATUS_REFRESH_MS = 30_000;

export const fetchStatus = () => api<StatusDto>('/status');
