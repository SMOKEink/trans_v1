import type { CreateReportInput } from '@jotia/shared';
import { api } from '../../lib/api';

// POST /api/reports (one small function per route).
export const createReportRequest = (input: CreateReportInput) =>
  api<{ id: string }>('/reports', { method: 'POST', body: input });
