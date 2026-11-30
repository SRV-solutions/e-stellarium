import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { parseRoster } from "./roster";
import person from "./PersonCard.module.css";
import enroll from "./EnrollDialog.module.css";
import styles from "./BulkEnrollDialog.module.css";

type Status = "created" | "added" | "already" | "error";
type Row = { email: string; name: string | null; status: Status; added?: string[]; message?: string };
type Result = { rows: Row[]; emailsQueued: number };
type Option = { key: string; name: string };

type Props = {
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
};

// Cómo se lee cada estado antes de cargar (la vista previa) y después
const LABELS: Record<Status, [string, string]> = {
  created: ["Cuenta nueva", "Creada"],
  added: ["Le sumamos", "Sumado"],
  already: ["Ya lo tiene", "Ya lo tenía"],
  error: ["No se carga", "No se cargó"],
};

// El resumen de arriba: [una, varias], antes de cargar y después
const TOTALS: Record<Status, [[string, string], [string, string]]> = {
  created: [["cuenta nueva", "cuentas nuevas"], ["cuenta creada", "cuentas creadas"]],
  added: [["ya tiene cuenta", "ya tienen cuenta"], ["con cursos sumados", "con cursos sumados"]],
  already: [["ya lo tiene todo", "ya lo tienen todo"], ["ya lo tenía", "ya lo tenían"]],
  error: [["no se carga", "no se cargan"], ["no se cargó", "no se cargaron"]],
};

// "Alta masiva": se pega la lista de una planilla, se eligen los cursos y la API dice qué va a pasar con
// cada fila (vista previa, sin escribir nada). Recién al confirmar se cargan, y queda el resumen por fila
export function BulkEnrollDialog({ open, onClose, onDone }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [options, setOptions] = useState<Option[]>([]);
  const [preview, setPreview] = useState<Result | null>(null);
  const [done, setDone] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setText("");
      setPicked([]);
      setPreview(null);
      setDone(null);
      setError(null);
      el.showModal();
      api<{ courseOptions: Option[] }>("/admin/enrollments/lookup?email=").then(
        (r) => setOptions(r.courseOptions),
        () => {}
      );
    }
    if (!open && el.open) el.close();
  }, [open]);

  const rows = useMemo(() => parseRoster(text), [text]);
  const shown = done ?? preview;
  const toLoad = preview ? preview.rows.filter((r) => r.status === "created" || r.status === "added").length : 0;
  const nameOf = (key: string) => options.find((o) => o.key === key)?.name ?? key;

  async function send(dryRun: boolean) {
    setBusy(true);
    setError(null);
    try {
      const result = await api<Result>("/admin/enrollments/bulk", {
        method: "POST",
        body: JSON.stringify({ rows, courses: picked, dryRun }),
      });
      if (dryRun) setPreview(result);
      else setDone(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  function finish() {
    if (done) {
      const loaded = done.rows.filter((r) => r.status === "created" || r.status === "added").length;
      onDone(`Listo: ${loaded} ${loaded === 1 ? "alumno cargado" : "alumnos cargados"}.`);
    } else onClose();
  }

  const count = (status: Status) => shown?.rows.filter((r) => r.status === status).length ?? 0;

  return (
    <dialog
      ref={dialog}
      className={`${enroll.dialog} ${styles.wide}`}
      aria-labelledby="bulk-title"
      onCancel={(e) => {
        e.preventDefault();
        finish();
      }}
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (done) finish();
          else send(!preview);
        }}
      >
        <h2 id="bulk-title">Alta masiva</h2>
        <p className={enroll.note}>
          Para una lista entera, como las inscripciones de una cursada. A cada uno le llega el mismo mail que en el alta de a
          uno.
        </p>

        {!shown ? (
          <>
            <label className={enroll.field}>
              <span>La lista</span>
              <textarea
                className={styles.paste}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={"Copiá las columnas de la planilla y pegalas acá.\nsofia@gmail.com\tSofía Pérez\ntomas@gmail.com\tTomás Gómez"}
                spellCheck={false}
                autoFocus
              />
              <small>
                {rows.length
                  ? `${rows.length} ${rows.length === 1 ? "fila" : "filas"}. La celda con @ es el email; el resto, el nombre.`
                  : "Sirve copiar de Excel o Google Sheets, o un CSV. Si la primera fila es el encabezado, se saltea."}
              </small>
            </label>

            <div className={enroll.field}>
              <span>Cursos</span>
              <div className={enroll.checks}>
                {options.map((option) => (
                  <label key={option.key}>
                    <input
                      type="checkbox"
                      checked={picked.includes(option.key)}
                      onChange={(e) =>
                        setPicked(e.target.checked ? [...picked, option.key] : picked.filter((k) => k !== option.key))
                      }
                    />
                    {option.name}
                  </label>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            <p className={styles.summary} aria-live="polite">
              {(["created", "added", "already", "error"] as Status[])
                .filter((s) => count(s))
                .map((s) => (
                  <span key={s} className={styles[s]}>
                    <b>{count(s)}</b> {TOTALS[s][done ? 1 : 0][count(s) === 1 ? 0 : 1]}
                  </span>
                ))}
            </p>
            <ol className={styles.rows}>
              {shown.rows.map((row, i) => (
                <li key={i} className={styles[row.status]}>
                  <span className={styles.line}>{i + 1}</span>
                  <span className={styles.who}>
                    <b>{row.email || "(vacía)"}</b>
                    {row.name && <small>{row.name}</small>}
                  </span>
                  <span className={styles.what}>
                    <i>{LABELS[row.status][done ? 1 : 0]}</i>
                    {row.status === "error" ? (
                      <small>{row.message}</small>
                    ) : (
                      row.added?.length ? <small>{row.added.map(nameOf).join(", ")}</small> : null
                    )}
                  </span>
                </li>
              ))}
            </ol>
            <div className={enroll.what}>
              {done ? (
                done.emailsQueued > 0 ? (
                  <>
                    Los <b>{done.emailsQueued} mails</b> salen de a uno en el próximo minuto. A las cuentas nuevas les llega la
                    bienvenida con el link para crear la contraseña.
                  </>
                ) : (
                  "No hacía falta mandar ningún mail."
                )
              ) : toLoad > 0 ? (
                <>
                  Todavía no se cargó nada. Al confirmar, se cargan <b>{toLoad}</b> y a cada uno le llega su mail; las filas
                  que no se cargan quedan afuera.
                </>
              ) : (
                "No hay nada para cargar: revisá la lista o los cursos."
              )}
            </div>
          </>
        )}

        {error && (
          <p className={person.error} role="alert">
            {error}
          </p>
        )}

        <div className={enroll.actions}>
          {done ? (
            <button type="submit" className={`${person.button} ${person.primary}`}>
              Listo
            </button>
          ) : (
            <>
              <button type="button" className={person.button} onClick={() => (preview ? setPreview(null) : onClose())}>
                {preview ? "Volver a la lista" : "Cancelar"}
              </button>
              <button
                type="submit"
                className={`${person.button} ${person.primary}`}
                disabled={busy || !rows.length || !picked.length || (preview !== null && toLoad === 0)}
              >
                {busy ? "Un momento…" : preview ? `Cargar ${toLoad}` : "Revisar"}
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  );
}
