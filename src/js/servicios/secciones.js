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
