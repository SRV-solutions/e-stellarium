// Una sola fila de mails en segundo plano: salen de a uno y espaciados (Resend limita los pedidos por
// segundo), sin hacer esperar a quien los disparó. La usan el mail del desafío y el alta masiva, así
// nunca salen dos tandas al mismo tiempo. Si el servidor se reinicia a mitad, los que faltan no salen.
// En los tests, sin espera.
const GAP_MS = process.env.NODE_ENV === "test" ? 0 : 600;

let sending: Promise<void> = Promise.resolve();

// Para los tests: espera a que terminen los mails que quedaron saliendo
export const mailQueueDone = () => sending;

// Cada tarea manda un mail; si falla, se anota en la consola y sigue con la próxima
export function enqueueMails(jobs: (() => Promise<unknown>)[], what: string) {
  if (!jobs.length) return;
  sending = sending.then(async () => {
    for (const job of jobs) {
      await job().catch((err) => console.error(`No se pudo mandar el mail ${what}`, err));
      if (GAP_MS) await new Promise((resolve) => setTimeout(resolve, GAP_MS));
    }
  });
}
