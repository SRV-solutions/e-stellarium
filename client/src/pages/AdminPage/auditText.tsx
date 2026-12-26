import type { ReactNode } from "react";
import { PERMISSION_NAMES, ROLE_NAMES } from "../../lib/permissions";
import { formatItemField, formatSetting, ITEM_FIELD_NAMES, SETTING_NAMES } from "../../lib/economy";
import { CERTIFICATE_FIELD_NAMES, formatCertificateField } from "../../lib/certificates";
import type { AuditEntry, Permission, RoleKey } from "../../types";

// Cómo se cuenta cada registro de la bitácora en español. La API manda la acción y el antes y el
// después tal cual; acá se arma la frase ("le cambió el rol a ...") y el cambio (lo de antes tachado).

export const ACTION_FILTERS: { value: string; label: string }[] = [
  { value: "user.role_update", label: "Cambios de rol" },
  { value: "role.update", label: "Cambios de permisos" },
  { value: "user.delete", label: "Bajas" },
  { value: "user.restore", label: "Restauraciones" },
  { value: "user.email_update", label: "Cambios de email" },
  { value: "economy.update", label: "Cambios en la economía" },
  { value: "shop.update", label: "Cambios en la tienda" },
  { value: "shop.create", label: "Agregados a la tienda" },
  { value: "content.approve", label: "Contenido aprobado" },
  { value: "content.reject", label: "Contenido rechazado" },
  { value: "content.unpublish", label: "Contenido despublicado" },
  { value: "content.republish", label: "Contenido publicado de nuevo" },
  { value: "teacher.courses_update", label: "Cursos de docentes" },
  { value: "user.create", label: "Altas manuales" },
  { value: "enrollment.grant", label: "Cursos dados" },
  { value: "enrollment.revoke", label: "Cursos sacados" },
  { value: "user.link_resent", label: "Links reenviados" },
  { value: "user.password_set", label: "Contraseñas cambiadas" },
  { value: "coupon.issue", label: "Cupones emitidos" },
  { value: "coupon.void", label: "Cupones anulados" },
  { value: "certificate.issue", label: "Certificados dados" },
  { value: "certificate.update", label: "Certificados corregidos" },
  { value: "certificate.revoke", label: "Certificados revocados" },
  { value: "certificate.restore", label: "Certificados reactivados" },
  { value: "challenge.update", label: "Cambios en los desafíos" },
  { value: "ranking.glints_award", label: "Premios del ranking" },
  { value: "ranking.season_close", label: "Temporadas cerradas" },
  { value: "audit.revert", label: "Reversiones" },
  { value: "auth.login", label: "Inicios de sesión" },
  { value: "integrity.fail", label: "Fallas de integridad" },
];

type Values = Record<string, unknown> | null;

// Las preguntas: { status, version } (aprobar, despublicar...) y los cursos de un docente
const STATUS_NAMES: Record<string, string> = {
  published: "Publicada",
  draft: "Sin publicar",
  in_review: "En revisión",
  rejected: "Rechazada",
};
const isQuestionState = (v: Values) => !!v && typeof v.status === "string";
const coursesOf = (v: Values) => (Array.isArray(v?.courses) ? (v!.courses as string[]) : null);
function questionState(v: Values) {
  const name = STATUS_NAMES[v!.status as string] ?? String(v!.status);
  return typeof v!.version === "number" ? `${name} (v${v!.version})` : name;
}

// Un certificado: revocado o no (revocar, reactivar) y sus campos (corregir)
const isRevoked = (v: Values) => !!v && typeof v.revoked === "boolean";
const isCertificateFields = (v: Values) =>
  !!v && Object.keys(v).length > 0 && Object.keys(v).every((k) => k in CERTIFICATE_FIELD_NAMES || k === "dniChanged");

const roleOf = (v: Values) => (v?.role as RoleKey | undefined) ?? null;
const permissionsOf = (v: Values) => (v?.permissions as Permission[] | undefined) ?? null;

// Quién: la persona, o la app si no tiene (un script como set-role, o la verificación diaria)
export function actorName(entry: AuditEntry) {
  if (entry.actor) return entry.actor.name;
  return entry.action === "integrity.fail" ? "La verificación diaria" : "Un script";
}

// "Agustín Fernández" -> "AF", para el avatar
export function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return (words[0][0] + (words[1]?.[0] ?? words[0][1] ?? "")).toUpperCase();
}

// El nombre del elemento, o el comienzo de su id si ya no existe. Los valores de la economía no tienen id
export function targetName(entry: AuditEntry) {
  const target = entry.target!;
  if (target.type === "settings") {
    const keys = Object.keys(entry.after ?? entry.before ?? {});
    return keys.some((k) => k.startsWith("challenge.")) ? "la configuración de los desafíos" : "la economía";
  }
  return target.name ?? target.id.slice(0, 8);
}

// Los valores de la economía ("xp.star_completed") y los campos de un ítem de la tienda ("price")
const isSettings = (v: Values) => !!v && Object.keys(v).length > 0 && Object.keys(v).every((k) => k in SETTING_NAMES);
const isItemFields = (v: Values) =>
  !!v && Object.keys(v).length > 0 && Object.keys(v).every((k) => k in ITEM_FIELD_NAMES || k === "kind");

// La frase, con el nombre del elemento como botón (lo arma la pantalla, que sabe filtrar)
export function sentence(entry: AuditEntry, target: ReactNode): ReactNode {
  switch (entry.action) {
    case "auth.login":
      return "inició sesión";
    case "user.role_update":
      return <>le cambió el rol a {target}</>;
    case "role.update":
      return <>cambió los permisos del rol {target}</>;
    case "user.delete":
      return <>dio de baja a {target}</>;
    case "user.restore":
      return <>restauró a {target}</>;
    case "user.email_update":
      return <>le corrigió el email a {target}</>;
    case "economy.update":
      return "cambió la economía";
    case "shop.update":
      return <>cambió {target} en la tienda</>;
    case "shop.create":
      return <>agregó {target} a la tienda</>;
    case "content.approve":
      return <>publicó la v{String(entry.after?.version)} de {target}</>;
    case "content.reject":
      return <>rechazó la v{String(entry.after?.version)} de {target}</>;
    case "content.unpublish":
      return <>despublicó {target}</>;
    case "content.republish":
      return <>volvió a publicar {target}</>;
    case "teacher.courses_update":
      return <>cambió los cursos que da {target}</>;
    case "challenge.update":
      return "cambió el horario o la receta de los desafíos";
    case "coupon.issue":
      return (
        <>
          le dio el cupón {target} ({String(entry.after?.percent)} %) a {String(entry.after?.user ?? "un alumno")}
        </>
      );
    case "coupon.void":
      return <>anuló el cupón {target}</>;
    case "certificate.issue":
      return <>le dio un certificado a {target}</>;
    case "certificate.update":
      return <>corrigió el certificado de {target}</>;
    case "certificate.revoke":
      return <>revocó el certificado de {target}</>;
    case "certificate.restore":
      return <>reactivó el certificado de {target}</>;
    case "ranking.glints_award":
      return <>le regaló {String(entry.after?.glints)} destellos del ranking a {target}</>;
    case "ranking.season_close":
      return <>cerró la {String(entry.after?.closed)} y abrió la {String(entry.after?.next)}</>;
    case "user.create":
      return <>dio de alta a {target}</>;
    case "enrollment.grant":
      return <>le dio cursos a {target}</>;
    case "enrollment.revoke":
      return <>le sacó un curso a {target}</>;
    case "user.link_resent":
      return entry.after?.link === "reset_password" ? (
        <>le mandó a {target} un link para cambiar la contraseña</>
      ) : (
        <>le reenvió a {target} el link para crear la contraseña</>
      );
    case "user.password_set":
      return <>le cambió la contraseña a {target}</>;
    case "audit.revert":
      return (
        <>
          revirtió el registro <b>#{entry.revertsId}</b>: {target} {revertResult(entry)}
        </>
      );
    case "integrity.fail": {
      const count = Number(entry.after?.problemCount ?? 0);
      return `encontró ${count} ${count === 1 ? "problema" : "problemas"} de integridad`;
    }
    default:
      return entry.action;
  }
}

// El email de una cuenta (registros de un usuario con { email }). Va antes que los campos del certificado,
// que también tienen email
function userEmailOf(entry: AuditEntry, value: Values): string | null {
  return entry.target?.type === "user" && typeof value?.email === "string" ? value.email : null;
}

// Cómo quedó lo revertido: la reversión guarda en "after" el valor al que volvió
function revertResult(entry: AuditEntry) {
  const email = userEmailOf(entry, entry.after);
  if (email) return `vuelve a entrar con ${email}`;
  if (entry.after && typeof entry.after.voided === "boolean") return entry.after.voided ? "queda anulado" : "vuelve a servir";
  if (isRevoked(entry.after)) return entry.after!.revoked ? "queda revocado" : "vuelve a valer";
  if (isCertificateFields(entry.after)) return "vuelve a como estaba";
  if (coursesOf(entry.after)) return "vuelve a sus cursos anteriores";
  if (isQuestionState(entry.after)) {
    const after = entry.after!;
    if (after.status === "in_review") return "vuelve a revisión";
    // Revertir una aprobación guarda cómo quedó la pregunta (con su versión, que puede ser ninguna)
    if ("version" in after) {
      return typeof after.version === "number"
        ? `vuelve a revisión, y los alumnos ven la v${after.version}`
        : "vuelve a revisión, y los alumnos dejan de verla";
    }
    return after.status === "published" ? "se ve de nuevo" : "deja de verse";
  }
  if (isSettings(entry.after)) return "vuelve a como estaba";
  if (isItemFields(entry.after)) {
    const keys = Object.keys(entry.after!);
    return keys.length === 1 && entry.after!.active === false ? "se retira de la tienda" : "vuelve a como estaba";
  }
  const role = roleOf(entry.after);
  if (role) return `vuelve a ser ${ROLE_NAMES[role]}`;
  if (permissionsOf(entry.after)) return "vuelve a sus permisos anteriores";
  return entry.after?.deletedAt === null ? "vuelve a estar activo" : "vuelve a quedar dado de baja";
}

// El cambio: de rol (antes -> ahora) o de permisos (+ agregados, − sacados)
export type Change =
  | { kind: "role"; was: string; now: string }
  | { kind: "permissions"; added: string[]; removed: string[] }
  | { kind: "values"; rows: { label: string; was: string | null; now: string }[] } // economía y tienda
  | null;

export function changeOf(entry: AuditEntry): Change {
  // El email de una cuenta: el de antes y el de ahora
  const emailWas = userEmailOf(entry, entry.before);
  const emailNow = userEmailOf(entry, entry.after);
  if (emailWas && emailNow) return { kind: "values", rows: [{ label: "Email", was: emailWas, now: emailNow }] };
  // Un cupón: lo emitido (descuento, vencimiento, motivo) o el motivo de la anulación
  if (entry.action === "coupon.issue" && entry.after) {
    return {
      kind: "values",
      rows: [
        { label: "Descuento", was: null, now: `${String(entry.after.percent)} %` },
        { label: "Vence", was: null, now: new Date(String(entry.after.expiresAt)).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" }) },
        { label: "Motivo", was: null, now: String(entry.after.reason ?? "") },
      ],
    };
  }
  if (entry.action === "ranking.glints_award" && entry.after) {
    return {
      kind: "values",
      rows: [
        { label: "Destellos", was: null, now: String(entry.after.glints) },
        { label: "Motivo", was: null, now: String(entry.after.reason ?? "") },
      ],
    };
  }
  if (entry.action === "coupon.void" && entry.after) {
    return { kind: "values", rows: [{ label: "Motivo", was: null, now: String(entry.after.reason ?? "") }] };
  }
  // Un certificado: lo que se dio, lo corregido (el DNI sin el número) o el motivo de la baja
  if (entry.action === "certificate.issue" && entry.after) {
    const after = entry.after;
    const rows = ["courseName", "hours", "issuedOn", "email"].map((f) => ({
      label: CERTIFICATE_FIELD_NAMES[f],
      was: null,
      now: formatCertificateField(f, after[f]),
    }));
    rows.push({ label: "DNI", was: null, now: after.hasDni ? "Cargado" : "Sin DNI" });
    return { kind: "values", rows };
  }
  if (entry.action === "certificate.revoke" && entry.after) {
    return { kind: "values", rows: [{ label: "Motivo", was: null, now: String(entry.after.reason ?? "") }] };
  }
  if (isCertificateFields(entry.after)) {
    const rows = Object.keys(entry.after!)
      .filter((f) => f !== "dniChanged")
      .map((f) => ({
        label: CERTIFICATE_FIELD_NAMES[f],
        was: entry.before?.[f] === undefined ? null : formatCertificateField(f, entry.before[f]),
        now: formatCertificateField(f, entry.after![f]),
      }));
    if (entry.after!.dniChanged) rows.push({ label: "DNI", was: null, now: "Cambió" });
    return { kind: "values", rows };
  }
  // Los cursos de un docente: + sumados, − sacados
  const coursesWas = coursesOf(entry.before);
  const coursesNow = coursesOf(entry.after);
  if (coursesWas && coursesNow) {
    return {
      kind: "permissions",
      added: coursesNow.filter((c) => !coursesWas.includes(c)),
      removed: coursesWas.filter((c) => !coursesNow.includes(c)),
    };
  }
  // Una pregunta: el estado (y la versión) de antes y de ahora; el rechazo, con su comentario
  if (isQuestionState(entry.after) && isQuestionState(entry.before)) {
    const rows: { label: string; was: string | null; now: string }[] = [
      { label: "Estado", was: questionState(entry.before), now: questionState(entry.after) },
    ];
    if (typeof entry.after!.comment === "string") rows.push({ label: "Comentario", was: null, now: entry.after!.comment });
    return { kind: "values", rows };
  }
  // Lo nuevo en la tienda: su precio (y el porcentaje o el color)
  if (entry.action === "shop.create" && entry.after) {
    const shown = ["price", "percent", "hex"].filter((f) => entry.after![f] !== null && entry.after![f] !== undefined);
    return {
      kind: "values",
      rows: shown.map((f) => ({ label: ITEM_FIELD_NAMES[f], was: null, now: formatItemField(f, entry.after![f]) })),
    };
  }
  if (isSettings(entry.after)) {
    return {
      kind: "values",
      rows: Object.keys(entry.after!).map((key) => ({
        label: SETTING_NAMES[key].name,
        was: entry.before?.[key] === undefined ? null : formatSetting(key, entry.before[key]),
        now: formatSetting(key, entry.after![key]),
      })),
    };
  }
  if (isItemFields(entry.after)) {
    return {
      kind: "values",
      rows: Object.keys(entry.after!).map((field) => ({
        label: ITEM_FIELD_NAMES[field],
        was: entry.before?.[field] === undefined ? null : formatItemField(field, entry.before[field]),
        now: formatItemField(field, entry.after![field]),
      })),
    };
  }

  const before = roleOf(entry.before);
  const after = roleOf(entry.after);
  if (before && after) return { kind: "role", was: ROLE_NAMES[before], now: ROLE_NAMES[after] };

  const was = permissionsOf(entry.before);
  const now = permissionsOf(entry.after);
  if (was && now) {
    return {
      kind: "permissions",
      added: now.filter((p) => !was.includes(p)).map((p) => PERMISSION_NAMES[p] ?? p),
      removed: was.filter((p) => !now.includes(p)).map((p) => PERMISSION_NAMES[p] ?? p),
    };
  }
  return null;
}

// Cada valor de un registro en palabras, para el diálogo de revertir: "Admin", "3 permisos", "Activo"
export function describeValue(value: Values): string {
  const courses = coursesOf(value);
  if (courses) return courses.length ? courses.join(", ") : "Ningún curso";
  if (isQuestionState(value)) return questionState(value);
  if (value && typeof value.voided === "boolean") return value.voided ? "Anulado" : "Vigente";
  if (isRevoked(value)) return value!.revoked ? "Revocado" : "Vigente";
  if (isCertificateFields(value)) {
    return Object.entries(value!)
      .filter(([field]) => field !== "dniChanged")
      .map(([field, v]) => `${CERTIFICATE_FIELD_NAMES[field]}: ${formatCertificateField(field, v)}`)
      .join(" · ");
  }
  if (isSettings(value)) {
    return Object.entries(value!)
      .map(([key, v]) => `${SETTING_NAMES[key].name}: ${formatSetting(key, v)}`)
      .join(" · ");
  }
  if (isItemFields(value)) {
    return Object.entries(value!)
      .filter(([field]) => field !== "kind")
      .map(([field, v]) => `${ITEM_FIELD_NAMES[field]}: ${formatItemField(field, v)}`)
      .join(" · ");
  }
  const role = roleOf(value);
  if (role) return ROLE_NAMES[role];
  const permissions = permissionsOf(value);
  if (permissions) return `${permissions.length} ${permissions.length === 1 ? "permiso" : "permisos"}`;
  if (value && "deletedAt" in value) return value.deletedAt ? "Dado de baja" : "Activo";
  return "—";
}

// Qué pasa si se revierte, en una frase: el elemento vuelve a su "antes"
export function revertOutcome(entry: AuditEntry): string {
  const name = targetName(entry);
  if (entry.action === "economy.update" || entry.action === "challenge.update") {
    return `Los valores vuelven a como estaban: ${describeValue(entry.before)}.`;
  }
  if (entry.action === "coupon.issue") return `El cupón ${name} se anula. No se puede si ya se usó.`;
  if (entry.action === "coupon.void") return `El cupón ${name} vuelve a servir.`;
  if (entry.action === "certificate.update") {
    return `El certificado vuelve a: ${describeValue(entry.before)}. El DNI no se toca. No se puede si está revocado.`;
  }
  if (entry.action === "certificate.revoke") return `El certificado de ${name} vuelve a valer.`;
  if (entry.action === "certificate.restore") return `El certificado de ${name} se vuelve a revocar, con el motivo de antes.`;
  if (entry.action === "ranking.glints_award") {
    return `A ${name} se le sacan los ${String(entry.after?.glints)} destellos. No se puede si ya gastó parte.`;
  }
  if (entry.action === "shop.create") return `${name} se retira de la tienda (quien lo compró lo sigue teniendo).`;
  if (entry.action === "shop.update") return `${name} vuelve a como estaba: ${describeValue(entry.before)}.`;
  if (entry.action === "teacher.courses_update") return `${name} vuelve a dar: ${describeValue(entry.before)}.`;
  if (entry.action === "enrollment.grant" || entry.action === "enrollment.revoke") {
    return `${name} vuelve a tener: ${describeValue(entry.before)}. Su avance no se borra, y no le mandamos ningún mail.`;
  }
  if (entry.action === "content.approve") {
    const back = typeof entry.before?.version === "number" ? `los alumnos vuelven a ver la v${entry.before.version}` : "los alumnos dejan de verla";
    return `La v${String(entry.after?.version)} vuelve a revisión y ${back}. No se puede si alguien ya la jugó.`;
  }
  if (entry.action === "content.reject") return `La v${String(entry.after?.version)} vuelve a esperar revisión.`;
  if (entry.action === "user.email_update") {
    return `${name} vuelve a entrar con ${String(entry.before?.email)}. No se puede si ese email ya es de otra cuenta.`;
  }
  if (entry.action === "content.unpublish") return "La pregunta se vuelve a ver.";
  if (entry.action === "content.republish") return "La pregunta deja de verse.";
  const role = roleOf(entry.before);
  if (role) return `${name} vuelve a ser ${ROLE_NAMES[role]}.`;
  if (permissionsOf(entry.before)) return `El rol ${name} vuelve a los permisos que tenía.`;
  return entry.action === "user.delete" ? `${name} vuelve a estar activo.` : `${name} vuelve a quedar dado de baja.`;
}
