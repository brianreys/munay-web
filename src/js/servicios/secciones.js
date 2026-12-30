/**
 * Secciones inferiores de la página de inicio: mosaicos con foto y un texto
 * (ej: "Ver collares") que llevan a una categoría. Se editan en el panel,
 * pestaña "Secciones".
 *
 * Se guardan como una lista JSON en la tabla `ajustes` (clave
 * `secciones_inferiores`), en el orden en que se muestran. Las fotos están en
 * el bucket `portada`, carpeta `secciones/`.
 */

export const CLAVE_SECCIONES = 'secciones_inferiores';
export const CLAVE_ESTILO_SECCIONES = 'secciones_estilo';

/** Cómo se ve el texto sobre las fotos: es el mismo en todas las secciones. */
export const ESTILO_SECCIONES = {
  vertical: { arriba: 'Arriba', centro: 'Al medio', abajo: 'Abajo' },
  horizontal: { izquierda: 'Izquierda', centro: 'Centro', derecha: 'Derecha' },
  tamano: { chico: 'Chico', mediano: 'Mediano', grande: 'Grande' },
};
export const ESTILO_SECCIONES_PREDETERMINADO = { vertical: 'abajo', horizontal: 'izquierda', tamano: 'mediano', color: '#ffffff' };

/** Completa y controla el estilo guardado. */
export function normalizarEstiloSecciones(valor) {
  const estilo = { ...ESTILO_SECCIONES_PREDETERMINADO };
  for (const clave of Object.keys(ESTILO_SECCIONES)) {
    if (Object.hasOwn(ESTILO_SECCIONES[clave], valor?.[clave] ?? '')) estilo[clave] = valor[clave];
  }
  if (/^#[0-9a-f]{6}$/i.test(valor?.color ?? '')) estilo.color = valor.color;
  return estilo;
}

export function estiloSeccionesDesdeFilas(filas = []) {
  let valor = filas.find((f) => f.clave === CLAVE_ESTILO_SECCIONES)?.valor;
  if (typeof valor === 'string') {
    try { valor = JSON.parse(valor); } catch { valor = null; }
  }
  return normalizarEstiloSecciones(valor);
}

/** Formato de las fotos (el recortador del panel usa estas medidas). */
export const FORMATO_SECCION = { ancho: 1200, alto: 600 }; // 2:1, horizontal

/**
 * Lee la lista guardada en `ajustes`.
 * @returns {Array<{ id, ruta, titulo, enlace, activa }>}
 */
export function seccionesDesdeFilas(filas = []) {
  const fila = filas.find((f) => f.clave === CLAVE_SECCIONES);
  try {
    // Desde la migración 05 la columna es JSON (llega como lista); antes, texto.
    const valor = fila?.valor ?? [];
    const lista = typeof valor === 'string' ? JSON.parse(valor) : valor;
    return Array.isArray(lista) ? lista.filter((s) => s && s.id && s.ruta) : [];
  } catch {
    return [];
  }
}
