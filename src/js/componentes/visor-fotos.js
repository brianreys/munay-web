/**
 * Visor de fotos a pantalla completa (al tocar la foto de un producto).
 *
 *  - Flechas, teclado (← →) o deslizar con el dedo para cambiar de foto.
 *  - Tocar la foto hace zoom en ese punto; con zoom, se arrastra para
 *    recorrerla. Pellizcar con dos dedos o la rueda del mouse también acercan.
 *  - Esc, la × o tocar fuera de la foto cierran el visor.
 */

import { ICONOS } from './iconos.js';

const ZOOM_TOQUE = 2.5;
const ZOOM_MAXIMO = 4;

/**
 * @param {Array<{ url: string, alt: string }>} fotos
 * @param {number} inicial  índice de la foto con la que abre
 * @param {(indice: number) => void} [alCerrar]  recibe la última foto vista
 */
export function abrirVisorDeFotos(fotos, inicial = 0, alCerrar = () => {}) {
  let actual = inicial;
  const varias = fotos.length > 1;

  const visor = document.createElement('dialog');
  visor.className = 'visor';
  visor.setAttribute('aria-label', 'Fotos del producto');
  visor.innerHTML = `
    <div class="visor__barra">
      <span class="visor__posicion" aria-live="polite" ${varias ? '' : 'hidden'} data-posicion></span>
      <button type="button" class="visor__cerrar" data-cerrar aria-label="Cerrar">×</button>
    </div>
    <div class="visor__escenario" data-escenario>
      <img class="visor__foto" alt="" draggable="false" data-foto />
    </div>
    ${varias
      ? `<button type="button" class="visor__flecha visor__flecha--anterior" data-ir="-1" aria-label="Foto anterior">${ICONOS.flechaIzquierda}</button>
         <button type="button" class="visor__flecha visor__flecha--siguiente" data-ir="1" aria-label="Foto siguiente">${ICONOS.flechaDerecha}</button>`
      : ''}
    <p class="visor__ayuda">Tocá la foto para acercarla</p>`;
  document.body.append(visor);

  const escenario = visor.querySelector('[data-escenario]');
  const foto = visor.querySelector('[data-foto]');

  // Zoom y desplazamiento de la foto (transform: translate + scale desde el centro).
  let zoom = 1;
  let x = 0;
  let y = 0;

  function aplicar(conTransicion = false) {
    // Límite: la foto agrandada no se aleja más allá de sus bordes.
    const maxX = Math.max(0, (foto.clientWidth * zoom - escenario.clientWidth) / 2);
    const maxY = Math.max(0, (foto.clientHeight * zoom - escenario.clientHeight) / 2);
    x = Math.min(maxX, Math.max(-maxX, x));
    y = Math.min(maxY, Math.max(-maxY, y));
    foto.classList.toggle('visor__foto--animada', conTransicion);
    foto.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    visor.classList.toggle('visor--con-zoom', zoom > 1);
  }

  /** Acerca o aleja manteniendo quieto el punto (px, py) de la pantalla. */
  function zoomEn(nuevo, px, py, conTransicion = false) {
    const caja = escenario.getBoundingClientRect();
    const cx = px - (caja.left + caja.width / 2);
    const cy = py - (caja.top + caja.height / 2);
    const limitado = Math.min(ZOOM_MAXIMO, Math.max(1, nuevo));
    // El punto de la foto bajo el dedo: (c - desplazamiento) / zoom. Debe seguir ahí.
    x = cx - ((cx - x) / zoom) * limitado;
    y = cy - ((cy - y) / zoom) * limitado;
    zoom = limitado;
    if (zoom === 1) x = y = 0;
    aplicar(conTransicion);
  }

  function mostrar(indice) {
    actual = (indice + fotos.length) % fotos.length;
    foto.src = fotos[actual].url;
    foto.alt = fotos[actual].alt ?? '';
    visor.querySelector('[data-posicion]').textContent = `${actual + 1} / ${fotos.length}`;
    zoom = 1;
    x = y = 0;
    aplicar();
  }

  /* ----- Gestos: arrastrar, pellizcar, tocar y deslizar ----- */

  const punteros = new Map();
  let inicio = null; // { x, y, tiempo } del primer dedo, para distinguir toque de gesto
  let movido = false;
  let pellizco = null; // { distancia, zoom }

  const distancia = () => {
    const [a, b] = [...punteros.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  escenario.addEventListener('pointerdown', (e) => {
    escenario.setPointerCapture(e.pointerId);
    punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (punteros.size === 1) {
      inicio = { x: e.clientX, y: e.clientY };
      movido = false;
    } else if (punteros.size === 2) {
      pellizco = { distancia: distancia(), zoom };
      movido = true;
    }
  });

  escenario.addEventListener('pointermove', (e) => {
    const anterior = punteros.get(e.pointerId);
    if (!anterior) return;
    punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > 8) movido = true;

    if (punteros.size === 2 && pellizco) {
      const [a, b] = [...punteros.values()];
      zoomEn(pellizco.zoom * (distancia() / pellizco.distancia), (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (zoom > 1) {
      x += e.clientX - anterior.x;
      y += e.clientY - anterior.y;
      aplicar();
    }
  });

  const soltar = (e) => {
    if (!punteros.has(e.pointerId)) return;
    punteros.delete(e.pointerId);
    if (punteros.size) return;
    pellizco = null;

    const dx = e.clientX - inicio.x;
    const dy = e.clientY - inicio.y;
    if (!movido) {
      // Toque: sobre la foto alterna el zoom; fuera de la foto cierra.
      // (Se mira la posición: con setPointerCapture el evento llega al escenario, no a la foto.)
      const caja = foto.getBoundingClientRect();
      const sobreFoto = e.clientX >= caja.left && e.clientX <= caja.right && e.clientY >= caja.top && e.clientY <= caja.bottom;
      if (sobreFoto) zoomEn(zoom > 1 ? 1 : ZOOM_TOQUE, e.clientX, e.clientY, true);
      else if (zoom === 1) visor.close();
    } else if (zoom === 1 && varias && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      mostrar(actual + (dx < 0 ? 1 : -1));
    }
  };
  escenario.addEventListener('pointerup', soltar);
  escenario.addEventListener('pointercancel', (e) => punteros.delete(e.pointerId));

  escenario.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomEn(zoom * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY);
  }, { passive: false });

  /* ----- Botones y teclado ----- */

  visor.addEventListener('click', (e) => {
    if (e.target.closest('[data-cerrar]')) visor.close();
    const ir = e.target.closest('[data-ir]');
    if (ir) mostrar(actual + Number(ir.dataset.ir));
  });

  visor.addEventListener('keydown', (e) => {
    if (!varias) return;
    if (e.key === 'ArrowLeft') mostrar(actual - 1);
    if (e.key === 'ArrowRight') mostrar(actual + 1);
  });

  const reajustar = () => aplicar();
  window.addEventListener('resize', reajustar);

  visor.addEventListener('close', () => {
    window.removeEventListener('resize', reajustar);
    document.documentElement.classList.remove('sin-desplazamiento');
    visor.remove();
    alCerrar(actual);
  });

  document.documentElement.classList.add('sin-desplazamiento');
  visor.showModal();
  mostrar(actual);
  visor.querySelector('[data-cerrar]').focus();
}
