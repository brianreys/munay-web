/**
 * Repositorio del MODO DEMO: guarda todo en el navegador (ver almacen-demo.js).
 * No pide login. Las fotos se guardan como texto "data:" dentro del catálogo.
 * Interfaz documentada en `repositorio.js`.
 *
 * Imita lo que hace la base de datos real: versión de cada producto para
 * detectar cambios desde otro lado, historial de cambios, precios en lote y
 * ventas que descuentan stock.
 */

import {
  guardarCatalogoDemo,
  leerCatalogoDemo,
  restablecerCatalogoDemo,
} from '../../datos/almacen-demo.js';
import { normalizarColores } from '../../js/servicios/apariencia.js';
import { SOBRE_PREDETERMINADO } from '../../js/servicios/sobre-munay.js';
import { normalizarEstiloSecciones } from '../../js/servicios/secciones.js';
import { APARTADOS_INFO_COMPRA, INFO_COMPRA_PREDETERMINADA } from '../../js/servicios/info-compra.js';
import { CLAVE_DEMO } from '../../js/servicios/pagos.js';
import { limpiarHtml } from '../../js/utilidades/texto-enriquecido.js';
import { blobADataUrl } from '../utilidades/imagenes.js';
import { calcularPrecio, productosDeCategoria } from '../utilidades/precios.js';
import { MIGRACIONES } from './migraciones.js';

export const modo = 'demo';

/** Cambios que guarda el historial del modo demo (los más viejos se descartan). */
const MAXIMO_HISTORIAL = 500;

let datos = conCodigos(leerCatalogoDemo());

/**
 * ID de producto (1, 2, 3…), como la migración 08: los que no tienen se
 * numeran en orden y `ultimoCodigo` evita repetir el número de uno borrado.
 */
function conCodigos(catalogo) {
  let ultimo = Math.max(catalogo.ultimoCodigo ?? 0, ...catalogo.productos.map((p) => p.codigo ?? 0));
  const productos = catalogo.productos.map((p) => (p.codigo ? p : { ...p, codigo: ++ultimo }));
  return { ...catalogo, productos, ultimoCodigo: ultimo };
}

/** Reemplaza los datos y los guarda; si falla, deja todo como estaba. */
function persistir(nuevosDatos) {
  guardarCatalogoDemo(nuevosDatos);
  datos = nuevosDatos;
}

const ahora = () => new Date().toISOString();

/* -------------------------------------------------------------------------- */
/* Historial                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Diferencias entre dos versiones de un registro, solo en `campos`.
 * @returns {{ antes: Object, despues: Object } | null} null si no cambió nada
 */
function diferencias(antes, despues, campos) {
  const cambiados = campos.filter((c) => JSON.stringify(antes?.[c]) !== JSON.stringify(despues?.[c]));
  if (!cambiados.length) return null;
  return {
    antes: Object.fromEntries(cambiados.map((c) => [c, antes?.[c] ?? null])),
    despues: Object.fromEntries(cambiados.map((c) => [c, despues?.[c] ?? null])),
  };
}

/** Arma una entrada del historial (misma forma que `listarHistorial` de Supabase). */
function entrada(tabla, accion, contexto, { antes = null, despues = null, registroId = null } = {}) {
  return { tabla, accion, contexto, antes, despues, registroId, fecha: ahora(), usuario: 'Modo demo' };
}

/** Datos con las entradas nuevas agregadas al historial. */
function conHistorial(nuevosDatos, entradas) {
  const lista = nuevosDatos.historial ?? [];
  let id = lista[0]?.id ?? 0;
  const nuevas = entradas.filter(Boolean).map((e) => ({ ...e, id: ++id })).reverse();
  return { ...nuevosDatos, historial: [...nuevas, ...lista].slice(0, MAXIMO_HISTORIAL) };
}

const CAMPOS_PRODUCTO = ['nombre', 'descripcion', 'etiquetaVariante', 'estado', 'destacado', 'slug'];
const CAMPOS_VARIANTE = ['nombre', 'precio', 'enStock', 'cantidad', 'visible', 'color'];

/** Entradas del historial al guardar un producto: el producto, cada variante y las fotos. */
function cambiosDeProducto(anterior, guardado) {
  if (!anterior) {
    return [
      entrada('productos', 'alta', guardado.nombre, { despues: elegir(guardado, CAMPOS_PRODUCTO), registroId: guardado.id }),
      ...guardado.variantes.map((v) =>
        entrada('variantes', 'alta', `${guardado.nombre} · ${v.nombre}`, { despues: elegir(v, CAMPOS_VARIANTE), registroId: v.id })),
    ];
  }

  const entradas = [];
  const delProducto = diferencias(anterior, guardado, CAMPOS_PRODUCTO);
  if (delProducto) entradas.push(entrada('productos', 'cambio', guardado.nombre, { ...delProducto, registroId: guardado.id }));

  const previas = new Map(anterior.variantes.map((v) => [v.id, v]));
  for (const variante of guardado.variantes) {
    const previa = previas.get(variante.id);
    const contexto = `${guardado.nombre} · ${variante.nombre}`;
    if (!previa) {
      entradas.push(entrada('variantes', 'alta', contexto, { despues: elegir(variante, CAMPOS_VARIANTE), registroId: variante.id }));
    } else {
      const cambio = diferencias(previa, variante, CAMPOS_VARIANTE);
      if (cambio) entradas.push(entrada('variantes', 'cambio', contexto, { ...cambio, registroId: variante.id }));
    }
    previas.delete(variante.id);
  }
  for (const quitada of previas.values()) {
    entradas.push(entrada('variantes', 'baja', `${guardado.nombre} · ${quitada.nombre}`, { antes: elegir(quitada, CAMPOS_VARIANTE), registroId: quitada.id }));
  }

  const idsAntes = new Set(anterior.fotos.map((f) => f.id));
  const idsDespues = new Set(guardado.fotos.map((f) => f.id));
  guardado.fotos.filter((f) => !idsAntes.has(f.id)).forEach((f) =>
    entradas.push(entrada('fotos', 'alta', guardado.nombre, { registroId: f.id })));
  anterior.fotos.filter((f) => !idsDespues.has(f.id)).forEach((f) =>
    entradas.push(entrada('fotos', 'baja', guardado.nombre, { registroId: f.id })));

  return entradas;
}

const elegir = (objeto, campos) => Object.fromEntries(campos.map((c) => [c, objeto[c] ?? null]));

/* -------------------------------------------------------------------------- */
/* Sesión                                                                     */
/* -------------------------------------------------------------------------- */

export async function obtenerUsuario() {
  return { email: 'demo', nombre: 'Modo demo' };
}

export async function iniciarSesion() {
  return obtenerUsuario();
}

export async function cerrarSesion() {}

export async function pedirRecuperacion() {
  throw new Error('En el modo demo no hay contraseñas.');
}

export async function cambiarClave() {
  throw new Error('En el modo demo no hay contraseñas.');
}

/* -------------------------------------------------------------------------- */
/* Productos y categorías                                                     */
/* -------------------------------------------------------------------------- */

export async function listarCategorias() {
  return structuredClone(datos.categorias);
}

export async function listarProductos() {
  return structuredClone(datos.productos);
}

export async function guardarProducto(producto) {
  const repetido = datos.productos.find((p) => p.slug === producto.slug && p.id !== producto.id);
  if (repetido) {
    throw new Error(`Ya existe otro producto con el enlace "${producto.slug}". Cambiá el nombre.`);
  }

  // Igual que la base: si el producto cambió desde que se abrió el editor, no se pisa.
  const anterior = datos.productos.find((p) => p.id === producto.id) ?? null;
  if (producto.actualizadoEn && !anterior) {
    throw new Error('Este producto se eliminó desde otro dispositivo.');
  }
  if (producto.actualizadoEn && anterior?.actualizadoEn && anterior.actualizadoEn !== producto.actualizadoEn) {
    throw new Error(
      'Este producto se modificó desde otro dispositivo (o se registró una venta) mientras lo editabas. Para no pisar esos cambios no se guardó nada: anotá lo que cambiaste, recargá la página y volvé a hacerlo.',
    );
  }

  const fotos = await Promise.all(
    producto.fotos.map(async (foto, indice) => ({
      id: foto.id,
      url: foto.archivo ? await blobADataUrl(foto.archivo) : foto.url,
      urlMini: foto.archivoMini ? await blobADataUrl(foto.archivoMini) : (foto.urlMini ?? null),
      alt: foto.alt,
      varianteId: foto.varianteId,
      orden: indice,
      categorias: [...foto.categorias],
    })),
  );

  const ultimoCodigo = anterior ? datos.ultimoCodigo : datos.ultimoCodigo + 1;
  const guardado = {
    ...producto,
    codigo: anterior?.codigo ?? ultimoCodigo,
    actualizadoEn: ahora(),
    variantes: producto.variantes.map((v, indice) => ({
      ...v,
      // Con unidades cargadas, "en stock" se calcula solo (como el trigger de la base).
      enStock: v.cantidad != null ? v.cantidad > 0 : v.enStock,
      orden: indice,
    })),
    fotos,
  };

  const productos = anterior
    ? datos.productos.map((p) => (p.id === producto.id ? guardado : p))
    : [...datos.productos, guardado];

  persistir(conHistorial({ ...datos, productos, ultimoCodigo }, cambiosDeProducto(anterior, guardado)));
  return { actualizadoEn: guardado.actualizadoEn };
}

export async function guardarMiniatura(productoId, fotoId, archivo) {
  const urlMini = await blobADataUrl(archivo);
  persistir({
    ...datos,
    productos: datos.productos.map((p) => (p.id !== productoId ? p : {
      ...p,
      fotos: p.fotos.map((f) => (f.id === fotoId ? { ...f, urlMini } : f)),
    })),
  });
}

export async function actualizarProducto(id, cambios) {
  const anterior = datos.productos.find((p) => p.id === id);
  const actualizado = { ...anterior, ...cambios, actualizadoEn: ahora() };
  persistir(conHistorial(
    { ...datos, productos: datos.productos.map((p) => (p.id === id ? actualizado : p)) },
    [diferencias(anterior, actualizado, CAMPOS_PRODUCTO) &&
      entrada('productos', 'cambio', anterior.nombre, { ...diferencias(anterior, actualizado, CAMPOS_PRODUCTO), registroId: id })],
  ));
}

export async function actualizarVariante(id, cambios) {
  const entradas = [];
  const productos = datos.productos.map((p) => {
    const previa = p.variantes.find((v) => v.id === id);
    if (!previa) return p;
    const nueva = { ...previa, ...cambios };
    const cambio = diferencias(previa, nueva, CAMPOS_VARIANTE);
    if (cambio) entradas.push(entrada('variantes', 'cambio', `${p.nombre} · ${previa.nombre}`, { ...cambio, registroId: id }));
    return { ...p, actualizadoEn: ahora(), variantes: p.variantes.map((v) => (v.id === id ? nueva : v)) };
  });
  persistir(conHistorial({ ...datos, productos }, entradas));
}

export async function eliminarProducto(producto) {
  persistir(conHistorial(
    { ...datos, productos: datos.productos.filter((p) => p.id !== producto.id) },
    [entrada('productos', 'baja', producto.nombre, { antes: elegir(producto, CAMPOS_PRODUCTO), registroId: producto.id })],
  ));
}

/** Igual que la función `ajustar_precios` de la base. Devuelve cuántas variantes cambiaron. */
export async function ajustarPrecios(ajuste) {
  const elegidos = new Set(productosDeCategoria(datos.productos, datos.categorias, ajuste.categoriaId).map((p) => p.id));
  const entradas = [];
  let cantidad = 0;
  const productos = datos.productos.map((p) => {
    if (!elegidos.has(p.id)) return p;
    return {
      ...p,
      actualizadoEn: ahora(),
      variantes: p.variantes.map((v) => {
        cantidad += 1;
        const precio = calcularPrecio(v.precio, ajuste);
        if (precio !== v.precio) {
          entradas.push(entrada('variantes', 'cambio', `${p.nombre} · ${v.nombre}`, {
            antes: { precio: v.precio }, despues: { precio }, registroId: v.id,
          }));
        }
        return { ...v, precio };
      }),
    };
  });
  persistir(conHistorial({ ...datos, productos }, entradas));
  return cantidad;
}

export async function guardarCategorias(cambios) {
  const porId = new Map(datos.categorias.map((c) => [c.id, c]));
  const entradas = cambios.map((c) => {
    const previa = porId.get(c.id);
    const nueva = { ...previa, ...c };
    // Como la base (migración 06): el slug viejo queda para redirigir links compartidos.
    if (previa && previa.slug !== nueva.slug) {
      const anteriores = (previa.slugsAnteriores ?? []).filter((s) => s !== previa.slug && s !== nueva.slug);
      nueva.slugsAnteriores = [...anteriores, previa.slug];
    }
    porId.set(c.id, nueva);
    if (!previa) return entrada('categorias', 'alta', nueva.nombre, { despues: elegir(nueva, ['nombre', 'enMenu']), registroId: c.id });
    const cambio = diferencias(previa, nueva, ['nombre', 'enMenu', 'orden']);
    return cambio && entrada('categorias', 'cambio', nueva.nombre, { ...cambio, registroId: c.id });
  });
  persistir(conHistorial({ ...datos, categorias: [...porId.values()] }, entradas));
}

export async function eliminarCategoria(id) {
  // Igual que en la base: se van las subcategorías y se quitan de las fotos.
  const ids = new Set([id, ...datos.categorias.filter((c) => c.padreId === id).map((c) => c.id)]);
  const categoria = datos.categorias.find((c) => c.id === id);
  persistir(conHistorial({
    ...datos,
    categorias: datos.categorias.filter((c) => !ids.has(c.id)),
    productos: datos.productos.map((p) => ({
      ...p,
      fotos: p.fotos.map((f) => ({ ...f, categorias: f.categorias.filter((c) => !ids.has(c)) })),
    })),
  }, [entrada('categorias', 'baja', categoria?.nombre ?? '', { registroId: id })]));
}

/* -------------------------------------------------------------------------- */
/* Portada, colores y secciones                                               */
/* -------------------------------------------------------------------------- */

export async function listarPortada() {
  // Las diapositivas de ejemplo no traen id ni orden: se completan acá.
  return datos.portada.map((d, indice) => ({
    id: d.id ?? `demo-${indice}`,
    urlMovil: null,
    titulo: '',
    subtitulo: '',
    enlace: '',
    textoBoton: '',
    activa: true,
    orden: indice,
    ...structuredClone(d),
  }));
}

export async function guardarPortada(diapositivas) {
  const portada = await Promise.all(
    diapositivas.map(async ({ archivo, archivoMovil, archivoOriginal, archivoOriginalMovil, ...diapositiva }, indice) => {
      // En el modo demo las fotos se guardan como texto "data:" (no hay archivos).
      const urlOriginal = archivoOriginal ? await blobADataUrl(archivoOriginal) : (diapositiva.urlOriginal ?? null);
      let urlOriginalMovil = diapositiva.urlOriginalMovil ?? null;
      if (archivoOriginalMovil) {
        urlOriginalMovil = archivoOriginalMovil === archivoOriginal ? urlOriginal : await blobADataUrl(archivoOriginalMovil);
      }
      return {
        ...diapositiva,
        url: archivo ? await blobADataUrl(archivo) : diapositiva.url,
        urlMovil: archivoMovil ? await blobADataUrl(archivoMovil) : diapositiva.urlMovil,
        urlOriginal,
        urlOriginalMovil,
        orden: indice,
      };
    }),
  );
  persistir(conHistorial({ ...datos, portada }, [entrada('portada', 'cambio', 'Portada')]));
}

export async function obtenerColores() {
  return normalizarColores(datos.ajustes);
}

export async function guardarColores(colores) {
  const anteriores = normalizarColores(datos.ajustes);
  const nuevos = normalizarColores(colores);
  const cambio = diferencias(anteriores, nuevos, Object.keys(nuevos));
  persistir(conHistorial({ ...datos, ajustes: nuevos }, [cambio && entrada('ajustes', 'cambio', 'Colores', cambio)]));
}

export async function listarSecciones() {
  return structuredClone(datos.secciones ?? []);
}

export async function obtenerEstiloSecciones() {
  return normalizarEstiloSecciones(datos.estiloSecciones);
}

export async function guardarSecciones(secciones, estilo) {
  const lista = await Promise.all(
    secciones.map(async ({ archivo, ...s }) => ({
      ...s,
      ruta: s.ruta ?? s.id,
      url: archivo ? await blobADataUrl(archivo) : s.url,
    })),
  );
  persistir(conHistorial({ ...datos, secciones: lista, estiloSecciones: normalizarEstiloSecciones(estilo) }, [entrada('ajustes', 'cambio', 'Secciones')]));
}

export async function obtenerInfoCompra() {
  return structuredClone(datos.infoCompra ?? { ...INFO_COMPRA_PREDETERMINADA });
}

export async function guardarInfoCompra(info) {
  const infoCompra = Object.fromEntries(APARTADOS_INFO_COMPRA.map(({ clave }) => [clave, limpiarHtml(info[clave] ?? '')]));
  persistir(conHistorial({ ...datos, infoCompra }, [entrada('ajustes', 'cambio', 'info_compra')]));
}

export async function obtenerSobre() {
  return structuredClone(datos.sobre ?? { ...SOBRE_PREDETERMINADO, url: null });
}

export async function guardarSobre({
  activa = true, sobretitulo, titulo, texto, posicion = 'izquierda', alineacionTitulo = 'izquierda', fotoPara = null,
  ruta = null, url = null, archivo = null, rutaMovil = null, urlMovil = null, archivoMovil = null,
}) {
  // En el modo demo las fotos se guardan como texto "data:" (no hay archivos).
  const rutaFinal = archivo ? 'sobre-demo' : ruta;
  const conMovil = Boolean(rutaFinal) && Boolean(archivoMovil || rutaMovil);
  const sobre = {
    activa: activa !== false,
    sobretitulo: sobretitulo.trim(),
    titulo: titulo.trim(),
    texto: limpiarHtml(texto),
    posicion,
    alineacionTitulo,
    fotoPara: rutaFinal ? fotoPara : null,
    ruta: rutaFinal,
    url: archivo ? await blobADataUrl(archivo) : (ruta ? url : null),
    rutaMovil: conMovil ? (archivoMovil ? 'sobre-demo-movil' : rutaMovil) : null,
    urlMovil: conMovil ? (archivoMovil ? await blobADataUrl(archivoMovil) : urlMovil) : null,
  };
  persistir(conHistorial({ ...datos, sobre }, [entrada('ajustes', 'cambio', 'sobre_munay')]));
}

export async function obtenerOrden() {
  return structuredClone(datos.ordenManual ?? { productos: [], destacados: [] });
}

export async function guardarOrden({ productos, destacados }) {
  const anterior = datos.ordenManual ?? { productos: [], destacados: [] };
  const ordenManual = { productos: productos ?? anterior.productos, destacados: destacados ?? anterior.destacados };
  persistir(conHistorial({ ...datos, ordenManual }, [
    productos && entrada('ajustes', 'cambio', 'orden_productos'),
    destacados && entrada('ajustes', 'cambio', 'orden_destacados'),
  ]));
}

export async function cambiarEnlaces(cambios) {
  const enlacesAnteriores = { ...(datos.enlacesAnteriores ?? {}) };
  for (const { id, slugViejo, slugNuevo } of cambios) {
    enlacesAnteriores[slugViejo] = id;
    delete enlacesAnteriores[slugNuevo];
  }
  const nuevos = new Map(cambios.map((c) => [c.id, c.slugNuevo]));
  persistir(conHistorial({
    ...datos,
    enlacesAnteriores,
    productos: datos.productos.map((p) => (nuevos.has(p.id) ? { ...p, slug: nuevos.get(p.id) } : p)),
  }, [entrada('ajustes', 'cambio', 'enlaces_anteriores')]));
}

export async function obtenerPaleta() {
  return [...(datos.paleta ?? [])];
}

export async function guardarPaleta(colores) {
  persistir({ ...datos, paleta: [...colores] });
}

/* -------------------------------------------------------------------------- */
/* Ventas                                                                     */
/* -------------------------------------------------------------------------- */

/** Ventas del período (`hasta` no incluido), las más nuevas primero. */
export async function listarVentas({ desde = null, hasta = null } = {}) {
  return structuredClone(datos.ventas ?? []).filter((v) => {
    const fecha = new Date(v.fecha);
    return (!desde || fecha >= desde) && (!hasta || fecha < hasta);
  });
}

/** Igual que la función `registrar_venta` de la base: valida, descuenta y guarda. */
export async function registrarVenta({ varianteId, cantidad, precioUnitario, nota, medioPago, cliente }) {
  const producto = datos.productos.find((p) => p.variantes.some((v) => v.id === varianteId));
  const variante = producto?.variantes.find((v) => v.id === varianteId);
  if (!variante) throw new Error('El producto elegido ya no existe.');
  if (!(cantidad > 0)) throw new Error('La cantidad tiene que ser mayor a cero.');
  if (variante.cantidad != null && variante.cantidad < cantidad) {
    throw new Error(`No alcanza el stock: quedan ${variante.cantidad} unidades.`);
  }

  const venta = {
    id: crypto.randomUUID(),
    varianteId,
    productoNombre: producto.nombre,
    varianteNombre: variante.nombre,
    cantidad,
    precioUnitario: precioUnitario ?? variante.precio,
    nota: nota ?? '',
    medioPago: medioPago ?? '',
    cliente: cliente ?? '',
    anulada: false,
    fecha: ahora(),
  };
  persistir(conHistorial({
    ...datos,
    productos: conCantidad(varianteId, (c) => c - cantidad),
    ventas: [venta, ...(datos.ventas ?? [])],
  }, [entrada('ventas', 'alta', `${producto.nombre} · ${variante.nombre}`, {
    despues: { cantidad, precio_unitario: venta.precioUnitario, medio_pago: venta.medioPago }, registroId: venta.id,
  })]));
  return structuredClone(venta);
}

/** Igual que `registrar_venta_varios`: valida todo antes de guardar; si algo falla, no guarda nada. */
export async function registrarVentaVarios({ items, medioPago, cliente, nota }) {
  if (!items?.length) throw new Error('Agregá al menos un producto.');
  const pedidas = new Map();
  const lineas = items.map((item) => {
    if (item.libre) {
      if (!item.nombre?.trim()) throw new Error('Escribí qué se vendió en el ítem libre.');
      if (!(item.cantidad > 0)) throw new Error('La cantidad tiene que ser mayor a cero.');
      return { producto: { nombre: item.nombre.trim() }, variante: { id: null, nombre: '' }, item };
    }
    const producto = datos.productos.find((p) => p.variantes.some((v) => v.id === item.varianteId));
    const variante = producto?.variantes.find((v) => v.id === item.varianteId);
    if (!variante) throw new Error('Uno de los productos elegidos ya no existe.');
    if (!(item.cantidad > 0)) throw new Error('La cantidad tiene que ser mayor a cero.');
    const total = (pedidas.get(variante.id) ?? 0) + item.cantidad;
    if (variante.cantidad != null && variante.cantidad < total) {
      throw new Error(`No alcanza el stock de ${producto.nombre}: quedan ${variante.cantidad} unidades.`);
    }
    pedidas.set(variante.id, total);
    return { producto, variante, item };
  });

  const grupo = crypto.randomUUID();
  const fecha = ahora();
  const ventas = lineas.map(({ producto, variante, item }) => ({
    id: crypto.randomUUID(),
    varianteId: variante.id,
    productoNombre: producto.nombre,
    varianteNombre: variante.nombre,
    cantidad: item.cantidad,
    precioUnitario: item.precioUnitario ?? variante.precio,
    nota: nota ?? '',
    medioPago: medioPago ?? '',
    cliente: cliente ?? '',
    anulada: false,
    fecha,
    grupo,
  }));
  // conCantidad lee `datos`: se le pasa cada vez el catálogo ya descontado
  const original = datos;
  let productos = datos.productos;
  try {
    for (const [varianteId, cantidad] of pedidas) {
      if (!varianteId) continue;
      datos = { ...original, productos };
      productos = conCantidad(varianteId, (c) => c - cantidad);
    }
  } finally {
    datos = original;
  }
  persistir(conHistorial({
    ...datos,
    productos,
    ventas: [...ventas, ...(datos.ventas ?? [])],
  }, ventas.map((venta) => entrada('ventas', 'alta', `${venta.productoNombre} · ${venta.varianteNombre}`, {
    despues: { cantidad: venta.cantidad, precio_unitario: venta.precioUnitario, medio_pago: venta.medioPago }, registroId: venta.id,
  }))));
  return structuredClone(ventas);
}

/** Igual que en Supabase (migración 11): corrige la venta y ajusta el stock por la diferencia. */
export async function editarVenta({ filas, medioPago, cliente, nota, fecha = null }) {
  if (!filas?.length) throw new Error('No hay productos para guardar.');
  const original = datos;
  let productos = datos.productos;
  const cambios = new Map();
  try {
    for (const fila of filas) {
      const venta = (datos.ventas ?? []).find((v) => v.id === fila.id);
      if (!venta) throw new Error('Una de las ventas ya no existe.');
      const comunes = { medioPago: medioPago ?? '', cliente: cliente ?? '', nota: nota ?? '', fecha: fecha ? fecha.toISOString() : venta.fecha };
      if (venta.anulada) {
        cambios.set(venta.id, { ...venta, ...comunes });
        continue;
      }
      if (!(fila.cantidad > 0)) throw new Error('La cantidad tiene que ser mayor a cero.');
      if (!(fila.precioUnitario >= 0)) throw new Error('El precio no puede ser negativo.');
      const diferencia = fila.cantidad - venta.cantidad;
      if (diferencia && venta.varianteId) {
        datos = { ...original, productos };
        const variante = productos.flatMap((p) => p.variantes).find((v) => v.id === venta.varianteId);
        if (variante?.cantidad != null && variante.cantidad < diferencia) {
          throw new Error(`No alcanza el stock de ${venta.productoNombre}: quedan ${variante.cantidad} unidades.`);
        }
        productos = conCantidad(venta.varianteId, (c) => c - diferencia);
      }
      cambios.set(venta.id, {
        ...venta,
        ...comunes,
        productoNombre: fila.nombre?.trim() || venta.productoNombre,
        cantidad: fila.cantidad,
        precioUnitario: fila.precioUnitario,
      });
    }
  } finally {
    datos = original;
  }
  persistir(conHistorial({
    ...datos,
    productos,
    ventas: datos.ventas.map((v) => cambios.get(v.id) ?? v),
  }, [...cambios.values()].map((v) => entrada('ventas', 'cambio', `${v.productoNombre} · ${v.varianteNombre}`, {
    despues: { cantidad: v.cantidad, precio_unitario: v.precioUnitario, medio_pago: v.medioPago }, registroId: v.id,
  }))));
  return structuredClone([...cambios.values()]);
}

/* ----- Movimientos de dinero entre medios de pago ----- */

export async function listarMovimientos({ desde = null, hasta = null } = {}) {
  return structuredClone(datos.movimientos ?? []).filter((m) => {
    const fecha = new Date(m.fecha);
    return (!desde || fecha >= desde) && (!hasta || fecha < hasta);
  });
}

export async function registrarMovimiento({ desde, hacia, monto, nota = '', fecha = null }) {
  if (!desde || !hacia || desde === hacia) throw new Error('Elegí dos medios de pago distintos.');
  if (!(monto > 0)) throw new Error('El monto tiene que ser mayor a cero.');
  const movimiento = { id: crypto.randomUUID(), desde, hacia, monto, nota, fecha: (fecha ?? new Date()).toISOString() };
  const lista = [movimiento, ...(datos.movimientos ?? [])].sort((a, b) => b.fecha.localeCompare(a.fecha));
  persistir({ ...datos, movimientos: lista });
  return structuredClone(movimiento);
}

export async function eliminarMovimiento(id) {
  persistir({ ...datos, movimientos: (datos.movimientos ?? []).filter((m) => m.id !== id) });
}

export async function anularVenta(id) {
  const venta = (datos.ventas ?? []).find((v) => v.id === id);
  if (!venta) throw new Error('La venta no existe.');
  if (venta.anulada) throw new Error('Esta venta ya estaba anulada.');
  persistir(conHistorial({
    ...datos,
    productos: conCantidad(venta.varianteId, (c) => c + venta.cantidad),
    ventas: datos.ventas.map((v) => (v.id === id ? { ...v, anulada: true } : v)),
  }, [entrada('ventas', 'cambio', `${venta.productoNombre} · ${venta.varianteNombre}`, {
    antes: { anulada: false }, despues: { anulada: true }, registroId: id,
  })]));
}

/** Productos con la cantidad de una variante cambiada (si se cuenta) y su stock al día. */
function conCantidad(varianteId, cambio) {
  return datos.productos.map((p) => {
    if (!p.variantes.some((v) => v.id === varianteId)) return p;
    return {
      ...p,
      actualizadoEn: ahora(),
      variantes: p.variantes.map((v) => {
        if (v.id !== varianteId || v.cantidad == null) return v;
        const cantidad = cambio(v.cantidad);
        return { ...v, cantidad, enStock: cantidad > 0 };
      }),
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Historial y migraciones                                                    */
/* -------------------------------------------------------------------------- */

export async function listarHistorial({ antesDe = null, limite = 100 } = {}) {
  return structuredClone(datos.historial ?? [])
    .filter((e) => !antesDe || e.id < antesDe)
    .slice(0, limite);
}

/** En el modo demo no hay base que actualizar. */
export async function migracionesAplicadas() {
  return MIGRACIONES.map((m) => m.numero);
}

/** Solo demo: descarta los cambios y vuelve a los datos de ejemplo. */
export function restablecer() {
  restablecerCatalogoDemo();
  datos = conCodigos(leerCatalogoDemo());
}

/* ----- Pedidos online: los que se hicieron en la web demo de este navegador ----- */

const leerPedidos = () => JSON.parse(localStorage.getItem(CLAVE_DEMO) ?? '{}');

function cambiarPedido(id, cambios) {
  const pedidos = leerPedidos();
  if (!pedidos[id]) throw new Error('El pedido ya no existe.');
  pedidos[id] = { ...pedidos[id], ...cambios };
  localStorage.setItem(CLAVE_DEMO, JSON.stringify(pedidos));
}

export async function listarPedidos() {
  return Object.entries(leerPedidos())
    .filter(([, p]) => p.cliente) // los de versiones anteriores no tienen los datos
    .map(([id, p]) => ({
      motivo: '', avisos: [], guia: null, domicilio: null, medioPago: 'Mercado Pago', ...p, porMercadoPago: !p.aCobrar, id, codigo: id, porZipnova: p.entrega === 'envio',
      ...Object.fromEntries(['nombre', 'email', 'telefono', 'documento', 'direccion', 'localidad', 'provincia', 'codigoPostal', 'nota'].map((n) => [n, p.cliente[n] ?? ''])),
    }))
    .sort((a, b) => (a.creadoEn < b.creadoEn ? 1 : -1));
}

export async function cambiarEstadoPedido(id, estado, seguimiento = null) {
  cambiarPedido(id, { estado, ...(seguimiento === null || seguimiento === undefined ? {} : { seguimiento }) });
}

export async function cobrarPedido(id, medio, entregado = false) {
  cambiarPedido(id, { estado: entregado ? 'entregado' : 'pagado', medioPago: medio, pagado: true, pagadoEn: new Date().toISOString(), motivo: '' });
}

export async function cancelarPedido(id) {
  cambiarPedido(id, { estado: 'cancelado', motivo: 'Se canceló sin cobrarlo: la venta quedó anulada y las piezas volvieron al stock.' });
}

/** En el modo demo los pedidos no están unidos a las ventas ni al stock: solo cambia el pedido. */
export async function cerrarDevolucion(id) {
  const porVolver = Boolean(leerPedidos()[id]?.guia);
  cambiarPedido(id, {
    estado: 'devuelto', porVolver,
    motivo: porVolver ? 'Se devolvió el pago y se anuló la venta. Cuando tengas la pieza de vuelta, tocá «La pieza volvió» para sumarla al stock.' : 'Se devolvió el pago, se anuló la venta y las piezas volvieron al stock.',
  });
}

export async function recibirDevolucion(id) {
  cambiarPedido(id, { porVolver: false, motivo: 'Se devolvió el pago, se anuló la venta y las piezas volvieron al stock.' });
}

export async function editarPedido(pedido, datos) {
  cambiarPedido(pedido.id, { cliente: { ...leerPedidos()[pedido.id].cliente, ...datos } });
}

/** Envío simulado: cada «actualizar» lo adelanta un paso. */
export async function gestionarEnvio(pedido, hacer) {
  if (hacer === 'etiqueta') throw new Error('En el modo demo no hay etiqueta para descargar.');
  const pasos = [['documentation_ready', 'Pendiente de preparación'], ['in_transit', 'En camino', 'enviado'], ['delivered', 'Entregado', 'entregado']];
  const actual = pasos.findIndex(([codigo]) => codigo === pedido.guia?.estado);
  const [estado, nombre, pasaA] = pasos[Math.min(actual + 1, pasos.length - 1)];
  const guia = { id: 1, estado, nombre, costo: pedido.envio };
  cambiarPedido(pedido.id, { guia, ...(pasaA ? { estado: pasaA } : {}) });
  return { guia };
}

/** En el modo demo no se manda nada: solo se anota. */
export async function avisarPedido(pedido, { repetir = false } = {}) {
  const { estado, avisos = [] } = leerPedidos()[pedido.id];
  if (avisos.includes(estado) && !repetir) return false;
  cambiarPedido(pedido.id, { avisos: [...new Set([...avisos, estado])] });
  return true;
}
