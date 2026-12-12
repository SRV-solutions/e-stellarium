import { useEffect, type Ref } from "react";
import logo from "../../assets/logo-srv.png";
import { hoursText, longDate } from "../../lib/certificates";
import styles from "./Certificate.module.css";

// Las tipografías del certificado (las de la plantilla de wearesrv.com). Se piden solo cuando se
// dibuja uno, para no cargarlas en el resto de la app
const FONTS_ID = "certificate-fonts";
const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Orbitron:wght@700;800;900&family=Montserrat:wght@400;600&family=Great+Vibes&display=swap";

function useCertificateFonts() {
  useEffect(() => {
    if (document.getElementById(FONTS_ID)) return;
    const link = document.createElement("link");
    link.id = FONTS_ID;
    link.rel = "stylesheet";
    link.href = FONTS_URL;
    document.head.appendChild(link);
  }, []);
}

type Props = {
  code: string;
  studentName: string;
  courseName: string;
  hours: number;
  issuedOn: string;
  revoked?: boolean;
  ref?: Ref<HTMLDivElement>; // la página pública lo usa para sacar el PDF
};

// El certificado: la plantilla de wearesrv.com/certificates con la carga horaria y la fecha, sin DNI ni nota.
// Se usa en la página pública y en el diálogo del panel (cómo queda mientras se escribe).
// Mide todo en cqw (porcentaje del ancho), así se ve igual de grande en el celular, en el panel y al imprimir
export function Certificate({ code, studentName, courseName, hours, issuedOn, revoked = false, ref }: Props) {
  useCertificateFonts();
  return (
    <div className={styles.wrap} ref={ref}>
      <div className={`${styles.frame} ${revoked ? styles.revoked : ""}`}>
        <div className={styles.canvas}>
          <img className={styles.logo} src={logo} alt="WeAreSRV" />
          <h1 className={styles.course}>{courseName || "Nombre del curso"}</h1>
          <h2 className={styles.name}>{studentName || "Nombre del estudiante"}</h2>
          <div className={styles.divider} />
          <p className={styles.meta}>
            {hoursText(hours)} · {longDate(issuedOn)}
          </p>
          <p className={styles.statement}>
            Por el presente certificado se notifica que aprobó el examen final y completó con éxito la formación en SRV.
          </p>
          <p className={styles.code}>
            Código de verificación oficial: <strong>{code}</strong>
          </p>
          <div className={styles.signature}>
            <span className={styles.hand}>Marcos Roberto Costa Schmite</span>
            <span className={styles.line} />
            <span className={styles.who}>Marcos Roberto Costa Schmite</span>
            <span className={styles.role}>Educador</span>
          </div>
          {revoked && <div className={styles.stamp}>Revocado</div>}
        </div>
      </div>
    </div>
  );
}
