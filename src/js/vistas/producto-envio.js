/**
 * Costo del envío en la página del producto: un campo para el código postal o
 * la ciudad y, debajo, las opciones de entrega. El destino queda recordado
 * para los demás productos y para la compra.
 */

import { CP_TANDIL, crearDestino } from '../componentes/destino.js';
import { A_COORDINAR, entregasHtml, RETIRO_TANDIL } from '../componentes/entregas.js';
import { cotizarEnvio } from '../servicios/pagos.js';
import { esc } from '../utilidades/html.js';

const SIN_DESTINO = '<p class="compra__ayuda">También podés retirar gratis en Tandil.</p>';

/**
 * @param {{ producto: Object, signal: AbortSignal }} opciones
 * @returns {{ elemento: HTMLElement, cambiarVariante: (variante: Object) => void }}
 */
export function crearEnvioProducto({ producto, signal }) {
  const elemento = document.createElement('section');
  elemento.className = 'envio-producto';
  elemento.setAttribute('aria-label', 'Costo de envío');
  elemento.innerHTML = `<div data-destino></div><div class="envio-producto__opciones" data-opciones role="status">${SIN_DESTINO}</div>`;

  const caja = elemento.querySelector('[data-opciones]');
  let variante = null;
  let destino = null;
  let aLaVista = false;
  let calculado = '';
  let pedido = 0; // vale solo la última respuesta

  async function calcular() {
    if (!variante || !aLaVista) return; // con un destino recordado, recién al llegar hasta acá
    const clave = destino ? `${variante.id}|${destino.codigoPostal}|${destino.localidad}|${destino.provincia}` : '';
    if (clave === calculado) return;
    calculado = clave;
    const numero = ++pedido;
    if (!destino || destino.codigoPostal === CP_TANDIL) {
      caja.innerHTML = destino ? entregasHtml([RETIRO_TANDIL]) : SIN_DESTINO;
      return;
    }
    caja.innerHTML = '<p class="compra__ayuda">Calculando el envío…</p>';
    try {
      const opciones = await cotizarEnvio([{ producto, variante, cantidad: 1 }], destino);
      if (numero !== pedido || signal.aborted) return;
      caja.innerHTML = `${entregasHtml([...(opciones.length ? opciones : [A_COORDINAR]), RETIRO_TANDIL])}
        <p class="compra__ayuda">Es el costo para una unidad. La entrega la elegís al finalizar la compra.</p>`;
    } catch (error) {
      if (numero !== pedido || signal.aborted) return;
      calculado = '';
      caja.innerHTML = `<p class="compra__error">${esc(error.message)}</p>
        <button type="button" class="boton-enlace" data-recalcular>Calcular de nuevo</button>
        ${entregasHtml([RETIRO_TANDIL])}`;
    }
  }

  crearDestino(elemento.querySelector('[data-destino]'), {
    signal,
    etiqueta: 'Calculá el costo de envío',
    ejemplo: 'Código postal o ciudad',
    alCambiar(nuevo) {
      destino = nuevo;
      calcular();
    },
  });
  caja.addEventListener('click', (evento) => {
    if (evento.target.closest('[data-recalcular]')) calcular();
  }, { signal });

  const vigia = new IntersectionObserver((entradas) => {
    if (!entradas.some((e) => e.isIntersecting)) return;
    vigia.disconnect();
    aLaVista = true;
    calcular();
  }, { rootMargin: '200px' });
  vigia.observe(elemento);
  signal.addEventListener('abort', () => vigia.disconnect());

  return {
    elemento,
    cambiarVariante(nueva) {
      variante = nueva;
      calcular();
    },
  };
}
