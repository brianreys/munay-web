/**
 * Comprar: datos de contacto, entrega y total, antes de ir a Mercado Pago.
 * No pide crear una cuenta. Ruta: #/comprar
 */

import { nombrePieza, piezasDeConsulta } from '../servicios/consulta.js';
import { cotizarEnvio, iniciarPago, PAGOS_ACTIVOS, PAGOS_SIMULADOS } from '../servicios/pagos.js';
import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';
import { vistaNoEncontrado } from './no-encontrado.js';

const ENTREGAS = [
  { valor: 'tandil', titulo: 'Envío en Tandil', detalle: 'Gratis' },
  { valor: 'retiro', titulo: 'Retiro en Tandil', detalle: 'Coordinamos día y lugar por email' },
  { valor: 'envio', titulo: 'Envío al resto del país', detalle: 'Calculá el costo con tu código postal' },
];

const PROVINCIAS = ['Buenos Aires', 'Capital Federal', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos',
  'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis',
  'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán'];
const formatoFecha = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long' });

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
        <p>Agregá al carrito alguna pieza con stock y volvé a esta página.</p>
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
          <p class="compra__ayuda">Te mandamos la confirmación y las novedades del pedido por email: revisá que esté bien escrito.</p>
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
            ${campo('codigoPostal', 'Código postal', 'maxlength="8" autocomplete="postal-code" pattern="[A-Za-z]?[0-9]{4}([A-Za-z]{3})?" title="4 números, por ejemplo 1425"')}
            ${campo('localidad', 'Localidad', 'maxlength="80" autocomplete="address-level2"')}
            <label class="compra__campo"><span>Provincia</span>
              <select name="provincia" autocomplete="address-level1">
                <option value="">Elegir…</option>${PROVINCIAS.map((p) => `<option>${p}</option>`).join('')}
              </select></label>
            ${campo('documento', 'DNI de quien recibe', 'maxlength="12" inputmode="numeric" pattern="[0-9. ]{7,12}" title="Solo números: lo pide el correo"')}
          </div>
          <div class="compra__envios" data-envios role="status" hidden></div>
          ${campo('nota', 'Aclaraciones (opcional)', 'maxlength="500"')}
        </fieldset>

        <div class="compra__resumen">
          <ul>
            ${piezas.map((p) => `
              <li><span>${p.cantidad > 1 ? `${p.cantidad} × ` : ''}${esc(nombrePieza(p.producto, p.variante))}</span>
                  <span>${formatearPrecio(p.variante.precio * p.cantidad)}</span></li>`).join('')}
            <li><span>Envío</span><span data-envio></span></li>
            <li class="compra__total"><span>Total</span><span data-total>${formatearPrecio(total)}</span></li>
          </ul>
          <p class="compra__error" data-error role="alert" hidden></p>
          <button type="submit" class="boton boton--ancho" data-pagar>${PAGOS_SIMULADOS ? 'Pagar (simulado)' : 'Pagar con Mercado Pago'}</button>
          <p class="detalle__nota">Te apartamos las piezas mientras pagás. Tenés 30 minutos.</p>
          <a class="boton-enlace" href="#/carrito">← Volver al carrito</a>
        </div>
      </form>
    </section>`;

  const formulario = contenedor.querySelector('[data-formulario]');
  const boton = contenedor.querySelector('[data-pagar]');
  const error = contenedor.querySelector('[data-error]');

  /* Envío al resto del país: se cotiza solo cuando están los tres datos del destino */
  let opciones = null; // null = sin calcular · [] = no se pudo (se coordina por email)
  let elegida = null;
  let pedidoDeCosto = 0; // si se cambia el destino mientras calcula, vale solo la última respuesta
  let ultimoDestino = '';
  const cajaEnvios = contenedor.querySelector('[data-envios]');

  async function calcularEnvio(forzar = false) {
    const campos = ['codigoPostal', 'localidad', 'provincia'].map((n) => formulario.elements[n]);
    const [codigoPostal, localidad, provincia] = campos.map((c) => c.value.trim());
    const destino = [codigoPostal, localidad, provincia].join('|').toLowerCase();
    if (destino === ultimoDestino && !forzar) return;
    ultimoDestino = destino;
    opciones = null;
    elegida = null;
    const numero = ++pedidoDeCosto;
    cajaEnvios.innerHTML = '';
    mostrarTotal();
    if (!codigoPostal || !localidad || !provincia || !campos[0].checkValidity()) return;
    cajaEnvios.innerHTML = '<p class="compra__ayuda">Calculando el envío…</p>';
    try {
      const recibidas = await cotizarEnvio(piezas, { codigoPostal, localidad, provincia });
      if (numero !== pedidoDeCosto || signal.aborted) return;
      opciones = recibidas;
      elegida = opciones[0] ?? null;
      cajaEnvios.innerHTML = opciones.length
        ? opciones.map((o, i) => `
            <label class="compra__opcion">
              <input type="radio" name="opcionEnvio" value="${i}" ${i === 0 ? 'checked' : ''} />
              <span><strong>${esc(o.nombre)} · ${o.precio ? formatearPrecio(o.precio) : 'Gratis'}</strong>
                <small>${o.precio ? esc(o.detalle) : 'En Tandil no pagás envío'}${o.llega ? `<br />Llega aprox. el ${formatoFecha.format(new Date(o.llega))}` : ''}</small></span>
            </label>`).join('')
        : '<p class="compra__ayuda">No pudimos calcular el costo para ese destino. Podés comprar igual: <strong>el envío no está incluido en el total</strong> y lo coordinamos por email.</p>';
    } catch (e) {
      if (numero !== pedidoDeCosto || signal.aborted) return;
      cajaEnvios.innerHTML = `<p class="compra__error">${esc(e.message)}</p>
        <button type="button" class="boton-enlace" data-recalcular>Calcular de nuevo</button>`;
    }
    mostrarTotal();
  }
  cajaEnvios.addEventListener('click', (evento) => {
    if (evento.target.closest('[data-recalcular]')) calcularEnvio(true);
  }, { signal });

  function mostrarTotal() {
    const entrega = formulario.elements.entrega.value;
    const costo = entrega === 'envio' ? elegida?.precio ?? 0 : 0;
    contenedor.querySelector('[data-envio]').textContent = entrega === 'retiro' ? 'Retiro'
      : entrega === 'tandil' ? 'Gratis'
        : opciones === null ? 'A calcular'
          : !elegida ? 'A coordinar' : costo ? formatearPrecio(costo) : 'Gratis';
    contenedor.querySelector('[data-total]').textContent = formatearPrecio(total + costo);
  }

  function mostrarEntrega(evento) {
    if (evento?.target.name === 'opcionEnvio') elegida = opciones[Number(evento.target.value)];
    const entrega = formulario.elements.entrega.value;
    contenedor.querySelector('[data-direccion]').hidden = entrega === 'retiro';
    contenedor.querySelector('[data-destino]').hidden = entrega !== 'envio';
    cajaEnvios.hidden = entrega !== 'envio';
    formulario.elements.direccion.required = entrega !== 'retiro';
    for (const nombre of ['localidad', 'provincia', 'codigoPostal', 'documento']) {
      formulario.elements[nombre].required = entrega === 'envio';
      formulario.elements[nombre].disabled = entrega !== 'envio';
    }
    mostrarTotal();
    if (entrega === 'envio') calcularEnvio();
  }
  formulario.addEventListener('change', mostrarEntrega, { signal });
  mostrarEntrega();

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const datos = Object.fromEntries(new FormData(formulario));
    const conEnvio = datos.entrega === 'envio';
    if (conEnvio && opciones === null) {
      error.textContent = 'Esperá a que se calcule el envío y elegí una opción.';
      error.hidden = false;
      return;
    }
    const texto = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Preparando el pago…';
    error.hidden = true;
    try {
      window.location.assign(await iniciarPago(piezas, datos, conEnvio ? elegida : null));
    } catch (e) {
      error.textContent = e.message;
      error.hidden = false;
      if (conEnvio) calcularEnvio(true); // por si cambió el costo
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
