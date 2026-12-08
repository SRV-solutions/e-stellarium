// Lo que sale de GET /certificates/:code (sin DNI ni email: la API no los manda)
export type PublicCertificate = {
  code: string;
  studentName: string;
  courseName: string;
  hours: number;
  issuedOn: string; // AAAA-MM-DD
  revokedAt: string | null;
};

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// "2026-12-04" → "4 de diciembre de 2026". Se arma a mano para que la zona horaria no corra el día.
// Un momento completo (revokedAt) se pasa antes al día de Argentina
export function longDate(value: string) {
  const day =
    value.length > 10 ? new Date(value).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }) : value;
  const [year, month, date] = day.split("-").map(Number);
  return `${date} de ${MONTHS[month - 1]} de ${year}`;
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
