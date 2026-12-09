/**
 * CSV para Excel: se escribe con ";" (el separador de Excel en español) y con
 * BOM para que respete las tildes. Al leer se acepta ";", "," o tabulación,
 * así sirve el archivo guardado desde Excel, Google Sheets o LibreOffice.
 */

/**
 * @param {Array<Array<string|number|null>>} filas  la primera, el encabezado
 * @returns {string} texto listo para un Blob (con BOM)
 */
export function generarCsv(filas) {
  const celda = (valor) => {
    const texto = String(valor ?? '');
    return /[";\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
  };
  return `﻿${filas.map((fila) => fila.map(celda).join(';')).join('\r\n')}\r\n`;
}

/**
 * Lee un CSV (celdas entre comillas con saltos de línea, comillas dobles "").
 * Descarta las filas vacías.
 * @param {string} texto
 * @returns {string[][]}
 */
export function leerCsv(texto) {
  const limpio = texto.replace(/^﻿/, '');
  const separador = detectarSeparador(limpio);
  const filas = [];
  let fila = [];
  let celda = '';
  let entreComillas = false;

  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i];
    if (entreComillas) {
      if (c === '"' && limpio[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (c === '"') {
        entreComillas = false;
      } else {
        celda += c;
      }
    } else if (c === '"') {
      entreComillas = true;
    } else if (c === separador) {
      fila.push(celda);
      celda = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && limpio[i + 1] === '\n') i++;
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = '';
    } else {
      celda += c;
    }
  }
  if (celda || fila.length) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas.filter((f) => f.some((c) => c.trim() !== ''));
}

/** El separador más usado en la primera línea (fuera de comillas). */
function detectarSeparador(texto) {
  const cuenta = { ';': 0, ',': 0, '\t': 0 };
  let entreComillas = false;
  for (const c of texto) {
    if (c === '"') entreComillas = !entreComillas;
    else if (!entreComillas && (c === '\n' || c === '\r')) break;
    else if (!entreComillas && c in cuenta) cuenta[c] += 1;
  }
  return Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0][1] ? Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0][0] : ';';
}
