/**
 * Fundido de las fotos al aparecer.
 *
 * Las fotos de las tarjetas, los mosaicos y "Sobre Munay" arrancan
 * transparentes (ver estilos/componentes.css) y, cuando terminan de bajar,
 * se marcan con `data-lista` y aparecen con un fundido sobre el fondo beige.
 *
 * Las que ya estaban bajadas (al volver a una página o cambiar de
 * categoría) aparecen directo, sin fundido: si no, la grilla "parpadearía".
 * Algunas (sobre todo en iPhone) no figuran como bajadas al entrar aunque
 * estén guardadas en el navegador: las que terminan de cargar casi al
 * instante también se muestran directo.
 */

const AL_INSTANTE = 150; // ms: si tarda menos que esto, no hay fundido

const SELECTOR = '.tarjeta__foto, .seccion-tile__imagen, .sobre__foto img';
const entradas = new WeakMap(); // foto → momento en que entró a la página

function marcar(foto) {
  foto.dataset.lista = '';
}

/** Muestra la foto sin fundido (sin tocar sus otras transiciones después). */
function marcarDirecto(foto) {
  foto.style.transition = 'none';
  marcar(foto);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    foto.style.transition = '';
  }));
}

export function iniciarAparicionDeFotos() {
  // Bajó (o falló: mejor mostrar el hueco que dejarla invisible).
  for (const tipo of ['load', 'error']) {
    document.addEventListener(tipo, (evento) => {
      const foto = evento.target;
      if (!(foto instanceof HTMLImageElement) || !foto.matches(SELECTOR) || 'lista' in foto.dataset) return;
      const entro = entradas.get(foto);
      if (entro != null && performance.now() - entro < AL_INSTANTE) marcarDirecto(foto);
      else marcar(foto);
    }, true);
  }

  // Ya bajadas: se marcan apenas entran a la página.
  new MutationObserver((cambios) => {
    for (const cambio of cambios) {
      for (const nodo of cambio.addedNodes) {
        if (!(nodo instanceof Element)) continue;
        const fotos = nodo.matches(SELECTOR) ? [nodo] : nodo.querySelectorAll(SELECTOR);
        for (const foto of fotos) {
          if (foto.complete && foto.naturalWidth) marcarDirecto(foto);
          else entradas.set(foto, performance.now());
        }
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
}
