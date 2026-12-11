/**
 * Lista de productos del panel.
 *
 * Desde acá se resuelve lo más frecuente sin entrar a editar:
 *  - Publicar / ocultar un producto (interruptor).
 *  - Marcar cada variante con o sin stock (desplegable "Stock").
 * Tocar el producto abre el editor completo.
 *
 * Dos vistas: "Tarjetas" (la de siempre, con interruptores) y "Lista" (solo
 * nombre y stock de cada variante). Las dos arrancan filtradas "Con stock".
 * Se puede filtrar por categoría. Los productos se ven en el mismo orden que
 * en la web ("Ordenar productos"), y cada uno muestra su ID.
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { opcionesCategoriasHtml } from '../utilidades/categorias.js';
import { esWebp, LADO_MINIATURA, optimizarImagen } from '../utilidades/imagenes.js';
import { crearSlug } from '../utilidades/texto.js';
import { productosDeCategoria } from '../utilidades/precios.js';
import { ordenarProductos } from '../../js/servicios/orden-productos.js';
import { supabaseConfigurado } from '../../js/servicios/supabase-cliente.js';
import { esc } from '../../js/utilidades/html.js';
import { formatearPrecio } from '../../js/utilidades/formato.js';

const FILTROS = [
  { id: 'todos', texto: 'Todos', cumple: () => true },
  { id: 'publicados', texto: 'Publicados', cumple: (p) => p.estado === 'publicado' },
  { id: 'ocultos', texto: 'Ocultos', cumple: (p) => p.estado === 'oculto' },
  { id: 'sin-stock', texto: 'Con faltantes', cumple: (p) => p.variantes.some((v) => !v.enStock) },
];

/** Filtro de stock (se combina con los de arriba). El primero es el predeterminado. */
const FILTROS_STOCK = [
  { id: 'con-stock', texto: 'Con stock', cumple: (p) => p.variantes.some((v) => v.enStock) },
  { id: 'agotado', texto: 'Agotado', cumple: (p) => !p.variantes.some((v) => v.enStock) },
  { id: 'todos', texto: 'Todos', cumple: () => true },
];

const VISTAS = [
  { id: 'tarjetas', texto: 'Tarjetas' },
  { id: 'lista', texto: 'Lista' },
];

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaLista({ contenedor, repositorio }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando productos…</p>';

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

  let filtroActivo = 'todos';
  let filtroStock = FILTROS_STOCK[0].id;
  let vista = VISTAS[0].id;
  let busqueda = '';
  let categoriaId = '';

  contenedor.innerHTML = `
    <div class="admin-titulo">
      <h1>Productos</h1>
      <div class="admin-titulo__acciones">
        <a class="boton boton--contorno" href="#/ordenar" data-enlace-ordenar>Ordenar</a>
        <a class="boton boton--contorno" href="#/precios">Precios en lote</a>
        <a class="boton boton--contorno" href="#/planilla">Planilla (Excel)</a>
        <a class="boton" href="#/nuevo">+ Nuevo producto</a>
      </div>
    </div>
    <div data-miniaturas></div>
    <div data-enlaces></div>

    <div class="lista-busqueda">
      <label class="campo">
        <span class="visualmente-oculto">Buscar</span>
        <input class="campo__control" type="search" placeholder="Buscar por nombre o ID…" data-buscar />
      </label>
      <label class="campo">
        <span class="visualmente-oculto">Categoría</span>
        <select class="campo__control" data-categoria>
          ${opcionesCategoriasHtml(categorias, { todos: 'Todas las categorías' })}
        </select>
      </label>
    </div>

    <div class="admin-controles">
      <div class="admin-filtros" role="group" aria-label="Stock" data-filtros-stock></div>
      <div class="admin-filtros" role="group" aria-label="Vista" data-vistas></div>
    </div>
    <div class="admin-filtros" role="group" aria-label="Filtrar" data-filtros></div>
    <ul class="lista-productos" data-lista></ul>
    <div data-tabla hidden></div>
  `;

  const lista = contenedor.querySelector('[data-lista]');
  const tabla = contenedor.querySelector('[data-tabla]');
  const filtros = contenedor.querySelector('[data-filtros]');
  const filtrosStock = contenedor.querySelector('[data-filtros-stock]');
  const vistas = contenedor.querySelector('[data-vistas]');

  /** Productos de la categoría elegida (o todos). */
  const deCategoria = () => productosDeCategoria(productos, categorias, categoriaId || null);
  /** Productos que pasan el filtro de stock y de categoría (base de los contadores de abajo). */
  const conFiltroStock = () => deCategoria().filter(FILTROS_STOCK.find((f) => f.id === filtroStock).cumple);

  const chip = (atributo, id, texto, activo) => `
    <button type="button" class="chip chip--secundario" ${atributo}="${id}" aria-pressed="${activo}">${texto}</button>`;

  function pintar() {
    filtrosStock.innerHTML = FILTROS_STOCK.map((f) =>
      chip('data-filtro-stock', f.id, `${f.texto} (${deCategoria().filter(f.cumple).length})`, f.id === filtroStock)).join('');
    vistas.innerHTML = VISTAS.map((v) => chip('data-vista', v.id, v.texto, v.id === vista)).join('');

    const base = conFiltroStock();
    filtros.innerHTML = FILTROS.map((f) => `
      <button type="button" class="chip chip--secundario" data-filtro="${f.id}"
              aria-pressed="${f.id === filtroActivo}">
        ${f.texto} (${base.filter(f.cumple).length})
      </button>`).join('');

    const filtro = FILTROS.find((f) => f.id === filtroActivo);
    const texto = busqueda.toLowerCase();
    const visibles = ordenarProductos(
      base
        .filter(filtro.cumple)
        .filter((p) => p.nombre.toLowerCase().includes(texto) || String(p.codigo ?? '') === texto),
      orden.productos,
    );

    lista.hidden = vista !== 'tarjetas';
    tabla.hidden = vista !== 'lista';
    if (vista === 'tarjetas') {
      lista.innerHTML = visibles.length
        ? visibles.map(filaHtml).join('')
        : '<li class="vacio">No hay productos para mostrar.</li>';
    } else {
      tabla.innerHTML = visibles.length
        ? tablaStockHtml(visibles)
        : '<p class="vacio">No hay productos para mostrar.</p>';
    }
  }
  pintar();
  ofrecerMiniaturas(contenedor.querySelector('[data-miniaturas]'), productos, repositorio);
  ofrecerEnlaces(contenedor.querySelector('[data-enlaces]'), productos, repositorio);

  // ----- Eventos -----
  const control = new AbortController();
  const { signal } = control;

  contenedor.querySelector('[data-buscar]').addEventListener('input', (e) => {
    busqueda = e.target.value.trim();
    pintar();
  }, { signal });

  contenedor.querySelector('[data-categoria]').addEventListener('change', (e) => {
    categoriaId = e.target.value;
    // "Ordenar" abre directamente la categoría elegida.
    contenedor.querySelector('[data-enlace-ordenar]').href = categoriaId ? `#/ordenar/${categoriaId}` : '#/ordenar';
    pintar();
  }, { signal });

  filtros.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-filtro]');
    if (!boton) return;
    filtroActivo = boton.dataset.filtro;
    pintar();
  }, { signal });

  filtrosStock.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-filtro-stock]');
    if (!boton) return;
    filtroStock = boton.dataset.filtroStock;
    pintar();
  }, { signal });

  vistas.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-vista]');
    if (!boton) return;
    vista = boton.dataset.vista;
    pintar();
  }, { signal });

  lista.addEventListener('change', async (e) => {
    const casilla = e.target;
    const producto = productos.find((p) => p.id === casilla.closest('[data-producto]')?.dataset.producto);
    if (!producto) return;

    casilla.disabled = true;
    try {
      if (casilla.matches('[data-publicar]')) {
        const estado = casilla.checked ? 'publicado' : 'oculto';
        await repositorio.actualizarProducto(producto.id, { estado });
        producto.estado = estado;
        mostrarAviso(`"${producto.nombre}" ${estado === 'publicado' ? 'publicado' : 'oculto'}.`);
      } else if (casilla.matches('[data-stock]')) {
        const variante = producto.variantes.find((v) => v.id === casilla.dataset.stock);
        await repositorio.actualizarVariante(variante.id, { enStock: casilla.checked });
        variante.enStock = casilla.checked;
        mostrarAviso(`${producto.nombre} · ${variante.nombre}: ${casilla.checked ? 'en stock' : 'sin stock'}.`);
      }
      // Se actualizan los contadores de los filtros sin redibujar la lista
      // (así el desplegable de stock que está abierto no se cierra).
      filtros.querySelectorAll('[data-filtro]').forEach((boton) => {
        const f = FILTROS.find((x) => x.id === boton.dataset.filtro);
        boton.textContent = `${f.texto} (${conFiltroStock().filter(f.cumple).length})`;
      });
      filtrosStock.querySelectorAll('[data-filtro-stock]').forEach((boton) => {
        const f = FILTROS_STOCK.find((x) => x.id === boton.dataset.filtroStock);
        boton.textContent = `${f.texto} (${deCategoria().filter(f.cumple).length})`;
      });
      actualizarFila(casilla.closest('[data-producto]'), producto);
    } catch (error) {
      casilla.checked = !casilla.checked; // se revierte el cambio visual
      mostrarAviso(error.message, 'error');
    } finally {
      casilla.disabled = false;
    }
  }, { signal });

  return { limpiar: () => control.abort() };
}

/* -------------------------------------------------------------------------- */

/**
 * Las fotos subidas antes de que existieran las miniaturas no tienen versión
 * chica: las tarjetas de la web cargan la foto grande. Y las miniaturas en
 * JPEG pesan unas 3 veces más que en WebP. Este aviso las genera de nuevo
 * (descarga cada foto, la achica y sube la miniatura en WebP).
 */
function ofrecerMiniaturas(caja, productos, repositorio) {
  // En el modo demo las fotos se guardan en el navegador, que tiene poco
  // lugar: ahí solo se generan las que faltan, sin pasar las demás a WebP.
  const pasarAWebp = supabaseConfigurado;
  const pendientes = productos.flatMap((p) => p.fotos
    .filter((f) => f.url && (!f.urlMini || (pasarAWebp && !esWebp(f.urlMini))))
    .map((f) => ({ producto: p, foto: f })));
  if (!pendientes.length) return;

  const sinMiniatura = pendientes.filter(({ foto }) => !foto.urlMini).length;
  const mensaje = sinMiniatura
    ? `<strong>${sinMiniatura} ${sinMiniatura === 1 ? 'foto no tiene' : 'fotos no tienen'} miniatura.</strong>
       Con miniatura, el catálogo carga mucho más rápido en el celular. Se hace una sola vez.`
    : `<strong>${pendientes.length} ${pendientes.length === 1 ? 'miniatura está' : 'miniaturas están'} en JPEG.</strong>
       Pasarlas a WebP las hace bastante más livianas y el catálogo carga más rápido en el celular. Se hace una sola vez.`;

  caja.innerHTML = `
    <div class="panel panel--aviso">
      <p>${mensaje}</p>
      <button type="button" class="boton boton--chico" data-generar>${sinMiniatura ? 'Generar miniaturas' : 'Pasar a WebP'}</button>
      <p class="panel__ayuda" data-progreso role="status"></p>
    </div>`;

  caja.querySelector('[data-generar]').addEventListener('click', async (evento) => {
    const boton = evento.currentTarget;
    const progreso = caja.querySelector('[data-progreso]');
    boton.disabled = true;
    let hechas = 0;
    let fallidas = 0;
    for (const { producto, foto } of pendientes) {
      progreso.textContent = `Generando ${hechas + fallidas + 1} de ${pendientes.length}…`;
      try {
        const original = await (await fetch(foto.url)).blob();
        const miniatura = await optimizarImagen(original, LADO_MINIATURA);
        await repositorio.guardarMiniatura(producto.id, foto.id, miniatura);
        hechas += 1;
      } catch {
        fallidas += 1;
      }
    }
    if (!fallidas) {
      caja.innerHTML = '';
      mostrarAviso(`Listo: ${hechas} miniaturas ${sinMiniatura ? 'generadas' : 'pasadas a WebP'}.`);
    } else {
      progreso.textContent = `Se generaron ${hechas}. ${fallidas} no se pudieron: probá de nuevo más tarde.`;
      boton.disabled = false;
    }
  });
}

/**
 * Productos cuyo enlace no coincide con el nombre (ej: /producto/iii, de
 * cuando se crearon con otro nombre). El enlace viaja en los mensajes de
 * WhatsApp: este aviso los regenera desde el nombre. Los enlaces viejos se
 * anotan y siguen funcionando (ver js/servicios/enlaces-anteriores.js).
 */
export function enlacesARegenerar(productos) {
  const usados = new Set(productos.map((p) => p.slug));
  const cambios = [];
  for (const producto of productos) {
    const base = crearSlug(producto.nombre);
    if (!base || producto.slug === base || producto.slug.startsWith(`${base}-`)) continue;
    let slugNuevo = base;
    for (let n = 2; usados.has(slugNuevo); n += 1) slugNuevo = `${base}-${n}`;
    usados.add(slugNuevo);
    cambios.push({ id: producto.id, nombre: producto.nombre, slugViejo: producto.slug, slugNuevo });
  }
  return cambios;
}

function ofrecerEnlaces(caja, productos, repositorio) {
  const cambios = enlacesARegenerar(productos);
  if (!cambios.length) return;

  const ejemplos = cambios.slice(0, 3)
    .map((c) => `<li><code>/producto/${esc(c.slugViejo)}</code> → <code>/producto/${esc(c.slugNuevo)}</code></li>`)
    .join('');
  caja.innerHTML = `
    <div class="panel panel--aviso">
      <p><strong>${cambios.length} ${cambios.length === 1 ? 'producto tiene' : 'productos tienen'} un enlace que no coincide con su nombre.</strong>
        Es el enlace que se manda por WhatsApp. Regenerarlos los hace claros; los enlaces viejos siguen funcionando.</p>
      <ul class="panel__ayuda">${ejemplos}${cambios.length > 3 ? `<li>y ${cambios.length - 3} más</li>` : ''}</ul>
      <button type="button" class="boton boton--chico" data-regenerar>Regenerar enlaces</button>
      <p class="panel__ayuda" data-progreso role="status"></p>
    </div>`;

  caja.querySelector('[data-regenerar]').addEventListener('click', async (evento) => {
    const boton = evento.currentTarget;
    const progreso = caja.querySelector('[data-progreso]');
    boton.disabled = true;
    progreso.textContent = 'Regenerando…';
    try {
      await repositorio.cambiarEnlaces(cambios.map(({ id, slugViejo, slugNuevo }) => ({ id, slugViejo, slugNuevo })));
      for (const { id, slugNuevo } of cambios) {
        const producto = productos.find((p) => p.id === id);
        if (producto) producto.slug = slugNuevo;
      }
      caja.innerHTML = '';
      mostrarAviso(`Listo: ${cambios.length} enlaces regenerados.`);
    } catch (error) {
      progreso.textContent = `No se pudieron regenerar: ${error.message}`;
      boton.disabled = false;
    }
  });
}

function filaHtml(producto) {
  const foto = producto.fotos[0];
  const precios = producto.variantes.map((v) => v.precio);
  const publicado = producto.estado === 'publicado';

  return `
    <li class="fila-producto${publicado ? '' : ' fila-producto--oculto'}" data-producto="${esc(producto.id)}">
      <a class="fila-producto__principal" href="#/editar/${esc(producto.id)}">
        ${foto
          ? `<img class="fila-producto__foto" src="${esc(foto.url)}" alt="" loading="lazy" />`
          : '<span class="fila-producto__foto fila-producto__foto--vacia">sin foto</span>'}
        <span class="fila-producto__texto">
          <strong>${esc(producto.nombre)}</strong>
          ${producto.codigo ? `<small class="fila-producto__id">ID ${producto.codigo}</small>` : ''}
          <small>
            ${producto.variantes.length} ${producto.variantes.length === 1 ? 'variante' : 'variantes'}
            ${precios.length ? ` · desde ${formatearPrecio(Math.min(...precios))}` : ''}
          </small>
          <small class="fila-producto__estado" data-resumen>${resumenEstado(producto)}</small>
        </span>
      </a>

      <label class="interruptor">
        <input type="checkbox" data-publicar ${publicado ? 'checked' : ''} />
        <span class="interruptor__texto">Publicado</span>
      </label>

      ${producto.variantes.length ? `
        <details class="fila-producto__stock">
          <summary>Stock</summary>
          <ul>
            ${producto.variantes.map((v) => `
              <li>
                <label class="interruptor">
                  <input type="checkbox" data-stock="${esc(v.id)}" ${v.enStock ? 'checked' : ''} />
                  <span class="interruptor__texto">${esc(v.nombre)}${v.visible ? '' : ' (oculta)'}</span>
                </label>
              </li>`).join('')}
          </ul>
        </details>` : ''}
    </li>`;
}

function resumenEstado(producto) {
  if (producto.estado === 'oculto') return 'Oculto en la web';
  const sinStock = producto.variantes.filter((v) => !v.enStock).length;
  if (!producto.variantes.length) return 'Sin variantes: no se muestra';
  if (sinStock === producto.variantes.length) return 'Sin stock';
  if (sinStock) return `${sinStock} sin stock`;
  return 'Visible en la web';
}

/** Vista "Lista": nombre del producto y stock de cada variante. */
function tablaStockHtml(productos) {
  return `
    <table class="tabla-stock">
      <thead>
        <tr><th scope="col">Producto</th><th scope="col">Stock</th></tr>
      </thead>
      <tbody>
        ${productos.map((p) => `
          <tr${p.estado === 'oculto' ? ' class="tabla-stock__oculto"' : ''}>
            <th scope="row">
              <a href="#/editar/${esc(p.id)}">${esc(p.nombre)}</a>
              ${p.codigo ? `<small>ID ${p.codigo}</small>` : ''}
              ${p.estado === 'oculto' ? '<small>Oculto en la web</small>' : ''}
            </th>
            <td>
              ${p.variantes.length === 1
                ? textoStockHtml(p.variantes[0])
                : `<ul class="tabla-stock__variantes">
                    ${p.variantes.map((v) => `<li><span>${esc(v.nombre)}</span> ${textoStockHtml(v)}</li>`).join('')}
                  </ul>`}
            </td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

/** Unidades de una variante, "Agotado", o "Sin contar" si no se cargó cantidad. */
function textoStockHtml(variante) {
  if (!variante.enStock) return '<strong class="tabla-stock__agotado">Agotado</strong>';
  if (variante.cantidad != null) return `<strong>${variante.cantidad} u.</strong>`;
  return '<span class="tabla-stock__sin-contar">Disponible (sin contar)</span>';
}

function actualizarFila(fila, producto) {
  fila.classList.toggle('fila-producto--oculto', producto.estado !== 'publicado');
  fila.querySelector('[data-resumen]').textContent = resumenEstado(producto);
}
