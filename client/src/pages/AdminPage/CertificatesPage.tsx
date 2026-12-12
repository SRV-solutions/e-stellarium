import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { can } from "../../lib/permissions";
import { useAuth } from "../../auth/useAuth";
import {
  formatDni,
  shortDate,
  type AdminCertificate,
  type AdminCertificatesPage,
  type CertificateStatus,
} from "../../lib/certificates";
import { firstName } from "./people";
import { CertificateDialog } from "./CertificateDialog";
import { Toast } from "./Toast";
import common from "./PeoplePage.module.css";
import person from "./PersonCard.module.css";
import coupons from "./CouponsPage.module.css";
import styles from "./CertificatesPage.module.css";

const STATUSES: { key: CertificateStatus; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "live", label: "Vigentes" },
  { key: "revoked", label: "Revocados" },
];

// "WS-7KQ4-M9PX · 4 dic · Marcos": el código con cuándo y quién
function issued(c: AdminCertificate) {
  const who = c.issuedBy?.name ? ` · ${firstName(c.issuedBy.name)}` : "";
  return `${shortDate(c.issuedOn)}${who}`;
}

// Certificados: los que se dieron después de un examen por Discord o Meet, de cualquier curso.
// El docente (certificates:issue) ve los suyos; con certificates:manage, todos, y puede reactivar
export function CertificatesPage() {
  const { user } = useAuth();
  const manage = can(user, "certificates:manage");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<CertificateStatus>("all");
  const [page, setPage] = useState<AdminCertificatesPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  // null: cerrado; "new": dar uno; un certificado: corregirlo
  const [editing, setEditing] = useState<AdminCertificate | "new" | null>(null);
  const [revoking, setRevoking] = useState<AdminCertificate | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(q.trim()), 250);
    return () => clearTimeout(timer);
  }, [q]);

  const queryFor = useCallback(
    (offset = 0) => {
      const query = new URLSearchParams({ status });
      if (search) query.set("q", search);
      if (offset) query.set("offset", String(offset));
      return `/admin/certificates?${query}`;
    },
    [status, search]
  );

  useEffect(() => {
    let current = true;
    api<AdminCertificatesPage>(queryFor()).then(
      (data) => {
        if (!current) return;
        setError(null);
        setPage(data);
      },
      (err) => current && setError(err instanceof ApiError ? err.message : "No pudimos cargar los certificados.")
    );
    return () => {
      current = false;
    };
  }, [queryFor, reloads]);

  async function loadMore() {
    if (!page?.nextOffset || loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await api<AdminCertificatesPage>(queryFor(page.nextOffset));
      setPage({ ...more, certificates: [...page.certificates, ...more.certificates] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No pudimos cargar más.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function restore(c: AdminCertificate) {
    try {
      await api(`/admin/certificates/${c.id}/restore`, { method: "POST" });
      changed(`El certificado de ${firstName(c.studentName)} vuelve a valer.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo reactivar.");
    }
  }

  const changed = (message: string) => {
    setToast(message);
    setReloads((n) => n + 1);
  };

  return (
    <div className={common.page}>
      <div className={coupons.head}>
        <div className={common.head}>
          <h1>Certificados</h1>
          <p>
            {manage
              ? "Los que se dieron después de un examen por Discord o Meet, de cualquier curso: los de E-Stellarium y los sincrónicos."
              : "Los que diste vos. Los podés corregir o revocar; para reactivar uno, pedíselo a un admin."}
          </p>
        </div>
        <button type="button" className={coupons.primary} onClick={() => setEditing("new")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Emitir certificado
        </button>
      </div>

      <div className={common.tools}>
        <label className={common.search}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </svg>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por código, nombre, curso, email o DNI"
            aria-label="Buscar por código, nombre, curso, email o DNI"
          />
        </label>
        <div className={common.kinds} role="group" aria-label="Estado">
          {STATUSES.map((s) => (
            <button key={s.key} type="button" aria-pressed={status === s.key} onClick={() => setStatus(s.key)}>
              {s.label}
              {page && <b>{page.counts[s.key]}</b>}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className={common.error} role="alert">
          {error}
        </p>
      )}
      {page && (
        <>
          <div className={`${styles.row} ${styles.colhead}`} aria-hidden="true">
            <span>Código</span>
            <span>Estudiante</span>
            <span>Curso</span>
            <span>Horas</span>
            <span>Estado</span>
            <span />
          </div>
          <ul className={common.list}>
            {page.certificates.length === 0 && (
              <li className={common.none}>{search ? "No hay certificados con esa búsqueda." : "Todavía no hay certificados."}</li>
            )}
            {page.certificates.map((c) => {
              const revoked = c.revokedAt !== null;
              return (
                <li key={c.id} className={`${styles.row} ${revoked ? styles.off : ""}`}>
                  <span className={styles.code}>
                    {c.code}
                    <small>{issued(c)}</small>
                  </span>
                  <span className={styles.who}>
                    {c.studentName}
                    <small>{[c.dni && `DNI ${formatDni(c.dni)}`, c.email].filter(Boolean).join(" · ") || "Sin DNI ni email"}</small>
                  </span>
                  <span className={styles.course}>{c.courseName}</span>
                  <span className={styles.hours}>{c.hours} h</span>
                  <span className={`${styles.status} ${revoked ? styles.revoked : ""}`} title={c.revokeReason ?? undefined}>
                    <span className={styles.dot} aria-hidden="true" />
                    {revoked ? "Revocado" : "Vigente"}
                  </span>
                  <span className={styles.act}>
                    <a
                      className={`${person.button} ${styles.sm}`}
                      href={`/certificado/${c.code}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ver
                    </a>
                    {!revoked && (
                      <>
                        <button type="button" className={`${person.button} ${styles.sm}`} onClick={() => setEditing(c)}>
                          Corregir
                        </button>
                        <button type="button" className={`${person.button} ${person.danger} ${styles.sm}`} onClick={() => setRevoking(c)}>
                          Revocar
                        </button>
                      </>
                    )}
                    {revoked && manage && (
                      <button type="button" className={`${person.button} ${styles.sm}`} onClick={() => restore(c)}>
                        Reactivar
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {page.nextOffset && (
            <div className={common.more}>
              <button type="button" className={common.moreButton} onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? "Cargando…" : "Ver más"}
              </button>
            </div>
          )}
        </>
      )}

      {editing && (
        <CertificateDialog
          certificate={editing === "new" ? null : editing}
          courseOptions={page?.courseOptions ?? []}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setReloads((n) => n + 1);
            if (message) {
              setEditing(null);
              setToast(message);
            }
          }}
        />
      )}
      {revoking && (
        <RevokeDialog
          certificate={revoking}
          onClose={() => setRevoking(null)}
          onDone={(message) => {
            setRevoking(null);
            changed(message);
          }}
        />
      )}
      <Toast message={toast} onDone={clearToast} />
    </div>
  );
}

// Revocar: pide el motivo (lo ven el staff y la bitácora, no el público)
function RevokeDialog({
  certificate,
  onClose,
  onDone,
}: {
  certificate: AdminCertificate;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit() {
    if (!reason.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/certificates/${certificate.id}/revoke`, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) });
      onDone(`El certificado de ${firstName(certificate.studentName)} quedó revocado.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo. Probá de nuevo.");
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={coupons.dialog}
      aria-labelledby="revoke-title"
      onCancel={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <h2 id="revoke-title">¿Revocar el certificado de {firstName(certificate.studentName)}?</h2>
      <p className={coupons.note}>
        <b className={coupons.mono}>{certificate.code}</b> · {certificate.courseName}
      </p>
      <ul className={coupons.say}>
        <li>El link sigue andando, pero dice que está revocado.</li>
        <li>No se borra: se puede reactivar desde acá (un admin) o desde la bitácora.</li>
      </ul>
      <label className={coupons.field}>
        <span>Motivo</span>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Por qué se revoca" maxLength={300} autoFocus />
        <small>Lo ven el staff y la bitácora, no el público.</small>
      </label>
      {error && (
        <p className={person.error} role="alert">
          {error}
        </p>
      )}
      <div className={coupons.actions}>
        <button type="button" className={person.button} onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className={`${person.button} ${person.danger}`} disabled={!reason.trim() || busy} onClick={submit}>
          {busy ? "Revocando…" : "Revocar"}
        </button>
      </div>
    </dialog>
  );
}
