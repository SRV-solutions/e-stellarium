// Lo que se pega en el alta masiva: filas copiadas de una planilla (columnas separadas por tabulaciones)
// o un CSV (con comas o punto y coma). En cada fila, la celda con @ es el email y el resto, juntas, el
// nombre (así sirven "Nombre | Apellido | Email" y cualquier orden). La primera fila sin @ es el encabezado.
// Una fila sin @ que no sea la primera se manda igual, para que la API la marque como inválida.
export type RosterRow = { email: string; name: string };

function cells(line: string): string[] {
  const separator = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
  return line
    .split(separator)
    .map((cell) => cell.trim().replace(/^"(.*)"$/, "$1").trim())
    .filter(Boolean);
}

export function parseRoster(text: string): RosterRow[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  const rows: RosterRow[] = [];
  lines.forEach((line, index) => {
    const parts = cells(line);
    const at = parts.findIndex((cell) => cell.includes("@"));
    if (at === -1) {
      if (index > 0) rows.push({ email: parts.join(" "), name: "" });
      return;
    }
    rows.push({ email: parts[at], name: parts.filter((_, i) => i !== at).join(" ") });
  });
  return rows;
}
