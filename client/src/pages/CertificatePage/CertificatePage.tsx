import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { api, ApiError } from "../../lib/api";
import { certificateUrl, linkedinUrl, longDate, type PublicCertificate } from "../../lib/certificates";
import { downloadCertificatePdf } from "../../lib/certificatePdf";
import { Certificate } from "../../components/Certificate/Certificate";
import { Cosmos } from "../../components/Cosmos/Cosmos";
import logo from "../../assets/logo-srv.png";
import styles from "./CertificatePage.module.css";

type State =
  | { kind: "loading" }
  | { kind: "found"; certificate: PublicCertificate }
  | { kind: "missing" }
  | { kind: "error"; message: string };

// Que los buscadores no guarden la página (la API también lo dice con X-Robots-Tag)
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

// /certificado/:code, sin login: cualquiera con el link comprueba que es auténtico
export function CertificatePage() {
  const { code = "" } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const certificateRef = useRef<HTMLDivElement>(null);
  useNoIndex();

  useEffect(() => {
    let cancelled = false;
    api<{ certificate: PublicCertificate }>(`/certificates/${encodeURIComponent(code)}`)
      .then(({ certificate }) => !cancelled && setState({ kind: "found", certificate }))
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setState({ kind: "missing" });
        else setState({ kind: "error", message: err instanceof Error ? err.message : "Algo salió mal." });
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  useEffect(() => {
    if (state.kind !== "found") return;
    const previous = document.title;
    document.title = `Certificado de ${state.certificate.studentName} · E-Stellarium`;
    return () => {
      document.title = previous;
    };
  }, [state]);

  async function copyLink(c: PublicCertificate) {
    try {
      await navigator.clipboard.writeText(certificateUrl(c.code));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Sin permiso para el portapapeles: el link está en la barra del navegador
    }
  }

  async function download(c: PublicCertificate) {
    if (!certificateRef.current || downloading) return;
    setDownloading(true);
    try {
      await document.fonts.ready; // que la foto no salga con la letra de reemplazo
      await downloadCertificatePdf(certificateRef.current, c.code);
    } catch {
      // Si falla (un navegador viejo), queda Imprimir → Guardar como PDF
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.sky}>
        <Cosmos />
      </div>
      <header className={styles.top}>
        <img src={logo} alt="" className={styles.brandLogo} />
        E-Stellarium
      </header>

      <main className={styles.main}>
        {state.kind === "loading" && <p className={styles.loading}>Buscando el certificado…</p>}

        {state.kind === "missing" && (
          <div className={styles.missing}>
            <h1>No encontramos ese certificado</h1>
            <p>
              Revisá el código: tiene la forma <code>WS-XXXX-XXXX</code>. Si te lo pasaron por link, pedile a quien lo
              emitió que te lo mande de nuevo.
            </p>
            <a className={styles.btn} href="https://wearesrv.com">
              Ir a WeAreSRV
            </a>
          </div>
        )}

        {state.kind === "error" && (
          <div className={styles.missing}>
            <h1>No pudimos cargar el certificado</h1>
            <p>{state.message}</p>
          </div>
        )}

        {state.kind === "found" && (
          <>
            {state.certificate.revokedAt ? (
              <div className={`${styles.seal} ${styles.sealRevoked}`}>
                <span className={styles.mark} aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </span>
                <div className={styles.text}>
                  <b>Este certificado fue revocado</b>
                  <span>
                    WeAreSRV lo dio de baja el {longDate(state.certificate.revokedAt)}. Ya no acredita la formación. · ID{" "}
                    <code>{state.certificate.code}</code>
                  </span>
                </div>
              </div>
            ) : (
              <div className={styles.seal}>
                <span className={styles.mark} aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
                <div className={styles.text}>
                  <b>Certificado válido</b>
                  <span>
                    Emitido por WeAreSRV el {longDate(state.certificate.issuedOn)} · ID <code>{state.certificate.code}</code>
                  </span>
                </div>
                <div className={styles.actions}>
                  <a
                    className={`${styles.btn} ${styles.linkedin}`}
                    href={linkedinUrl(state.certificate)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <svg viewBox="0 0 24 24" className={styles.filled} aria-hidden="true">
                      <path d="M4.5 9h3v10.5h-3zM6 4.2a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5zM10 9h2.9v1.5c.5-.9 1.6-1.8 3.3-1.8 3.2 0 3.8 2.1 3.8 4.8v5.9h-3v-5.2c0-1.3 0-2.9-1.8-2.9s-2.1 1.4-2.1 2.8v5.3H10z" />
                    </svg>
                    Agregar a LinkedIn
                  </a>
                  <button type="button" className={styles.btn} onClick={() => copyLink(state.certificate)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
                    </svg>
                    {copied ? "Copiado" : "Copiar link"}
                  </button>
                  <button
                    type="button"
                    className={styles.btn}
                    onClick={() => download(state.certificate)}
                    disabled={downloading}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 4v11M7 10.5l5 5 5-5M5 19h14" />
                    </svg>
                    {downloading ? "Preparando…" : "Descargar PDF"}
                  </button>
                  <button type="button" className={styles.btn} onClick={() => window.print()}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M7 14h10v6H7z" />
                    </svg>
                    Imprimir
                  </button>
                </div>
              </div>
            )}

            <Certificate ref={certificateRef} {...state.certificate} revoked={state.certificate.revokedAt !== null} />
            <p className={styles.note}>
              Cualquiera con este link puede comprobar que el certificado es auténtico. No muestra el DNI ni el email.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
