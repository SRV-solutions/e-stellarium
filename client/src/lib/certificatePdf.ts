// Arma y baja el PDF del certificado (A4 apaisada) a partir de cómo se ve en pantalla.
// Las dos librerías se piden recién acá (import dinámico): el resto de la app no las carga
export async function downloadCertificatePdf(node: HTMLElement, code: string) {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);

  // La foto sale del tamaño en pantalla pero con más píxeles: 3200 de ancho, sin importar si es un celular
  const image = await toJpeg(node, {
    pixelRatio: 3200 / node.offsetWidth,
    quality: 0.92,
    backgroundColor: "#0c0c0e", // las esquinas redondeadas, en vez de blancas
  });

  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = 297;
  const pageH = 210;
  pdf.setFillColor("#0c0c0e");
  pdf.rect(0, 0, pageW, pageH, "F");

  // La imagen entra entera en la hoja, centrada
  const ratio = node.offsetWidth / node.offsetHeight;
  const w = Math.min(pageW, pageH * ratio);
  const h = w / ratio;
  pdf.addImage(image, "JPEG", (pageW - w) / 2, (pageH - h) / 2, w, h);
  pdf.save(`Certificado-${code}.pdf`);
}
