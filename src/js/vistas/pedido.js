/**
 * Página de un pedido: resultado del pago y seguimiento. Se entra con un
 * código privado (sin contraseña). Ruta: #/pedido/<código>
 */

import { ICONOS } from '../componentes/iconos.js';
import { vaciarConsulta } from '../servicios/consulta.js';
import { consultarPedido, PAGOS_ACTIVOS, PAGOS_SIMULADOS, pedidoPendiente, resolverPagoDemo } from '../servicios/pagos.js';
import { enlaceWhatsapp } from '../utilidades/enlaces.js';
import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';
import { vistaNoEncontrado } from './no-encontrado.js';

const TEXTOS = {
  pendiente: ['Estamos esperando tu pago', 'Si ya pagaste, puede tardar unos minutos en confirmarse. Esta página se actualiza sola.'],
  pagado: ['¡Gracias por tu compra!', 'Recibimos tu pago. Guardá el link de esta página para seguir tu pedido.'],
  preparado: ['Tu pedido está listo', 'Ya está preparado para la entrega.'],
  enviado: ['Tu pedido está en camino', 'Ya lo despachamos.'],
  entregado: ['Pedido entregado', '¡Que lo disfrutes!'],
  vencido: ['El pago no se completó', 'Pasó el tiempo para pagar y las piezas volvieron a estar disponibles. No quedó registrado ningún cobro.'],
  cancelado: ['El pago no se realizó', 'No quedó registrado ningún cobro. Podés volver a intentarlo con otro medio de pago.'],
  revisar: ['Estamos revisando tu pedido', 'Escribinos por WhatsApp y lo resolvemos.'],
};
const ENTREGAS = { tandil: 'Envío en Tandil, gratis', retiro: 'Retiro en Tandil', envio: 'Envío', coordinar: 'Envío a coordinar' };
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
    if (pedido.pagado && pedidoPendienteEs(codigo)) {
      pedidoPendiente.borrar();
      vaciarConsulta();
    }
    if (pedido.estado !== anterior) pintar(pedido);
    anterior = pedido.estado;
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

  function pintar(pedido) {
    const [titulo, texto] = TEXTOS[pedido.estado] ?? TEXTOS.revisar;
    const sinPagar = ['vencido', 'cancelado'].includes(pedido.estado);
    const mensaje = `¡Hola! Escribo por mi pedido #${pedido.numero}.`;
    contenedor.innerHTML = `
      <section class="seccion contenedor compra">
        <header class="seccion__encabezado">
          <p class="sobretitulo">Pedido #${pedido.numero}</p>
          <h1 class="seccion__titulo">${titulo}</h1>
          <p role="status">${texto}</p>
        </header>
        <div class="compra__resumen">
          <ul>
            ${pedido.items.map((i) => `
              <li><span>${i.cantidad > 1 ? `${i.cantidad} × ` : ''}${esc(i.nombre)}${i.variante && i.variante !== 'Único' ? ` (${esc(i.variante)})` : ''}</span>
                  <span>${formatearPrecio(i.precio * i.cantidad)}</span></li>`).join('')}
            <li><span>Entrega</span><span>${esc((pedido.entrega === 'envio' && pedido.envioNombre) || (ENTREGAS[pedido.entrega] ?? ''))}${pedido.envio ? ` · ${formatearPrecio(pedido.envio)}` : ''}</span></li>
            <li class="compra__total"><span>Total</span><span>${formatearPrecio(pedido.total)}</span></li>
          </ul>
          ${sinPagar ? '<a class="boton boton--ancho" href="#/carrito">Volver al carrito</a>' : ''}
          <a class="boton boton--ancho${sinPagar ? ' boton--contorno' : ''}" href="${enlaceWhatsapp(mensaje)}" target="_blank" rel="noopener">
            ${ICONOS.whatsapp}<span>Escribir por este pedido</span>
          </a>
          ${PAGOS_SIMULADOS && pedido.estado === 'pendiente' ? `
            <div class="compra__simulador">
              <p><strong>Prueba:</strong> acá iría Mercado Pago. Elegí cómo termina el pago.</p>
              <button type="button" class="boton-enlace" data-simular="pagado">Aprobado</button>
              <button type="button" class="boton-enlace" data-simular="cancelado">Rechazado</button>
              <button type="button" class="boton-enlace" data-simular="vencido">Vencido</button>
            </div>` : ''}
        </div>
      </section>`;
  }

  contenedor.addEventListener('click', (evento) => {
    if (evento.target.closest('[data-actualizar]')) actualizar();
    const simular = evento.target.closest('[data-simular]');
    if (!simular) return;
    resolverPagoDemo(codigo, simular.dataset.simular);
    if (simular.dataset.simular === 'pagado') vaciarConsulta();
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
