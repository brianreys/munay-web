/**
 * Fundido de las fotos al aparecer.
 *
 * Las fotos de las tarjetas, los mosaicos y "Sobre Munay" arrancan
 * transparentes (ver estilos/componentes.css) y, cuando terminan de bajar,
 * se marcan con `data-lista` y aparecen con un fundido sobre el fondo beige.
 *
 * Las que ya estaban bajadas (al volver a una página) se marcan en el
 * momento, antes de dibujarse: aparecen directo, sin fundido.
 */

const SELECTOR = '.tarjeta__foto, .seccion-tile__imagen, .sobre__foto img';

function marcar(foto) {
  foto.dataset.lista = '';
}

export function iniciarAparicionDeFotos() {
  // Bajó (o falló: mejor mostrar el hueco que dejarla invisible).
  for (const tipo of ['load', 'error']) {
    document.addEventListener(tipo, (evento) => {
      if (evento.target instanceof HTMLImageElement && evento.target.matches(SELECTOR)) marcar(evento.target);
    }, true);
  }

  // Ya bajadas: se marcan apenas entran a la página.
  new MutationObserver((cambios) => {
    for (const cambio of cambios) {
      for (const nodo of cambio.addedNodes) {
        if (!(nodo instanceof Element)) continue;
        const fotos = nodo.matches(SELECTOR) ? [nodo] : nodo.querySelectorAll(SELECTOR);
        for (const foto of fotos) if (foto.complete && foto.naturalWidth) marcar(foto);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
}
