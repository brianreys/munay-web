/**
 * Ordenar productos y destacados.
 * Rutas: #/ordenar (todos) · #/ordenar/<categoría> · #/ordenar/destacados
 *
 * Se elige qué ordenar (todos, una categoría, una subcategoría o los
 * destacados de la página de inicio) y cada producto se sube o se baja con
 * las flechas. "Guardar orden" lo aplica en la web.
 *
 * Ordenar una categoría solo reacomoda sus productos: los de otras
 * categorías no se mueven (ver js/servicios/orden-productos.js). En la web,
 * los productos sin stock van siempre al final de cada listado.
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { opcionesCategoriasHtml } from '../utilidades/categorias.js';
import { productosDeCategoria } from '../utilidades/precios.js';
import { ordenarProductos, reordenarParte } from '../../js/servicios/orden-productos.js';
import { esc } from '../../js/utilidades/html.js';

const DESTACADOS = 'destacados';

/** @param {{ contenedor: HTMLElement, repositorio: Object, parametros: string[] }} contexto */
export async function vistaOrdenar({ contenedor, repositorio, parametros }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';

  let productos;
  let categorias;
  let orden;
  try {
    [productos, categorias, orden] = await Promise.all([
      repositorio.listarProductos(),
      repositorio.listarCategorias(),
      repositorio.obtenerOrden(),
    ]);
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudieron cargar los productos: ${esc(error.message)}</p>`;
    return {};
  }

  const elegido = parametros[0] ?? '';
  const esDestacados = elegido === DESTACADOS;
  if (elegido && !esDestacados && !categorias.some((c) => c.id === elegido)) {
    window.location.hash = '#/ordenar';
    return {};
  }

  const incluidos = esDestacados
    ? productos.filter((p) => p.destacado)
    : productosDeCategoria(productos, categorias, elegido || null);
  const inicial = ordenarProductos(incluidos, esDestacados ? orden.destacados : orden.productos).map((p) => p.id);
  let lista = [...inicial];
  const porId = new Map(productos.map((p) => [p.id, p]));
  let modificado = false;
  let guardando = false;

  const opciones = opcionesCategoriasHtml(categorias, { seleccionada: elegido || null })
    .replace('<option value="">', `<option value="${DESTACADOS}" ${esDestacados ? 'selected' : ''}>Destacados (Colección de la página de inicio)</option><option value="" ${elegido ? '' : 'selected'}>`);

  contenedor.innerHTML = `
    <div class="admin-titulo">
      <div>
        <a href="#/" class="volver">← Productos</a>
        <h1>Ordenar</h1>
      </div>
    </div>

    <div class="panel">
      <label class="campo">
        <span class="campo__etiqueta">¿Qué querés ordenar?</span>
        <select class="campo__control" data-elegir>${opciones}</select>
      </label>
      <p class="panel__ayuda">
        ${esDestacados
          ? 'Los productos marcados como "Destacado", en el orden en que aparecen en la Colección de la página de inicio (se muestran los primeros 8). Para sumar o quitar uno, tildá "Destacado" en el producto.'
          : 'Subí o bajá cada producto con las flechas: así se ven en la web. Los que no tienen stock aparecen siempre al final.'}
        ${!esDestacados && elegido ? ' Solo se reacomodan los productos de esta categoría; los demás quedan como estaban.' : ''}
      </p>
      <ol class="ordenar" data-lista></ol>
    </div>

    <div class="editor__barra">
      <button type="button" class="boton boton--contorno" data-descartar>Descartar</button>
      <button type="button" class="boton" data-guardar disabled>Guardar orden</button>
    </div>`;

  const listaHtml = contenedor.querySelector('[data-lista]');
  const botonGuardar = contenedor.querySelector('[data-guardar]');

  function pintar() {
    if (!lista.length) {
      listaHtml.innerHTML = `<li class="vacio">${esDestacados ? 'No hay productos destacados.' : 'No hay productos en esta categoría.'}</li>`;
      return;
    }
    listaHtml.innerHTML = lista.map((id, i) => filaHtml(porId.get(id), i, lista.length)).join('');
    botonGuardar.disabled = !modificado || guardando;
  }

  /** Mueve el producto de la posición `desde` a `hasta` y deja el foco en la misma flecha. */
  function mover(desde, hasta, direccion) {
    if (hasta < 0 || hasta >= lista.length) return;
    const [id] = lista.splice(desde, 1);
    lista.splice(hasta, 0, id);
    modificado = lista.some((x, i) => x !== inicial[i]);
    pintar();
    const fila = listaHtml.querySelector(`[data-indice="${hasta}"]`);
    const boton = fila?.querySelector(`[data-mover="${direccion}"]:not(:disabled)`) ?? fila?.querySelector('[data-mover]:not(:disabled)');
    boton?.focus();
  }

  async function guardar() {
    if (guardando || !modificado) return;
    guardando = true;
    botonGuardar.disabled = true;
    botonGuardar.textContent = 'Guardando…';
    try {
      if (esDestacados) {
        await repositorio.guardarOrden({ destacados: lista });
      } else {
        // Se vuelve a leer por si se ordenó otra categoría desde otro dispositivo.
        const actual = await repositorio.obtenerOrden();
        const general = ordenarProductos(productos, actual.productos).map((p) => p.id);
        await repositorio.guardarOrden({ productos: reordenarParte(general, lista) });
      }
      modificado = false;
      inicial.splice(0, inicial.length, ...lista);
      mostrarAviso('Orden guardado. Ya se ve así en la web.');
    } catch (error) {
      mostrarAviso(`No se pudo guardar el orden: ${error.message}`, 'error');
    } finally {
      guardando = false;
      botonGuardar.textContent = 'Guardar orden';
      pintar();
    }
  }

  const control = new AbortController();
  const { signal } = control;

  contenedor.querySelector('[data-elegir]').addEventListener('change', (e) => {
    window.location.hash = e.target.value ? `#/ordenar/${e.target.value}` : '#/ordenar';
  }, { signal });

  listaHtml.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-mover]');
    if (!boton) return;
    const indice = Number(boton.closest('[data-indice]').dataset.indice);
    const direccion = boton.dataset.mover;
    const destino = { arriba: indice - 1, abajo: indice + 1, primero: 0 }[direccion];
    mover(indice, destino, direccion);
  }, { signal });

  botonGuardar.addEventListener('click', guardar, { signal });
  contenedor.querySelector('[data-descartar]').addEventListener('click', () => {
    if (!modificado || !confirm('¿Descartar el orden sin guardar?')) return;
    lista = [...inicial];
    modificado = false;
    pintar();
  }, { signal });

  window.addEventListener('beforeunload', (e) => {
    if (modificado) e.preventDefault();
  }, { signal });

  pintar();

  return {
    puedeSalir: () => !modificado || confirm('No guardaste el orden nuevo. ¿Salir igual?'),
    limpiar: () => control.abort(),
  };
}

function filaHtml(producto, indice, total) {
  const foto = producto.fotos[0];
  const sinStock = producto.variantes.length && !producto.variantes.some((v) => v.enStock);
  const notas = [
    producto.estado === 'oculto' && 'Oculto',
    sinStock && 'Sin stock',
  ].filter(Boolean);
  return `
    <li class="ordenar__fila" data-indice="${indice}">
      <span class="ordenar__posicion" aria-hidden="true">${indice + 1}</span>
      ${foto
        ? `<img class="ordenar__foto" src="${esc(foto.urlMini ?? foto.url)}" alt="" loading="lazy" />`
        : '<span class="ordenar__foto ordenar__foto--vacia"></span>'}
      <span class="ordenar__texto">
        <strong>${esc(producto.nombre)}</strong>
        <small>${producto.codigo ? `ID ${producto.codigo}` : ''}${notas.length ? ` · ${notas.join(' · ')}` : ''}</small>
      </span>
      <span class="ordenar__botones">
        <button type="button" class="boton-icono" data-mover="primero" ${indice === 0 ? 'disabled' : ''}
                aria-label="Llevar ${esc(producto.nombre)} al principio" title="Al principio">⤒</button>
        <button type="button" class="boton-icono" data-mover="arriba" ${indice === 0 ? 'disabled' : ''}
                aria-label="Subir ${esc(producto.nombre)}" title="Subir">↑</button>
        <button type="button" class="boton-icono" data-mover="abajo" ${indice === total - 1 ? 'disabled' : ''}
                aria-label="Bajar ${esc(producto.nombre)}" title="Bajar">↓</button>
      </span>
    </li>`;
}
