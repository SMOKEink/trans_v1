import type {
  AdminEditUserInput,
  AdminUserDetailDto,
  AdminUserRowDto,
  AuditEntryDto,
  Page,
  Role,
} from '@jotia/shared';
import { api, toQueryString } from '../../lib/api';

// Calls to /api/admin (one small function per route). The server decides who may do what;
// the page only shows the actions the `flags` of the user allow.

export interface UsersFilters {
  q: string;
  role: string;
  status: string;
  page: number;
}
export interface AuditFilters {
  action: string;
  actorId: string;
  targetUserId: string;
  page: number;
}

export const usersKey = (filters: UsersFilters) => ['admin', 'users', filters] as const;
export const userKey = (id: string) => ['admin', 'user', id] as const;
export const auditKey = (filters: AuditFilters) => ['admin', 'audit', filters] as const;

export const fetchUsers = (filters: UsersFilters, signal: AbortSignal) =>
  api<Page<AdminUserRowDto>>(`/admin/users${toQueryString({ ...filters })}`, { signal });

export const fetchUser = (id: string) => api<AdminUserDetailDto>(`/admin/users/${id}`);

export const fetchAudit = (filters: AuditFilters, signal: AbortSignal) =>
  api<Page<AuditEntryDto>>(`/admin/audit${toQueryString({ ...filters })}`, { signal });

export const banRequest = (id: string, reason: string) =>
  api<AdminUserDetailDto>(`/admin/users/${id}/ban`, { method: 'POST', body: { reason } });

export const unbanRequest = (id: string) =>
  api<AdminUserDetailDto>(`/admin/users/${id}/unban`, { method: 'POST', body: {} });

export const editRequest = (id: string, input: AdminEditUserInput) =>
  api<AdminUserDetailDto>(`/admin/users/${id}`, { method: 'PATCH', body: input });

export const roleRequest = (id: string, role: Role) =>
  api<AdminUserDetailDto>(`/admin/users/${id}/role`, { method: 'POST', body: { role } });

export const deleteRequest = (id: string) => api<void>(`/admin/users/${id}`, { method: 'DELETE' });
