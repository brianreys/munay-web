/**
 * Comprar: datos de contacto, entrega, medio de pago y total. Con Mercado Pago
 * se sigue ahí; con transferencia o efectivo el pedido queda hecho y se cobra después.
 * No pide crear una cuenta. Ruta: #/comprar
 *
 * Los errores se muestran debajo de cada campo al salir de él, y al querer
 * pagar se va al primero. Lo escrito se conserva mientras la pestaña esté
 * abierta (ej: si vuelve de Mercado Pago sin pagar). El destino es el mismo que se
 * haya cargado en un producto (componentes/destino.js).
 */

import { nombrePieza, piezasDeConsulta } from '../servicios/consulta.js';
import { CP_TANDIL, crearDestino } from '../componentes/destino.js';
import { A_COORDINAR, entregasHtml, RETIRO_TANDIL } from '../componentes/entregas.js';
import { ICONOS } from '../componentes/iconos.js';
import { SITIO } from '../../config.js';
import { existeCalle } from '../servicios/direcciones.js';
import { borrador, cotizarEnvio, iniciarPago, PAGOS_ACTIVOS, PAGOS_SIMULADOS } from '../servicios/pagos.js';
import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';
import {
  errorDeCalle, errorDeDocumento, errorDeEmail, errorDeNombre, errorDeNumero, errorDeTelefono, sugerirEmail,
} from '../utilidades/validaciones.js';
import { vistaNoEncontrado } from './no-encontrado.js';

const MEDIOS = [
  { valor: 'mercadopago', titulo: 'Mercado Pago', detalle: 'Tarjeta de crédito, débito o dinero en cuenta' },
  { valor: 'transferencia', titulo: 'Transferencia', detalle: `Al alias ${SITIO.alias}. Después nos mandás el comprobante` },
  { valor: 'efectivo', titulo: 'Efectivo', detalle: 'Solo para retiro en Tandil' },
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
        <p>Agregá al carrito alguna pieza con stock y volvé a esta página.</p>
        <a class="boton" href="#/productos">Ver productos</a>
      </section>`;
    return { titulo: 'Comprar · Munay', seccion: null };
  }

  const subtotal = piezas.reduce((suma, p) => suma + p.variante.precio * p.cantidad, 0);
  contenedor.innerHTML = `
    <section class="seccion contenedor compra compra--ancha">
      <header class="seccion__encabezado">
        <ol class="compra__pasos" aria-label="Pasos de la compra">
          <li><a href="#/carrito">Carrito</a></li><li aria-current="step">Tus datos</li><li>Pago</li>
        </ol>
        <h1 class="seccion__titulo">Finalizar compra</h1>
      </header>
      <form class="compra__formulario" data-formulario novalidate>
        <div class="compra__datos">
          <fieldset class="compra__grupo">
            <legend>1. Contacto</legend>
            ${campo('email', 'Email', 'type="email" maxlength="128" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false"', 'Acá te mandamos la confirmación y las novedades del pedido.')}
            <div class="compra__fila">
              ${campo('nombre', 'Nombre y apellido', 'maxlength="100" autocomplete="name"')}
              ${campo('telefono', 'Teléfono', 'type="tel" maxlength="30" autocomplete="tel"')}
            </div>
          </fieldset>

          <fieldset class="compra__grupo">
            <legend>2. Entrega</legend>
            <div data-destino></div>
            <div data-envios role="status"></div>
            <p class="compra__error" data-error-de="opcionEnvio" role="alert" hidden></p>

            <div class="compra__grupo" data-direccion hidden>
              ${campo('calle', 'Calle', 'maxlength="100" autocomplete="address-line1"')}
              <div class="compra__fila compra__fila--corta">
                ${campo('numero', 'Número', 'maxlength="15"')}
                ${campo('piso', 'Piso y depto. (opcional)', 'maxlength="40" autocomplete="address-line2"')}
              </div>
            </div>
            <div data-documento hidden>
              ${campo('documento', 'DNI de quien recibe', 'maxlength="12" inputmode="numeric"', 'El correo lo pide para entregar el paquete.')}
            </div>
            ${campo('nota', 'Aclaraciones (opcional)', 'maxlength="500"')}
          </fieldset>

          <fieldset class="compra__grupo">
            <legend>3. Pago</legend>
            <div class="compra__opciones">
              ${MEDIOS.map((m, i) => opcionHtml('medio', m.valor, m.titulo, m.detalle, '', !i)).join('')}
            </div>
          </fieldset>
        </div>

        <aside class="compra__resumen" aria-label="Resumen de la compra">
          <h2>Tu pedido</h2>
          <ul>
            ${piezas.map(piezaHtml).join('')}
            <li><span>Subtotal</span><span>${formatearPrecio(subtotal)}</span></li>
            <li><span>Envío</span><span data-envio></span></li>
            <li class="compra__total"><span>Total</span><span data-total></span></li>
          </ul>
          <p class="compra__error" data-error role="alert" hidden></p>
          <button type="submit" class="boton boton--ancho" data-pagar></button>
          <p class="compra__mercadopago" data-mercadopago>${ICONOS.mercadoPago}<span>Te llevaremos a Mercado Pago</span></p>
          <a class="boton-enlace" href="#/carrito">← Volver al carrito</a>
        </aside>
      </form>
    </section>`;

  const $ = (selector) => contenedor.querySelector(selector);
  const formulario = $('[data-formulario]');
  const campos = formulario.elements;
  const boton = $('[data-pagar]');
  const cajaEnvios = $('[data-envios]');
  const errorGeneral = $('[data-error]');
  const medio = () => campos.medio.value;

  /* ----- Errores por campo ----- */

  const REGLAS = {
    email: errorDeEmail, nombre: errorDeNombre, telefono: errorDeTelefono,
    calle: errorDeCalle, numero: errorDeNumero, documento: errorDeDocumento,
  };

  /** Los campos que cuentan son los que se ven. */
  const seUsa = (nombre) => !campos[nombre].closest('[hidden]');

  function mostrarError(nombre, mensaje) {
    const caja = $(`[data-error-de="${nombre}"]`);
    caja.textContent = mensaje;
    caja.hidden = !mensaje;
    if (campos[nombre] instanceof HTMLElement) campos[nombre].setAttribute('aria-invalid', String(Boolean(mensaje)));
    return !mensaje;
  }
  const revisar = (nombre) => mostrarError(nombre, seUsa(nombre) ? REGLAS[nombre](campos[nombre].value) : '');

  function mostrarAviso(nombre, html) {
    const caja = $(`[data-aviso-de="${nombre}"]`);
    caja.innerHTML = html;
    caja.hidden = !html;
  }

  /* ----- Entrega: las opciones del destino y, siempre, el retiro en Tandil ----- */

  let destino = null;
  let opciones = null; // las del correo · null = sin calcular
  let elegida = null;
  let numeroDePedido = 0; // si se cambia el destino mientras calcula, vale solo la última respuesta
  let recordada = borrador.leer()?.opcion ?? '';
  let eligioSola = false; // el retiro se marcó por ser la única opción, no porque lo hayan elegido

  function pintarOpciones(aviso = '') {
    const lista = [...(opciones ?? []), RETIRO_TANDIL];
    elegida = lista.find((o) => o.id === recordada) ?? null;
    cajaEnvios.innerHTML = aviso + entregasHtml(lista, { elegir: true, elegida: elegida?.id });
    mostrarPartes();
  }

  async function calcularEnvio() {
    const numero = ++numeroDePedido;
    opciones = null;
    if (destino && eligioSola) {
      recordada = '';
      eligioSola = false;
    }
    if (!destino || destino.codigoPostal === CP_TANDIL) {
      if (destino && recordada !== RETIRO_TANDIL.id) {
        recordada = RETIRO_TANDIL.id;
        eligioSola = true;
      }
      pintarOpciones();
      return;
    }
    pintarOpciones('<p class="compra__ayuda">Calculando el envío…</p>');
    try {
      const recibidas = await cotizarEnvio(piezas, destino);
      if (numero !== numeroDePedido || signal.aborted) return;
      opciones = recibidas.length ? recibidas : [A_COORDINAR];
      pintarOpciones();
    } catch (e) {
      if (numero !== numeroDePedido || signal.aborted) return;
      pintarOpciones(`<p class="compra__error">${esc(e.message)}</p>
        <button type="button" class="boton-enlace" data-recalcular>Calcular de nuevo</button>`);
    }
  }

  /** Muestra solo lo que hace falta según la entrega y el pago, y actualiza el total. */
  function mostrarPartes() {
    const conEnvio = Boolean(elegida) && elegida !== RETIRO_TANDIL;
    $('[data-direccion]').hidden = !conEnvio || elegida.tipo === 'sucursal';
    $('[data-documento]').hidden = !conEnvio;

    // Efectivo: solo si retira en Tandil
    const efectivo = [...campos.medio].find((r) => r.value === 'efectivo');
    efectivo.disabled = elegida !== RETIRO_TANDIL;
    if (efectivo.disabled && efectivo.checked) campos.medio.value = 'mercadopago';
    const conMercadoPago = medio() === 'mercadopago';
    $('[data-mercadopago]').hidden = !conMercadoPago;
    if (!boton.disabled) boton.textContent = !conMercadoPago ? 'Finalizar compra' : PAGOS_SIMULADOS ? 'Ir a pagar (simulado)' : 'Ir a pagar';

    $('[data-envio]').textContent = !elegida ? 'A calcular'
      : elegida.precio === null ? 'A coordinar' : elegida.precio ? formatearPrecio(elegida.precio) : 'Gratis';
    $('[data-total]').textContent = formatearPrecio(subtotal + (elegida?.precio ?? 0));
  }

  /* ----- Calle: avisa si no la encuentra, sin impedir la compra ----- */

  let calleRevisada = '';
  async function revisarCalle() {
    const calle = campos.calle.value.trim();
    const clave = `${calle}|${destino?.id ?? ''}`;
    if (clave === calleRevisada) return;
    calleRevisada = clave;
    mostrarAviso('calle', '');
    if (!destino?.id || errorDeCalle(calle) || !seUsa('calle')) return;
    if ((await existeCalle(calle, destino.id)) !== false || clave !== calleRevisada || signal.aborted) return;
    mostrarAviso('calle', `No encontramos esa calle en ${esc(destino.localidad)}. Fijate que esté bien escrita y sin el número. Si está bien, podés seguir igual.`);
  }

  /* ----- Eventos ----- */

  formulario.addEventListener('input', (evento) => {
    const { name } = evento.target;
    errorGeneral.hidden = true;
    if (name === 'email') mostrarAviso('email', '');
    // Con un error a la vista, se corrige mientras escribe
    if (REGLAS[name] && evento.target.getAttribute('aria-invalid') === 'true') revisar(name);
    guardarBorrador();
  }, { signal });

  formulario.addEventListener('change', (evento) => {
    const { name, value } = evento.target;
    if (name === 'opcionEnvio') {
      recordada = value;
      eligioSola = false;
      elegida = [...(opciones ?? []), RETIRO_TANDIL].find((o) => o.id === value);
      mostrarError('opcionEnvio', '');
    }
    mostrarPartes();
    if (REGLAS[name] && value) revisar(name);
    if (name === 'email') {
      const sugerido = sugerirEmail(value);
      mostrarAviso('email', sugerido ? `¿Quisiste decir <button type="button" data-corregir="${esc(sugerido)}">${esc(sugerido)}</button>?` : '');
    }
    if (['calle', 'opcionEnvio'].includes(name)) revisarCalle();
    guardarBorrador();
  }, { signal });

  formulario.addEventListener('click', (evento) => {
    if (evento.target.closest('[data-recalcular]')) calcularEnvio();
    const corregir = evento.target.closest('[data-corregir]');
    if (corregir) {
      campos.email.value = corregir.dataset.corregir;
      mostrarAviso('email', '');
      revisar('email');
      guardarBorrador();
    }
  }, { signal });

  function leerDatos() {
    const conEnvio = elegida !== RETIRO_TANDIL;
    return {
      ...Object.fromEntries(['email', 'nombre', 'telefono', 'calle', 'numero', 'piso', 'documento', 'nota'].map((n) => [n, campos[n].value.trim()])),
      entrega: conEnvio ? 'envio' : 'retiro',
      codigoPostal: conEnvio ? destino.codigoPostal : '',
      localidad: conEnvio ? destino.localidad : '',
      provincia: conEnvio ? destino.provincia : '',
    };
  }

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (boton.disabled) return;
    errorGeneral.hidden = true;
    const conError = Object.keys(REGLAS).filter((n) => !revisar(n));
    const faltaDestino = !elegida && !destino;
    if (!mostrarError('opcionEnvio', elegida ? '' : destino ? 'Elegí cómo querés recibir el pedido.' : 'Escribí tu código postal o elegí el retiro en Tandil.')) conError.push('opcionEnvio');
    if (faltaDestino) elDestino.revisar();
    if (conError.length) {
      errorGeneral.textContent = 'Revisá los datos marcados.';
      errorGeneral.hidden = false;
      const primero = [...campos].find((c) => conError.includes(c.name));
      if (faltaDestino && primero?.name === 'opcionEnvio') {
        elDestino.enfocar();
        return;
      }
      primero?.focus({ preventScroll: true });
      primero?.closest('.compra__campo, .entregas')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    boton.disabled = true;
    boton.textContent = medio() === 'mercadopago' ? 'Preparando el pago…' : 'Registrando tu pedido…';
    try {
      window.location.assign(await iniciarPago(piezas, leerDatos(), [RETIRO_TANDIL, A_COORDINAR].includes(elegida) ? null : elegida, medio()));
    } catch (e) {
      errorGeneral.textContent = e.message;
      errorGeneral.hidden = false;
      activarBoton();
      if (elegida !== RETIRO_TANDIL) calcularEnvio(); // por si cambió el costo
    }
  }, { signal });

  function activarBoton() {
    boton.disabled = false;
    mostrarPartes();
  }
  // Si vuelve con "atrás" desde Mercado Pago, el navegador puede mostrar la página congelada
  window.addEventListener('pageshow', (evento) => evento.persisted && activarBoton(), { signal });

  /* ----- Recordar lo escrito ----- */

  const RECORDADOS = ['email', 'nombre', 'telefono', 'calle', 'numero', 'piso', 'documento', 'nota'];
  function guardarBorrador() {
    borrador.guardar({
      ...Object.fromEntries(RECORDADOS.map((n) => [n, campos[n].value])),
      medio: medio(), opcion: recordada,
    });
  }
  function recuperarBorrador() {
    const d = borrador.leer();
    if (!d) return;
    for (const n of RECORDADOS) campos[n].value = d[n] ?? '';
    if (d.medio) campos.medio.value = d.medio;
  }

  recuperarBorrador();
  const elDestino = crearDestino($('[data-destino]'), {
    signal,
    alCambiar(nuevo) {
      destino = nuevo;
      mostrarError('opcionEnvio', '');
      calcularEnvio();
      revisarCalle();
    },
  });
  calcularEnvio();

  return { titulo: 'Finalizar compra · Munay', seccion: null, limpiar: () => control.abort() };
}

/** Campo con su etiqueta arriba y, debajo, la ayuda, el error y un aviso que no impide seguir. */
function campo(nombre, etiqueta, atributos = '', ayuda = '') {
  return `
    <div class="compra__campo">
      <label for="compra-${nombre}">${etiqueta}</label>
      <input id="compra-${nombre}" name="${nombre}" ${atributos} aria-describedby="error-${nombre}${ayuda ? ` ayuda-${nombre}` : ''}" />
      <p class="compra__error" id="error-${nombre}" data-error-de="${nombre}" hidden></p>
      <p class="compra__aviso" data-aviso-de="${nombre}" role="status" hidden></p>
      ${ayuda ? `<p class="compra__ayuda" id="ayuda-${nombre}">${ayuda}</p>` : ''}
    </div>`;
}

function opcionHtml(nombre, valor, titulo, detalle, precio = '', elegida = false) {
  return `
    <label class="compra__opcion">
      <input type="radio" name="${nombre}" value="${esc(valor)}" ${elegida ? 'checked' : ''} />
      <span><strong>${esc(titulo)}</strong>${[detalle].flat().map((d) => `<small>${esc(d)}</small>`).join('')}</span>
      ${precio ? `<span class="compra__precio">${precio}</span>` : ''}
    </label>`;
}

function piezaHtml({ producto, variante, cantidad }) {
  const foto = producto.fotos.find((f) => f.varianteId === variante.id) ?? producto.fotos[0];
  return `
    <li class="compra__pieza">
      ${foto ? `<img src="${esc(foto.urlMini ?? foto.url)}" alt="" width="56" height="56" />` : ''}
      <span>${esc(nombrePieza(producto, variante))}${cantidad > 1 ? `<small>${cantidad} unidades</small>` : ''}</span>
      <span>${formatearPrecio(variante.precio * cantidad)}</span>
    </li>`;
}
