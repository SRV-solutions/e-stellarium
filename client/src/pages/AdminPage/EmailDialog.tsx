import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../../lib/api";
import person from "./PersonCard.module.css";
import styles from "./EnrollDialog.module.css";

type Props = {
  open: boolean;
  userId: string;
  name: string; // el nombre de pila, para los textos
  email: string; // el de ahora
  onClose: () => void;
  onDone: (message: string) => void;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// "Corregir el email" de una cuenta, por ejemplo uno mal escrito en la compra. Las reglas (quién puede
// cambiar el de quién, el email repetido) las pone la API; acá solo se escribe y se explica qué pasa
export function EmailDialog({ open, userId, name, email, onClose, onDone }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setValue(email);
      setError(null);
      el.showModal();
    }
    if (!open && el.open) el.close();
  }, [open, email]);

  const clean = value.trim().toLowerCase();
  const ready = EMAIL_RE.test(clean) && clean !== email && !busy;

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ emailSent: boolean | null }>(`/admin/users/${userId}/email`, {
        method: "PATCH",
        body: JSON.stringify({ email: clean }),
      });
      const mail =
        r.emailSent === true
          ? ` Le mandamos el link para crear su contraseña a ${clean}.`
          : r.emailSent === false
            ? " No pudimos mandarle el link: reenviáselo desde su ficha."
            : "";
      onDone(`Listo: ${name} ahora entra con ${clean}.${mail}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="email-title"
      onCancel={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 id="email-title">Corregir el email</h2>
        <p className={styles.note}>
          Ahora es <b>{email}</b>.
        </p>

        <label className={styles.field}>
          <span>Email nuevo</span>
          <input type="email" value={value} onChange={(e) => setValue(e.target.value)} maxLength={254} autoFocus />
        </label>

        <div className={styles.what}>
          {name} pasa a entrar con el email nuevo, con la misma contraseña. Los links para crear o cambiar la contraseña
          que salieron al email de antes <b>dejan de servir</b>, y si todavía no la creó, le llega uno nuevo. Queda en la
          bitácora y se puede revertir desde ahí.
        </div>

        {error && (
          <p className={person.error} role="alert">
            {error}
          </p>
        )}

        <div className={styles.actions}>
          <button type="button" className={person.button} onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className={`${person.button} ${person.primary}`} disabled={!ready}>
            {busy ? "Guardando…" : "Cambiar el email"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
