import type { Constellation, StarSummary } from "../../../types";
import styles from "./StarStepper.module.css";

function statusText(star: StarSummary) {
  if (star.kind === "exam") return "el examen final";
  if (star.completed) return "encendida";
  return star.unlocked ? "lista para encender" : "bloqueada";
}

type Props = {
  constellation: Constellation;
  index: number;
  onStep: (index: number) => void;
  onOpen: () => void;
};

// En el celular, una barra pegada abajo del cielo: la estrella apuntada y ‹ › para pasar a la anterior o a la
// siguiente sin tener que acertarle con el dedo. Tocar el nombre baja a su ficha, donde está el botón para jugar
export function StarStepper({ constellation, index, onStep, onOpen }: Props) {
  const { stars, modules } = constellation;
  const star = stars[index];
  if (!star) return null;
  const module = modules.find((m) => m.number === star.module);

  return (
    <div className={styles.stepper}>
      <button type="button" className={styles.arrow} onClick={() => onStep(index - 1)} disabled={index === 0} aria-label="Estrella anterior">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      <button type="button" className={styles.what} onClick={onOpen}>
        <span className={styles.name}>
          <b>{star.letter}</b>
          {star.title}
        </span>
        <span className={styles.sub}>
          {module ? `${module.title} · ` : ""}
          {statusText(star)}
        </span>
      </button>
      <button
        type="button"
        className={styles.arrow}
        onClick={() => onStep(index + 1)}
        disabled={index === stars.length - 1}
        aria-label="Estrella siguiente"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  );
}
