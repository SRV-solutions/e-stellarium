import { randomInt } from "node:crypto";
import { Op, QueryTypes, type Transaction, type WhereOptions } from "sequelize";
import { sequelize } from "../db.js";
import { Certificate, Product } from "../models/index.js";
import { HttpError } from "../lib/errors.js";
import { writeAudit, type AuditContext } from "../lib/audit.js";
import { argentinaDay } from "../games/streak.js";
import type { ChangeOptions } from "./users.js";

// Certificados (diseño en docs/diseno/certificado.html). Los da el staff después de un examen por
// Discord o Meet, de cualquier curso. Cada uno tiene un código (WS-7KQ4-M9PX) que es su ID y su URL.
// - certificates:issue: dar, y ver, corregir y revocar los propios (el docente).
// - certificates:manage: todo eso con los de cualquiera, y reactivar uno revocado (el admin).
// El DNI y el email son solo para el staff: la API pública usa publicCertificate, que no los trae,
// y en la bitácora no se guarda el DNI (solo que cambió).

export const CERTIFICATES_PAGE_SIZE = 50;
export const MAX_HOURS = 1000;
const FIRST_DAY = "2015-01-01"; // un examen anterior a esto es un error de tipeo
const STATUSES = ["all", "live", "revoked"] as const;
type Status = (typeof STATUSES)[number];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Sin 0/O, 1/I/L: se dictan y se copian a mano sin confundirse
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_RE = /^WS-[A-Z2-9]{4}-[A-Z2-9]{4}$/;

// Quién pide, y si puede con todos o solo con los suyos
export type CertificateScope = { actorId: string; manage: boolean };

// ---------- Validación ----------

export type CertificateInput = {
  studentName: string;
  courseName: string;
  hours: number;
  issuedOn: string;
  dni: string | null;
  email: string | null;
};

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || value.trim().length < 2) throw new HttpError(400, `Escribí ${field}.`);
  const clean = value.trim().replace(/\s+/g, " ");
  if (clean.length > max) throw new HttpError(400, `${field[0].toUpperCase()}${field.slice(1)} es muy largo (hasta ${max} letras).`);
  return clean;
}

// Un día real, AAAA-MM-DD, entre 2015 y hoy (en Argentina)
function day(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, "La fecha del examen no es válida.");
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, "La fecha del examen no es válida.");
  }
  if (value > argentinaDay()) throw new HttpError(400, "La fecha del examen no puede ser futura.");
  if (value < FIRST_DAY) throw new HttpError(400, "La fecha del examen no es válida.");
  return value;
}

// El DNI se guarda solo con números (38.452.117 → 38452117); vacío = sin DNI
export function parseDni(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw new HttpError(400, "El DNI tiene que tener 7 u 8 números.");
  const digits = value.replace(/[.\s]/g, "");
  if (!digits) return null;
  if (!/^\d{7,8}$/.test(digits)) throw new HttpError(400, "El DNI tiene que tener 7 u 8 números.");
  return digits;
}

function email(value: unknown): string | null {
  if (value === undefined || value === null || (typeof value === "string" && !value.trim())) return null;
  if (typeof value !== "string" || value.length > 254 || !EMAIL_RE.test(value.trim())) {
    throw new HttpError(400, "Ese email no es válido.");
  }
  return value.trim().toLowerCase();
}

export function parseCertificateInput(body: unknown): CertificateInput {
  const b = (body ?? {}) as Record<string, unknown>;
  const hours = b.hours;
  if (!Number.isInteger(hours) || (hours as number) < 1 || (hours as number) > MAX_HOURS) {
    throw new HttpError(400, `La carga horaria es un número entero de 1 a ${MAX_HOURS}.`);
  }
  return {
    studentName: text(b.studentName, "el nombre", 120),
    courseName: text(b.courseName, "el curso", 120),
    hours: hours as number,
    issuedOn: day(b.issuedOn),
    dni: parseDni(b.dni),
    email: email(b.email),
  };
}

export function parseRevokeReason(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new HttpError(400, "Escribí el motivo.");
  if (value.length > 300) throw new HttpError(400, "El motivo es muy largo (hasta 300 letras).");
  return value.trim();
}

export type CertificateFilters = { q?: string; status: Status; offset: number };

export function parseCertificateFilters(query: Record<string, unknown>): CertificateFilters {
  const q = query.q;
  if (q !== undefined && (typeof q !== "string" || q.length > 100)) throw new HttpError(400, "q inválido.");
  const status = query.status ?? "all";
  if (!STATUSES.includes(status as Status)) throw new HttpError(400, "status inválido.");
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (!Number.isInteger(offset) || offset < 0) throw new HttpError(400, "offset inválido.");
  return { q: q?.trim() || undefined, status: status as Status, offset };
}

// ---------- Lo que se muestra ----------

// Lo único que ve cualquiera con el link. Ni DNI, ni email, ni quién lo dio, ni el motivo de la baja
export function publicCertificate(c: Certificate) {
  return {
    code: c.code,
    studentName: c.studentName,
    courseName: c.courseName,
    hours: c.hours,
    issuedOn: c.issuedOn,
    revokedAt: c.revokedAt,
  };
}

// Para el panel: todo, con quién lo dio
function staffCertificate(c: Certificate & { issuerName?: string | null }) {
  return {
    id: c.id,
    ...publicCertificate(c),
    dni: c.dni,
    email: c.email,
    issuedBy: c.issuedBy ? { id: c.issuedBy, name: c.issuerName ?? null } : null,
    revokeReason: c.revokeReason,
    createdAt: c.createdAt,
  };
}

export async function findPublicCertificate(code: string) {
  const clean = code.trim().toUpperCase();
  const certificate = CODE_RE.test(clean) ? await Certificate.findOne({ where: { code: clean } }) : null;
  if (!certificate) throw new HttpError(404, "No encontramos ese certificado.");
  return publicCertificate(certificate);
}

type ListRow = { id: string; issuer_name: string | null };

export async function listCertificates(scope: CertificateScope, filters: CertificateFilters) {
  const own: WhereOptions = scope.manage ? {} : { issuedBy: scope.actorId };
  const pattern = filters.q ? `%${filters.q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%` : null;
  const digits = filters.q?.replace(/[.\s]/g, "") ?? "";
  const search: WhereOptions = pattern
    ? {
        [Op.or]: [
          { code: { [Op.iLike]: pattern } },
          { studentName: { [Op.iLike]: pattern } },
          { courseName: { [Op.iLike]: pattern } },
          { email: { [Op.iLike]: pattern } },
          ...(/^\d+$/.test(digits) ? [{ dni: { [Op.like]: `%${digits}%` } }] : []),
        ],
      }
    : {};
  const statusWhere: WhereOptions =
    filters.status === "live" ? { revokedAt: null } : filters.status === "revoked" ? { revokedAt: { [Op.ne]: null } } : {};

  const rows = await Certificate.findAll({
    where: { [Op.and]: [own, search, statusWhere] },
    order: [["issuedOn", "DESC"], ["createdAt", "DESC"], ["id", "ASC"]],
    limit: CERTIFICATES_PAGE_SIZE + 1,
    offset: filters.offset,
  });
  const page = rows.slice(0, CERTIFICATES_PAGE_SIZE);
  // Los nombres de quién los dio, en una sola consulta
  const issuers = page.length
    ? await sequelize.query<ListRow>(
        "SELECT c.id, u.name AS issuer_name FROM certificates c LEFT JOIN users u ON u.id = c.issued_by WHERE c.id IN (:ids)",
        { replacements: { ids: page.map((c) => c.id) }, type: QueryTypes.SELECT }
      )
    : [];
  const issuerOf = (id: string) => issuers.find((r) => r.id === id)?.issuer_name ?? null;

  const where = { [Op.and]: [own, search] };
  const [all, revoked] = await Promise.all([
    Certificate.count({ where }),
    Certificate.count({ where: { [Op.and]: [own, search, { revokedAt: { [Op.ne]: null } }] } }),
  ]);
  // Los cursos de la plataforma, para sugerirlos al escribir (se puede escribir otro)
  const courseOptions = (await Product.findAll({ where: { active: true }, order: [["name", "ASC"]] })).map((p) => p.name);

  return {
    certificates: page.map((c) => staffCertificate(Object.assign(c, { issuerName: issuerOf(c.id) }))),
    counts: { all, live: all - revoked, revoked },
    courseOptions,
    nextOffset: rows.length > CERTIFICATES_PAGE_SIZE ? filters.offset + CERTIFICATES_PAGE_SIZE : null,
  };
}

// ---------- Cambios (todos dentro de una transacción) ----------

async function uniqueCode(t: Transaction): Promise<string> {
  const part = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
  for (;;) {
    const code = `WS-${part()}-${part()}`;
    if (!(await Certificate.count({ where: { code }, transaction: t }))) return code;
  }
}

// Bloquea el certificado. Sin certificates:manage, uno que no diste vos no existe (404, como los cursos del docente)
async function lockCertificate(t: Transaction, id: string, scope: CertificateScope | null) {
  const certificate = await Certificate.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
  if (!certificate || (scope && !scope.manage && certificate.issuedBy !== scope.actorId)) {
    throw new HttpError(404, "No existe ese certificado.");
  }
  return certificate;
}

// Lo que se anota en la bitácora: lo que sale impreso y el email. El DNI no: solo si tiene
function auditValues(c: Pick<Certificate, "studentName" | "courseName" | "hours" | "issuedOn" | "email" | "dni">) {
  return {
    studentName: c.studentName,
    courseName: c.courseName,
    hours: c.hours,
    issuedOn: c.issuedOn,
    email: c.email,
    hasDni: c.dni !== null,
  };
}

// Registro certificate.issue (no reversible: para deshacerlo se revoca)
export async function issueCertificate(t: Transaction, ctx: AuditContext, input: CertificateInput) {
  const certificate = await Certificate.create(
    { ...input, code: await uniqueCode(t), issuedBy: ctx.actorId },
    { transaction: t }
  );
  await writeAudit(t, {
    ...ctx,
    action: "certificate.issue",
    targetType: "certificate",
    targetId: certificate.id,
    after: { code: certificate.code, ...auditValues(certificate) },
    reversible: false,
  });
  return certificate;
}

// Los campos que se pueden revertir desde la bitácora (el DNI no, porque no se guarda)
const REVERTIBLE = ["studentName", "courseName", "hours", "issuedOn", "email"] as const;
type Revertible = (typeof REVERTIBLE)[number];
export type CertificateFields = Partial<Pick<CertificateInput, Revertible>>;

// Corrige un certificado. El código y la URL no cambian. Registro certificate.update con solo lo que
// cambió; reversible si cambió algo más que el DNI. Uno revocado no se corrige (409)
export async function updateCertificate(
  t: Transaction,
  ctx: AuditContext,
  id: string,
  scope: CertificateScope | null,
  input: CertificateFields & { dni?: string | null },
  options: ChangeOptions = {}
) {
  const certificate = await lockCertificate(t, id, scope);
  if (certificate.revokedAt) throw new HttpError(409, "Está revocado: reactivalo antes de corregirlo.");

  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const field of REVERTIBLE) {
    if (input[field] !== undefined && input[field] !== certificate[field]) {
      before[field] = certificate[field];
      after[field] = input[field];
    }
  }
  const dniChanged = input.dni !== undefined && input.dni !== certificate.dni;
  if (!Object.keys(after).length && !dniChanged) return { certificate, changed: false };

  certificate.set({ ...after, ...(dniChanged ? { dni: input.dni } : {}) });
  await certificate.save({ transaction: t });
  if (dniChanged) after.dniChanged = true;
  await writeAudit(t, {
    ...ctx,
    action: options.revertsId ? "audit.revert" : "certificate.update",
    targetType: "certificate",
    targetId: id,
    before,
    after,
    reversible: !options.revertsId && Object.keys(before).length > 0,
    revertsId: options.revertsId,
  });
  return { certificate, changed: true };
}

// Revoca: la URL sigue andando y dice que está revocado. Registro certificate.revoke (reversible)
export async function revokeCertificate(
  t: Transaction,
  ctx: AuditContext,
  id: string,
  scope: CertificateScope | null,
  reason: string,
  options: ChangeOptions = {}
) {
  const certificate = await lockCertificate(t, id, scope);
  if (certificate.revokedAt) throw new HttpError(409, "Ya está revocado.");
  certificate.set({ revokedAt: new Date(), revokeReason: reason });
  await certificate.save({ transaction: t });
  await writeAudit(t, {
    ...ctx,
    action: options.revertsId ? "audit.revert" : "certificate.revoke",
    targetType: "certificate",
    targetId: id,
    before: { revoked: false },
    after: { revoked: true, reason },
    reversible: !options.revertsId,
    revertsId: options.revertsId,
  });
  return certificate;
}

// Reactiva uno revocado (certificates:manage). Registro certificate.restore (reversible: lo vuelve a revocar)
export async function restoreCertificate(t: Transaction, ctx: AuditContext, id: string, options: ChangeOptions = {}) {
  const certificate = await lockCertificate(t, id, null);
  if (!certificate.revokedAt) throw new HttpError(409, "No está revocado.");
  const reason = certificate.revokeReason;
  certificate.set({ revokedAt: null, revokeReason: null });
  await certificate.save({ transaction: t });
  await writeAudit(t, {
    ...ctx,
    action: options.revertsId ? "audit.revert" : "certificate.restore",
    targetType: "certificate",
    targetId: id,
    before: { revoked: true, reason },
    after: { revoked: false },
    reversible: !options.revertsId,
    revertsId: options.revertsId,
  });
  return certificate;
}

// Para comparar al revertir
export async function certificateRevoked(t: Transaction, id: string) {
  return { revoked: (await lockCertificate(t, id, null)).revokedAt !== null };
}

export async function certificateFields(t: Transaction, id: string, fields: string[]) {
  const certificate = await lockCertificate(t, id, null);
  return Object.fromEntries(fields.filter((f) => f !== "dniChanged").map((f) => [f, certificate[f as Revertible]]));
}

export function staffView(c: Certificate) {
  return staffCertificate(c);
}
