/**
 * Página de un pedido: resultado del pago y seguimiento. Se entra con un
 * código privado (sin contraseña). Ruta: #/pedido/<código>
 */

import { SITIO } from '../../config.js';
import { ICONOS } from '../componentes/iconos.js';
import { vaciarConsulta } from '../servicios/consulta.js';
import { borrador, consultarPedido, linkParaPagar, PAGOS_ACTIVOS, PAGOS_SIMULADOS, pasosDe, pedidoPendiente, resolverPagoDemo } from '../servicios/pagos.js';
import { enlaceWhatsapp } from '../utilidades/enlaces.js';
import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';
import { vistaNoEncontrado } from './no-encontrado.js';

const TEXTOS = {
  a_cobrar: ['¡Gracias por tu pedido!', 'Te guardamos las piezas. Te mandamos el detalle por email, con el link a esta página.'],
  pagado: ['¡Gracias por tu compra!', 'Recibimos tu pago. Te mandamos la confirmación por email, con el link a esta página.'],
  preparado: ['Tu pedido está preparado', ''],
  enviado: ['Tu pedido está en camino', ''],
  entregado: ['Pedido entregado', '¡Que lo disfrutes!'],
  vencido: ['El pago no se completó', 'Pasó el tiempo para pagar y las piezas volvieron a estar disponibles. No quedó registrado ningún cobro.'],
  cancelado: ['El pago no se realizó', 'No quedó registrado ningún cobro. Podés volver a intentarlo con otro medio de pago.'],
  devuelto: ['Devolvimos tu pago', 'El dinero vuelve por el mismo medio con el que pagaste. Según el banco o la tarjeta, puede tardar unos días en verse.'],
  revisar: ['Estamos revisando tu pedido', 'Escribinos por WhatsApp y lo resolvemos.'],
};
/** Lo que cambia si no se pagó por Mercado Pago. */
const TEXTOS_OTRO_MEDIO = {
  pagado: ['¡Gracias por tu compra!', 'Recibimos tu pago.'],
  cancelado: ['Cancelamos tu pedido', 'No quedó registrado ningún cobro.'],
  devuelto: ['Devolvimos tu pago', 'Si tenés alguna duda, escribinos por WhatsApp.'],
};
/** Un pedido pendiente, según cómo viene el pago. Con `boton`, se puede (volver a) pagar. */
const PENDIENTE = {
  sin_pagar: { titulo: 'Tu pedido está sin pagar', texto: 'Te guardamos las piezas por 15 minutos desde que lo empezaste.', boton: 'Ir a pagar' },
  rechazado: { titulo: 'Tu pago fue rechazado', texto: 'No se hizo ningún cobro. Podés intentar de nuevo con otro medio de pago.', boton: 'Intentar de nuevo' },
  en_revision: { titulo: 'Mercado Pago está revisando tu pago', texto: 'Puede tardar hasta dos días. No hace falta que pagues de nuevo: te avisamos por email cuando se apruebe.' },
  confirmando: { titulo: 'Estamos confirmando tu pago', texto: 'Puede tardar unos minutos. Esta página se actualiza sola.' },
  desconocido: { titulo: 'Estamos consultando tu pago', texto: 'Todavía no pudimos ver cómo está. Esta página se actualiza sola.' },
};

/** Manda lo que sabe el servidor; si no alcanza, lo que dijo Mercado Pago al volver. */
function situacion({ estado, pago }, regreso) {
  if (estado !== 'pendiente') return '';
  if (pago === 'en_revision') return pago;
  if (regreso === 'approved') return 'confirmando';
  if (pago === 'rechazado' || regreso === 'rejected') return 'rechazado';
  if (['pending', 'in_process'].includes(regreso)) return 'en_revision';
  return pago || 'desconocido';
}

const ENTREGAS = { tandil: 'Envío en Tandil, gratis', retiro: 'Retiro en Tandil', envio: 'Envío', coordinar: 'Envío a coordinar' };

/** Cómo se paga un pedido en efectivo o por transferencia. */
function comoPagar({ estado, medioPago, total, numero }) {
  if (estado !== 'a_cobrar') return '';
  if (medioPago === 'Efectivo') return `<p>Pagás <strong>${formatearPrecio(total)}</strong> en efectivo al retirarlo.</p>`;
  return `
    <p>Transferí <strong>${formatearPrecio(total)}</strong> al alias:</p>
    <p class="compra__alias"><strong>${esc(SITIO.alias)}</strong>
      <button type="button" class="compra__copiar" data-copiar-alias aria-label="Copiar el alias" title="Copiar">${ICONOS.copiar}</button></p>
    <p>TITULAR: ${esc(SITIO.titularAlias)}</p>
    <p>Después mandanos el comprobante y confirmamos tu pedido.</p>
    <a class="boton" href="${enlaceWhatsapp(`¡Hola! Te mando el comprobante de la transferencia de ${formatearPrecio(total)} por mi pedido #${numero}.`)}" target="_blank" rel="noopener">
      ${ICONOS.whatsapp}<span>Enviar comprobante</span>
    </a>`;
}

/** Qué va a pasar ahora, según el estado y la entrega. */
function queSigue({ estado, entrega, sucursal }) {
  if (estado === 'a_cobrar') {
    if (entrega === 'retiro') return 'Te escribimos para coordinar la entrega en Tandil.';
    return entrega === 'coordinar' ? 'El envío no está incluido en el total: te escribimos para coordinarlo.' : '';
  }
  if (estado === 'pagado') {
    if (entrega === 'retiro') return 'Estamos preparando tu pedido. Te contactaremos para coordinar el retiro en un plazo máximo de un día hábil.';
    if (entrega === 'tandil') return 'Estamos preparando tu pedido. Te contactaremos para coordinar el envío en un plazo máximo de un día hábil.';
    if (entrega === 'coordinar') return 'Estamos preparando tu pedido. El envío no está incluido en el total: te contactaremos para coordinarlo en un plazo máximo de un día hábil.';
    return 'Estamos preparando tu pedido. Te avisamos por email cuando lo despachemos.';
  }
  if (estado === 'preparado') {
    if (entrega === 'tandil') return 'Te contactaremos para coordinar el envío.';
    return entrega === 'retiro' ? 'Ya podés retirarlo. Escribinos y coordinamos el día y el lugar.' : 'Te avisamos por email cuando lo despachemos.';
  }
  if (estado === 'enviado') {
    return sucursal ? 'Cuando llegue a la sucursal, retiralo con tu DNI.' : 'Ya lo despachamos. Tiene que haber alguien para recibirlo.';
  }
  return '';
}

const CADA_CUANTO = 5000;
const INTENTOS = 60;

/** @type {import('../router.js').Vista} */
export function vistaPedido(contexto) {
  if (!PAGOS_ACTIVOS) return vistaNoEncontrado(contexto);
  const { contenedor, parametros: [codigo] } = contexto;
  const control = new AbortController();
  let espera = null;
  let intentos = 0;
  let anterior = '';
  const regreso = history.state?.regresoDePago ?? '';

  async function actualizar() {
    clearTimeout(espera);
    let pedido;
    try {
      pedido = await consultarPedido(codigo);
    } catch (error) {
      if (control.signal.aborted) return;
      // Una consulta que falla mientras se espera no borra lo que ya se muestra
      if (!anterior) pintarError(error.message);
      else esperar();
      return;
    }
    if (control.signal.aborted) return;
    if ((pedido.pagado || pedido.estado === 'a_cobrar') && pedidoPendienteEs(codigo)) {
      pedidoPendiente.borrar();
      vaciarConsulta();
      borrador.borrar();
    }
    const pago = situacion(pedido, regreso);
    if (pedido.estado + pago !== anterior) pintar(pedido, pago);
    anterior = pedido.estado + pago;
    if (pedido.estado === 'pendiente' && !PAGOS_SIMULADOS) esperar();
  }

  function esperar() {
    if (++intentos <= INTENTOS) espera = setTimeout(actualizar, CADA_CUANTO);
  }

  function pintarError(mensaje) {
    contenedor.innerHTML = `
      <section class="seccion contenedor vacio">
        <h1 class="seccion__titulo">No pudimos mostrar el pedido</h1>
        <p>${esc(mensaje)}</p>
        <button type="button" class="boton" data-actualizar>Reintentar</button>
      </section>`;
  }

  function pintar(pedido, pago) {
    const pendiente = PENDIENTE[pago];
    const conMercadoPago = (pedido.medioPago ?? 'Mercado Pago') === 'Mercado Pago';
    const pagar = comoPagar(pedido);
    const [titulo, texto] = pendiente ? [pendiente.titulo, pendiente.texto] : (conMercadoPago ? null : TEXTOS_OTRO_MEDIO[pedido.estado]) ?? TEXTOS[pedido.estado] ?? TEXTOS.revisar;
    const linkPago = pendiente?.boton ? linkParaPagar(codigo, pedido.pagar) || '#/carrito' : '';
    const sinPagar = ['vencido', 'cancelado'].includes(pedido.estado);
    const conComprobante = pagar && pedido.medioPago === 'Transferencia';
    const mensaje = `¡Hola! Escribo por mi pedido #${pedido.numero}.`;
    const pasos = pasosDe(pedido.entrega);
    const paso = pasos.findIndex((p) => p.estado === pedido.estado);
    const sigue = queSigue(pedido);
    const { seguimiento } = pedido;
    contenedor.innerHTML = `
      <section class="seccion contenedor compra">
        <header class="seccion__encabezado">
          <p class="sobretitulo">Pedido #${pedido.numero}</p>
          <h1 class="seccion__titulo">${titulo}</h1>
          <p role="status">${texto}</p>
        </header>
        ${paso < 0 ? '' : `
          <ol class="compra__recorrido" aria-label="Estado del pedido">
            ${pasos.map((p, i) => `<li ${i <= paso ? 'data-hecho' : ''} ${i === paso ? 'aria-current="step"' : ''}>${p.texto}</li>`).join('')}
          </ol>`}
        ${pagar || sigue || seguimiento ? `
          <div class="compra__sigue">
            ${pagar}
            ${sigue ? `<p>${sigue}</p>` : ''}
            ${/^https:\/\//.test(seguimiento) ? `<a class="boton" href="${esc(seguimiento)}" target="_blank" rel="noopener">Seguir el envío</a>`
              : seguimiento ? `<p>Número de seguimiento: <strong>${esc(seguimiento)}</strong></p>` : ''}
          </div>` : ''}
        <div class="compra__resumen">
          <ul>
            ${pedido.items.map((i) => `
              <li><span>${i.cantidad > 1 ? `${i.cantidad} × ` : ''}${esc(i.nombre)}${i.variante && i.variante !== 'Único' ? ` (${esc(i.variante)})` : ''}</span>
                  <span>${formatearPrecio(i.precio * i.cantidad)}</span></li>`).join('')}
            <li><span>Entrega</span><span>${esc((pedido.entrega === 'envio' && pedido.envioNombre) || (ENTREGAS[pedido.entrega] ?? ''))}${pedido.envio ? ` · ${formatearPrecio(pedido.envio)}` : ''}</span></li>
            ${pedido.sucursal ? `<li><span>Sucursal</span><span>${esc(pedido.sucursal)}</span></li>` : ''}
            <li class="compra__total"><span>Total</span><span>${formatearPrecio(pedido.total)}</span></li>
          </ul>
          ${linkPago ? `<a class="boton boton--ancho" href="${esc(linkPago)}">${pendiente.boton}</a>` : ''}
          ${sinPagar ? '<a class="boton boton--ancho" href="#/carrito">Volver al carrito</a>' : ''}
          ${conComprobante ? '' : `<a class="boton boton--ancho${sinPagar || linkPago ? ' boton--contorno' : ''}" href="${enlaceWhatsapp(mensaje)}" target="_blank" rel="noopener">
            ${ICONOS.whatsapp}<span>Escribir por este pedido</span>
          </a>`}
          ${PAGOS_SIMULADOS && pedido.estado === 'pendiente' ? `
            <div class="compra__simulador">
              <p><strong>Prueba:</strong> acá iría Mercado Pago. Elegí cómo termina el pago.</p>
              <button type="button" class="boton-enlace" data-simular="pagado">Aprobado</button>
              <button type="button" class="boton-enlace" data-simular="rechazado">Rechazado</button>
              <button type="button" class="boton-enlace" data-simular="en_revision">En revisión</button>
              <button type="button" class="boton-enlace" data-simular="vencido">Vencido</button>
            </div>` : ''}
        </div>
      </section>`;
  }

  contenedor.addEventListener('click', (evento) => {
    if (evento.target.closest('[data-actualizar]')) actualizar();
    const copiar = evento.target.closest('[data-copiar-alias]');
    if (copiar) {
      navigator.clipboard?.writeText(SITIO.alias).then(() => {
        copiar.innerHTML = ICONOS.listo;
        copiar.setAttribute('aria-label', 'Alias copiado');
        setTimeout(() => {
          copiar.innerHTML = ICONOS.copiar;
          copiar.setAttribute('aria-label', 'Copiar el alias');
        }, 2000);
      }, () => {});
    }
    const simular = evento.target.closest('[data-simular]');
    if (!simular) return;
    resolverPagoDemo(codigo, simular.dataset.simular);
    if (simular.dataset.simular === 'pagado') {
      vaciarConsulta();
      borrador.borrar();
    }
    actualizar();
  }, { signal: control.signal });

  contenedor.innerHTML = '<section class="seccion contenedor vacio"><p role="status">Buscando tu pedido…</p></section>';
  actualizar();

  return {
    titulo: 'Tu pedido · Munay',
    seccion: null,
    limpiar: () => {
      control.abort();
      clearTimeout(espera);
    },
  };
}

const pedidoPendienteEs = (codigo) => pedidoPendiente.leer() === codigo;
