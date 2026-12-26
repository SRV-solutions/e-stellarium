import { describe, expect, it } from "vitest";
import { Op } from "sequelize";
import { AuditLog, PasswordToken, User } from "../src/models/index.js";
import { verifyAuditChain } from "../src/lib/audit.js";
import { checkIntegrity, sealAll } from "../src/lib/integrity.js";
import { createPasswordToken } from "../src/lib/passwordTokens.js";
import type { RoleKey } from "../src/models/Role.js";
import { createUser, http, loginAs, sentMails, setRole } from "./helpers.js";

async function staff(email: string, role: RoleKey) {
  const user = await setRole(await createUser(email), role);
  return { user, agent: await loginAs(email) };
}

function changeEmail(agent: Awaited<ReturnType<typeof loginAs>>, userId: string, email: unknown) {
  return agent.patch(`/admin/users/${userId}/email`).send({ email });
}

describe("PATCH /admin/users/:id/email", () => {
  it("pide sesión y users:manage", async () => {
    const student = await createUser("alumno@test.com");
    expect((await http().patch(`/admin/users/${student.id}/email`).send({ email: "a@test.com" })).status).toBe(401);
    const { agent } = await staff("docente@test.com", "teacher");
    expect((await changeEmail(agent, student.id, "a@test.com")).status).toBe(403);
  });

  it("un admin corrige el email de un alumno: queda en la bitácora y no rompe la integridad", async () => {
    const { user: me, agent } = await staff("admin@test.com", "admin");
    const student = await createUser("alumno@tset.com");
    await sealAll(); // lo que crean los ayudantes no pasa por una transacción: sin esto, la fila arranca sin sellar

    const res = await changeEmail(agent, student.id, "  Alumno@Test.com ");
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: student.id, email: "alumno@test.com", role: "student" });
    expect(res.body.emailSent).toBeNull(); // ya tiene contraseña: no se manda nada
    expect(sentMails()).toHaveLength(0);

    await student.reload();
    expect(student.email).toBe("alumno@test.com");
    // Entra con el email nuevo
    await loginAs("alumno@test.com");

    const log = await AuditLog.findOne({ where: { action: "user.email_update" } });
    expect(log).toMatchObject({
      actorId: me.id,
      targetType: "user",
      targetId: student.id,
      before: { email: "alumno@tset.com" },
      after: { email: "alumno@test.com" },
      reversible: true,
    });
    expect((await checkIntegrity()).filter((p) => p.rowId === student.id)).toEqual([]);
    expect((await verifyAuditChain()).brokenAt).toBeNull();
  });

  it("si todavía no creó la contraseña, anula el link viejo y le manda uno nuevo al email nuevo", async () => {
    const { agent } = await staff("admin@test.com", "admin");
    const student = await createUser("alumno@tset.com", null);
    await createPasswordToken(student.id, "set_password");

    const res = await changeEmail(agent, student.id, "alumno@test.com");
    expect(res.status).toBe(200);
    expect(res.body.emailSent).toBe(true);
    expect(sentMails().map((m) => m.to)).toEqual(["alumno@test.com"]);

    // Queda un solo link vivo: el que salió al email nuevo
    const live = await PasswordToken.count({
      where: { userId: student.id, usedAt: null, expiresAt: { [Op.gt]: new Date() } },
    });
    expect(live).toBe(1);
    expect(await AuditLog.count({ where: { action: "user.link_resent", targetId: student.id } })).toBe(1);
  });

  it("si ya tiene contraseña, el link para cambiarla que salió al email viejo deja de servir", async () => {
    const { agent } = await staff("admin@test.com", "admin");
    const student = await createUser("alumno@tset.com");
    await createPasswordToken(student.id, "reset_password");

    await changeEmail(agent, student.id, "alumno@test.com").expect(200);
    expect(await PasswordToken.count({ where: { userId: student.id, usedAt: null } })).toBe(0);
  });

  it("rechaza un email inválido o que ya es de otra cuenta (aunque esté dada de baja)", async () => {
    const { agent } = await staff("admin@test.com", "admin");
    const student = await createUser("alumno@test.com");
    const other = await createUser("otro@test.com");
    await other.update({ deletedAt: new Date() });

    expect((await changeEmail(agent, student.id, "sin-arroba")).status).toBe(400);
    expect((await changeEmail(agent, student.id, 42)).status).toBe(400);
    const taken = await changeEmail(agent, student.id, "OTRO@test.com");
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatch(/otra cuenta/);
    expect((await changeEmail(agent, "no-es-un-id", "a@test.com")).status).toBe(404);
  });

  it("el mismo email no cambia nada ni deja registro", async () => {
    const { agent } = await staff("admin@test.com", "admin");
    const student = await createUser("alumno@test.com");
    await changeEmail(agent, student.id, "ALUMNO@test.com").expect(200);
    expect(await AuditLog.count({ where: { action: "user.email_update" } })).toBe(0);
  });

  it("un admin no puede cambiar el email de alguien del staff ni el suyo; un super admin sí el del staff", async () => {
    const { user: admin, agent: adminAgent } = await staff("admin@test.com", "admin");
    const superAdmin = await setRole(await createUser("super@test.com"), "super_admin");
    const teacher = await setRole(await createUser("docente@test.com"), "teacher");

    const res = await changeEmail(adminAgent, superAdmin.id, "admin+robado@test.com");
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/staff/);
    expect((await changeEmail(adminAgent, teacher.id, "docente2@test.com")).status).toBe(403);
    expect((await changeEmail(adminAgent, admin.id, "admin2@test.com")).status).toBe(403);
    expect((await User.findByPk(superAdmin.id))!.email).toBe("super@test.com");

    const superAgent = await loginAs("super@test.com");
    await changeEmail(superAgent, teacher.id, "docente2@test.com").expect(200);
    expect((await changeEmail(superAgent, superAdmin.id, "super2@test.com")).status).toBe(403);
  });

  it("se revierte desde la bitácora y vuelve el email de antes", async () => {
    const { agent: adminAgent } = await staff("admin@test.com", "admin");
    const { agent: superAgent } = await staff("super@test.com", "super_admin");
    const student = await createUser("alumno@tset.com");
    await sealAll(); // ídem: la fila tiene que arrancar sellada
    await changeEmail(adminAgent, student.id, "alumno@test.com").expect(200);
    const original = (await AuditLog.findOne({ where: { action: "user.email_update" } }))!;

    const res = await superAgent.post(`/admin/audit/${original.id}/revert`);
    expect(res.status).toBe(200);
    expect((await User.findByPk(student.id))!.email).toBe("alumno@tset.com");
    expect(await AuditLog.findByPk(res.body.revertId)).toMatchObject({
      action: "audit.revert",
      revertsId: original.id,
      before: { email: "alumno@test.com" },
      after: { email: "alumno@tset.com" },
    });
    expect((await checkIntegrity()).filter((p) => p.rowId === student.id)).toEqual([]);
  });
});
