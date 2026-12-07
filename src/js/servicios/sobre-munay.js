/**
 * Sección "Sobre Munay" de la página de inicio (después de los productos y
 * antes de Contacto). Se edita en el panel, pestaña "Sobre Munay": título, texto con
 * formato y una foto opcional. El color de fondo es el de la sección "Sobre
 * Munay" de la pestaña Colores (se puede cambiar desde cualquiera de las dos).
 *
 * Se guarda como JSON en la tabla `ajustes` (clave `sobre_munay`). La foto
 * está en el bucket `portada`, carpeta `sobre/`. Mientras no se guarde nada,
 * se usan los textos de `src/config.js`.
 */

import { SOBRE_MUNAY } from '../../config.js';
import { esc } from '../utilidades/html.js';

export const CLAVE_SOBRE = 'sobre_munay';

/** Formato de la foto (vertical, como las fotos de producto). */
export const FORMATO_SOBRE = { ancho: 1000, alto: 1250 };

/** Contenido inicial, con los textos de config.js. */
export const SOBRE_PREDETERMINADO = {
  sobretitulo: 'Nuestra historia',
  titulo: SOBRE_MUNAY.titulo,
  texto: SOBRE_MUNAY.parrafos.map((p) => `<p style="text-align: center">${esc(p)}</p>`).join(''),
  ruta: null,
};

/**
 * Lee la sección guardada en `ajustes` ({ clave, valor }).
 * @returns {{ sobretitulo: string, titulo: string, texto: string, ruta: string|null }}
 */
export function sobreDesdeFilas(filas = []) {
  const fila = filas.find((f) => f.clave === CLAVE_SOBRE);
  let valor = fila?.valor;
  if (typeof valor === 'string') {
    try {
      valor = JSON.parse(valor);
    } catch {
      valor = null;
    }
  }
  if (!valor || typeof valor !== 'object') return { ...SOBRE_PREDETERMINADO };
  return {
    sobretitulo: typeof valor.sobretitulo === 'string' ? valor.sobretitulo : SOBRE_PREDETERMINADO.sobretitulo,
    titulo: typeof valor.titulo === 'string' ? valor.titulo : SOBRE_PREDETERMINADO.titulo,
    texto: typeof valor.texto === 'string' ? valor.texto : SOBRE_PREDETERMINADO.texto,
    ruta: typeof valor.ruta === 'string' && valor.ruta ? valor.ruta : null,
  };
}
