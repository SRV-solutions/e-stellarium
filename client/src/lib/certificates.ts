// Lo que sale de GET /certificates/:code (sin DNI ni email: la API no los manda)
export type PublicCertificate = {
  code: string;
  studentName: string;
  courseName: string;
  hours: number;
  issuedOn: string; // AAAA-MM-DD
  revokedAt: string | null;
};

// Lo que ve el staff (GET /admin/certificates): lo público más el DNI, el email y quién lo dio
export type AdminCertificate = PublicCertificate & {
  id: string;
  dni: string | null; // solo números
  email: string | null;
  issuedBy: { id: string; name: string | null } | null;
  revokeReason: string | null;
  createdAt: string;
};

export type CertificateStatus = "all" | "live" | "revoked";

export type AdminCertificatesPage = {
  certificates: AdminCertificate[];
  counts: Record<CertificateStatus, number>;
  courseOptions: string[];
  nextOffset: number | null;
};

// Lo que se manda al dar o corregir uno
export type CertificateDraft = {
  studentName: string;
  courseName: string;
  hours: string; // como se escribe: se valida con hoursProblem
  issuedOn: string;
  dni: string;
  email: string;
};

export const MAX_HOURS = 1000;

// Lo mismo que valida la API, para avisar antes de mandar. Cada uno devuelve el problema o null
export function hoursProblem(value: string) {
  if (!value.trim()) return null;
  const ok = /^\d+$/.test(value.trim()) && Number(value) >= 1 && Number(value) <= MAX_HOURS;
  return ok ? null : `Un número entero de 1 a ${MAX_HOURS}.`;
}

export function dniProblem(value: string) {
  if (!value.trim()) return null;
  return /^\d{7,8}$/.test(value.replace(/[.\s]/g, "")) ? null : "7 u 8 números, con o sin puntos.";
}

export function emailProblem(value: string) {
  if (!value.trim()) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim()) ? null : "Ese email no es válido.";
}

// 38452117 → 38.452.117
export function formatDni(dni: string) {
  return dni.replace(/\D/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

// Los campos de un certificado en la bitácora, con su nombre y cómo se muestran
export const CERTIFICATE_FIELD_NAMES: Record<string, string> = {
  studentName: "Nombre",
  courseName: "Curso",
  hours: "Carga horaria",
  issuedOn: "Fecha del examen",
  email: "Email",
};

export function formatCertificateField(field: string, value: unknown) {
  if (value === null || value === undefined || value === "") return field === "email" ? "Sin email" : "—";
  if (field === "hours") return hoursText(Number(value));
  if (field === "issuedOn") return longDate(String(value));
  return String(value);
}

const MONTHS =["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// "2026-12-04" → "4 de diciembre de 2026". Se arma a mano para que la zona horaria no corra el día.
// Un momento completo (revokedAt) se pasa antes al día de Argentina
export function longDate(value: string) {
  const day =
    value.length > 10 ? new Date(value).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }) : value;
  const [year, month, date] = day.split("-").map(Number);
  return `${date} de ${MONTHS[month - 1]} de ${year}`;
}

// "2026-12-04" → "4 dic 2026", para la lista del panel
export function shortDate(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month - 1].slice(0, 3)} ${year}`;
}

export function hoursText(hours: number) {
  return `${hours} ${hours === 1 ? "hora" : "horas"}`;
}

export function certificateUrl(code: string) {
  return `${window.location.origin}/certificado/${code}`;
}

// El formulario de LinkedIn "Licencias y certificaciones" ya completo: el alumno solo confirma.
// Falta organizationId (el número de la página de WeAreSRV) para que salga el logo
export function linkedinUrl(c: PublicCertificate) {
  const [year, month] = c.issuedOn.split("-");
  const params = new URLSearchParams({
    startTask: "CERTIFICATION_NAME",
    name: c.courseName,
    organizationName: "WeAreSRV",
    issueYear: year,
    issueMonth: String(Number(month)),
    certUrl: certificateUrl(c.code),
    certId: c.code,
  });
  return `https://www.linkedin.com/profile/add?${params}`;
}
