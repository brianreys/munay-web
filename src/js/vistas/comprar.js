/**
 * Comprar: datos de contacto, entrega y total, antes de ir a Mercado Pago.
 * No pide crear una cuenta. Ruta: #/comprar
 *
 * Los errores se muestran debajo de cada campo al salir de él, y al querer
 * pagar se va al primero. Lo escrito se conserva mientras la pestaña esté
 * abierta (ej: si vuelve de Mercado Pago sin pagar).
 */

import { nombrePieza, piezasDeConsulta } from '../servicios/consulta.js';
import { buscarCiudades, existeCalle, localidadesDe, TANDIL } from '../servicios/direcciones.js';
import { borrador, cotizarEnvio, iniciarPago, PAGOS_ACTIVOS, PAGOS_SIMULADOS } from '../servicios/pagos.js';
import { enlaceWhatsapp } from '../utilidades/enlaces.js';
import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';
import {
  codigoPostalCorto, errorDeCalle, errorDeDocumento, errorDeEmail, errorDeNombre, errorDeNumero, errorDeTelefono, sugerirEmail,
} from '../utilidades/validaciones.js';
import { vistaNoEncontrado } from './no-encontrado.js';

const ENTREGAS = [
  { valor: 'envio', titulo: 'Envío a todo el país', detalle: 'Por Correo Argentino, a tu casa o a una sucursal' },
  { valor: 'tandil', titulo: 'Envío en Tandil', detalle: 'Gratis, a tu casa. Te contactaremos para coordinar el envío en un plazo máximo de un día hábil' },
  { valor: 'retiro', titulo: 'Retiro en Tandil', detalle: 'Gratis. Te contactaremos para coordinar el retiro en un plazo máximo de un día hábil' },
];
const formatoFecha = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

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
              ${campo('telefono', 'Teléfono', 'type="tel" maxlength="30" autocomplete="tel" placeholder="249 4123456"')}
            </div>
          </fieldset>

          <fieldset class="compra__grupo">
            <legend>2. Entrega</legend>
            <div class="compra__opciones">
              ${ENTREGAS.map((e) => opcionHtml('entrega', e.valor, e.titulo, e.detalle)).join('')}
            </div>
            <p class="compra__error" data-error-de="entrega" role="alert" hidden></p>

            <div class="compra__grupo" data-destino hidden>
              <div class="compra__fila">
                <div>
                  ${campo('codigoPostal', 'Código postal o ciudad', 'maxlength="60" autocomplete="postal-code" spellcheck="false" placeholder="Ej: 7400 u Olavarría"')}
                  <ul class="compra__ciudades" data-ciudades aria-label="Ciudades encontradas" hidden></ul>
                </div>
                <div class="compra__campo" data-localidad hidden>
                  <label for="compra-localidad">Localidad</label>
                  <select id="compra-localidad" name="localidad" aria-describedby="error-localidad"></select>
                  <p class="compra__error" id="error-localidad" data-error-de="localidad" hidden></p>
                </div>
              </div>
              <div data-otra hidden>${campo('otraLocalidad', '¿Cuál es tu localidad?', 'maxlength="80"')}</div>
              <div data-envios role="status"></div>
            </div>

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
          <button type="submit" class="boton boton--ancho" data-pagar>${PAGOS_SIMULADOS ? 'Ir a pagar (simulado)' : 'Ir a pagar con Mercado Pago'}</button>
          <p class="compra__ayuda">El pago se hace en Mercado Pago: Munay no ve los datos de tu tarjeta. Te apartamos las piezas por 30 minutos.</p>
          <p class="compra__ayuda">Tenés 10 días desde que lo recibís para arrepentirte. Al pagar aceptás los <a href="#/terminos">términos de compra</a>.</p>
          <a class="boton-enlace" href="#/carrito">← Volver al carrito</a>
        </aside>
      </form>
    </section>`;

  const $ = (selector) => contenedor.querySelector(selector);
  const formulario = $('[data-formulario]');
  const campos = formulario.elements;
  const boton = $('[data-pagar]');
  const textoBoton = boton.textContent;
  const cajaEnvios = $('[data-envios]');
  const errorGeneral = $('[data-error]');
  const entrega = () => campos.entrega.value;

  /* ----- Errores por campo ----- */

  const REGLAS = {
    email: errorDeEmail, nombre: errorDeNombre, telefono: errorDeTelefono,
    codigoPostal: () => errorCodigoPostal,
    localidad: (v) => (v ? '' : 'Elegí tu localidad.'),
    otraLocalidad: (v) => (v.trim().length > 2 ? '' : 'Escribí tu localidad.'),
    calle: errorDeCalle, numero: errorDeNumero, documento: errorDeDocumento,
  };
  let errorCodigoPostal = 'Escribí tu código postal o tu ciudad.';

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

  /* ----- Código postal → localidad ----- */

  let localidades = [];
  let cpBuscado = '';

  function localidadElegida() {
    const valor = campos.localidad.value;
    if (valor.startsWith('otra:')) {
      const nombre = campos.otraLocalidad.value.trim();
      return REGLAS.otraLocalidad(nombre) ? null : { nombre, provincia: valor.slice(5) };
    }
    return localidades[Number(valor)] && valor !== '' ? localidades[Number(valor)] : null;
  }

  async function buscarCodigoPostal() {
    const cp = codigoPostalCorto(campos.codigoPostal.value);
    if (cp === cpBuscado) return;
    cpBuscado = cp;
    localidades = [];
    campos.localidad.innerHTML = '';
    $('[data-localidad]').hidden = true;
    $('[data-otra]').hidden = true;
    errorCodigoPostal = 'El código postal son 4 números. También podés buscar por ciudad.';
    mostrarAviso('codigoPostal', '');
    calcularEnvio();
    if (!cp) return;

    errorCodigoPostal = 'Estamos buscando tu localidad. Esperá un segundo.';
    let encontradas;
    try {
      encontradas = await localidadesDe(cp);
    } catch {
      if (cp !== cpBuscado || signal.aborted) return;
      cpBuscado = '';
      errorCodigoPostal = 'No pudimos buscar tu localidad. Revisá internet y volvé a escribir el código.';
      mostrarError('codigoPostal', errorCodigoPostal);
      return;
    }
    if (cp !== cpBuscado || signal.aborted) return;
    errorCodigoPostal = encontradas.length ? '' : `El código postal ${cp} no existe. Revisalo.`;
    mostrarError('codigoPostal', errorCodigoPostal);
    mostrarAviso('codigoPostal', encontradas.length ? '' : `Si estás seguro de que es ese, <a href="${enlaceWhatsapp(`¡Hola! Quiero comprar y la web no reconoce mi código postal, ${cp}.`)}" target="_blank" rel="noopener">escribinos</a>.`);
    if (!encontradas.length) return;

    localidades = encontradas;
    const opcion = (l) => `<option value="${localidades.indexOf(l)}">${esc(l.nombre)}, ${esc(l.provincia)}</option>`;
    const principales = localidades.filter((l) => l.id);
    const otras = localidades.filter((l) => !l.id);
    campos.localidad.innerHTML = `
      ${localidades.length > 1 ? '<option value="">Elegí tu localidad…</option>' : ''}
      ${principales.map(opcion).join('')}
      ${principales.length && otras.length ? `<optgroup label="Barrios y parajes">${otras.map(opcion).join('')}</optgroup>` : otras.map(opcion).join('')}
      ${[...new Set(localidades.map((l) => l.provincia))].map((p) => `<option value="otra:${esc(p)}">Otra localidad de ${esc(p)}</option>`).join('')}`;
    // Si buscó por ciudad, ya se sabe cuál es
    const pedida = localidades.findIndex((l) => l.nombre === ciudadPedida?.nombre && l.provincia === ciudadPedida.provincia);
    if (pedida >= 0) campos.localidad.value = String(pedida);
    $('[data-localidad]').hidden = false;
    mostrarError('localidad', '');
    calcularEnvio();
  }

  /* ----- Ciudad → código postal: el mismo campo acepta el nombre ----- */

  const cajaCiudades = $('[data-ciudades]');
  let ciudadPedida = null;
  let ciudadesHalladas = [];

  function pintarCiudades(lista) {
    ciudadesHalladas = lista;
    cajaCiudades.hidden = !lista.length;
    cajaCiudades.innerHTML = lista.map((c, i) => `
      <li><button type="button" data-ciudad="${i}">${esc(c.nombre)}, ${esc(c.provincia)}
        <small>${c.cp.includes('-') ? 'varios códigos' : `CP ${c.cp}`}</small></button></li>`).join('');
  }

  async function buscarPorCiudad() {
    const texto = campos.codigoPostal.value.trim();
    // "B7400" es un código postal; "Bahía" es una ciudad
    if (!/^[^\d]{3,}/.test(texto)) {
      pintarCiudades([]);
      return;
    }
    let lista = null;
    try {
      lista = await buscarCiudades(texto);
    } catch { /* sin conexión: se avisa abajo */ }
    if (signal.aborted || texto !== campos.codigoPostal.value.trim()) return;
    pintarCiudades(lista ?? []);
    errorCodigoPostal = !lista ? 'No pudimos buscar la ciudad. Escribí tu código postal.'
      : lista.length ? 'Elegí tu ciudad de la lista.' : 'No encontramos esa ciudad. Probá con tu código postal.';
    if (!lista?.length || campos.codigoPostal.getAttribute('aria-invalid') === 'true') mostrarError('codigoPostal', errorCodigoPostal);
  }

  function elegirCiudad(ciudad) {
    ciudadPedida = ciudad;
    pintarCiudades([]);
    const varios = ciudad.cp.includes('-');
    campos.codigoPostal.value = varios ? '' : ciudad.cp;
    mostrarError('codigoPostal', '');
    buscarCodigoPostal();
    if (varios) {
      errorCodigoPostal = `Escribí tu código postal de ${ciudad.nombre}.`;
      mostrarAviso('codigoPostal', `${esc(ciudad.nombre)} tiene varios códigos postales. Escribí el de tu calle. Si no lo sabés, <a href="https://www.correoargentino.com.ar/formularios/cpa" target="_blank" rel="noopener">buscalo en Correo Argentino</a>.`);
      campos.codigoPostal.focus();
    } else {
      campos.localidad.focus();
    }
    guardarBorrador();
  }
  // Que tocar la lista no saque el foco del campo: mostraría un error y correría los botones
  cajaCiudades.addEventListener('mousedown', (evento) => evento.preventDefault(), { signal });
  campos.codigoPostal.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter' || !ciudadesHalladas.length) return;
    evento.preventDefault();
    elegirCiudad(ciudadesHalladas[0]);
  }, { signal });

  /* ----- Costo del envío: se calcula solo al tener la localidad ----- */

  let opciones = null; // null = sin calcular · [] = no se pudo (se coordina por email)
  let elegida = null;
  let numeroDePedido = 0; // si se cambia el destino mientras calcula, vale solo la última respuesta
  let destinoCalculado = '';
  let opcionRecordada = '';

  async function calcularEnvio(forzar = false) {
    const localidad = localidadElegida();
    const destino = localidad ? { codigoPostal: cpBuscado, localidad: localidad.nombre, provincia: localidad.provincia } : null;
    const clave = destino ? Object.values(destino).join('|') : '';
    if (clave === destinoCalculado && !forzar) return;
    destinoCalculado = clave;
    const anterior = elegida?.id ?? opcionRecordada;
    opciones = null;
    elegida = null;
    const numero = ++numeroDePedido;
    cajaEnvios.innerHTML = destino ? '<p class="compra__ayuda">Calculando el envío…</p>' : '';
    mostrarPartes();
    if (!destino) return;
    try {
      const recibidas = await cotizarEnvio(piezas, destino);
      if (numero !== numeroDePedido || signal.aborted) return;
      opciones = recibidas;
      elegida = opciones.find((o) => o.id === anterior) ?? opciones[0] ?? null;
      pintarOpciones();
    } catch (e) {
      if (numero !== numeroDePedido || signal.aborted) return;
      cajaEnvios.innerHTML = `<p class="compra__error">${esc(e.message)}</p>
        <button type="button" class="boton-enlace" data-recalcular>Calcular de nuevo</button>`;
    }
    mostrarPartes();
  }

  function pintarOpciones() {
    cajaEnvios.innerHTML = opciones.length
      ? `<div class="compra__opciones">${opciones.map((o) => opcionHtml(
        'opcionEnvio', o.id, o.nombre,
        [o.precio ? o.detalle : 'Coordinamos día y horario por email', o.llega && `Llega aprox. el ${formatoFecha.format(new Date(o.llega))}`].filter(Boolean),
        o.precio ? formatearPrecio(o.precio) : 'Gratis',
        o === elegida,
      )).join('')}</div>`
      : '<p class="compra__aviso">No pudimos calcular el costo para ese destino. Podés comprar igual: <strong>el envío no está incluido en el total</strong> y te contactaremos para coordinarlo en un plazo máximo de un día hábil.</p>';
  }

  /** Muestra solo lo que hace falta según la entrega, y actualiza el total. */
  function mostrarPartes() {
    const tipo = entrega();
    const conEnvio = tipo === 'envio';
    const aSucursal = conEnvio && elegida?.tipo === 'sucursal';
    $('[data-destino]').hidden = !conEnvio;
    $('[data-direccion]').hidden = !(tipo === 'tandil' || (conEnvio && opciones !== null && !aSucursal));
    $('[data-documento]').hidden = !(conEnvio && opciones !== null && elegida?.id !== 'tandil');
    $('[data-otra]').hidden = !campos.localidad.value.startsWith('otra:');

    const costo = conEnvio ? elegida?.precio ?? 0 : 0;
    $('[data-envio]').textContent = !tipo || (conEnvio && opciones === null) ? 'A calcular'
      : conEnvio && !elegida ? 'A coordinar' : costo ? formatearPrecio(costo) : 'Gratis';
    $('[data-total]').textContent = formatearPrecio(subtotal + costo);
  }

  /* ----- Calle: avisa si no la encuentra, sin impedir la compra ----- */

  let calleRevisada = '';
  async function revisarCalle() {
    const localidad = entrega() === 'tandil' ? TANDIL : localidadElegida();
    const calle = campos.calle.value.trim();
    const clave = `${calle}|${localidad?.id ?? ''}`;
    if (clave === calleRevisada) return;
    calleRevisada = clave;
    mostrarAviso('calle', '');
    if (!localidad?.id || errorDeCalle(calle) || !seUsa('calle')) return;
    if ((await existeCalle(calle, localidad.id)) !== false || clave !== calleRevisada || signal.aborted) return;
    mostrarAviso('calle', `No encontramos esa calle en ${esc(localidad.nombre)}. Fijate que esté bien escrita y sin el número. Si está bien, podés seguir igual.`);
  }

  /* ----- Eventos ----- */

  formulario.addEventListener('input', (evento) => {
    const { name } = evento.target;
    errorGeneral.hidden = true;
    if (name === 'codigoPostal') {
      buscarCodigoPostal();
      buscarPorCiudad();
    }
    if (name === 'email') mostrarAviso('email', '');
    // Con un error a la vista, se corrige mientras escribe
    if (REGLAS[name] && evento.target.getAttribute('aria-invalid') === 'true') revisar(name);
    guardarBorrador();
  }, { signal });

  formulario.addEventListener('change', (evento) => {
    const { name, value } = evento.target;
    if (name === 'opcionEnvio') elegida = opciones.find((o) => o.id === value);
    if (name === 'entrega') mostrarError('entrega', '');
    mostrarPartes();
    if (name === 'localidad' || name === 'otraLocalidad') calcularEnvio();
    if (REGLAS[name] && value) revisar(name);
    if (name === 'email') {
      const sugerido = sugerirEmail(value);
      mostrarAviso('email', sugerido ? `¿Quisiste decir <button type="button" data-corregir="${esc(sugerido)}">${esc(sugerido)}</button>?` : '');
    }
    if (['calle', 'entrega', 'localidad', 'opcionEnvio'].includes(name)) revisarCalle();
    guardarBorrador();
  }, { signal });

  formulario.addEventListener('click', (evento) => {
    if (evento.target.closest('[data-recalcular]')) calcularEnvio(true);
    const ciudad = evento.target.closest('[data-ciudad]');
    if (ciudad) elegirCiudad(ciudadesHalladas[Number(ciudad.dataset.ciudad)]);
    const corregir = evento.target.closest('[data-corregir]');
    if (corregir) {
      campos.email.value = corregir.dataset.corregir;
      mostrarAviso('email', '');
      revisar('email');
      guardarBorrador();
    }
  }, { signal });

  function leerDatos() {
    const localidad = localidadElegida();
    return {
      ...Object.fromEntries(['email', 'nombre', 'telefono', 'calle', 'numero', 'piso', 'documento', 'nota'].map((n) => [n, campos[n].value.trim()])),
      entrega: entrega(),
      codigoPostal: codigoPostalCorto(campos.codigoPostal.value),
      localidad: localidad?.nombre ?? '',
      provincia: localidad?.provincia ?? '',
    };
  }

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (boton.disabled) return;
    errorGeneral.hidden = true;
    const conEnvio = entrega() === 'envio';
    const conError = Object.keys(REGLAS).filter((n) => !revisar(n));
    if (!mostrarError('entrega', entrega() ? '' : 'Elegí cómo querés recibir el pedido.')) conError.push('entrega');
    if (conError.length) {
      errorGeneral.textContent = 'Revisá los datos marcados.';
      errorGeneral.hidden = false;
      const primero = [...campos].find((c) => conError.includes(c.name));
      primero?.focus({ preventScroll: true });
      primero?.closest('.compra__campo, .compra__opciones')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (conEnvio && opciones === null) {
      errorGeneral.textContent = 'Todavía falta calcular el envío. Esperá un momento o tocá «Calcular de nuevo».';
      errorGeneral.hidden = false;
      return;
    }
    boton.disabled = true;
    boton.textContent = 'Preparando el pago…';
    try {
      window.location.assign(await iniciarPago(piezas, leerDatos(), conEnvio ? elegida : null));
    } catch (e) {
      errorGeneral.textContent = e.message;
      errorGeneral.hidden = false;
      if (conEnvio) calcularEnvio(true); // por si cambió el costo
      activarBoton();
    }
  }, { signal });

  function activarBoton() {
    boton.disabled = false;
    boton.textContent = textoBoton;
  }
  // Si vuelve con "atrás" desde Mercado Pago, el navegador puede mostrar la página congelada
  window.addEventListener('pageshow', (evento) => evento.persisted && activarBoton(), { signal });

  /* ----- Recordar lo escrito ----- */

  const RECORDADOS = ['email', 'nombre', 'telefono', 'codigoPostal', 'otraLocalidad', 'calle', 'numero', 'piso', 'documento', 'nota'];
  function guardarBorrador() {
    borrador.guardar({
      ...Object.fromEntries(RECORDADOS.map((n) => [n, campos[n].value])),
      entrega: entrega(), localidad: campos.localidad.value, opcion: elegida?.id ?? opcionRecordada,
    });
  }
  async function recuperarBorrador() {
    const d = borrador.leer();
    if (!d) return;
    for (const n of RECORDADOS) campos[n].value = d[n] ?? '';
    if (d.entrega) campos.entrega.value = d.entrega;
    opcionRecordada = d.opcion ?? '';
    mostrarPartes();
    if (!d.codigoPostal) return;
    await buscarCodigoPostal();
    if (signal.aborted || !d.localidad || !localidades.length) return;
    campos.localidad.value = d.localidad;
    mostrarPartes();
    calcularEnvio();
  }

  mostrarPartes();
  recuperarBorrador();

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
