/**
 * Sección "Sobre Munay": la última sección de la página de inicio.
 * Ruta: #/sobre
 *
 * Se edita el sobretítulo, el título, el texto (con formato), una foto
 * opcional y el color de fondo. El fondo es el mismo que "Sobre Munay" en la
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
import { FORMATO_SOBRE } from '../../js/servicios/sobre-munay.js';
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
  let borrador = { ...structuredClone(original), archivo: null, fondo: fondoOriginal };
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
        sumar una foto y elegir el color de fondo.
      </p>

      <div class="editor__errores" role="alert" tabindex="-1" hidden data-errores></div>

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
        <div class="campo">
          <span class="campo__etiqueta">Texto</span>
          ${editorTextoHtml({ valor: borrador.texto, placeholder: 'Contá la historia de Munay…', etiqueta: 'Texto de Sobre Munay' })}
          <span class="campo__ayuda">Seleccioná el texto y usá los botones para negrita, cursiva, subrayado o centrar.</span>
        </div>
      </section>

      <section class="panel" aria-labelledby="titulo-sobre-foto">
        <h2 class="panel__titulo" id="titulo-sobre-foto">Foto <small>(opcional)</small></h2>
        <p class="panel__ayuda">Con foto, en computadora se ve a la izquierda del texto; en celular, arriba.</p>
        <div class="sobre-editor__foto" data-foto></div>
      </section>

      <section class="panel" aria-labelledby="titulo-sobre-fondo">
        <h2 class="panel__titulo" id="titulo-sobre-fondo">Color de fondo</h2>
        <div data-fondo></div>
        <span class="campo__ayuda">Es el mismo que "Sobre Munay" en la pestaña Colores.</span>
      </section>

      <section class="panel" aria-labelledby="titulo-sobre-previa">
        <h2 class="panel__titulo" id="titulo-sobre-previa">Vista previa</h2>
        <div class="previa-sobre" data-previa></div>
      </section>

      <div class="editor__barra">
        <button type="button" class="boton boton--contorno" data-accion="descartar">Descartar</button>
        <button type="submit" class="boton">Guardar</button>
      </div>
    </form>`;

  const formulario = contenedor.querySelector('form');
  const cajaFoto = formulario.querySelector('[data-foto]');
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

  function pintarFoto() {
    cajaFoto.innerHTML = borrador.url
      ? `<img src="${esc(borrador.url)}" alt="" class="sobre-editor__imagen" />
         <div class="sobre-editor__acciones">
           <label class="boton boton--contorno boton--chico subir-fotos">
             <input type="file" accept="image/*" class="visualmente-oculto" data-subir />Cambiar foto
           </label>
           <button type="button" class="boton-texto boton-texto--peligro" data-accion="quitar-foto">Quitar foto</button>
         </div>`
      : `<label class="boton boton--contorno boton--chico subir-fotos">
           <input type="file" accept="image/*" class="visualmente-oculto" data-subir />+ Agregar foto
         </label>`;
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
    previa.innerHTML = sobreMunayHtml({ ...borrador, texto: editorTexto?.valor() ?? borrador.texto });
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

  async function cambiarFoto(archivo) {
    try {
      const recorte = await recortarImagen(archivo, {
        ...FORMATO_SOBRE,
        titulo: 'Foto de Sobre Munay',
        ayuda: 'Formato vertical.',
      });
      if (!recorte) return;
      const url = URL.createObjectURL(recorte);
      urlsTemporales.push(url);
      Object.assign(borrador, { archivo: recorte, url });
      pintarFoto();
      marcarModificado();
    } catch {
      mostrarAviso(`No se pudo abrir "${archivo.name}". ¿Es una imagen?`, 'error');
    }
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
    if ('subir' in e.target.dataset) {
      const [archivo] = e.target.files;
      e.target.value = '';
      if (archivo) cambiarFoto(archivo);
    }
  }, { signal });

  formulario.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-accion]');
    if (!boton) return;
    const accion = boton.dataset.accion;
    if (accion === 'elegir-fondo') elegirFondo(boton.dataset.valor);
    if (accion === 'fondo-predeterminado') elegirFondo(null);
    if (accion === 'quitar-foto') {
      Object.assign(borrador, { archivo: null, url: null, ruta: null });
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
