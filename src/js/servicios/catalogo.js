/**
 * Servicio de catálogo: carga los datos (demo o Supabase), los prepara y
 * ofrece las consultas que usan las vistas.
 *
 * Reglas de negocio que se aplican acá:
 *  - Solo se muestran productos con estado 'publicado'.
 *  - Las variantes con `visible = false` (y sus fotos) se descartan.
 *  - Un producto sin variantes visibles no se muestra (no tiene precio).
 *  - Un producto está "sin stock" cuando TODAS sus variantes lo están.
 *  - Las categorías se asignan a las FOTOS: una foto etiquetada
 *    'collares-escallas' aparece en "Escallas" y también en "Collares".
 *  - Sin diapositivas activas en la portada, se usan las predeterminadas.
 *  - Orden de los listados: primero los que tienen stock y, dentro de cada
 *    grupo, el orden elegido en el panel ("Ordenar productos").
 */

import { PORTADA_PREDETERMINADA } from '../../datos/portada-predeterminada.js';
import { normalizarColores } from './apariencia.js';
import { posicionEn } from './orden-productos.js';
import { SOBRE_PREDETERMINADO } from './sobre-munay.js';
import { INFO_COMPRA_PREDETERMINADA } from './info-compra.js';

/**
 * @typedef {Object} CatalogoCrudo  Forma común que devuelven los proveedores.
 * @property {Array} categorias
 * @property {Array} productos
 * @property {Array} portada
 * @property {{ colorFondo?: string, colorEncabezado?: string }} [ajustes]
 * @property {Array} [secciones]  Secciones inferiores de la página de inicio
 * @property {Object} [sobre]  Sección "Sobre Munay" (ver servicios/sobre-munay.js)
 * @property {{ productos: string[], destacados: string[] }} [ordenManual]
 *   Orden elegido en el panel (ver servicios/orden-productos.js)
 */

/** @type {Promise<Object> | null} */
let catalogoEnMemoria = null;

/** Indica si hay credenciales de Supabase (si no, se usa el modo demo). */
const usarSupabase = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY,
);

/**
 * Devuelve el catálogo preparado. Se carga una sola vez por visita.
 * Los proveedores se importan de forma dinámica para que el modo demo no
 * descargue la librería de Supabase.
 */
export function obtenerCatalogo() {
  catalogoEnMemoria ??= (async () => {
    const proveedor = usarSupabase
      ? await import('./proveedores/supabase.js')
      : await import('./proveedores/demo.js');
    return prepararCatalogo(await proveedor.cargarCatalogo());
  })();
  // Si falla, no se guarda el error: el próximo intento vuelve a consultar.
  catalogoEnMemoria.catch(() => {
    catalogoEnMemoria = null;
  });
  return catalogoEnMemoria;
}

/* -------------------------------------------------------------------------- */
/* Copia en el navegador                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Para que las visitas que vuelven vean la web al instante, el último
 * catálogo se guarda en el navegador. Al entrar se muestra esa copia y, por
 * detrás, se consultan los datos al día: si algo cambió, se avisa con
 * `alActualizar` para volver a dibujar. Solo con Supabase (en el modo demo
 * los datos ya están en el navegador).
 *
 * La copia se usa solo si tiene menos de 24 horas: quien vuelve después de
 * más tiempo espera los datos al día (como en la primera visita) y no ve
 * nada viejo. La copia se renueva en cada visita.
 */
const CLAVE_COPIA = 'munay-catalogo-v1';
const CLAVE_FECHA = 'munay-catalogo-v1-fecha';
const VIGENCIA_COPIA = 24 * 60 * 60 * 1000; // ms

/**
 * @param {(catalogo: Object) => void} alActualizar  Recibe el catálogo al día
 *   cuando difiere de la copia que se mostró.
 * @returns {Promise<Object>} El catálogo: la copia guardada si hay, si no el al día.
 */
export async function obtenerCatalogoRapido(alActualizar) {
  if (!usarSupabase) return obtenerCatalogo();

  const copia = leerCopia();
  const alDia = consultarAlDia();

  if (!copia) {
    const { crudo, texto } = await alDia;
    textoMostrado = texto;
    return prepararCatalogo(crudo);
  }

  textoMostrado = copia.texto;
  alDia
    .then(({ crudo, texto }) => {
      if (texto !== textoMostrado) {
        textoMostrado = texto;
        alActualizar(prepararCatalogo(crudo));
      }
    })
    .catch(() => {
      // Sin conexión: queda la copia que ya se ve.
    });
  return prepararCatalogo(copia.crudo);
}

/** Datos del catálogo que se están mostrando (para saber si algo cambió). */
let textoMostrado = null;
let ultimaConsulta = 0;

/** Consulta los datos al día y los guarda como copia en el navegador. */
async function consultarAlDia() {
  ultimaConsulta = Date.now();
  const { cargarCatalogo } = await import('./proveedores/supabase.js');
  const crudo = await cargarCatalogo();
  const texto = JSON.stringify(crudo);
  try {
    localStorage.setItem(CLAVE_COPIA, texto);
    localStorage.setItem(CLAVE_FECHA, String(Date.now()));
  } catch {
    // Sin espacio o navegación privada: se sigue sin copia.
  }
  return { crudo, texto };
}

/**
 * En el celular las pestañas quedan abiertas días: al volver a una, la web
 * seguía mostrando el stock y los precios de cuando se abrió. Ahora, al
 * volver a la pestaña (si pasaron más de 2 minutos desde la última consulta),
 * se consultan los datos al día y, si algo cambió, se vuelve a dibujar.
 * @param {(catalogo: Object) => void} alActualizar
 */
export function revisarAlVolver(alActualizar) {
  if (!usarSupabase) return;
  const revisar = () => {
    if (document.visibilityState !== 'visible' || textoMostrado == null) return;
    if (Date.now() - ultimaConsulta < 2 * 60 * 1000) return;
    consultarAlDia()
      .then(({ crudo, texto }) => {
        if (texto === textoMostrado) return;
        textoMostrado = texto;
        alActualizar(prepararCatalogo(crudo));
      })
      .catch(() => {
        // Sin conexión: queda lo que ya se ve.
      });
  };
  document.addEventListener('visibilitychange', revisar);
  // Safari puede devolver la página guardada entera al volver atrás
  window.addEventListener('pageshow', (e) => { if (e.persisted) revisar(); });
}

function leerCopia() {
  try {
    const fecha = Number(localStorage.getItem(CLAVE_FECHA));
    if (!fecha || Date.now() - fecha > VIGENCIA_COPIA) return null;
    const texto = localStorage.getItem(CLAVE_COPIA);
    return texto ? { texto, crudo: JSON.parse(texto) } : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Preparación de datos                                                       */
/* -------------------------------------------------------------------------- */

const porOrden = (a, b) => a.orden - b.orden;

function prepararCatalogo({ categorias, productos, portada, ajustes, secciones, estiloSecciones, sobre, infoCompra, ordenManual, enlacesAnteriores }) {
  const categoriasOrdenadas = [...categorias].sort(porOrden);
  const categoriasPorId = new Map(categoriasOrdenadas.map((c) => [c.id, c]));

  // `rutaSlug` es lo que va en la URL: 'collares' o 'collares/escallas'.
  for (const categoria of categoriasOrdenadas) {
    const padre = categoriasPorId.get(categoria.padreId);
    categoria.rutaSlug = padre ? `${padre.slug}/${categoria.slug}` : categoria.slug;
  }

  return {
    categorias: categoriasOrdenadas,
    categoriasPorId,
    productos: productos
      .filter((producto) => producto.estado === 'publicado')
      .map(prepararProducto)
      .filter((producto) => producto.variantes.length > 0)
      .sort(compararProductos(posicionEn(ordenManual?.productos))),
    portada: diapositivasActivas(portada),
    ajustes: normalizarColores(ajustes),
    secciones: (secciones ?? []).filter((s) => s.activa !== false),
    estiloSecciones: estiloSecciones ?? null, // null = el predeterminado
    sobre: sobre ?? { ...SOBRE_PREDETERMINADO, url: null },
    infoCompra: infoCompra ?? { ...INFO_COMPRA_PREDETERMINADA },
    ordenDestacados: ordenManual?.destacados ?? [],
    enlacesAnteriores: enlacesAnteriores ?? {},
  };
}

/** Diapositivas activas en orden; sin ninguna, las predeterminadas. */
function diapositivasActivas(portada = []) {
  const activas = portada.filter((d) => d.activa !== false).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  return activas.length ? activas : PORTADA_PREDETERMINADA;
}

function prepararProducto(producto) {
  const variantes = producto.variantes.filter((v) => v.visible).sort(porOrden);
  const idsVisibles = new Set(variantes.map((v) => v.id));
  const fotos = producto.fotos
    .filter((foto) => !foto.varianteId || idsVisibles.has(foto.varianteId))
    .sort(porOrden)
    // Sin descripción cargada, la foto se describe con el nombre del producto
    // (lo leen Google y los lectores de pantalla).
    .map((foto, i) => (foto.alt ? foto : { ...foto, alt: i ? `${producto.nombre}, foto ${i + 1}` : producto.nombre }));
  const precios = variantes.map((v) => v.precio);

  return {
    ...producto,
    variantes,
    fotos,
    sinStock: variantes.every((v) => !v.enStock),
    precioMin: Math.min(...precios),
    precioMax: Math.max(...precios),
  };
}

/**
 * Orden de listado: con stock primero; después, el orden elegido en el panel
 * (`posicion`) y, para los que no se ordenaron, el orden de carga.
 */
function compararProductos(posicion) {
  return (a, b) =>
    Number(a.sinStock) - Number(b.sinStock) ||
    posicion(a.id) - posicion(b.id) ||
    a.orden - b.orden;
}

/* -------------------------------------------------------------------------- */
/* Consultas de categorías                                                    */
/* -------------------------------------------------------------------------- */

/** Categorías de primer nivel que se muestran en el menú. */
export function categoriasPrincipales(catalogo) {
  return catalogo.categorias.filter((c) => c.enMenu && !c.padreId);
}

/** Subcategorías visibles de una categoría. */
export function subcategorias(catalogo, padreId) {
  return catalogo.categorias.filter((c) => c.enMenu && c.padreId === padreId);
}

/**
 * Busca una categoría a partir de los segmentos de la URL.
 * Ej: ('collares', 'escallas') → categoría 'collares-escallas'.
 * También encuentra categorías renombradas por su dirección anterior
 * (`slugsAnteriores`), así los links ya compartidos siguen funcionando.
 * Quien la use compara `categoria.rutaSlug` con la URL para corregirla.
 */
export function buscarCategoria(catalogo, slugPadre, slugHijo) {
  const buscar = (lista, slug) =>
    lista.find((c) => c.slug === slug) ?? lista.find((c) => c.slugsAnteriores?.includes(slug)) ?? null;
  const padre = buscar(catalogo.categorias.filter((c) => !c.padreId), slugPadre);
  if (!padre || !slugHijo) return padre;
  return buscar(catalogo.categorias.filter((c) => c.padreId === padre.id), slugHijo);
}

/** Ids de una categoría y sus subcategorías (el árbol tiene dos niveles). */
function idsConDescendientes(catalogo, categoriaId) {
  const ids = new Set([categoriaId]);
  for (const categoria of catalogo.categorias) {
    if (categoria.padreId === categoriaId) ids.add(categoria.id);
  }
  return ids;
}

/* -------------------------------------------------------------------------- */
/* Consultas de tarjetas (lo que se muestra en las grillas)                   */
/* -------------------------------------------------------------------------- */

/**
 * @typedef {Object} Tarjeta
 * @property {Object} producto
 * @property {Object|null} variante  Variante puntual, o null = producto completo.
 * @property {Object[]} fotos         La primera es la portada; las demás van rotando
 *                                    (ver componentes/rotacion-fotos.js).
 */

/** Máximo de fotos que rota una tarjeta (el resto se ve en el detalle). */
const FOTOS_POR_TARJETA = 5;

/**
 * Una tarjeta por producto, con todas sus variantes (vista "Todos").
 * @returns {Tarjeta[]}
 */
export function tarjetasDeProductos(productos) {
  return productos.map((producto) => ({
    producto,
    variante: null,
    fotos: producto.fotos.slice(0, FOTOS_POR_TARJETA),
  }));
}

/**
 * Tarjetas de una categoría: se recorren las FOTOS etiquetadas con esa
 * categoría (o una subcategoría) y se arma una tarjeta por cada variante
 * distinta, así un mismo producto puede aparecer varias veces con sus
 * distintas combinaciones (ej: collar solo / collar con dije).
 * @returns {Tarjeta[]}
 */
export function tarjetasDeCategoria(catalogo, categoria) {
  const idsValidos = idsConDescendientes(catalogo, categoria.id);
  const tarjetas = [];

  for (const producto of catalogo.productos) {
    const fotosPorVariante = new Map();

    for (const foto of producto.fotos) {
      if (!foto.categorias.some((id) => idsValidos.has(id))) continue;
      const clave = foto.varianteId ?? 'general';
      if (!fotosPorVariante.has(clave)) fotosPorVariante.set(clave, []);
      fotosPorVariante.get(clave).push(foto);
    }

    for (const [clave, fotos] of fotosPorVariante) {
      const variante = producto.variantes.find((v) => v.id === clave) ?? null;
      tarjetas.push({
        producto,
        variante,
        fotos: fotos.slice(0, FOTOS_POR_TARJETA),
      });
    }
  }

  return tarjetas;
}

/** Cantidad de "Productos similares" debajo del detalle de un producto. */
const CANTIDAD_SIMILARES = 4;

/**
 * "Productos similares": otros productos de la misma categoría que se
 * muestra en las migas (la subcategoría, si tiene). Si no alcanzan, se
 * completa con los de la categoría principal. Una tarjeta por producto, en
 * el orden de los listados (con stock primero).
 * @returns {Tarjeta[]}
 */
export function productosSimilares(catalogo, producto, anterior = null) {
  const categoria = categoriaDeProducto(catalogo, producto, anterior);
  if (!categoria) return [];
  const padre = categoria.padreId ? catalogo.categoriasPorId.get(categoria.padreId) : null;

  const elegidas = [];
  const vistos = new Set([producto.id]);
  for (const fuente of [categoria, padre].filter(Boolean)) {
    for (const tarjeta of tarjetasDeCategoria(catalogo, fuente)) {
      if (elegidas.length === CANTIDAD_SIMILARES) return elegidas;
      if (vistos.has(tarjeta.producto.id)) continue;
      vistos.add(tarjeta.producto.id);
      elegidas.push(tarjeta);
    }
  }
  return elegidas;
}

/** Fotos para la galería de una variante: primero las propias, luego las generales. */
export function fotosDeVariante(producto, variante) {
  const propias = producto.fotos.filter((f) => variante && f.varianteId === variante.id);
  const generales = producto.fotos.filter((f) => !f.varianteId);
  const resultado = [...propias, ...generales];
  return resultado.length ? resultado : producto.fotos;
}

/* -------------------------------------------------------------------------- */
/* Migas de pan del producto                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Categoría que se muestra en las migas de un producto:
 *  1. La del listado desde el que se llegó (`anterior`, ej: '#/productos/collares/escallas'),
 *     si el producto está en ella.
 *  2. Si no, la primera categoría de sus fotos (la subcategoría, si tiene).
 * @returns {Object|null} categoría (puede ser una subcategoría) o null
 */
export function categoriaDeProducto(catalogo, producto, anterior = null) {
  const ids = new Set(producto.fotos.flatMap((f) => f.categorias));
  const visible = (c) => c?.enMenu && (!c.padreId || catalogo.categoriasPorId.get(c.padreId)?.enMenu);

  const [, slugPadre, slugHijo] = /^#\/productos\/([\w-]+)(?:\/([\w-]+))?/.exec(anterior ?? '') ?? [];
  if (slugPadre) {
    const desde = buscarCategoria(catalogo, slugPadre, slugHijo);
    if (desde && [...idsConDescendientes(catalogo, desde.id)].some((id) => ids.has(id))) return desde;
  }

  const propias = [...ids].map((id) => catalogo.categoriasPorId.get(id)).filter(visible);
  return propias.find((c) => c.padreId) ?? propias[0] ?? null;
}
