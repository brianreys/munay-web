/**
 * Comprar: datos de contacto, entrega y total, antes de ir a Mercado Pago.
 * No pide crear una cuenta. Ruta: #/comprar
 */

import { nombrePieza, piezasDeConsulta } from '../servicios/consulta.js';
import { iniciarPago, PAGOS_ACTIVOS, PAGOS_SIMULADOS } from '../servicios/pagos.js';
import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';
import { vistaNoEncontrado } from './no-encontrado.js';

const ENTREGAS = [
  { valor: 'tandil', titulo: 'Envío en Tandil', detalle: 'Gratis' },
  { valor: 'retiro', titulo: 'Retiro en Tandil', detalle: 'Coordinamos día y lugar por WhatsApp' },
  { valor: 'coordinar', titulo: 'Envío al resto del país', detalle: 'El costo del envío no está incluido: lo coordinamos por WhatsApp' },
];

/** @type {import('../router.js').Vista} */
export function vistaComprar(contexto) {
  if (!PAGOS_ACTIVOS) return vistaNoEncontrado(contexto);
  const { contenedor, catalogo } = contexto;
  const control = new AbortController();
  const { signal } = control;
  const piezas = piezasDeConsulta(catalogo).filter((p) => p.variante.enStock);

  if (!piezas.length) {
    contenedor.innerHTML = `
      <section class="seccion contenedor vacio">
        <h1 class="seccion__titulo">No hay piezas para comprar</h1>
        <p>Agregá a tu lista alguna pieza con stock y volvé a esta página.</p>
        <a class="boton" href="#/productos">Ver productos</a>
      </section>`;
    return { titulo: 'Comprar · Munay', seccion: null };
  }

  const total = piezas.reduce((suma, p) => suma + p.variante.precio * p.cantidad, 0);
  contenedor.innerHTML = `
    <section class="seccion contenedor compra">
      <header class="seccion__encabezado">
        <p class="sobretitulo">Comprar</p>
        <h1 class="seccion__titulo">Tus datos</h1>
      </header>
      <form class="compra__formulario" data-formulario>
        <fieldset class="compra__grupo">
          <legend>Contacto</legend>
          ${campo('nombre', 'Nombre y apellido', 'required minlength="3" maxlength="100" autocomplete="name"')}
          ${campo('email', 'Email', 'type="email" required maxlength="128" autocomplete="email" inputmode="email"')}
          ${campo('telefono', 'Teléfono (con código de área)', 'type="tel" required maxlength="30" autocomplete="tel"')}
          <label class="compra__opcion">
            <input type="checkbox" name="avisarWhatsapp" checked />
            <span>Quiero recibir las novedades de mi pedido por WhatsApp</span>
          </label>
        </fieldset>

        <fieldset class="compra__grupo">
          <legend>Entrega</legend>
          ${ENTREGAS.map((e, i) => `
            <label class="compra__opcion">
              <input type="radio" name="entrega" value="${e.valor}" ${i === 0 ? 'checked' : ''} />
              <span><strong>${e.titulo}</strong><small>${e.detalle}</small></span>
            </label>`).join('')}
          <div data-direccion>${campo('direccion', 'Calle, número y departamento', 'maxlength="200" autocomplete="street-address"')}</div>
          <div class="compra__fila" data-destino hidden>
            ${campo('localidad', 'Localidad', 'maxlength="80" autocomplete="address-level2"')}
            ${campo('provincia', 'Provincia', 'maxlength="60" autocomplete="address-level1"')}
            ${campo('codigoPostal', 'Código postal', 'maxlength="10" autocomplete="postal-code"')}
          </div>
          ${campo('nota', 'Aclaraciones (opcional)', 'maxlength="500"')}
        </fieldset>

        <div class="compra__resumen">
          <ul>
            ${piezas.map((p) => `
              <li><span>${p.cantidad > 1 ? `${p.cantidad} × ` : ''}${esc(nombrePieza(p.producto, p.variante))}</span>
                  <span>${formatearPrecio(p.variante.precio * p.cantidad)}</span></li>`).join('')}
            <li><span>Envío</span><span data-envio></span></li>
            <li class="compra__total"><span>Total</span><span>${formatearPrecio(total)}</span></li>
          </ul>
          <p class="compra__error" data-error role="alert" hidden></p>
          <button type="submit" class="boton boton--ancho" data-pagar>${PAGOS_SIMULADOS ? 'Pagar (simulado)' : 'Pagar con Mercado Pago'}</button>
          <p class="detalle__nota">Te apartamos las piezas mientras pagás. Tenés 30 minutos.</p>
          <a class="boton-enlace" href="#/consulta">← Volver a mi lista</a>
        </div>
      </form>
    </section>`;

  const formulario = contenedor.querySelector('[data-formulario]');
  const boton = contenedor.querySelector('[data-pagar]');
  const error = contenedor.querySelector('[data-error]');

  function mostrarEntrega() {
    const entrega = formulario.elements.entrega.value;
    contenedor.querySelector('[data-direccion]').hidden = entrega === 'retiro';
    contenedor.querySelector('[data-destino]').hidden = entrega !== 'coordinar';
    formulario.elements.direccion.required = entrega !== 'retiro';
    for (const nombre of ['localidad', 'provincia', 'codigoPostal']) {
      formulario.elements[nombre].required = entrega === 'coordinar';
    }
    contenedor.querySelector('[data-envio]').textContent = { tandil: 'Gratis', retiro: 'Retiro', coordinar: 'A coordinar' }[entrega];
  }
  formulario.addEventListener('change', mostrarEntrega, { signal });
  mostrarEntrega();

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const datos = Object.fromEntries(new FormData(formulario));
    datos.avisarWhatsapp = formulario.elements.avisarWhatsapp.checked;
    const texto = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Preparando el pago…';
    error.hidden = true;
    try {
      window.location.assign(await iniciarPago(piezas, datos));
    } catch (e) {
      error.textContent = e.message;
      error.hidden = false;
      boton.disabled = false;
      boton.textContent = texto;
    }
  }, { signal });

  // Si vuelve con "atrás" desde Mercado Pago, el navegador puede mostrar la página congelada
  window.addEventListener('pageshow', (evento) => {
    if (!evento.persisted) return;
    boton.disabled = false;
    boton.textContent = 'Pagar con Mercado Pago';
  }, { signal });

  return { titulo: 'Comprar · Munay', seccion: null, limpiar: () => control.abort() };
}

function campo(nombre, etiqueta, atributos = '') {
  return `<label class="compra__campo"><span>${etiqueta}</span><input name="${nombre}" ${atributos} /></label>`;
}
