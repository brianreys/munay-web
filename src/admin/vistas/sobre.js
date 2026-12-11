/**
 * Sección "Sobre Munay" de la página de inicio (después de los productos).
 * Ruta: #/sobre
 *
 * Se edita el sobretítulo, el título, el texto (con formato), una foto
 * opcional (a la izquierda, a la derecha o de fondo con el texto encima) y el
 * color de fondo. La foto de fondo, como la portada, tiene versión para
 * computadora (horizontal) y para celular (vertical: la misma foto con otro
 * recorte, u otra foto). El fondo es el mismo que "Sobre Munay" en la
 * pestaña Colores: cambiarlo acá lo cambia allá y al revés. La letra se
 * adapta sola para que se lea sobre el fondo elegido.
 *
 * Igual que las otras secciones, nada se guarda hasta tocar "Guardar".
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { conectarEditorTexto, editorTextoHtml } from '../componentes/editor-texto.js';
import { recortarImagen } from '../componentes/recortador.js';
import { sobreMunayHtml } from '../../js/componentes/sobre-munay.js';
import {
  PALETA_MARCA,
  esColorValido,
  fondoLegible,
  fondoPorDefecto,
  textoSobre,
} from '../../js/servicios/apariencia.js';
import { FORMATO_SOBRE, FORMATO_SOBRE_FONDO } from '../../js/servicios/sobre-munay.js';

/** Opciones de ubicación de la foto. */
const POSICIONES = [
  { valor: 'izquierda', texto: 'A la izquierda' },
  { valor: 'derecha', texto: 'A la derecha' },
  { valor: 'fondo', texto: 'De fondo, con el texto encima' },
];

/** Recorte de cada tipo de foto. */
const RECORTE = {
  costado: { ...FORMATO_SOBRE, titulo: 'Foto de Sobre Munay', ayuda: 'Formato vertical.' },
  escritorio: {
    ...FORMATO_SOBRE_FONDO.escritorio,
    titulo: 'Foto de fondo: computadora (horizontal)',
    ayuda: 'Así se ve en computadoras y tablets. El texto va encima, en el centro.',
  },
  movil: {
    ...FORMATO_SOBRE_FONDO.movil,
    titulo: 'Foto de fondo: celular (vertical)',
    ayuda: 'Así se ve en celulares. Podés recortar la misma foto o elegir otra.',
  },
};
import { esc } from '../../js/utilidades/html.js';

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaSobre({ contenedor, repositorio }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';

  let original;
  let colores;
  let paleta;
  try {
    [original, colores, paleta] = await Promise.all([
      repositorio.obtenerSobre(),
      repositorio.obtenerColores(),
      repositorio.obtenerPaleta(),
    ]);
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudo cargar "Sobre Munay": ${esc(error.message)}</p>`;
    return {};
  }

  const fondoOriginal = colores.fondosSecciones.sobre ?? null;
  let borrador = { ...structuredClone(original), archivo: null, archivoMovil: null, fondo: fondoOriginal };
  const urlsTemporales = [];
  let modificado = false;
  let guardando = false;

  contenedor.innerHTML = `
    <form class="editor" novalidate>
      <div class="admin-titulo">
        <h1>Sobre Munay</h1>
      </div>
      <p class="panel__ayuda portada-ayuda">
        La sección de la página de inicio que va después de los productos y antes de "¿Te gustó alguna pieza?". Podés cambiar el texto,
        sumar una foto (al costado del texto o de fondo) y elegir el color de fondo.
      </p>

      <div class="editor__errores" role="alert" tabindex="-1" hidden data-errores></div>

      <section class="panel" aria-label="Mostrar la sección">
        <label class="interruptor">
          <input type="checkbox" data-activa ${borrador.activa !== false ? 'checked' : ''} />
          <span class="interruptor__texto">Activa (se muestra en la web)</span>
        </label>
        <p class="panel__ayuda">Desactivada no se ve ni la foto ni el texto: después de los productos destacados sigue directo "¿Te gustó alguna pieza?".</p>
      </section>

      <section class="panel" aria-labelledby="titulo-sobre-texto">
        <h2 class="panel__titulo" id="titulo-sobre-texto">Texto</h2>
        <label class="campo">
          <span class="campo__etiqueta">Sobretítulo <small>(opcional, la línea chica de arriba)</small></span>
          <input class="campo__control" data-s="sobretitulo" value="${esc(borrador.sobretitulo)}" maxlength="40"
                 placeholder="Ej: Nuestra historia" />
        </label>
        <label class="campo">
          <span class="campo__etiqueta">Título</span>
          <input class="campo__control" data-s="titulo" value="${esc(borrador.titulo)}" maxlength="60"
                 placeholder="Sobre Munay" />
        </label>
        <div class="campo" data-campo-alineacion>
          <span class="campo__etiqueta">Título <small>(con la foto al costado)</small></span>
          <div class="sobre-editor__posiciones" role="radiogroup" aria-label="Alineación del título">
            ${[['izquierda', 'Alineado a la izquierda'], ['centro', 'Centrado']].map(([valor, texto]) => `
              <label class="chip-check">
                <input type="radio" name="sobre-alineacion" value="${valor}" data-alineacion
                       ${borrador.alineacionTitulo === valor ? 'checked' : ''} /><span>${texto}</span>
              </label>`).join('')}
          </div>
        </div>
        <div class="campo">
          <span class="campo__etiqueta">Texto</span>
          ${editorTextoHtml({ valor: borrador.texto, placeholder: 'Contá la historia de Munay…', etiqueta: 'Texto de Sobre Munay' })}
          <span class="campo__ayuda">Seleccioná el texto y usá los botones para negrita, cursiva, subrayado o centrar.</span>
        </div>
      </section>

      <section class="panel" aria-labelledby="titulo-sobre-foto">
        <h2 class="panel__titulo" id="titulo-sobre-foto">Foto <small>(opcional)</small></h2>
        <div class="sobre-editor__posiciones" role="radiogroup" aria-label="Dónde va la foto">
          ${POSICIONES.map((p) => `
            <label class="chip-check">
              <input type="radio" name="sobre-posicion" value="${p.valor}" data-posicion
                     ${borrador.posicion === p.valor ? 'checked' : ''} /><span>${p.texto}</span>
            </label>`).join('')}
        </div>
        <p class="panel__ayuda" data-ayuda-foto></p>
        <div data-foto></div>
      </section>

      <section class="panel" aria-labelledby="titulo-sobre-fondo">
        <h2 class="panel__titulo" id="titulo-sobre-fondo">Color de fondo</h2>
        <p class="panel__ayuda" data-ayuda-color hidden>Con foto de fondo, el color se ve solo mientras carga la foto.</p>
        <div data-fondo></div>
        <span class="campo__ayuda">Es el mismo que "Sobre Munay" en la pestaña Colores.</span>
      </section>

      <section class="panel" aria-labelledby="titulo-sobre-previa">
        <h2 class="panel__titulo" id="titulo-sobre-previa">Vista previa</h2>
        <div data-previa></div>
      </section>

      <div class="editor__barra">
        <button type="button" class="boton boton--contorno" data-accion="descartar">Descartar</button>
        <button type="submit" class="boton">Guardar</button>
      </div>
    </form>`;

  const formulario = contenedor.querySelector('form');
  const cajaFoto = formulario.querySelector('[data-foto]');
  const ayudaFoto = formulario.querySelector('[data-ayuda-foto]');
  const ayudaColor = formulario.querySelector('[data-ayuda-color]');
  const cajaFondo = formulario.querySelector('[data-fondo]');
  const previa = formulario.querySelector('[data-previa]');
  const cajaErrores = formulario.querySelector('[data-errores]');
  const botonGuardar = formulario.querySelector('[type="submit"]');
  const editorTexto = conectarEditorTexto(formulario.querySelector('[data-editor-texto]'), (html) => {
    borrador.texto = html;
    marcarModificado();
  });

  /** Fondo que se ve: el elegido o el de siempre (beige claro). */
  const fondoVisible = () => borrador.fondo ?? fondoPorDefecto('sobre', colores);

  const deFondo = () => borrador.posicion === 'fondo';

  /** @param {'costado'|'escritorio'|'movil'} tipo  qué foto sube el botón */
  function botonSubir(texto, tipo) {
    return `<label class="boton boton--contorno boton--chico subir-fotos">
              <input type="file" accept="image/*" class="visualmente-oculto" data-subir="${tipo}" />${texto}
            </label>`;
  }

  function pintarFoto() {
    const fondo = deFondo();
    ayudaFoto.textContent = fondo
      ? 'La foto ocupa toda la sección, con un velo oscuro para que el texto se lea. En celular se usa la foto de celular; si no hay, la de computadora recortada al centro.'
      : 'En celular la foto va arriba del texto.';
    ayudaColor.hidden = !(fondo && borrador.url);
    // La alineación del título solo cambia algo con la foto al costado.
    formulario.querySelector('[data-campo-alineacion]').hidden = fondo || !borrador.url;

    // La foto se recortó para otra ubicación (al costado es vertical; de fondo, horizontal).
    const necesita = fondo ? 'fondo' : 'costado';
    const tiene = borrador.fotoPara ?? 'costado';
    const aviso = borrador.url && tiene !== necesita
      ? `<p class="sobre-editor__aviso" role="status">
           Esta foto está recortada para ${tiene === 'fondo' ? 'el fondo (horizontal)' : 'el costado (vertical)'}.
           Tocá "Cambiar foto" para recortarla en formato ${fondo ? 'horizontal' : 'vertical'}.
         </p>`
      : '';

    if (!fondo) {
      cajaFoto.innerHTML = `${aviso}<div class="sobre-editor__foto">${borrador.url
        ? `<img src="${esc(borrador.url)}" alt="" class="sobre-editor__imagen" />
           <div class="sobre-editor__acciones">
             ${botonSubir('Cambiar foto', 'costado')}
             <button type="button" class="boton-texto boton-texto--peligro" data-accion="quitar-foto">Quitar foto</button>
           </div>`
        : botonSubir('+ Agregar foto', 'costado')}</div>`;
      return;
    }

    if (!borrador.url) {
      cajaFoto.innerHTML = `<div class="sobre-editor__foto">${botonSubir('+ Agregar foto', 'escritorio')}</div>`;
      return;
    }
    cajaFoto.innerHTML = `${aviso}
      <div class="sobre-editor__fondos">
        <div class="sobre-editor__formato">
          <span class="campo__etiqueta">Computadora</span>
          <img src="${esc(borrador.url)}" alt="" class="sobre-editor__imagen sobre-editor__imagen--escritorio" />
          <div class="sobre-editor__acciones">${botonSubir('Cambiar foto', 'escritorio')}</div>
        </div>
        <div class="sobre-editor__formato">
          <span class="campo__etiqueta">Celular</span>
          ${borrador.urlMovil
            ? `<img src="${esc(borrador.urlMovil)}" alt="" class="sobre-editor__imagen sobre-editor__imagen--movil" />`
            : '<span class="sobre-editor__imagen sobre-editor__imagen--movil sobre-editor__sin-foto">Usa la de computadora</span>'}
          <div class="sobre-editor__acciones">
            ${botonSubir(borrador.urlMovil ? 'Cambiar' : '+ Foto de celular', 'movil')}
            ${borrador.urlMovil ? '<button type="button" class="boton-texto" data-accion="quitar-movil">Usar la de computadora</button>' : ''}
          </div>
        </div>
      </div>
      <div class="sobre-editor__acciones">
        <button type="button" class="boton-texto boton-texto--peligro" data-accion="quitar-foto">Quitar foto</button>
      </div>`;
  }

  function pintarFondo() {
    const actual = fondoVisible();
    const muestra = (valor, nombre) => `
      <button type="button" class="paleta__color" data-accion="elegir-fondo" data-valor="${valor}"
              style="background: ${valor}" title="${esc(nombre)} (${valor})" aria-label="${esc(nombre)}"
              aria-pressed="${valor === actual}"></button>`;
    cajaFondo.innerHTML = `
      <div class="color-campo__fila">
        <input type="color" class="color-campo__selector" data-fondo-color value="${actual}" aria-label="Color de fondo" />
        <input class="campo__control color-campo__codigo" data-fondo-codigo value="${actual}" maxlength="7"
               spellcheck="false" autocomplete="off" aria-label="Código del color de fondo" />
        <button type="button" class="boton-texto" data-accion="fondo-predeterminado" ${borrador.fondo ? '' : 'disabled'}>
          Usar el de siempre
        </button>
      </div>
      <div class="paleta" role="group" aria-label="Paleta">
        ${PALETA_MARCA.map((c) => muestra(c.valor, c.nombre)).join('')}
        ${paleta.map((valor) => muestra(valor, `Color guardado ${valor}`)).join('')}
      </div>`;
  }

  function pintarPrevia() {
    const fondo = fondoVisible();
    const letra = fondoLegible(fondo, colores.colorTexto) ? colores.colorTexto : textoSobre(fondo);
    previa.style.setProperty('--fondo-sobre', fondo);
    previa.style.setProperty('--texto-sobre', letra);
    const datos = { ...borrador, texto: editorTexto?.valor() ?? borrador.texto };
    previa.innerHTML = deFondo() && borrador.url
      ? `<div class="previas-sobre">
           <div>
             <span class="previas-sobre__etiqueta">Computadora</span>
             <div class="previa-sobre">${sobreMunayHtml(datos, { vista: 'escritorio' })}</div>
           </div>
           <div>
             <span class="previas-sobre__etiqueta">Celular</span>
             <div class="previa-sobre previa-sobre--movil">${sobreMunayHtml(datos, { vista: 'movil' })}</div>
           </div>
         </div>`
      : `<div class="previa-sobre">${sobreMunayHtml(datos)}</div>`;
  }

  function pintar() {
    pintarFoto();
    pintarFondo();
    pintarPrevia();
  }

  function marcarModificado() {
    modificado = true;
    pintarPrevia();
  }

  function elegirFondo(valor) {
    borrador.fondo = valor;
    pintarFondo();
    marcarModificado();
  }

  /** Abre el recortador; devuelve { archivo, url } o null si se canceló. */
  async function recortar(archivo, tipo, opciones = {}) {
    try {
      const recorte = await recortarImagen(archivo, { ...RECORTE[tipo], ...opciones });
      if (!recorte) return null;
      const url = URL.createObjectURL(recorte);
      urlsTemporales.push(url);
      return { archivo: recorte, url };
    } catch {
      mostrarAviso(`No se pudo abrir "${archivo.name ?? 'la foto'}". ¿Es una imagen?`, 'error');
      return null;
    }
  }

  const SIN_MOVIL = { archivoMovil: null, urlMovil: null, rutaMovil: null };

  /** @param {'costado'|'escritorio'|'movil'} tipo */
  async function cambiarFoto(archivo, tipo) {
    const recorte = await recortar(archivo, tipo);
    if (!recorte) return;
    if (tipo === 'costado') {
      Object.assign(borrador, { archivo: recorte.archivo, url: recorte.url, fotoPara: 'costado' }, SIN_MOVIL);
    } else if (tipo === 'movil') {
      Object.assign(borrador, { archivoMovil: recorte.archivo, urlMovil: recorte.url });
    } else {
      const yaEraDeFondo = Boolean(borrador.url) && borrador.fotoPara === 'fondo';
      Object.assign(borrador, { archivo: recorte.archivo, url: recorte.url, fotoPara: 'fondo' });
      if (!yaEraDeFondo) {
        // Foto de fondo nueva: se pide también la versión para celular (como en la portada).
        Object.assign(borrador, SIN_MOVIL);
        const movil = await recortar(archivo, 'movil', { permitirOtraFoto: true });
        if (movil) Object.assign(borrador, { archivoMovil: movil.archivo, urlMovil: movil.url });
        else mostrarAviso('Sin versión para celular: en celulares se va a ver la de computadora, recortada al centro.');
      }
    }
    pintarFoto();
    marcarModificado();
  }

  async function guardar() {
    if (guardando) return;
    guardando = true;
    botonGuardar.disabled = true;
    botonGuardar.textContent = 'Guardando…';
    try {
      await repositorio.guardarSobre({ ...borrador, texto: editorTexto.valor() });
      if (borrador.fondo !== fondoOriginal) {
        // El fondo vive con los demás colores (pestaña Colores): se lee de nuevo por si cambió.
        const actuales = await repositorio.obtenerColores();
        const fondosSecciones = { ...actuales.fondosSecciones };
        if (borrador.fondo) fondosSecciones.sobre = borrador.fondo;
        else delete fondosSecciones.sobre;
        await repositorio.guardarColores({ ...actuales, fondosSecciones });
      }
      modificado = false;
      mostrarAviso('"Sobre Munay" guardado.');
      // Se recarga la vista para tener la ruta definitiva de la foto.
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } catch (error) {
      cajaErrores.hidden = false;
      cajaErrores.innerHTML = `<p><strong>No se pudo guardar:</strong> ${esc(error.message)}</p>`;
      cajaErrores.focus();
    } finally {
      guardando = false;
      botonGuardar.disabled = false;
      botonGuardar.textContent = 'Guardar';
    }
  }

  /* ----- Eventos ----- */

  const control = new AbortController();
  const { signal } = control;

  formulario.addEventListener('input', (e) => {
    const campo = e.target.dataset.s;
    if (campo) {
      borrador[campo] = e.target.value;
      marcarModificado();
      return;
    }
    if ('fondoColor' in e.target.dataset) {
      borrador.fondo = e.target.value.toLowerCase();
      cajaFondo.querySelector('[data-fondo-codigo]').value = borrador.fondo;
      cajaFondo.querySelector('[data-accion="fondo-predeterminado"]').disabled = false;
      marcarModificado();
      return;
    }
    if ('fondoCodigo' in e.target.dataset) {
      const valor = e.target.value.trim().replace(/^#?/, '#').toLowerCase();
      const valido = esColorValido(valor);
      e.target.toggleAttribute('aria-invalid', !valido);
      if (!valido) return;
      borrador.fondo = valor;
      cajaFondo.querySelector('[data-fondo-color]').value = valor;
      cajaFondo.querySelector('[data-accion="fondo-predeterminado"]').disabled = false;
      marcarModificado();
    }
  }, { signal });

  formulario.addEventListener('change', (e) => {
    if ('activa' in e.target.dataset) {
      borrador.activa = e.target.checked;
      marcarModificado();
      return;
    }
    if ('subir' in e.target.dataset) {
      const [archivo] = e.target.files;
      e.target.value = '';
      if (archivo) cambiarFoto(archivo, e.target.dataset.subir);
      return;
    }
    if ('posicion' in e.target.dataset) {
      borrador.posicion = e.target.value;
      pintarFoto();
      marcarModificado();
    }
    if ('alineacion' in e.target.dataset) {
      borrador.alineacionTitulo = e.target.value;
      marcarModificado();
    }
  }, { signal });

  formulario.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-accion]');
    if (!boton) return;
    const accion = boton.dataset.accion;
    if (accion === 'elegir-fondo') elegirFondo(boton.dataset.valor);
    if (accion === 'fondo-predeterminado') elegirFondo(null);
    if (accion === 'quitar-foto') {
      Object.assign(borrador, { archivo: null, url: null, ruta: null, fotoPara: null }, SIN_MOVIL);
      pintarFoto();
      marcarModificado();
    }
    if (accion === 'quitar-movil') {
      Object.assign(borrador, SIN_MOVIL);
      pintarFoto();
      marcarModificado();
    }
    if (accion === 'descartar' && modificado && confirm('¿Descartar los cambios sin guardar?')) {
      modificado = false;
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  }, { signal });

  formulario.addEventListener('submit', (e) => {
    e.preventDefault();
    guardar();
  }, { signal });

  window.addEventListener('beforeunload', (e) => {
    if (modificado) e.preventDefault();
  }, { signal });

  pintar();

  return {
    puedeSalir: () => !modificado || confirm('Tenés cambios sin guardar en "Sobre Munay". ¿Salir igual?'),
    limpiar: () => {
      control.abort();
      urlsTemporales.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}
