import { describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { AuditLog, Certificate } from "../src/models/index.js";
import { checkIntegrity } from "../src/lib/integrity.js";
import { argentinaDay } from "../src/games/streak.js";
import { createUser, loginAs, sentMails, setRole } from "./helpers.js";

async function staff(role: "teacher" | "admin" | "super_admin", email = `${role}@test.com`) {
  const user = await setRole(await createUser(email), role);
  return { user, agent: await loginAs(email) };
}

async function lastLog(action: string) {
  return (await AuditLog.findOne({ where: { action }, order: [["id", "DESC"]] }))!;
}

const lucia = {
  studentName: "  Lucía   Fernández ",
  courseName: "Master en Python",
  hours: 48,
  issuedOn: "2026-12-04",
  dni: "38.452.117",
  email: "Lucia.F@Gmail.com",
};

describe("Certificados", () => {
  it("el admin da uno, le llega el mail y la página pública no muestra el DNI ni el email", async () => {
    const { agent, user } = await staff("admin");
    const res = await agent.post("/admin/certificates").send(lucia).expect(201);

    const { certificate, url, emailSent } = res.body;
    expect(certificate.code).toMatch(/^WS-[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/);
    expect(certificate).toMatchObject({
      studentName: "Lucía Fernández",
      dni: "38452117",
      email: "lucia.f@gmail.com",
      hours: 48,
      issuedOn: "2026-12-04",
      revokedAt: null,
      issuedBy: { id: user.id },
    });
    expect(url).toMatch(new RegExp(`/certificado/${certificate.code}$`));
    expect(emailSent).toBe(true);
    const mail = sentMails().at(-1)!;
    expect(mail.to).toBe("lucia.f@gmail.com");
    expect(mail.html).toContain(certificate.code);

    // La bitácora no guarda el número de DNI
    const log = await lastLog("certificate.issue");
    expect(log.after).toMatchObject({ code: certificate.code, studentName: "Lucía Fernández", hasDni: true });
    expect(JSON.stringify(log.after)).not.toContain("38452117");
    expect(log.reversible).toBe(false);

    // Sin login, con el código en minúsculas
    const pub = await request(app).get(`/certificates/${certificate.code.toLowerCase()}`).expect(200);
    expect(pub.body.certificate).toEqual({
      code: certificate.code,
      studentName: "Lucía Fernández",
      courseName: "Master en Python",
      hours: 48,
      issuedOn: "2026-12-04",
      revokedAt: null,
    });
    expect(pub.headers["x-robots-tag"]).toBe("noindex");
    expect(JSON.stringify(pub.body)).not.toMatch(/38452117|lucia\.f|dni|email/i);

    expect((await request(app).get("/certificates/WS-AAAA-AAAA")).status).toBe(404);
    expect((await request(app).get("/certificates/cualquier-cosa")).status).toBe(404);
    expect((await checkIntegrity()).filter((p) => p.table === "certificates")).toEqual([]);
  });

  it("valida lo que llega; sin email no manda nada", async () => {
    const { agent } = await staff("admin");
    const bad = async (fields: object) => (await agent.post("/admin/certificates").send({ ...lucia, ...fields })).status;
    expect(await bad({ hours: 0 })).toBe(400);
    expect(await bad({ hours: 1001 })).toBe(400);
    expect(await bad({ hours: 12.5 })).toBe(400);
    expect(await bad({ hours: "48" })).toBe(400);
    expect(await bad({ dni: "12312312312" })).toBe(400);
    expect(await bad({ email: "asdasdsads" })).toBe(400);
    expect(await bad({ studentName: " " })).toBe(400);
    expect(await bad({ courseName: "" })).toBe(400);
    expect(await bad({ issuedOn: "2026-02-30" })).toBe(400);
    const tomorrow = new Date(`${argentinaDay()}T12:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    expect(await bad({ issuedOn: tomorrow.toISOString().slice(0, 10) })).toBe(400);
    expect(await Certificate.count()).toBe(0);

    const before = sentMails().length;
    const res = await agent.post("/admin/certificates").send({ ...lucia, dni: "", email: "" }).expect(201);
    expect(res.body).toMatchObject({ emailSent: null, certificate: { dni: null, email: null } });
    expect(sentMails().length).toBe(before);
  });

  it("el docente ve y cambia solo los suyos, y no reactiva; un alumno no entra", async () => {
    const { agent: admin } = await staff("admin");
    const { agent: teacher } = await staff("teacher");
    const others = (await admin.post("/admin/certificates").send(lucia).expect(201)).body.certificate;
    const own = (await teacher.post("/admin/certificates").send({ ...lucia, studentName: "Tomás Giménez", email: null }).expect(201)).body.certificate;

    const list = await teacher.get("/admin/certificates").expect(200);
    expect(list.body.certificates.map((c: { id: string }) => c.id)).toEqual([own.id]);
    expect(list.body.courseOptions).toEqual(expect.any(Array));
    expect((await admin.get("/admin/certificates").expect(200)).body.counts).toEqual({ all: 2, live: 2, revoked: 0 });

    expect((await teacher.patch(`/admin/certificates/${others.id}`).send(lucia)).status).toBe(404);
    expect((await teacher.post(`/admin/certificates/${others.id}/revoke`).send({ reason: "x" })).status).toBe(404);
    await teacher.post(`/admin/certificates/${own.id}/revoke`).send({ reason: "Me equivoqué de curso" }).expect(200);
    expect((await teacher.post(`/admin/certificates/${own.id}/restore`)).status).toBe(403);

    await createUser("alumno@test.com");
    const student = await loginAs("alumno@test.com");
    expect((await student.get("/admin/certificates")).status).toBe(403);
    expect((await student.post("/admin/certificates").send(lucia)).status).toBe(403);
    expect((await admin.patch("/admin/certificates/no-es-un-id").send(lucia)).status).toBe(404);
  });

  it("corregir no cambia el código, y se revierte desde la bitácora (menos el DNI)", async () => {
    const { agent } = await staff("super_admin");
    const created = (await agent.post("/admin/certificates").send(lucia).expect(201)).body.certificate;

    const fixed = await agent
      .patch(`/admin/certificates/${created.id}`)
      .send({ ...lucia, studentName: "Lucía B. Fernández", hours: 60, dni: "38452118" })
      .expect(200);
    expect(fixed.body.certificate).toMatchObject({ code: created.code, studentName: "Lucía B. Fernández", hours: 60, dni: "38452118" });

    const log = await lastLog("certificate.update");
    expect(log.before).toEqual({ studentName: "Lucía Fernández", hours: 48 });
    expect(log.after).toEqual({ studentName: "Lucía B. Fernández", hours: 60, dniChanged: true });
    expect(log.reversible).toBe(true);

    await agent.post(`/admin/audit/${log.id}/revert`).send({}).expect(200);
    expect((await Certificate.findByPk(created.id))!).toMatchObject({ studentName: "Lucía Fernández", hours: 48, dni: "38452118" });

    // Cambiar solo el DNI queda anotado, pero no se puede revertir
    await agent.patch(`/admin/certificates/${created.id}`).send({ ...lucia, dni: "38452117" }).expect(200);
    expect((await lastLog("certificate.update")).reversible).toBe(false);
    expect((await checkIntegrity()).filter((p) => p.table === "certificates")).toEqual([]);
  });

  it("revocar: la página lo dice, no se corrige, y revocar y reactivar se revierten entre sí", async () => {
    const { agent } = await staff("super_admin");
    const { id, code } = (await agent.post("/admin/certificates").send(lucia).expect(201)).body.certificate;

    expect((await agent.post(`/admin/certificates/${id}/revoke`).send({})).status).toBe(400);
    await agent.post(`/admin/certificates/${id}/revoke`).send({ reason: "Cargado con el curso equivocado" }).expect(200);
    expect((await agent.post(`/admin/certificates/${id}/revoke`).send({ reason: "otra vez" })).status).toBe(409);
    expect((await agent.patch(`/admin/certificates/${id}`).send(lucia)).status).toBe(409);

    const pub = await request(app).get(`/certificates/${code}`).expect(200);
    expect(pub.body.certificate.revokedAt).not.toBeNull();
    expect(JSON.stringify(pub.body)).not.toContain("equivocado");
    expect((await agent.get("/admin/certificates?status=revoked").expect(200)).body.certificates[0]).toMatchObject({
      revokeReason: "Cargado con el curso equivocado",
    });

    // Revertir la revocación lo reactiva; revertir una reactivación lo vuelve a revocar con el mismo motivo
    await agent.post(`/admin/audit/${(await lastLog("certificate.revoke")).id}/revert`).send({}).expect(200);
    expect((await Certificate.findByPk(id))!.revokedAt).toBeNull();
    await agent.post(`/admin/certificates/${id}/revoke`).send({ reason: "Otra vez" }).expect(200);
    await agent.post(`/admin/certificates/${id}/restore`).expect(200);
    expect((await agent.post(`/admin/certificates/${id}/restore`)).status).toBe(409);
    await agent.post(`/admin/audit/${(await lastLog("certificate.restore")).id}/revert`).send({}).expect(200);
    expect((await Certificate.findByPk(id))!).toMatchObject({ revokeReason: "Otra vez" });

    // La bitácora nombra al certificado por el alumno y el código
    const audit = await agent.get("/admin/audit?targetType=certificate").expect(200);
    expect(audit.body.entries[0].target.name).toBe(`Lucía Fernández · ${code}`);
    expect((await checkIntegrity()).filter((p) => p.table === "certificates")).toEqual([]);
  });

  it("busca por código, nombre, curso, email o DNI (con o sin puntos)", async () => {
    const { agent } = await staff("admin");
    const { code } = (await agent.post("/admin/certificates").send(lucia).expect(201)).body.certificate;
    await agent.post("/admin/certificates").send({ ...lucia, studentName: "Tomás Giménez", courseName: "Redes", dni: null, email: null }).expect(201);
    const found = async (q: string) =>
      (await agent.get(`/admin/certificates?q=${encodeURIComponent(q)}`).expect(200)).body.certificates.map(
        (c: { studentName: string }) => c.studentName
      );
    expect(await found(code.toLowerCase())).toEqual(["Lucía Fernández"]);
    expect(await found("redes")).toEqual(["Tomás Giménez"]);
    expect(await found("38.452")).toEqual(["Lucía Fernández"]);
    expect(await found("gmail")).toEqual(["Lucía Fernández"]);
    expect((await agent.get("/admin/certificates?status=nada")).status).toBe(400);
  });
});
