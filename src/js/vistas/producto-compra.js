/**
 * Desplegables "Envíos" y "Medios de pago" de la página del producto. El costo
 * del envío y las cuotas se calculan ahí mismo. Lo que se escriba en el panel
 * (Info de compra) aparece debajo.
 */

import { cuotasResumenHtml, cuotasTablaHtml } from '../componentes/cuotas.js';
import { CP_TANDIL, crearDestino } from '../componentes/destino.js';
import { A_COORDINAR, entregasHtml, RETIRO_TANDIL } from '../componentes/entregas.js';
import { ICONOS } from '../componentes/iconos.js';
import { SITIO } from '../../config.js';
import { APARTADOS_INFO_COMPRA } from '../servicios/info-compra.js';
import { cotizarCuotas, cotizarEnvio, PAGOS_ACTIVOS } from '../servicios/pagos.js';
import { esc, prefiereMenosMovimiento } from '../utilidades/html.js';
import { textoEnriquecidoHtml, textoPlano } from '../utilidades/texto-enriquecido.js';

const PROPIO = {
  envios: `
    <div data-destino></div>
    <div data-opciones role="status">${entregasHtml([RETIRO_TANDIL])}</div>`,
  pagos: `
    <ul class="medios">
      <li>${ICONOS.mercadoPago}<span><strong>Mercado Pago</strong><small>Tarjeta de crédito, débito o dinero en cuenta</small></span></li>
      <li>${ICONOS.transferencia}<span><strong>Transferencia</strong><small>Alias: ${esc(SITIO.alias)}</small></span></li>
      <li>${ICONOS.billete}<span><strong>Efectivo</strong><small>Solo para retiro en Tandil</small></span></li>
    </ul>
    <div data-tabla-cuotas></div>`,
};

/**
 * @param {{ producto: Object, textos: Object, signal: AbortSignal }} opciones
 * @returns {{ elemento: HTMLElement, cambiarVariante: (variante: Object, resumen: HTMLElement|null) => void }}
 */
export function crearInfoCompra({ producto, textos = {}, signal }) {
  const elemento = document.createElement('div');
  elemento.className = 'info-compra';
  elemento.innerHTML = APARTADOS_INFO_COMPRA.map(({ clave, titulo }) => {
    const propio = PAGOS_ACTIVOS ? PROPIO[clave] : '';
    const texto = textoPlano(textos[clave] ?? '').trim() ? `<div class="texto-enriquecido">${textoEnriquecidoHtml(textos[clave])}</div>` : '';
    return propio || texto ? `
      <details class="info-compra__apartado" data-apartado="${clave}">
        <summary>${esc(titulo)}</summary>
        <div class="info-compra__texto">${propio}${texto}</div>
      </details>` : '';
  }).join('');
  elemento.hidden = !elemento.children.length;

  const apartado = (clave) => elemento.querySelector(`[data-apartado="${clave}"]`);
  const caja = elemento.querySelector('[data-opciones]');
  let variante = null;
  let destino = null;
  let calculado = '';
  let pedido = 0; // vale solo la última respuesta

  async function calcularEnvio() {
    if (!caja || !apartado('envios').open) return; // recién cuando se abre
    const clave = destino ? `${variante.id}|${destino.codigoPostal}|${destino.localidad}|${destino.provincia}` : '';
    if (clave === calculado) return;
    calculado = clave;
    const numero = ++pedido;
    if (!destino || destino.codigoPostal === CP_TANDIL) {
      caja.innerHTML = entregasHtml([RETIRO_TANDIL]);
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

  async function mostrarCuotas(resumen) {
    const tabla = elemento.querySelector('[data-tabla-cuotas]');
    if (!tabla) return;
    const { id, precio, enStock } = variante;
    const cuotas = enStock ? await cotizarCuotas(precio) : [];
    if (signal.aborted || variante.id !== id) return;
    tabla.innerHTML = cuotasTablaHtml(cuotas);
    if (resumen) resumen.innerHTML = cuotasResumenHtml(cuotas);
  }

  if (caja) {
    apartado('envios').addEventListener('toggle', () => {
      const lugar = elemento.querySelector('[data-destino]');
      if (!lugar.firstElementChild) {
        crearDestino(lugar, { signal, alCambiar: (nuevo) => { destino = nuevo; calcularEnvio(); } });
      }
      calcularEnvio();
    }, { signal });
    caja.addEventListener('click', (evento) => {
      if (evento.target.closest('[data-recalcular]')) calcularEnvio();
    }, { signal });
  }

  return {
    elemento,
    cambiarVariante(nueva, resumen) {
      variante = nueva;
      calcularEnvio();
      mostrarCuotas(resumen);
    },
    /** "Ver cuotas", debajo del precio: abre los medios de pago y baja hasta la tabla. */
    verCuotas() {
      apartado('pagos').open = true;
      apartado('pagos').querySelector('summary').focus({ preventScroll: true });
      elemento.querySelector('[data-tabla-cuotas]').scrollIntoView({ block: 'center', behavior: prefiereMenosMovimiento() ? 'auto' : 'smooth' });
    },
  };
}
