import type { Page, ReportDto, ReportStatus } from '@jotia/shared';
import { api, toQueryString } from '../../lib/api';

// Calls to /api/mod (one small function per route). The server decides who may do what; the page
// only shows the actions the `flags` of each report allow.

export interface ReportFilters {
  status: ReportStatus;
  targetType: '' | 'listing' | 'user';
  page: number;
}

export const reportsKey = (filters: ReportFilters) => ['moderation', 'reports', filters] as const;

export const fetchReports = (filters: ReportFilters, signal: AbortSignal) =>
  api<Page<ReportDto>>(`/mod/reports${toQueryString({ ...filters })}`, { signal });

export const handleReportRequest = (input: {
  id: string;
  action: 'resolve' | 'dismiss';
  note?: string;
}) =>
  api<void>(`/mod/reports/${input.id}/${input.action}`, {
    method: 'POST',
    body: input.note ? { note: input.note } : {},
  });

export const removeListingRequest = (input: {
  listingId: string;
  reason: string;
  reportId?: string;
}) =>
  api<void>(`/mod/listings/${input.listingId}/remove`, {
    method: 'POST',
    body: { reason: input.reason, ...(input.reportId ? { reportId: input.reportId } : {}) },
  });
