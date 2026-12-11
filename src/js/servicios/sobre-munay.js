/**
 * Sección "Sobre Munay" de la página de inicio (después de los productos y
 * antes de Contacto). Se edita en el panel, pestaña "Sobre Munay": título, texto con
 * formato y una foto opcional, a la izquierda, a la derecha o de fondo (con
 * el texto encima). De fondo puede tener otra foto, u otro recorte, para
 * celular, igual que la portada. El color de fondo es el de la sección "Sobre
 * Munay" de la pestaña Colores (se puede cambiar desde cualquiera de las dos).
 *
 * Se guarda como JSON en la tabla `ajustes` (clave `sobre_munay`). La foto
 * está en el bucket `portada`, carpeta `sobre/`. Mientras no se guarde nada,
 * se usan los textos de `src/config.js`.
 */

import { SOBRE_MUNAY } from '../../config.js';
import { esc } from '../utilidades/html.js';

export const CLAVE_SOBRE = 'sobre_munay';

/** Formato de la foto al costado del texto (vertical, como las fotos de producto). */
export const FORMATO_SOBRE = { ancho: 1000, alto: 1250 };

/** Formato de la foto de fondo: horizontal en computadora, vertical en celular. */
export const FORMATO_SOBRE_FONDO = {
  escritorio: { ancho: 1920, alto: 1080 }, // 16:9
  movil: { ancho: 1080, alto: 1350 }, // 4:5
  anchoMaximoMovil: 680, // px: hasta este ancho de pantalla se usa la foto de celular
};

/** Dónde va la foto. */
export const POSICIONES_SOBRE = ['izquierda', 'derecha', 'fondo'];

/** Contenido inicial, con los textos de config.js. */
export const SOBRE_PREDETERMINADO = {
  /** false = la sección no se muestra en la web (ni foto ni texto). */
  activa: true,
  sobretitulo: 'Nuestra historia',
  titulo: SOBRE_MUNAY.titulo,
  texto: SOBRE_MUNAY.parrafos.map((p) => `<p style="text-align: center">${esc(p)}</p>`).join(''),
  ruta: null,
  rutaMovil: null,
  posicion: 'izquierda',
  /** Título y sobretítulo con foto al costado: 'izquierda' o 'centro' (sin foto o de fondo, siempre centrados). */
  alineacionTitulo: 'izquierda',
  /** Para qué ubicación se recortó la foto ('costado' o 'fondo'), para avisar si no coincide. */
  fotoPara: null,
};

/**
 * Lee la sección guardada en `ajustes` ({ clave, valor }).
 * @returns {{ activa: boolean, sobretitulo: string, titulo: string, texto: string, ruta: string|null,
 *   rutaMovil: string|null, posicion: string, alineacionTitulo: string, fotoPara: string|null }}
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
    activa: valor.activa !== false,
    sobretitulo: typeof valor.sobretitulo === 'string' ? valor.sobretitulo : SOBRE_PREDETERMINADO.sobretitulo,
    titulo: typeof valor.titulo === 'string' ? valor.titulo : SOBRE_PREDETERMINADO.titulo,
    texto: typeof valor.texto === 'string' ? valor.texto : SOBRE_PREDETERMINADO.texto,
    ruta: typeof valor.ruta === 'string' && valor.ruta ? valor.ruta : null,
    rutaMovil: typeof valor.rutaMovil === 'string' && valor.rutaMovil ? valor.rutaMovil : null,
    posicion: POSICIONES_SOBRE.includes(valor.posicion) ? valor.posicion : 'izquierda',
    alineacionTitulo: valor.alineacionTitulo === 'centro' ? 'centro' : 'izquierda',
    fotoPara: ['costado', 'fondo'].includes(valor.fotoPara) ? valor.fotoPara : null,
  };
}
