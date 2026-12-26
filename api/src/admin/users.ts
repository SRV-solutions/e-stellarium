import { QueryTypes, UniqueConstraintError, type Transaction } from "sequelize";
import { sequelize } from "../db.js";
import { PasswordToken, Role, User } from "../models/index.js";
import type { RoleKey } from "../models/Role.js";
import { HttpError } from "../lib/errors.js";
import { writeAudit, type AuditContext } from "../lib/audit.js";
import { can } from "../lib/permissions.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Cambiar el rol, dar de baja y restaurar. Cada función escribe su registro en la bitácora dentro de
// la misma transacción. La reversión desde la bitácora usa estas mismas funciones (y sus protecciones).

export type ChangeOptions = { revertsId?: number };

export function adminUser(user: User, role: RoleKey) {
  return { id: user.id, email: user.email, name: user.name, alias: user.alias, role, deletedAt: user.deletedAt };
}

async function lockUser(t: Transaction, userId: string) {
  const user = await User.findByPk(userId, { transaction: t, lock: t.LOCK.UPDATE });
  if (!user) throw new HttpError(404, "No existe ese usuario.");
  return user;
}

async function roleKey(t: Transaction, roleId: number): Promise<RoleKey> {
  return (await Role.findByPk(roleId, { transaction: t }))!.key;
}

// Antibloqueo: no se puede dejar el sistema sin super admins activos. Bloquea a todos los super admin,
// así dos pedidos al mismo tiempo no pueden sacar cada uno a uno de los dos últimos.
async function assertNotLastSuperAdmin(t: Transaction, user: User, message: string) {
  const supers = await sequelize.query<{ id: string }>(
    `SELECT u.id FROM users u
      WHERE u.role_id = (SELECT id FROM roles WHERE key = 'super_admin') AND u.deleted_at IS NULL
      FOR UPDATE`,
    { type: QueryTypes.SELECT, transaction: t }
  );
  if (supers.length === 1 && supers[0].id === user.id) throw new HttpError(409, message);
}

export async function changeUserRole(
  t: Transaction,
  ctx: AuditContext,
  userId: string,
  newKey: RoleKey,
  options: ChangeOptions = {}
) {
  if (ctx.actorId === userId) throw new HttpError(403, "No podés cambiar tu propio rol.");
  const newRole = await Role.findOne({ where: { key: newKey }, transaction: t });
  if (!newRole) throw new HttpError(400, "Ese rol no existe.");

  const user = await lockUser(t, userId);
  const oldKey = await roleKey(t, user.roleId);
  if (oldKey === newKey) return adminUser(user, oldKey); // nada que cambiar ni registrar

  if (oldKey === "super_admin" && !user.deletedAt) {
    await assertNotLastSuperAdmin(t, user, "Es el último super admin: primero dale ese rol a otra persona.");
  }

  await user.update({ roleId: newRole.id }, { transaction: t });
  await writeAudit(t, {
    ...ctx,
    action: options.revertsId ? "audit.revert" : "user.role_update",
    targetType: "user",
    targetId: user.id,
    before: { role: oldKey },
    after: { role: newKey },
    reversible: !options.revertsId,
    revertsId: options.revertsId,
  });
  return adminUser(user, newKey);
}

export async function deleteUser(t: Transaction, ctx: AuditContext, userId: string, options: ChangeOptions = {}) {
  if (ctx.actorId === userId) throw new HttpError(403, "No podés darte de baja a vos mismo.");
  const user = await lockUser(t, userId);
  if (user.deletedAt) throw new HttpError(409, "Ese usuario ya está dado de baja.");

  const key = await roleKey(t, user.roleId);
  if (key === "super_admin") {
    await assertNotLastSuperAdmin(t, user, "Es el último super admin: no se puede dar de baja.");
  }

  await user.update({ deletedAt: new Date() }, { transaction: t });
  await writeAudit(t, {
    ...ctx,
    action: options.revertsId ? "audit.revert" : "user.delete",
    targetType: "user",
    targetId: user.id,
    before: { deletedAt: null },
    after: { deletedAt: user.deletedAt!.toISOString() },
    reversible: !options.revertsId,
    revertsId: options.revertsId,
  });
  return adminUser(user, key);
}

export async function restoreUser(t: Transaction, ctx: AuditContext, userId: string, options: ChangeOptions = {}) {
  const user = await lockUser(t, userId);
  if (!user.deletedAt) throw new HttpError(409, "Ese usuario no está dado de baja.");

  const deletedAt = user.deletedAt.toISOString();
  await user.update({ deletedAt: null }, { transaction: t });
  await writeAudit(t, {
    ...ctx,
    action: options.revertsId ? "audit.revert" : "user.restore",
    targetType: "user",
    targetId: user.id,
    before: { deletedAt },
    after: { deletedAt: null },
    reversible: !options.revertsId,
    revertsId: options.revertsId,
  });
  return adminUser(user, await roleKey(t, user.roleId));
}

export function parseEmail(value: unknown): string {
  if (typeof value !== "string" || value.length > 254 || !EMAIL_RE.test(value.trim())) {
    throw new HttpError(400, "Escribí un email válido.");
  }
  return value.trim().toLowerCase();
}

// Corrige el email de una cuenta (por ejemplo, uno mal escrito en la compra). El de un alumno lo cambia
// quien tenga users:manage; el de alguien del staff pide además roles:manage, así un admin no puede
// ponerle su email a un super admin y quedarse con la cuenta pidiendo un link. Los links de contraseña
// sin usar dejan de servir: pudieron haber salido al email equivocado.
// Devuelve needsLink: true si todavía no creó su contraseña y está activo (la ruta le manda el link al email nuevo).
export async function changeUserEmail(
  t: Transaction,
  ctx: AuditContext,
  userId: string,
  newEmail: string,
  options: ChangeOptions = {}
) {
  if (ctx.actorId === userId) throw new HttpError(403, "No podés cambiar tu propio email desde el panel.");
  const user = await lockUser(t, userId);
  const key = await roleKey(t, user.roleId);

  if (key !== "student" && ctx.actorId) {
    const actor = await User.findByPk(ctx.actorId, { transaction: t });
    if (!actor || !(await can(actor, "roles:manage", t))) {
      throw new HttpError(403, "Solo un super admin puede cambiar el email de alguien del staff.");
    }
  }

  const oldEmail = user.email;
  if (oldEmail === newEmail) return { user: adminUser(user, key), needsLink: false }; // nada que cambiar

  // También cuentan las dadas de baja: el email es único en toda la tabla
  if (await User.count({ where: { email: newEmail }, transaction: t })) {
    throw new HttpError(409, "Ese email ya es de otra cuenta.");
  }

  try {
    await user.update({ email: newEmail }, { transaction: t });
  } catch (err) {
    // Otro pedido lo tomó entre la búsqueda y el cambio
    if (err instanceof UniqueConstraintError) throw new HttpError(409, "Ese email ya es de otra cuenta.");
    throw err;
  }

  await PasswordToken.update({ usedAt: new Date() }, { where: { userId, usedAt: null }, transaction: t });

  await writeAudit(t, {
    ...ctx,
    action: options.revertsId ? "audit.revert" : "user.email_update",
    targetType: "user",
    targetId: user.id,
    before: { email: oldEmail },
    after: { email: newEmail },
    reversible: !options.revertsId,
    revertsId: options.revertsId,
  });

  const withPassword = await User.scope("withPassword").findByPk(userId, { transaction: t });
  return { user: adminUser(user, key), needsLink: !withPassword!.passwordHash && !user.deletedAt };
}
