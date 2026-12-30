/**
 * "¿A dónde lo mandamos?": código postal o ciudad, y localidad. Lo usan la
 * página de cada producto y la compra. Lo último que se eligió queda guardado
 * en el navegador y aparece ya cargado en las dos.
 */

import { buscarCiudades, localidadesDe } from '../servicios/direcciones.js';
import { enlaceWhatsapp } from '../utilidades/enlaces.js';
import { esc } from '../utilidades/html.js';
import { codigoPostalCorto } from '../utilidades/validaciones.js';

export const CP_TANDIL = '7000';
const CLAVE = 'munay-destino';

const memoria = {
  leer() {
    try { return JSON.parse(localStorage.getItem(CLAVE)); } catch { return null; }
  },
  guardar(destino) {
    try { localStorage.setItem(CLAVE, JSON.stringify(destino)); } catch { /* sin almacenamiento */ }
  },
};

const destinoHtml = (etiqueta, ejemplo) => `
  <p class="destino__elegido" data-elegido hidden>
    <span>Entregas para <strong data-lugar></strong></span>
    <button type="button" class="boton-enlace" data-cambiar>Cambiar</button>
  </p>
  <div class="destino" data-campos>
  <div class="compra__fila">
    <div>
      <div class="compra__campo">
        <label for="destino-cp">${esc(etiqueta)}</label>
        <input id="destino-cp" name="codigoPostal" maxlength="60" autocomplete="postal-code" spellcheck="false"
               placeholder="${esc(ejemplo)}" aria-describedby="destino-error" />
        <p class="compra__error" id="destino-error" data-error-cp role="alert" hidden></p>
        <p class="compra__aviso" data-aviso-cp hidden></p>
      </div>
      <ul class="compra__ciudades" data-ciudades aria-label="Ciudades encontradas" hidden></ul>
    </div>
    <div class="compra__campo" data-localidad hidden>
      <label for="destino-localidad">Localidad</label>
      <select id="destino-localidad" name="localidad" aria-describedby="destino-error-localidad"></select>
      <p class="compra__error" id="destino-error-localidad" data-error-localidad role="alert" hidden></p>
    </div>
  </div>
  <div class="compra__campo" data-otra hidden>
    <label for="destino-otra">¿Cuál es tu localidad?</label>
    <input id="destino-otra" name="otraLocalidad" maxlength="80" aria-describedby="destino-error-otra" />
    <p class="compra__error" id="destino-error-otra" data-error-otra role="alert" hidden></p>
  </div>
  </div>`;

/**
 * @param {HTMLElement} caja
 * @param {{ signal: AbortSignal, alCambiar: (destino: Object|null) => void }} opciones
 *   `alCambiar` recibe { codigoPostal, localidad, provincia, id } o null (falta completar)
 * @returns {{ revisar: () => boolean, enfocar: () => void }}  revisar: muestra qué falta; true = está completo
 */
export function crearDestino(caja, { signal, alCambiar, etiqueta = 'Código postal o ciudad', ejemplo = 'Ej: 7400 u Olavarría' }) {
  caja.innerHTML = destinoHtml(etiqueta, ejemplo);
  const $ = (selector) => caja.querySelector(selector);
  const campoCp = $('[name="codigoPostal"]');
  const campoLocalidad = $('[name="localidad"]');
  const campoOtra = $('[name="otraLocalidad"]');
  const cajaCiudades = $('[data-ciudades]');

  let localidades = [];
  let cpBuscado = '';
  let errorCp = 'Escribí tu código postal o tu ciudad.';
  let pedida = null; // la ciudad elegida por nombre, o la recordada
  let ciudades = [];
  let informado = 'null';

  const errorDeOtra = () => (campoOtra.value.trim().length > 2 ? '' : 'Escribí tu localidad.');

  function mostrarError(cual, campo, mensaje) {
    const parrafo = $(`[data-error-${cual}]`);
    parrafo.textContent = mensaje;
    parrafo.hidden = !mensaje;
    campo.setAttribute('aria-invalid', String(Boolean(mensaje)));
    return !mensaje;
  }
  const mostrarErrorCp = () => mostrarError('cp', campoCp, errorCp);

  function mostrarAviso(html) {
    $('[data-aviso-cp]').innerHTML = html;
    $('[data-aviso-cp]').hidden = !html;
  }

  function leer() {
    // En Tandil no hay envío: no hace falta elegir la localidad
    if (cpBuscado === CP_TANDIL && localidades.length) return { codigoPostal: CP_TANDIL, localidad: 'Tandil', provincia: 'Buenos Aires' };
    const valor = campoLocalidad.value;
    if (valor.startsWith('otra:')) {
      return errorDeOtra() ? null : { codigoPostal: cpBuscado, localidad: campoOtra.value.trim(), provincia: valor.slice(5) };
    }
    const l = valor === '' ? null : localidades[Number(valor)];
    return l ? { codigoPostal: cpBuscado, localidad: l.nombre, provincia: l.provincia, id: l.id } : null;
  }

  function informar() {
    const destino = leer();
    const clave = JSON.stringify(destino);
    if (clave === informado) return;
    informado = clave;
    if (destino) memoria.guardar(destino);
    alCambiar(destino);
  }

  /** Con el destino completo, los campos se cierran y queda "Entregas para … · Cambiar". */
  function cerrar() {
    const destino = leer();
    if (!destino) return;
    const conFoco = caja.contains(document.activeElement);
    $('[data-lugar]').textContent = `${destino.localidad} (CP ${destino.codigoPostal})`;
    $('[data-campos]').hidden = true;
    $('[data-elegido]').hidden = false;
    if (conFoco) $('[data-cambiar]').focus({ preventScroll: true });
  }
  function abrir() {
    $('[data-elegido]').hidden = true;
    $('[data-campos]').hidden = false;
    campoCp.focus();
    campoCp.select();
  }

  /* ----- Código postal → localidad ----- */

  async function buscarCodigoPostal() {
    const cp = codigoPostalCorto(campoCp.value);
    if (cp === cpBuscado) return;
    cpBuscado = cp;
    localidades = [];
    campoLocalidad.innerHTML = '';
    $('[data-localidad]').hidden = true;
    $('[data-otra]').hidden = true;
    errorCp = 'El código postal son 4 números. También podés buscar por ciudad.';
    mostrarAviso('');
    informar();
    if (!cp) return;

    errorCp = 'Estamos buscando tu localidad. Esperá un segundo.';
    let encontradas;
    try {
      encontradas = await localidadesDe(cp);
    } catch {
      if (cp !== cpBuscado || signal.aborted) return;
      cpBuscado = '';
      errorCp = 'No pudimos buscar tu localidad. Revisá internet y volvé a escribir el código.';
      mostrarErrorCp();
      return;
    }
    if (cp !== cpBuscado || signal.aborted) return;
    errorCp = encontradas.length ? '' : `El código postal ${cp} no existe. Revisalo.`;
    mostrarErrorCp();
    if (!encontradas.length) {
      mostrarAviso(`Si estás seguro de que es ese, <a href="${enlaceWhatsapp(`¡Hola! Quiero comprar y la web no reconoce mi código postal, ${cp}.`)}" target="_blank" rel="noopener">escribinos</a>.`);
      return;
    }

    localidades = encontradas;
    if (cp === CP_TANDIL) {
      informar();
      cerrar();
      return;
    }
    const opcion = (l) => `<option value="${localidades.indexOf(l)}">${esc(l.nombre)}, ${esc(l.provincia)}</option>`;
    const principales = localidades.filter((l) => l.id);
    const otras = localidades.filter((l) => !l.id);
    campoLocalidad.innerHTML = `
      ${localidades.length > 1 ? '<option value="">Elegí tu localidad…</option>' : ''}
      ${principales.map(opcion).join('')}
      ${principales.length && otras.length ? `<optgroup label="Barrios y parajes">${otras.map(opcion).join('')}</optgroup>` : otras.map(opcion).join('')}
      ${[...new Set(localidades.map((l) => l.provincia))].map((p) => `<option value="otra:${esc(p)}">Otra localidad de ${esc(p)}</option>`).join('')}`;
    // Si buscó por ciudad (o es lo recordado), ya se sabe cuál es
    const indice = localidades.findIndex((l) => l.nombre === pedida?.nombre && l.provincia === pedida.provincia);
    if (indice >= 0) campoLocalidad.value = String(indice);
    else if (pedida?.recordada && localidades.some((l) => l.provincia === pedida.provincia)) {
      campoLocalidad.value = `otra:${pedida.provincia}`;
      campoOtra.value = pedida.nombre;
    }
    pedida = null;
    $('[data-localidad]').hidden = false;
    $('[data-otra]').hidden = !campoLocalidad.value.startsWith('otra:');
    mostrarError('localidad', campoLocalidad, '');
    informar();
    cerrar();
  }

  /* ----- Ciudad → código postal: el mismo campo acepta el nombre ----- */

  function pintarCiudades(lista) {
    ciudades = lista;
    cajaCiudades.hidden = !lista.length;
    cajaCiudades.innerHTML = lista.map((c, i) => `
      <li><button type="button" data-ciudad="${i}">${esc(c.nombre)}, ${esc(c.provincia)}
        <small>${c.cp.includes('-') ? 'varios códigos' : `CP ${c.cp}`}</small></button></li>`).join('');
  }

  async function buscarPorCiudad() {
    const texto = campoCp.value.trim();
    // "B7400" es un código postal; "Bahía" es una ciudad
    if (!/^[^\d]{3,}/.test(texto)) {
      pintarCiudades([]);
      return;
    }
    let lista = null;
    try {
      lista = await buscarCiudades(texto);
    } catch { /* sin conexión: se avisa abajo */ }
    if (signal.aborted || texto !== campoCp.value.trim()) return;
    pintarCiudades(lista ?? []);
    errorCp = !lista ? 'No pudimos buscar la ciudad. Escribí tu código postal.'
      : lista.length ? 'Elegí tu ciudad de la lista.' : 'No encontramos esa ciudad. Probá con tu código postal.';
    if (!lista?.length || campoCp.getAttribute('aria-invalid') === 'true') mostrarErrorCp();
  }

  function elegirCiudad(ciudad) {
    pedida = ciudad;
    pintarCiudades([]);
    const varios = ciudad.cp.includes('-');
    campoCp.value = varios ? '' : ciudad.cp;
    mostrarError('cp', campoCp, '');
    buscarCodigoPostal();
    if (!varios) return;
    errorCp = `Escribí tu código postal de ${ciudad.nombre}.`;
    mostrarAviso(`${esc(ciudad.nombre)} tiene varios códigos postales. Escribí el de tu calle. Si no lo sabés, <a href="https://www.correoargentino.com.ar/formularios/cpa" target="_blank" rel="noopener">buscalo en Correo Argentino</a>.`);
    campoCp.focus();
  }

  /* ----- Eventos ----- */

  // Que tocar la lista no saque el foco del campo: mostraría un error y correría los botones
  cajaCiudades.addEventListener('mousedown', (evento) => evento.preventDefault(), { signal });
  cajaCiudades.addEventListener('click', (evento) => {
    const boton = evento.target.closest('[data-ciudad]');
    if (boton) elegirCiudad(ciudades[Number(boton.dataset.ciudad)]);
  }, { signal });
  campoCp.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter' || !ciudades.length) return;
    evento.preventDefault();
    elegirCiudad(ciudades[0]);
  }, { signal });
  campoCp.addEventListener('input', () => {
    if (campoCp.getAttribute('aria-invalid') === 'true') mostrarError('cp', campoCp, '');
    buscarCodigoPostal();
    buscarPorCiudad();
  }, { signal });
  campoCp.addEventListener('change', () => campoCp.value && mostrarErrorCp(), { signal });
  campoLocalidad.addEventListener('change', () => {
    $('[data-otra]').hidden = !campoLocalidad.value.startsWith('otra:');
    mostrarError('localidad', campoLocalidad, '');
    informar();
    if (!conTeclado) cerrar();
  }, { signal });
  // Con el teclado, cada flecha cambia la localidad: se cierra recién al salir del campo
  let conTeclado = false;
  campoLocalidad.addEventListener('keydown', () => { conTeclado = true; }, { signal });
  campoLocalidad.addEventListener('pointerdown', () => { conTeclado = false; }, { signal });
  campoLocalidad.addEventListener('blur', () => conTeclado && !campoLocalidad.value.startsWith('otra:') && cerrar(), { signal });
  $('[data-cambiar]').addEventListener('click', abrir, { signal });
  campoOtra.addEventListener('change', () => {
    mostrarError('otra', campoOtra, errorDeOtra());
    informar();
    cerrar();
  }, { signal });

  const guardado = memoria.leer();
  if (codigoPostalCorto(guardado?.codigoPostal ?? '')) {
    pedida = { nombre: guardado.localidad, provincia: guardado.provincia, recordada: true };
    campoCp.value = guardado.codigoPostal;
    buscarCodigoPostal();
  }

  return {
    revisar() {
      if (leer()) return true;
      if (errorCp || !localidades.length) mostrarErrorCp();
      else if (campoLocalidad.value === '') mostrarError('localidad', campoLocalidad, 'Elegí tu localidad.');
      else mostrarError('otra', campoOtra, errorDeOtra());
      return false;
    },
    enfocar() {
      const campo = [campoCp, campoLocalidad, campoOtra].find((c) => c.getAttribute('aria-invalid') === 'true') ?? campoCp;
      campo.focus({ preventScroll: true });
      campo.closest('.compra__campo').scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
  };
}
