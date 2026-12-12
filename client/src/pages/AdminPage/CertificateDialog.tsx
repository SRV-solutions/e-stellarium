import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../../lib/api";
import {
  certificateUrl,
  dniProblem,
  emailProblem,
  formatDni,
  hoursProblem,
  type AdminCertificate,
  type CertificateDraft,
} from "../../lib/certificates";
import { Certificate } from "../../components/Certificate/Certificate";
import { firstName } from "./people";
import person from "./PersonCard.module.css";
import coupons from "./CouponsPage.module.css";
import styles from "./CertificatesPage.module.css";

// Hoy en Argentina, AAAA-MM-DD (el máximo de la fecha del examen)
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

function draftOf(c: AdminCertificate | null): CertificateDraft {
  if (!c) return { studentName: "", courseName: "", hours: "", issuedOn: today(), dni: "", email: "" };
  return {
    studentName: c.studentName,
    courseName: c.courseName,
    hours: String(c.hours),
    issuedOn: c.issuedOn,
    dni: c.dni ? formatDni(c.dni) : "",
    email: c.email ?? "",
  };
}

type Done = { code: string; name: string; email: string | null; emailSent: boolean | null };

// Dar un certificado o corregirlo: el formulario y, al lado, cómo queda mientras se escribe.
// Al dar uno muestra el link listo para copiar; al corregir cierra con un aviso.
// onSaved(null) = recargar la lista sin cerrar; onSaved(mensaje) = cerrar con ese aviso
export function CertificateDialog({
  certificate,
  courseOptions,
  onClose,
  onSaved,
}: {
  certificate: AdminCertificate | null;
  courseOptions: string[];
  onClose: () => void;
  onSaved: (message: string | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<CertificateDraft>(() => draftOf(certificate));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [copied, setCopied] = useState(false);
  const editing = certificate !== null;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const set = (field: keyof CertificateDraft) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => ({ ...d, [field]: e.target.value }));

  const problems = { hours: hoursProblem(draft.hours), dni: dniProblem(draft.dni), email: emailProblem(draft.email) };
  const ready =
    draft.studentName.trim().length >= 2 &&
    draft.courseName.trim().length >= 2 &&
    draft.hours.trim() !== "" &&
    !problems.hours &&
    !problems.dni &&
    !problems.email &&
    draft.issuedOn !== "";

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const body = JSON.stringify({
      studentName: draft.studentName,
      courseName: draft.courseName,
      hours: Number(draft.hours),
      issuedOn: draft.issuedOn,
      dni: draft.dni.trim() || null,
      email: draft.email.trim() || null,
    });
    try {
      if (editing) {
        await api(`/admin/certificates/${certificate.id}`, { method: "PATCH", body });
        onSaved(`Listo: el certificado de ${firstName(draft.studentName)} quedó corregido.`);
      } else {
        const res = await api<{ certificate: AdminCertificate; emailSent: boolean | null }>("/admin/certificates", {
          method: "POST",
          body,
        });
        setDone({ code: res.certificate.code, name: res.certificate.studentName, email: res.certificate.email, emailSent: res.emailSent });
        onSaved(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Sin permiso para el portapapeles: el link se ve entero para copiarlo a mano
    }
  }

  // Lo que le llega al alumno, en una línea
  const what = editing
    ? "Queda en la bitácora qué cambió. No se manda un mail nuevo."
    : draft.email.trim() && !problems.email
      ? `Le llega un mail a ${draft.email.trim()} con el link y el botón para agregarlo a LinkedIn.`
      : "Sin email no se manda nada: le pasás el link vos (por Discord, por ejemplo).";

  return (
    <dialog
      ref={dialog}
      className={`${coupons.dialog} ${done ? "" : styles.wide}`}
      aria-labelledby="certificate-title"
      onCancel={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      {done ? (
        <>
          <h2 id="certificate-title">Listo</h2>
          <p className={coupons.note}>El certificado de {done.name} ya está publicado.</p>
          <div className={styles.link}>
            <code>{certificateUrl(done.code)}</code>
            <button type="button" className={`${person.button} ${styles.sm}`} onClick={() => copy(certificateUrl(done.code))}>
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
          <p className={coupons.what}>
            {done.emailSent === true && `Le mandamos el link a ${done.email}.`}
            {done.emailSent === false && `No pudimos mandar el mail a ${done.email}: pasale el link vos.`}
            {done.emailSent === null && "No tiene email: pasale el link vos."}
          </p>
          <div className={coupons.actions}>
            <button type="button" className={coupons.primary} onClick={onClose}>
              Cerrar
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 id="certificate-title">{editing ? "Corregir certificado" : "Emitir certificado"}</h2>
          <p className={coupons.note}>
            {editing ? (
              <>
                El código <b className={coupons.mono}>{certificate.code}</b> y el link no cambian: lo que ya está en LinkedIn
                sigue andando.
              </>
            ) : (
              "Después de aprobar el examen. Lo que escribas acá es lo que sale en el certificado."
            )}
          </p>
          <div className={styles.issue}>
            <div>
              <label className={coupons.field}>
                <span>Nombre y apellido</span>
                <input value={draft.studentName} onChange={set("studentName")} maxLength={120} placeholder="Como tiene que salir en el certificado" autoFocus />
              </label>
              <label className={coupons.field}>
                <span>Curso</span>
                <input
                  value={draft.courseName}
                  onChange={set("courseName")}
                  maxLength={120}
                  list="certificate-courses"
                  placeholder="Elegí uno o escribí el de un curso en vivo"
                />
                <datalist id="certificate-courses">
                  {courseOptions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <div className={coupons.pair}>
                <label className={coupons.field}>
                  <span>Carga horaria</span>
                  <span className={`${coupons.num} ${problems.hours ? coupons.bad : ""}`}>
                    <input value={draft.hours} onChange={set("hours")} inputMode="numeric" placeholder="48" aria-label="Carga horaria" />
                    horas
                  </span>
                  {problems.hours && <small className={styles.problem}>{problems.hours}</small>}
                </label>
                <label className={coupons.field}>
                  <span>Fecha del examen</span>
                  <input type="date" value={draft.issuedOn} onChange={set("issuedOn")} max={today()} />
                </label>
              </div>
              <label className={coupons.field}>
                <span>
                  DNI <i className={styles.optional}>(opcional)</i>
                </span>
                <input
                  value={draft.dni}
                  onChange={set("dni")}
                  inputMode="numeric"
                  placeholder="Para distinguir a dos con el mismo nombre"
                  className={problems.dni ? coupons.bad : ""}
                />
                <small className={problems.dni ? styles.problem : ""}>
                  {problems.dni ?? "Solo lo ve el staff. No sale en el certificado."}
                </small>
              </label>
              <label className={coupons.field}>
                <span>
                  Email <i className={styles.optional}>(opcional)</i>
                </span>
                <input
                  type="email"
                  value={draft.email}
                  onChange={set("email")}
                  placeholder="Para mandarle el link"
                  className={problems.email ? coupons.bad : ""}
                />
                {problems.email && <small className={styles.problem}>{problems.email}</small>}
              </label>
              <p className={coupons.what}>{what}</p>
            </div>
            <div className={styles.side}>
              <span>Así queda</span>
              <Certificate
                code={certificate?.code ?? "WS-XXXX-XXXX"}
                studentName={draft.studentName.trim()}
                courseName={draft.courseName.trim()}
                hours={hoursProblem(draft.hours) || !draft.hours.trim() ? 0 : Number(draft.hours)}
                issuedOn={draft.issuedOn || today()}
              />
            </div>
          </div>
          {error && (
            <p className={person.error} role="alert">
              {error}
            </p>
          )}
          <div className={coupons.actions}>
            <button type="button" className={person.button} onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className={coupons.primary} disabled={!ready || busy} onClick={submit}>
              {busy ? "Guardando…" : editing ? "Guardar cambios" : "Emitir"}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
