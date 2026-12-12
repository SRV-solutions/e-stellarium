import type { Ref } from "react";
// Las tipografías de la plantilla de wearesrv.com, servidas por la propia app (no por Google Fonts):
// así el PDF siempre las puede meter en la foto. El navegador baja cada archivo solo si se usa
import "@fontsource/orbitron/latin-700.css";
import "@fontsource/orbitron/latin-800.css";
import "@fontsource/orbitron/latin-900.css";
import "@fontsource/montserrat/latin-400.css";
import "@fontsource/montserrat/latin-600.css";
import "@fontsource/great-vibes/latin-400.css";
import logo from "../../assets/logo-srv.png";
import { hoursText, longDate } from "../../lib/certificates";
import styles from "./Certificate.module.css";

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
