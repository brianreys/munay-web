/**
 * Almacén del MODO DEMO: guarda el catálogo en el navegador (localStorage).
 *
 * Lo usan tanto la web pública como el panel de administración, así los
 * cambios hechos en el panel se ven en la web sin necesidad de Supabase.
 * Solo sirve para probar: los datos viven en ESTE navegador y nada más.
 */

import { CATALOGO_DEMO } from './catalogo-demo.js';

// En las vistas previas (compiladas en modo demo) existe una copia de lo
// publicado en la web real (ver scripts/datos-publicados.mjs): se arranca
// desde ahí. En la compu y en las pruebas automáticas no existe, y se usan
// los datos de ejemplo.
const copias = import.meta.glob('./catalogo-publicado.json', { eager: true, import: 'default' });
const PUBLICADO = Object.values(copias)[0] ?? null;
const INICIAL = PUBLICADO ?? CATALOGO_DEMO;

// Clave distinta para cada punto de partida: si alguien abrió antes la vista
// previa con los datos de ejemplo, no le quedan mezclados.
const CLAVE = PUBLICADO ? 'munay-demo-publicado-v1' : 'munay-demo-catalogo-v1';

/** Devuelve el catálogo guardado, o el inicial si no hay nada. */
export function leerCatalogoDemo() {
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (guardado) return JSON.parse(guardado);
  } catch {
    // localStorage bloqueado o datos corruptos: se usan los de ejemplo.
  }
  return structuredClone(INICIAL);
}

/**
 * Guarda el catálogo completo.
 * @throws {Error} si el navegador no tiene más espacio (fotos muy grandes).
 */
export function guardarCatalogoDemo(catalogo) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(catalogo));
  } catch {
    throw new Error(
      'El modo demo se quedó sin espacio en este navegador. Probá con menos fotos o restablecé los datos de ejemplo.',
    );
  }
}

/** Borra los cambios y vuelve al punto de partida (ejemplo o copia de lo publicado). */
export function restablecerCatalogoDemo() {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    // Nada que borrar.
  }
}
