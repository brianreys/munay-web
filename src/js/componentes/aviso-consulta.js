/**
 * Recordatorio de la lista de consulta, para que la persona sepa desde dónde
 * retomar y mandar su mensaje:
 *  - Ícono con la cantidad en el encabezado (solo si hay piezas).
 *  - Barra fija abajo "Tu consulta · N piezas · Ver y enviar" en todas las
 *    páginas menos la de la consulta misma y las de la compra online.
 */

import { cantidadEnConsulta, EVENTO_CONSULTA } from '../servicios/consulta.js';
import { PAGOS_ACTIVOS, RUTA_LISTA } from '../servicios/pagos.js';

export function iniciarAvisoConsulta() {
  const barra = document.createElement('a');
  barra.className = 'barra-consulta';
  barra.href = RUTA_LISTA;
  barra.hidden = true;
  document.body.append(barra);

  function actualizar() {
    const cantidad = cantidadEnConsulta();
    const enLaConsulta = /^#\/(consulta|carrito|comprar|pedido)/.test(window.location.hash);
    const piezas = `${cantidad} ${cantidad === 1 ? 'pieza' : 'piezas'}`;

    barra.hidden = !cantidad || enLaConsulta;
    barra.innerHTML = `<span>${PAGOS_ACTIVOS ? 'Tu carrito' : 'Tu consulta'} · <strong>${piezas}</strong></span><span class="barra-consulta__accion">${PAGOS_ACTIVOS ? 'Ver carrito' : 'Ver y enviar'} →</span>`;
    document.body.classList.toggle('con-barra-consulta', !barra.hidden);

    for (const enlace of document.querySelectorAll('[data-enlace-consulta]')) {
      enlace.hidden = !cantidad;
      enlace.setAttribute('aria-label', `${PAGOS_ACTIVOS ? 'Mi carrito' : 'Mi consulta'}: ${piezas}`);
      enlace.querySelector('[data-contador-consulta]').textContent = cantidad;
    }
  }

  window.addEventListener(EVENTO_CONSULTA, actualizar);
  window.addEventListener('hashchange', actualizar);
  // Cambios hechos en otra pestaña de la misma web.
  window.addEventListener('storage', (e) => {
    if (e.key === 'munay-consulta') actualizar();
  });
  actualizar();
}
