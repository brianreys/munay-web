/**
 * Planilla de productos (Excel / CSV): bajar todos los productos y subir la
 * misma planilla con cambios o productos nuevos.
 *
 * Una fila por cada opción (variante) del producto: los datos del producto
 * (nombre, publicado, descripción…) se repiten en cada fila, así se puede
 * filtrar y ordenar en Excel. Las fotos no van en la planilla.
 *
 * Al subirla:
 *  - Con ID: actualiza ese producto. Una celda vacía NO cambia nada.
 *  - Sin ID: producto nuevo (el ID se asigna solo). Varias filas sin ID con
 *    el mismo nombre de producto son opciones del mismo producto nuevo.
 *  - "Opción N°" dice qué opción del producto es cada fila (1 = la primera).
 *    Sin número, se busca por el nombre de la opción; si no existe, se agrega.
 *  - Las columnas "Categorías" y "Enlace" son informativas: no se leen
 *    (las categorías van en cada foto, desde el editor).
 * Antes de guardar se arma la lista de cambios para revisarla; si alguna
 * fila tiene un error, no se aplica nada.
 */

import { limpiarHtml, tieneFormato, textoEnriquecidoHtml } from '../../js/utilidades/texto-enriquecido.js';
import { crearSlug } from './texto.js';

/** Columnas de la planilla, en orden. `clave` es el nombre interno. */
export const COLUMNAS = [
  { clave: 'id', titulo: 'ID' },
  { clave: 'producto', titulo: 'Producto' },
  { clave: 'publicado', titulo: 'Publicado' },
  { clave: 'destacado', titulo: 'Destacado' },
  { clave: 'etiqueta', titulo: 'Nombre de las opciones' },
  { clave: 'descripcion', titulo: 'Descripción' },
  { clave: 'nroOpcion', titulo: 'Opción N°' },
  { clave: 'opcion', titulo: 'Opción' },
  { clave: 'precio', titulo: 'Precio' },
  { clave: 'stock', titulo: 'En stock' },
  { clave: 'cantidad', titulo: 'Cantidad' },
  { clave: 'visible', titulo: 'Opción visible' },
  { clave: 'color', titulo: 'Color' },
  { clave: 'categorias', titulo: 'Categorías (no se modifica)' },
  { clave: 'enlace', titulo: 'Enlace (no se modifica)' },
];

const COLUMNAS_DE_OPCION = ['nroOpcion', 'opcion', 'precio', 'stock', 'cantidad', 'visible', 'color'];

/* -------------------------------------------------------------------------- */
/* Bajar                                                                      */
/* -------------------------------------------------------------------------- */

const siNo = (valor) => (valor ? 'Sí' : 'No');
const numero = (n) => (n == null ? '' : String(Math.round(n * 100) / 100).replace('.', ','));

/**
 * Filas de la planilla (con encabezado), en el orden recibido.
 * @param {Array} productos
 * @param {Array} categorias
 * @param {string} urlWeb  dirección de la web, para la columna "Enlace" (ej: 'https://munaypiezas.com.ar/')
 * @returns {string[][]}
 */
export function productosAPlanilla(productos, categorias, urlWeb) {
  const porId = new Map(categorias.map((c) => [c.id, c]));
  const nombreCategoria = (id) => {
    const c = porId.get(id);
    if (!c) return null;
    const padre = c.padreId ? porId.get(c.padreId) : null;
    return padre ? `${padre.nombre} › ${c.nombre}` : c.nombre;
  };

  const filas = [COLUMNAS.map((c) => c.titulo)];
  for (const producto of productos) {
    const ids = [...new Set(producto.fotos.flatMap((f) => f.categorias))];
    // Si una foto tiene la categoría y su subcategoría, alcanza con la subcategoría.
    const nombres = ids
      .filter((id) => !ids.some((otro) => porId.get(otro)?.padreId === id))
      .map(nombreCategoria)
      .filter(Boolean);
    const comunes = {
      id: producto.codigo ?? '',
      producto: producto.nombre,
      publicado: siNo(producto.estado === 'publicado'),
      destacado: siNo(producto.destacado),
      etiqueta: producto.etiquetaVariante,
      descripcion: producto.descripcion ?? '',
      categorias: nombres.join(', '),
      enlace: `${urlWeb}#/producto/${producto.slug}`,
    };
    const opciones = producto.variantes.length ? producto.variantes : [null];
    opciones.forEach((v, i) => {
      const fila = v
        ? {
          ...comunes,
          nroOpcion: i + 1,
          opcion: v.nombre,
          precio: numero(v.precio),
          stock: siNo(v.enStock),
          cantidad: v.cantidad ?? '',
          visible: siNo(v.visible),
          color: v.color ?? '',
        }
        : comunes;
      filas.push(COLUMNAS.map((c) => fila[c.clave] ?? ''));
    });
  }
  return filas;
}

/* -------------------------------------------------------------------------- */
/* Subir                                                                      */
/* -------------------------------------------------------------------------- */

/** Texto comparable: minúsculas, sin tildes, sin lo que esté entre paréntesis. */
const normalizar = (texto) => String(texto ?? '')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/\(.*?\)/g, '')
  .replace(/[º°]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

const COLUMNA_POR_TITULO = new Map(COLUMNAS.map((c) => [normalizar(c.titulo), c.clave]));

/** "Sí" / "No" (y variantes: si, s, x, 1, no, n, 0…). null = no se entiende. */
export function leerSiNo(texto) {
  const t = normalizar(texto);
  if (['si', 's', 'x', '1', 'true', 'verdadero', 'yes'].includes(t)) return true;
  if (['no', 'n', '0', 'false', 'falso'].includes(t)) return false;
  return null;
}

/**
 * Precio escrito a la argentina o con punto decimal: "18.000", "18000",
 * "$ 18.000,50", "18000.5". null = no es un precio.
 */
export function leerPrecio(texto) {
  let t = String(texto).replace(/[$\s]/g, '');
  if (t.includes(',')) t = t.replaceAll('.', '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replaceAll('.', '');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Math.round(Number(t) * 100) / 100;
}

/** Descripción guardable: HTML limpio, o el texto sin formato pasado a párrafos. */
const descripcionLimpia = (texto) => limpiarHtml(tieneFormato(texto) ? texto : textoEnriquecidoHtml(texto));

const formatoPrecio = (n) => `$${n.toLocaleString('es-AR')}`;

/**
 * @typedef {Object} CambioPlanilla
 * @property {'actualizar'|'nuevo'} tipo
 * @property {Object} producto   el producto completo como queda (listo para guardarProducto)
 * @property {string[]} detalles qué cambia, en palabras
 */

/**
 * Interpreta la planilla subida.
 * @param {string[][]} filas      la primera, el encabezado
 * @param {Array} productos       los productos actuales (con `codigo`)
 * @param {{ nuevoId?: () => string }} [opciones]
 * @returns {{ cambios: CambioPlanilla[], errores: string[], sinCambios: number }}
 */
export function interpretarPlanilla(filas, productos, { nuevoId = () => crypto.randomUUID() } = {}) {
  const errores = [];
  const [encabezado = [], ...datos] = filas;
  const indice = {};
  encabezado.forEach((titulo, i) => {
    const clave = COLUMNA_POR_TITULO.get(normalizar(titulo));
    if (clave && !(clave in indice)) indice[clave] = i;
  });
  if (!('id' in indice) || !('producto' in indice)) {
    return {
      cambios: [],
      errores: ['La planilla no tiene las columnas "ID" y "Producto". Usá la planilla que se baja desde acá.'],
      sinCambios: 0,
    };
  }

  // Filas agrupadas por producto (por ID, o por nombre si es nuevo).
  const grupos = new Map();
  datos.forEach((celdas, i) => {
    const fila = { linea: i + 2 }; // número de fila en Excel (la 1 es el encabezado)
    for (const [clave, posicion] of Object.entries(indice)) fila[clave] = String(celdas[posicion] ?? '').trim();
    const clave = fila.id ? `id:${fila.id}` : fila.producto ? `nuevo:${normalizar(fila.producto)}` : null;
    if (!clave) {
      errores.push(`Fila ${fila.linea}: falta el ID (producto existente) o el nombre del producto (producto nuevo).`);
      return;
    }
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(fila);
  });

  const porCodigo = new Map(productos.map((p) => [String(p.codigo), p]));
  const slugsUsados = new Set(productos.map((p) => p.slug));
  const cambios = [];
  let sinCambios = 0;

  for (const [clave, grupo] of grupos) {
    const existente = clave.startsWith('id:') ? porCodigo.get(grupo[0].id) : null;
    if (clave.startsWith('id:') && !existente) {
      errores.push(`Fila ${grupo[0].linea}: no hay ningún producto con ID ${grupo[0].id}. Para cargar uno nuevo, dejá el ID vacío.`);
      continue;
    }
    const resultado = existente
      ? actualizarProducto(existente, grupo, errores, nuevoId)
      : crearProducto(grupo, errores, nuevoId, slugsUsados);
    if (!resultado) continue;
    if (resultado.detalles.length) cambios.push(resultado);
    else sinCambios += 1;
  }

  return { cambios, errores, sinCambios };
}

/** Primer valor no vacío de una columna en las filas del producto. */
const primero = (grupo, clave) => grupo.find((f) => f[clave])?.[clave] ?? '';

/** Campos del producto (no de las opciones) que trae la planilla. null si hay errores. */
function camposDeProducto(grupo, errores) {
  const campos = {};
  const n = grupo[0].linea;
  const nombre = primero(grupo, 'producto');
  if (nombre) campos.nombre = nombre;

  for (const [clave, campo] of [['publicado', 'estado'], ['destacado', 'destacado']]) {
    const texto = primero(grupo, clave);
    if (!texto) continue;
    const valor = leerSiNo(texto);
    if (valor === null) {
      errores.push(`Fila ${n}: en "${clave === 'publicado' ? 'Publicado' : 'Destacado'}" poné Sí o No (dice "${texto}").`);
      return null;
    }
    campos[campo] = campo === 'estado' ? (valor ? 'publicado' : 'oculto') : valor;
  }
  const etiqueta = primero(grupo, 'etiqueta');
  if (etiqueta) campos.etiquetaVariante = etiqueta;
  const descripcion = primero(grupo, 'descripcion');
  if (descripcion) campos.descripcion = descripcionLimpia(descripcion);
  return campos;
}

/** Campos de una opción que trae una fila. null si hay errores. */
function camposDeOpcion(fila, errores) {
  const campos = {};
  const error = (texto) => {
    errores.push(`Fila ${fila.linea}: ${texto}`);
    return null;
  };
  if (fila.opcion) campos.nombre = fila.opcion;
  if (fila.precio) {
    const precio = leerPrecio(fila.precio);
    if (precio === null) return error(`"${fila.precio}" no es un precio. Escribilo así: 18000 o 18.000`);
    campos.precio = precio;
  }
  if (fila.cantidad) {
    if (!/^\d+$/.test(fila.cantidad)) return error(`en "Cantidad" va un número entero (dice "${fila.cantidad}").`);
    campos.cantidad = Number(fila.cantidad);
  }
  for (const [clave, campo, titulo] of [['stock', 'enStock', 'En stock'], ['visible', 'visible', 'Opción visible']]) {
    if (!fila[clave]) continue;
    const valor = leerSiNo(fila[clave]);
    if (valor === null) return error(`en "${titulo}" poné Sí o No (dice "${fila[clave]}").`);
    campos[campo] = valor;
  }
  if (fila.color) {
    const color = `#${fila.color.replace(/^#/, '')}`.toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(color)) return error(`el color "${fila.color}" no es válido. Usá el código, ej: #1a1a1a`);
    campos.color = color;
  }
  return campos;
}

const tieneDatosDeOpcion = (fila) => COLUMNAS_DE_OPCION.some((c) => fila[c]);

/** Producto existente con los cambios de la planilla. */
function actualizarProducto(original, grupo, errores, nuevoId) {
  const cantidadErrores = errores.length;
  const producto = structuredClone(original);
  const detalles = [];

  const campos = camposDeProducto(grupo, errores);
  if (!campos) return null;
  const textos = {
    nombre: (v) => v,
    estado: (v) => (v === 'publicado' ? 'Sí' : 'No'),
    destacado: (v) => (v ? 'Sí' : 'No'),
    etiquetaVariante: (v) => v,
  };
  const nombresCampo = { nombre: 'Nombre', estado: 'Publicado', destacado: 'Destacado', etiquetaVariante: 'Nombre de las opciones' };
  for (const [campo, valor] of Object.entries(campos)) {
    if (campo === 'descripcion') {
      if (valor !== descripcionLimpia(original.descripcion ?? '')) {
        producto.descripcion = valor;
        detalles.push('Descripción');
      }
    } else if (valor !== original[campo]) {
      detalles.push(`${nombresCampo[campo]}: ${textos[campo](original[campo])} → ${textos[campo](valor)}`);
      producto[campo] = valor;
    }
  }

  const usadas = new Set();
  for (const fila of grupo.filter(tieneDatosDeOpcion)) {
    const opcion = camposDeOpcion(fila, errores);
    if (!opcion) continue;

    let variante = null;
    if (fila.nroOpcion) {
      if (!/^\d+$/.test(fila.nroOpcion) || Number(fila.nroOpcion) < 1) {
        errores.push(`Fila ${fila.linea}: "Opción N°" tiene que ser 1, 2, 3…`);
        continue;
      }
      variante = producto.variantes[Number(fila.nroOpcion) - 1] ?? null;
    } else if (opcion.nombre) {
      variante = producto.variantes.find((v) => normalizar(v.nombre) === normalizar(opcion.nombre)) ?? null;
    }

    if (variante) {
      if (usadas.has(variante.id)) {
        errores.push(`Fila ${fila.linea}: la opción "${variante.nombre}" aparece dos veces.`);
        continue;
      }
      usadas.add(variante.id);
      const etiqueta = `«${variante.nombre}»`;
      if (opcion.nombre && opcion.nombre !== variante.nombre) detalles.push(`Opción ${etiqueta}: nombre → «${opcion.nombre}»`);
      if (opcion.precio != null && opcion.precio !== variante.precio) {
        detalles.push(`Precio de ${etiqueta}: ${formatoPrecio(variante.precio)} → ${formatoPrecio(opcion.precio)}`);
      }
      if (opcion.enStock != null && opcion.enStock !== variante.enStock) {
        detalles.push(`${etiqueta}: ${opcion.enStock ? 'con stock' : 'sin stock'}`);
      }
      if (opcion.cantidad != null && opcion.cantidad !== variante.cantidad) {
        detalles.push(`Cantidad de ${etiqueta}: ${variante.cantidad ?? 'sin contar'} → ${opcion.cantidad}`);
      }
      if (opcion.visible != null && opcion.visible !== variante.visible) {
        detalles.push(`${etiqueta}: ${opcion.visible ? 'visible' : 'oculta'}`);
      }
      if (opcion.color && opcion.color !== variante.color) detalles.push(`Color de ${etiqueta}: ${opcion.color}`);
      Object.assign(variante, opcion);
    } else {
      const nueva = opcionNueva(fila, opcion, errores, nuevoId, producto.variantes.length);
      if (!nueva) continue;
      producto.variantes.push(nueva);
      usadas.add(nueva.id);
      detalles.push(`Opción nueva «${nueva.nombre}» (${formatoPrecio(nueva.precio)})`);
    }
  }

  if (errores.length > cantidadErrores) return null;
  return { tipo: 'actualizar', producto, detalles };
}

function opcionNueva(fila, opcion, errores, nuevoId, orden) {
  if (opcion.precio == null) {
    errores.push(`Fila ${fila.linea}: para agregar la opción "${opcion.nombre ?? 'nueva'}" falta el precio.`);
    return null;
  }
  return {
    id: nuevoId(),
    nombre: opcion.nombre ?? 'Único',
    precio: opcion.precio,
    cantidad: opcion.cantidad ?? null,
    enStock: opcion.enStock ?? true,
    visible: opcion.visible ?? true,
    color: opcion.color ?? null,
    orden,
  };
}

/** Producto nuevo a partir de sus filas. */
function crearProducto(grupo, errores, nuevoId, slugsUsados) {
  const cantidadErrores = errores.length;
  const campos = camposDeProducto(grupo, errores);
  if (!campos) return null;

  const variantes = [];
  for (const fila of grupo) {
    const opcion = camposDeOpcion(fila, errores);
    if (!opcion) continue;
    const nueva = opcionNueva(fila, opcion, errores, nuevoId, variantes.length);
    if (nueva) variantes.push(nueva);
  }
  if (errores.length > cantidadErrores) return null;

  const base = crearSlug(campos.nombre) || 'producto';
  let slug = base;
  for (let n = 2; slugsUsados.has(slug); n++) slug = `${base}-${n}`;
  slugsUsados.add(slug);

  const producto = {
    id: nuevoId(),
    slug,
    nombre: campos.nombre,
    descripcion: campos.descripcion ?? '',
    etiquetaVariante: campos.etiquetaVariante ?? 'Opciones',
    estado: campos.estado ?? 'oculto', // sin fotos todavía: oculto, salvo que diga "Sí"
    destacado: campos.destacado ?? false,
    variantes,
    fotos: [],
  };
  const detalles = [
    `${variantes.length} ${variantes.length === 1 ? 'opción' : 'opciones'}: ${variantes.map((v) => `«${v.nombre}» ${formatoPrecio(v.precio)}`).join(', ')}`,
    producto.estado === 'publicado' ? 'Publicado' : 'Oculto (sin fotos todavía)',
  ];
  return { tipo: 'nuevo', producto, detalles };
}
