import { Router } from 'express';
import {
  adminEditUserSchema,
  adminUsersQuerySchema,
  auditQuerySchema,
  banUserSchema,
  changeRoleSchema,
  idParamsSchema,
  z,
} from '@jotia/shared';
import { currentUser, requireRole } from '../../middleware/auth';
import { validate } from '../../lib/validate';
import * as service from './service';

// Staff API, mounted under /api/admin. HTTP only: role check → validate → service → answer.
// Moderators: list / view / ban / unban. Admins and above: edit / role / delete / audit log.
// The rank rule (who may act on whom) lives in service.ts.
export const adminRouter = Router();

const emptyBody = z.strictObject({});
const moderator = requireRole('MODERATOR');
const admin = requireRole('ADMIN');

adminRouter.get('/users', moderator, async (req, res) => {
  const query = validate(adminUsersQuerySchema, req.query);
  res.json(await service.listUsers(currentUser(req), query));
});

adminRouter.get('/users/:id', moderator, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  res.json(await service.getUserDetail(currentUser(req), id));
});

adminRouter.patch('/users/:id', admin, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const input = validate(adminEditUserSchema, req.body);
  const actor = currentUser(req);
  await service.editUser(actor, id, input);
  res.json(await service.getUserDetail(actor, id));
});

adminRouter.post('/users/:id/ban', moderator, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const { reason } = validate(banUserSchema, req.body);
  const actor = currentUser(req);
  await service.banUser(actor, id, reason);
  res.json(await service.getUserDetail(actor, id));
});

adminRouter.post('/users/:id/unban', moderator, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  validate(emptyBody, req.body ?? {});
  const actor = currentUser(req);
  await service.unbanUser(actor, id);
  res.json(await service.getUserDetail(actor, id));
});

adminRouter.post('/users/:id/role', admin, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const { role } = validate(changeRoleSchema, req.body);
  const actor = currentUser(req);
  await service.changeRole(actor, id, role);
  res.json(await service.getUserDetail(actor, id));
});

adminRouter.delete('/users/:id', admin, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.deleteUser(currentUser(req), id);
  res.status(204).end();
});

adminRouter.get('/audit', admin, async (req, res) => {
  res.json(await service.listAudit(validate(auditQuerySchema, req.query)));
});
