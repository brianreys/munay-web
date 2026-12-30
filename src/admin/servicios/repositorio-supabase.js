/**
 * Repositorio REAL: lee y escribe en Supabase como usuaria administradora.
 * Interfaz documentada en `repositorio.js`.
 *
 * Seguridad: todas las escrituras pasan por las políticas RLS de
 * `supabase/esquema.sql`, que solo las permiten a usuarios de la tabla
 * `administradores`. Este código no puede saltearse esa protección.
 *
 * Nota: guardar un producto son varias operaciones seguidas (producto,
 * variantes, fotos, categorías). Si se corta internet a mitad de camino,
 * volver a guardar completa lo que faltó, porque todo usa "upsert".
 */

import {
  CLAVE_PALETA,
  CLAVES_AJUSTES,
  coloresDesdeFilas,
  normalizarColores,
  paletaDesdeFilas,
} from '../../js/servicios/apariencia.js';
import {
  CLAVE_ORDEN_DESTACADOS,
  CLAVE_ORDEN_PRODUCTOS,
  ordenDesdeFilas,
} from '../../js/servicios/orden-productos.js';
import { CLAVE_ESTILO_SECCIONES, CLAVE_SECCIONES, estiloSeccionesDesdeFilas, seccionesDesdeFilas } from '../../js/servicios/secciones.js';
import { CLAVE_SOBRE, sobreDesdeFilas } from '../../js/servicios/sobre-munay.js';
import { APARTADOS_INFO_COMPRA, CLAVE_INFO_COMPRA, infoCompraDesdeFilas } from '../../js/servicios/info-compra.js';
import { limpiarHtml } from '../../js/utilidades/texto-enriquecido.js';
import { BUCKETS, supabase, urlPublica } from '../../js/servicios/supabase-cliente.js';
import { extensionDe } from '../utilidades/imagenes.js';
import { CLAVE_ENLACES_ANTERIORES, enlacesDesdeFilas } from '../../js/servicios/enlaces-anteriores.js';

export const modo = 'supabase';

// `*`: todas las columnas, así no falla si falta correr una migración.
const CONSULTA_PRODUCTOS = `
  *,
  variantes ( * ),
  fotos ( *, foto_categorias ( categoria_id ) )
`;


/* -------------------------------------------------------------------------- */
/* Sesión                                                                     */
/* -------------------------------------------------------------------------- */

export async function obtenerUsuario() {
  const { data } = await supabase.auth.getSession();
  const sesion = data.session;
  if (!sesion) return null;

  // Además de estar logueada, la cuenta tiene que figurar como administradora.
  const { data: admin, error } = await supabase
    .from('administradores')
    .select('nombre')
    .eq('user_id', sesion.user.id)
    .maybeSingle();
  if (error) throw traducirError(error);
  if (!admin) {
    await supabase.auth.signOut();
    throw new Error('Esta cuenta no tiene permisos de administración.');
  }
  return { email: sesion.user.email, nombre: admin.nombre };
}

export async function iniciarSesion(email, clave) {
  const { error } = await supabase.auth.signInWithPassword({ email, password: clave });
  if (error) throw new Error('Email o contraseña incorrectos.');
  return obtenerUsuario();
}

export async function cerrarSesion() {
  await supabase.auth.signOut();
}

/* -------------------------------------------------------------------------- */
/* Lectura                                                                    */
/* -------------------------------------------------------------------------- */

export async function listarCategorias() {
  const { data, error } = await supabase
    .from('categorias')
    .select('id, slug, nombre, padre_id, en_menu, orden')
    .order('orden');
  if (error) throw traducirError(error);
  return data.map((fila) => ({
    id: fila.id,
    slug: fila.slug,
    nombre: fila.nombre,
    padreId: fila.padre_id,
    enMenu: fila.en_menu,
    orden: fila.orden,
  }));
}

export async function listarProductos() {
  const { data, error } = await supabase.from('productos').select(CONSULTA_PRODUCTOS).order('orden');
  if (error) throw traducirError(error);
  return data.map(mapearProducto);
}

function mapearProducto(fila) {
  const porOrden = (a, b) => a.orden - b.orden;
  return {
    id: fila.id,
    codigo: fila.codigo ?? null, // ID de producto (migración 08)
    slug: fila.slug,
    nombre: fila.nombre,
    descripcion: fila.descripcion,
    etiquetaVariante: fila.etiqueta_variante,
    estado: fila.estado,
    destacado: fila.destacado,
    orden: fila.orden,
    actualizadoEn: fila.actualizado_en, // versión: para detectar cambios hechos desde otro lado
    variantes: fila.variantes
      .map((v) => ({
        id: v.id,
        nombre: v.nombre,
        precio: Number(v.precio),
        enStock: v.en_stock,
        cantidad: v.cantidad,
        visible: v.visible,
        orden: v.orden,
        color: v.color ?? null, // migración 07
      }))
      .sort(porOrden),
    fotos: fila.fotos
      .map((f) => ({
        id: f.id,
        ruta: f.ruta,
        url: urlPublica(BUCKETS.productos, f.ruta),
        rutaMini: f.ruta_mini ?? null,
        urlMini: f.ruta_mini ? urlPublica(BUCKETS.productos, f.ruta_mini) : null,
        alt: f.alt,
        orden: f.orden,
        varianteId: f.variante_id,
        categorias: f.foto_categorias.map((r) => r.categoria_id),
      }))
      .sort(porOrden),
  };
}

/* -------------------------------------------------------------------------- */
/* Escritura                                                                  */
/* -------------------------------------------------------------------------- */


/**
 * Guarda el producto completo "todo o nada" (función `guardar_producto` de la
 * migración 05):
 *  1. Sube a Storage las fotos nuevas (y sus miniaturas).
 *  2. Guarda producto, variantes, fotos y categorías en un solo paso. Si el
 *     producto cambió desde que se abrió el editor (`actualizadoEn`), la base
 *     avisa y no pisa nada.
 *  3. Recién entonces borra los archivos que quedaron sin uso.
 * Si algo falla en el paso 2, se borran las fotos que se acababan de subir.
 * @returns {Promise<{ actualizadoEn: string }>}
 */
export async function guardarProducto(producto) {
  const subidas = [];
  const subir = async (ruta, archivo) => {
    const { error } = await supabase.storage.from(BUCKETS.productos).upload(ruta, archivo, {
      contentType: archivo.type,
      cacheControl: '31536000', // nombre nuevo en cada foto: se puede cachear un año
      upsert: true,
    });
    if (error) throw new Error(`No se pudo subir una foto: ${error.message}`);
    subidas.push(ruta);
    return ruta;
  };

  try {
    const fotos = [];
    for (const foto of producto.fotos) {
      const ruta = foto.archivo ? await subir(`${producto.id}/${foto.id}.${extensionDe(foto.archivo)}`, foto.archivo) : foto.ruta;
      const rutaMini = foto.archivoMini
        ? await subir(`${producto.id}/${foto.id}-mini.${extensionDe(foto.archivoMini)}`, foto.archivoMini)
        : (foto.rutaMini ?? null);
      fotos.push({
        id: foto.id,
        variante_id: foto.varianteId,
        ruta,
        ruta_mini: rutaMini,
        alt: foto.alt,
        categorias: foto.categorias,
      });
    }

    const { data, error } = await supabase.rpc('guardar_producto', {
      p_producto: {
        id: producto.id,
        slug: producto.slug,
        nombre: producto.nombre,
        descripcion: producto.descripcion,
        etiqueta_variante: producto.etiquetaVariante,
        estado: producto.estado,
        destacado: producto.destacado,
        orden: producto.orden,
        variantes: producto.variantes.map((v) => ({
          id: v.id,
          nombre: v.nombre,
          precio: v.precio,
          en_stock: v.enStock,
          cantidad: v.cantidad ?? null,
          visible: v.visible,
          color: v.color ?? null,
        })),
        fotos,
      },
      p_version: producto.actualizadoEn ?? null,
    });
    if (error) throw traducirError(error);

    const sinUso = data.rutas_sin_uso ?? [];
    if (sinUso.length) await supabase.storage.from(BUCKETS.productos).remove(sinUso);
    return { actualizadoEn: data.actualizado_en };
  } catch (error) {
    if (subidas.length) await supabase.storage.from(BUCKETS.productos).remove(subidas);
    throw error;
  }
}

/**
 * Agrega o reemplaza la miniatura de una foto ya guardada (fotos subidas
 * antes de las miniaturas, o miniaturas en JPEG que se pasan a WebP). Si la
 * anterior tenía otro nombre, se borra para no ocupar espacio.
 */
export async function guardarMiniatura(productoId, fotoId, archivo) {
  const ruta = `${productoId}/${fotoId}-mini.${extensionDe(archivo)}`;
  const { data: anterior } = await supabase.from('fotos').select('ruta_mini').eq('id', fotoId).maybeSingle();
  const { error } = await supabase.storage
    .from(BUCKETS.productos)
    .upload(ruta, archivo, { contentType: archivo.type, cacheControl: '31536000', upsert: true });
  if (error) throw new Error(`No se pudo subir una miniatura: ${error.message}`);
  await ejecutar(supabase.from('fotos').update({ ruta_mini: ruta }).eq('id', fotoId));
  if (anterior?.ruta_mini && anterior.ruta_mini !== ruta) {
    await supabase.storage.from(BUCKETS.productos).remove([anterior.ruta_mini]);
  }
}

/**
 * Cambia precios en lote (función `ajustar_precios`; 'exacto' desde la migración 08).
 * @param {{ categoriaId: string|null, tipo: 'porcentaje'|'monto'|'exacto', valor: number, redondeo: number }} ajuste
 * @returns {Promise<number>} cantidad de variantes que cambiaron
 */
export async function ajustarPrecios({ categoriaId, tipo, valor, redondeo }) {
  const { data, error } = await supabase.rpc('ajustar_precios', {
    p_categoria: categoriaId,
    p_tipo: tipo,
    p_valor: valor,
    p_redondeo: redondeo,
  });
  if (error) throw traducirError(error);
  return data;
}

export async function actualizarProducto(id, { estado }) {
  await ejecutar(supabase.from('productos').update({ estado }).eq('id', id));
}

export async function actualizarVariante(id, { enStock }) {
  await ejecutar(supabase.from('variantes').update({ en_stock: enStock }).eq('id', id));
}

export async function eliminarProducto(producto) {
  const rutas = producto.fotos.map((f) => f.ruta).filter(Boolean);
  // Al borrar el producto, la base borra en cascada variantes, fotos y categorías.
  await ejecutar(supabase.from('productos').delete().eq('id', producto.id));
  if (rutas.length) await supabase.storage.from(BUCKETS.productos).remove(rutas);
}

export async function guardarCategorias(categorias) {
  await ejecutar(
    supabase.from('categorias').upsert(
      categorias.map((c) => ({
        id: c.id,
        slug: c.slug,
        nombre: c.nombre,
        padre_id: c.padreId,
        en_menu: c.enMenu,
        orden: c.orden,
      })),
    ),
  );
}

export async function eliminarCategoria(id) {
  // Primero las subcategorías (la base no deja borrar una principal con hijas).
  // Las fotos pierden esas etiquetas solas: foto_categorias borra en cascada.
  await ejecutar(supabase.from('categorias').delete().eq('padre_id', id));
  await ejecutar(supabase.from('categorias').delete().eq('id', id));
}

/* -------------------------------------------------------------------------- */
/* Portada (carrusel)                                                         */
/* -------------------------------------------------------------------------- */

export async function listarPortada() {
  const { data, error } = await supabase
    .from('portada')
    .select('*') // todas las columnas: no falla si una migración todavía no se ejecutó
    .order('orden');
  if (error) throw traducirError(error);
  return data.map((fila) => ({
    id: fila.id,
    ruta: fila.ruta,
    url: urlPublica(BUCKETS.portada, fila.ruta),
    rutaMovil: fila.ruta_movil,
    urlMovil: fila.ruta_movil ? urlPublica(BUCKETS.portada, fila.ruta_movil) : null,
    // Foto original y encuadre, para volver a encuadrar (migración 07).
    rutaOriginal: fila.ruta_original ?? null,
    urlOriginal: fila.ruta_original ? urlPublica(BUCKETS.portada, fila.ruta_original) : null,
    rutaOriginalMovil: fila.ruta_original_movil ?? null,
    urlOriginalMovil: fila.ruta_original_movil ? urlPublica(BUCKETS.portada, fila.ruta_original_movil) : null,
    encuadre: fila.encuadre ?? null,
    colorTexto: fila.color_texto ?? null,
    estilo: fila.estilo ?? null,
    titulo: fila.titulo,
    subtitulo: fila.subtitulo,
    enlace: fila.enlace,
    textoBoton: fila.texto_boton,
    activa: fila.activa,
    orden: fila.orden,
  }));
}

/**
 * Reemplaza todas las diapositivas por las recibidas: sube las fotos nuevas,
 * guarda las filas y borra las diapositivas (y archivos) que ya no están.
 */
export async function guardarPortada(diapositivas) {
  const { data: previas, error } = await supabase.from('portada').select('*');
  if (error) throw traducirError(error);

  /** Sube una foto con nombre nuevo (el archivo se cachea un año, así que nunca se pisa). */
  async function subir(id, sufijo, archivo) {
    const ruta = `${id}-${sufijo}${Date.now()}.${extensionDe(archivo)}`;
    const { error: errorSubida } = await supabase.storage
      .from(BUCKETS.portada)
      .upload(ruta, archivo, { contentType: archivo.type, cacheControl: '31536000' });
    if (errorSubida) throw new Error(`No se pudo subir una foto: ${errorSubida.message}`);
    return ruta;
  }

  const filas = [];
  for (const [indice, d] of diapositivas.entries()) {
    const ruta = d.archivo ? await subir(d.id, '', d.archivo) : d.ruta;
    const rutaMovil = d.archivoMovil ? await subir(d.id, 'movil-', d.archivoMovil) : (d.rutaMovil ?? null);
    // Originales para volver a encuadrar. Si celular y escritorio salen de la misma foto, se sube una vez.
    const rutaOriginal = d.archivoOriginal ? await subir(d.id, 'original-', d.archivoOriginal) : (d.rutaOriginal ?? null);
    let rutaOriginalMovil = d.rutaOriginalMovil ?? null;
    if (d.archivoOriginalMovil) {
      rutaOriginalMovil = d.archivoOriginalMovil === d.archivoOriginal
        ? rutaOriginal
        : await subir(d.id, 'original-movil-', d.archivoOriginalMovil);
    }
    filas.push({
      id: d.id,
      ruta,
      ruta_movil: rutaMovil,
      ruta_original: rutaOriginal,
      ruta_original_movil: rutaOriginalMovil,
      encuadre: d.encuadre ?? null,
      titulo: d.titulo,
      subtitulo: d.subtitulo,
      enlace: d.enlace,
      texto_boton: d.textoBoton,
      color_texto: d.colorTexto ?? null,
      estilo: d.estilo ?? null,
      activa: d.activa,
      orden: indice,
    });
  }

  if (filas.length) await ejecutar(supabase.from('portada').upsert(filas));

  const idsActuales = new Set(filas.map((f) => f.id));
  const quitadas = previas.filter((p) => !idsActuales.has(p.id));
  if (quitadas.length) await ejecutar(supabase.from('portada').delete().in('id', quitadas.map((p) => p.id)));

  // Archivos que ya nadie usa (diapositivas quitadas o fotos reemplazadas).
  const rutasDe = (f) => [f.ruta, f.ruta_movil, f.ruta_original, f.ruta_original_movil];
  const rutasEnUso = new Set(filas.flatMap(rutasDe));
  const sinUso = [...new Set(previas.flatMap(rutasDe))].filter((ruta) => ruta && !rutasEnUso.has(ruta));
  if (sinUso.length) await supabase.storage.from(BUCKETS.portada).remove(sinUso);
}

/* -------------------------------------------------------------------------- */
/* Colores (tabla ajustes)                                                    */
/* -------------------------------------------------------------------------- */

export async function obtenerColores() {
  const { data, error } = await supabase.from('ajustes').select('clave, valor');
  if (error) throw traducirError(error);
  return coloresDesdeFilas(data);
}

export async function guardarColores(colores) {
  const normalizados = normalizarColores(colores);
  await ejecutar(
    supabase.from('ajustes').upsert(
      Object.entries(CLAVES_AJUSTES).map(([campo, clave]) => ({
        clave,
        valor: normalizados[campo], // columna JSON (migración 05); null = automático
        actualizado_en: new Date().toISOString(),
      })),
    ),
  );
}

/** Orden elegido con "Ordenar productos" y "Ordenar destacados" (ver orden-productos.js). */
export async function obtenerOrden() {
  const { data, error } = await supabase
    .from('ajustes')
    .select('clave, valor')
    .in('clave', [CLAVE_ORDEN_PRODUCTOS, CLAVE_ORDEN_DESTACADOS]);
  if (error) throw traducirError(error);
  return ordenDesdeFilas(data);
}

/** @param {{ productos?: string[], destacados?: string[] }} orden  solo se guarda lo que venga */
export async function guardarOrden({ productos, destacados }) {
  const filas = [
    productos && { clave: CLAVE_ORDEN_PRODUCTOS, valor: productos },
    destacados && { clave: CLAVE_ORDEN_DESTACADOS, valor: destacados },
  ].filter(Boolean).map((f) => ({ ...f, actualizado_en: new Date().toISOString() }));
  if (filas.length) await ejecutar(supabase.from('ajustes').upsert(filas));
}

/**
 * Cambia el enlace (slug) de varios productos. Primero anota los enlaces
 * viejos (así, aunque algo falle a mitad de camino, ningún link compartido
 * deja de funcionar) y después cambia los productos uno por uno.
 * @param {{ id: string, slugViejo: string, slugNuevo: string }[]} cambios
 */
export async function cambiarEnlaces(cambios) {
  const { data, error } = await supabase.from('ajustes').select('clave, valor').eq('clave', CLAVE_ENLACES_ANTERIORES);
  if (error) throw traducirError(error);
  const anteriores = enlacesDesdeFilas(data);
  for (const { id, slugViejo, slugNuevo } of cambios) {
    anteriores[slugViejo] = id;
    delete anteriores[slugNuevo];
  }
  await ejecutar(supabase.from('ajustes').upsert({
    clave: CLAVE_ENLACES_ANTERIORES,
    valor: anteriores,
    actualizado_en: new Date().toISOString(),
  }));
  for (const { id, slugNuevo } of cambios) {
    await ejecutar(supabase.from('productos').update({ slug: slugNuevo }).eq('id', id));
  }
}

/** Colores agregados con "+" en la pestaña Colores (fila 'paleta' de ajustes). */
export async function obtenerPaleta() {
  const { data, error } = await supabase.from('ajustes').select('clave, valor').eq('clave', CLAVE_PALETA);
  if (error) throw traducirError(error);
  return paletaDesdeFilas(data);
}

export async function guardarPaleta(colores) {
  await ejecutar(
    supabase.from('ajustes').upsert({
      clave: CLAVE_PALETA,
      valor: colores,
      actualizado_en: new Date().toISOString(),
    }),
  );
}

/* -------------------------------------------------------------------------- */
/* Secciones inferiores (lista JSON en ajustes, fotos en el bucket portada)   */
/* -------------------------------------------------------------------------- */

export async function listarSecciones() {
  const { data, error } = await supabase.from('ajustes').select('clave, valor').eq('clave', CLAVE_SECCIONES);
  if (error) throw traducirError(error);
  return seccionesDesdeFilas(data).map((s) => ({
    titulo: '',
    enlace: '',
    activa: true,
    ...s,
    url: urlPublica(BUCKETS.portada, s.ruta),
  }));
}

/** Ubicación, tamaño y color del texto, iguales para todas las secciones. */
export async function obtenerEstiloSecciones() {
  const { data, error } = await supabase.from('ajustes').select('clave, valor').eq('clave', CLAVE_ESTILO_SECCIONES);
  if (error) throw traducirError(error);
  return estiloSeccionesDesdeFilas(data);
}

/**
 * Reemplaza la lista completa: sube las fotos nuevas, guarda la lista (y el estilo) y
 * borra los archivos que ya nadie usa.
 */
export async function guardarSecciones(secciones, estilo) {
  const previas = await listarSecciones();

  const lista = [];
  for (const s of secciones) {
    let ruta = s.ruta;
    if (s.archivo) {
      // Nombre nuevo en cada cambio de foto: el archivo se cachea un año.
      ruta = `secciones/${s.id}-${Date.now()}.${extensionDe(s.archivo)}`;
      const { error } = await supabase.storage
        .from(BUCKETS.portada)
        .upload(ruta, s.archivo, { contentType: s.archivo.type, cacheControl: '31536000' });
      if (error) throw new Error(`No se pudo subir una foto: ${error.message}`);
    }
    lista.push({ id: s.id, ruta, titulo: s.titulo, enlace: s.enlace, activa: s.activa });
  }

  await ejecutar(
    supabase.from('ajustes').upsert([
      { clave: CLAVE_SECCIONES, valor: lista, actualizado_en: new Date().toISOString() },
      { clave: CLAVE_ESTILO_SECCIONES, valor: estilo, actualizado_en: new Date().toISOString() },
    ]),
  );

  const enUso = new Set(lista.map((s) => s.ruta));
  const sinUso = previas.map((s) => s.ruta).filter((ruta) => !enUso.has(ruta));
  if (sinUso.length) await supabase.storage.from(BUCKETS.portada).remove(sinUso);
}

/* -------------------------------------------------------------------------- */
/* Sobre Munay (JSON en ajustes, foto en el bucket portada)                   */
/* -------------------------------------------------------------------------- */

export async function obtenerSobre() {
  const { data, error } = await supabase.from('ajustes').select('clave, valor').eq('clave', CLAVE_SOBRE);
  if (error) throw traducirError(error);
  const sobre = sobreDesdeFilas(data);
  return {
    ...sobre,
    url: sobre.ruta ? urlPublica(BUCKETS.portada, sobre.ruta) : null,
    urlMovil: sobre.rutaMovil ? urlPublica(BUCKETS.portada, sobre.rutaMovil) : null,
  };
}

/** Sube una foto de "Sobre Munay" con nombre nuevo (el archivo se cachea un año). */
async function subirFotoSobre(archivo, prefijo) {
  const ruta = `sobre/${prefijo}-${Date.now()}.${extensionDe(archivo)}`;
  const { error } = await supabase.storage
    .from(BUCKETS.portada)
    .upload(ruta, archivo, { contentType: archivo.type, cacheControl: '31536000' });
  if (error) throw new Error(`No se pudo subir la foto: ${error.message}`);
  return ruta;
}

/**
 * Guarda título, texto, ubicación de la foto y fotos. `archivo` /
 * `archivoMovil` = foto nueva; `ruta: null` sin archivo = sin foto. La foto
 * de celular solo se usa con la foto de fondo. Las fotos anteriores se borran
 * si ya no se usan.
 */
export async function guardarSobre({
  activa = true, sobretitulo, titulo, texto, posicion = 'izquierda', alineacionTitulo = 'izquierda', fotoPara = null,
  ruta = null, archivo = null, rutaMovil = null, archivoMovil = null,
}) {
  const previa = await obtenerSobre();
  const rutaFinal = archivo ? await subirFotoSobre(archivo, 'foto') : ruta;
  const rutaMovilFinal = rutaFinal ? (archivoMovil ? await subirFotoSobre(archivoMovil, 'foto-movil') : rutaMovil) : null;

  await ejecutar(
    supabase.from('ajustes').upsert({
      clave: CLAVE_SOBRE,
      valor: {
        activa: activa !== false,
        sobretitulo: sobretitulo.trim(),
        titulo: titulo.trim(),
        texto: limpiarHtml(texto),
        posicion,
        alineacionTitulo,
        ruta: rutaFinal,
        rutaMovil: rutaMovilFinal,
        fotoPara: rutaFinal ? fotoPara : null,
      },
      actualizado_en: new Date().toISOString(),
    }),
  );

  const enUso = new Set([rutaFinal, rutaMovilFinal]);
  const sinUso = [previa.ruta, previa.rutaMovil].filter((r) => r && !enUso.has(r));
  if (sinUso.length) await supabase.storage.from(BUCKETS.portada).remove(sinUso);
}

/* -------------------------------------------------------------------------- */
/* Información de compra (JSON en ajustes)                                    */
/* -------------------------------------------------------------------------- */

export async function obtenerInfoCompra() {
  const { data, error } = await supabase.from('ajustes').select('clave, valor').eq('clave', CLAVE_INFO_COMPRA);
  if (error) throw traducirError(error);
  return infoCompraDesdeFilas(data);
}

/** @param {{ envios: string, pagos: string, cambios: string }} info  textos con formato */
export async function guardarInfoCompra(info) {
  await ejecutar(
    supabase.from('ajustes').upsert({
      clave: CLAVE_INFO_COMPRA,
      valor: Object.fromEntries(APARTADOS_INFO_COMPRA.map(({ clave }) => [clave, limpiarHtml(info[clave] ?? '')])),
      actualizado_en: new Date().toISOString(),
    }),
  );
}

/* -------------------------------------------------------------------------- */
/* Ventas                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Ventas de un período, de la más nueva a la más vieja.
 * @param {{ desde?: Date|null, hasta?: Date|null }} [periodo]  `hasta` no incluido
 */
export async function listarVentas({ desde = null, hasta = null } = {}) {
  let consulta = supabase.from('ventas').select('*').order('creado_en', { ascending: false }).limit(5000);
  if (desde) consulta = consulta.gte('creado_en', desde.toISOString());
  if (hasta) consulta = consulta.lt('creado_en', hasta.toISOString());
  const { data, error } = await consulta;
  if (error) throw traducirError(error);
  return data.map(mapearVenta);
}

/**
 * Registra una venta y descuenta el stock en la base, en un solo paso
 * (función `registrar_venta` de la migración 05).
 */
export async function registrarVenta({ varianteId, cantidad, precioUnitario, nota, medioPago, cliente }) {
  const { data, error } = await supabase.rpc('registrar_venta', {
    p_variante: varianteId,
    p_cantidad: cantidad,
    p_precio: precioUnitario,
    p_nota: nota ?? '',
    p_medio_pago: medioPago ?? '',
    p_cliente: cliente ?? '',
  });
  if (error) throw traducirError(error);
  return mapearVenta(data);
}

/**
 * Registra una venta con uno o varios productos y descuenta el stock, en un
 * solo paso (función `registrar_venta_varios` de la migración 10): si a alguno
 * no le alcanza el stock, no se guarda nada.
 * @param {{ items: Array<{ varianteId, cantidad, precioUnitario }>, medioPago, cliente, nota }} venta
 */
/**
 * Registra una venta con uno o varios renglones. Cada renglón es un producto
 * del catálogo ({ varianteId, cantidad, precioUnitario }) o un ítem libre que
 * no está en la web ({ libre: true, nombre, cantidad, precioUnitario }): el
 * libre se guarda igual en las ventas, pero no toca el stock.
 */
export async function registrarVentaVarios({ items, medioPago, cliente, nota }) {
  const delCatalogo = items.filter((i) => !i.libre);
  const libres = items.filter((i) => i.libre);
  let filas = [];
  let grupo = crypto.randomUUID();

  if (delCatalogo.length) {
    const { data, error } = await supabase.rpc('registrar_venta_varios', {
      p_items: delCatalogo.map((i) => ({ variante: i.varianteId, cantidad: i.cantidad, precio: i.precioUnitario })),
      p_medio_pago: medioPago ?? '',
      p_cliente: cliente ?? '',
      p_nota: nota ?? '',
    });
    if (error) throw traducirError(error);
    filas = data ?? [];
    grupo = filas[0]?.grupo ?? grupo;
  }

  if (libres.length) {
    const { data, error } = await supabase.from('ventas').insert(libres.map((i) => ({
      variante_id: null,
      producto_id: null,
      producto_nombre: i.nombre.trim(),
      variante_nombre: '',
      cantidad: i.cantidad,
      precio_unitario: i.precioUnitario,
      nota: nota ?? '',
      medio_pago: medioPago ?? '',
      cliente: cliente ?? '',
      grupo,
    }))).select();
    if (error) {
      // Que no quede la venta a medias: se anulan los productos ya guardados (vuelve el stock)
      for (const fila of filas) await supabase.rpc('anular_venta', { p_venta: fila.id });
      throw traducirError(error);
    }
    filas = [...filas, ...(data ?? [])];
  }
  return filas.map(mapearVenta);
}

/**
 * Corrige una venta ya cargada (migración 11). `filas`: cada producto con su
 * nombre, cantidad y precio; el resto es común a toda la venta. Si cambia la
 * cantidad de un producto con unidades contadas, el stock se ajusta por la
 * diferencia (si no alcanza, no se guarda nada).
 * @param {{ filas: Array<{ id, nombre, cantidad, precioUnitario }>, medioPago, cliente, nota, fecha?: Date|null }} cambios
 */
export async function editarVenta({ filas, medioPago, cliente, nota, fecha = null }) {
  const { data, error } = await supabase.rpc('editar_venta', {
    p_filas: filas.map((f) => ({ id: f.id, nombre: f.nombre, cantidad: f.cantidad, precio: f.precioUnitario })),
    p_medio_pago: medioPago ?? '',
    p_cliente: cliente ?? '',
    p_nota: nota ?? '',
    p_fecha: fecha ? fecha.toISOString() : null,
  });
  if (error) throw traducirError(error);
  return (data ?? []).map(mapearVenta);
}

/* ----- Movimientos de dinero entre medios de pago (migración 12) ----- */

const mapearMovimiento = (fila) => ({
  id: fila.id,
  desde: fila.desde,
  hacia: fila.hacia,
  monto: Number(fila.monto),
  nota: fila.nota ?? '',
  fecha: fila.creado_en,
});

export async function listarMovimientos({ desde = null, hasta = null } = {}) {
  let consulta = supabase.from('movimientos_caja').select('*').order('creado_en', { ascending: false }).limit(2000);
  if (desde) consulta = consulta.gte('creado_en', desde.toISOString());
  if (hasta) consulta = consulta.lt('creado_en', hasta.toISOString());
  const { data, error } = await consulta;
  if (error) {
    // Sin la migración 12 todavía: el panel funciona igual, sin movimientos
    if (error.code === '42P01' || error.code === 'PGRST205') return [];
    throw traducirError(error);
  }
  return data.map(mapearMovimiento);
}

export async function registrarMovimiento({ desde, hacia, monto, nota = '', fecha = null }) {
  const { data, error } = await supabase.from('movimientos_caja').insert({
    desde, hacia, monto, nota, ...(fecha ? { creado_en: fecha.toISOString() } : {}),
  }).select().single();
  if (error) throw traducirError(error);
  return mapearMovimiento(data);
}

export async function eliminarMovimiento(id) {
  const { error } = await supabase.from('movimientos_caja').delete().eq('id', id);
  if (error) throw traducirError(error);
}

/** Anula una venta y devuelve las unidades al stock. */
export async function anularVenta(id) {
  const { error } = await supabase.rpc('anular_venta', { p_venta: id });
  if (error) throw traducirError(error);
}

function mapearVenta(fila) {
  return {
    id: fila.id,
    varianteId: fila.variante_id,
    productoNombre: fila.producto_nombre,
    varianteNombre: fila.variante_nombre,
    cantidad: fila.cantidad,
    precioUnitario: Number(fila.precio_unitario),
    nota: fila.nota,
    medioPago: fila.medio_pago ?? '',
    cliente: fila.cliente ?? '',
    anulada: fila.anulada,
    fecha: fila.creado_en,
    grupo: fila.grupo ?? null, // productos cargados en la misma venta (migración 10)
  };
}

/* -------------------------------------------------------------------------- */
/* Pedidos online                                                             */
/* -------------------------------------------------------------------------- */

export async function listarPedidos() {
  const { data, error } = await supabase
    .from('pedidos')
    .select('*, pedido_items(*), pedido_avisos(tipo)')
    .order('creado_en', { ascending: false })
    .limit(500);
  if (error) throw traducirError(error);
  return data.map((p) => {
    const detalle = (p.envio_opcion?.detalle ?? '').split(' · ');
    return {
      id: p.id,
      codigo: p.codigo,
      numero: p.numero,
      estado: p.estado,
      motivo: p.motivo,
      nombre: p.nombre,
      email: p.email,
      telefono: p.telefono,
      documento: p.documento,
      entrega: p.entrega,
      direccion: p.direccion,
      localidad: p.localidad,
      provincia: p.provincia,
      codigoPostal: p.codigo_postal,
      nota: p.nota,
      envio: Number(p.envio),
      envioNombre: p.envio_opcion ? `${p.envio_opcion.nombre} (${detalle[0]})` : '',
      sucursal: /^pickup_point:|:sucursal:/.test(p.envio_opcion?.id ?? '') ? detalle.slice(1).join(' · ') : '',
      seguimiento: p.seguimiento,
      porZipnova: p.entrega === 'envio' && /^\w+:\d+(:|$)/.test(p.envio_opcion?.id ?? ''),
      guia: p.envio_opcion?.guia ?? null,
      domicilio: p.envio_opcion?.domicilio ?? null, // calle, número y piso por separado
      total: Number(p.total),
      medioPago: p.medio_pago ?? 'Mercado Pago', // migración 16
      porMercadoPago: Boolean(p.mp_orden),
      porVolver: Boolean(p.por_volver),
      creadoEn: p.creado_en,
      avisos: p.pedido_avisos.map((a) => a.tipo),
      items: p.pedido_items.map((i) => ({
        nombre: i.producto_nombre, variante: i.variante_nombre, cantidad: i.cantidad, precio: Number(i.precio_unitario),
      })),
    };
  });
}

export async function cambiarEstadoPedido(id, estado, seguimiento = null) {
  await ejecutar(supabase.rpc('cambiar_estado_pedido', { p_pedido: id, p_estado: estado, p_seguimiento: seguimiento }));
}

/** Se recibió la plata de un pedido a cobrar. `entregado`: además ya se entregó. */
export async function cobrarPedido(id, medio, entregado = false) {
  await ejecutar(supabase.rpc('cobrar_pedido', { p_pedido: id, p_medio: medio, p_entregado: entregado }));
}

export async function cancelarPedido(id) {
  await ejecutar(supabase.rpc('cancelar_pedido', { p_pedido: id }));
}

export async function cerrarDevolucion(id) {
  await ejecutar(supabase.rpc('cerrar_devolucion', { p_pedido: id }));
}

export async function recibirDevolucion(id) {
  await ejecutar(supabase.rpc('recibir_devolucion', { p_pedido: id }));
}

/** Lo manda la función `pagos`, que comprueba la sesión del panel. */
export const avisarPedido = async (pedido, { repetir = false } = {}) =>
  (await llamarPagos('avisar', { codigo: pedido.codigo, repetir })).enviado;

export const editarPedido = (pedido, datos) => llamarPagos('editar', { codigo: pedido.codigo, datos });

export const gestionarEnvio = (pedido, hacer) => llamarPagos('envio', { codigo: pedido.codigo, hacer });

async function llamarPagos(accion, cuerpo) {
  const { data: { session } } = await supabase.auth.getSession();
  let respuesta;
  try {
    respuesta = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/pagos/${accion}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${session?.access_token ?? ''}` },
      body: JSON.stringify(cuerpo),
    });
  } catch {
    throw new Error('No hay conexión con el servidor.');
  }
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(datos.error ?? 'No se pudo completar. Probá de nuevo.');
  return datos;
}

/* -------------------------------------------------------------------------- */
/* Historial de cambios y migraciones                                         */
/* -------------------------------------------------------------------------- */

/**
 * Cambios más recientes primero (tabla `registro_cambios`, migración 05).
 * @param {{ antesDe?: number|null, limite?: number }} [opciones]  `antesDe`: id para "Ver más"
 */
export async function listarHistorial({ antesDe = null, limite = 100 } = {}) {
  let consulta = supabase.from('registro_cambios').select('*').order('id', { ascending: false }).limit(limite);
  if (antesDe) consulta = consulta.lt('id', antesDe);
  const { data, error } = await consulta;
  if (error) throw traducirError(error);
  return data.map((fila) => ({
    id: fila.id,
    fecha: fila.creado_en,
    usuario: fila.usuario_nombre,
    tabla: fila.tabla,
    registroId: fila.registro_id,
    accion: fila.accion,
    contexto: fila.contexto,
    antes: fila.antes,
    despues: fila.despues,
  }));
}

/**
 * Números de las migraciones ya ejecutadas en la base, o null si la tabla
 * `migraciones` no existe (falta la 05 y no se sabe cuáles más).
 */
export async function migracionesAplicadas() {
  const { data, error } = await supabase.from('migraciones').select('numero');
  if (error) {
    if (['42P01', 'PGRST205'].includes(error.code)) return null;
    throw traducirError(error);
  }
  return data.map((f) => f.numero);
}

/* -------------------------------------------------------------------------- */
/* Contraseña                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Manda el email para elegir una contraseña nueva. El link vuelve al panel con
 * `?recuperar=1`, así el panel sabe que tiene que pedir la clave nueva.
 */
export async function pedirRecuperacion(email) {
  const destino = new URL(window.location.href);
  destino.hash = '';
  destino.search = '?recuperar=1';
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: destino.toString() });
  if (error) {
    if (error.status === 429) throw new Error('Se pidieron demasiados emails seguidos. Esperá un rato y volvé a intentar.');
    throw new Error('No se pudo mandar el email. Revisá la dirección e intentá de nuevo.');
  }
}

/** Cambia la contraseña de la cuenta con sesión iniciada (después del link del email). */
export async function cambiarClave(clave) {
  const { error } = await supabase.auth.updateUser({ password: clave });
  if (error) {
    if (error.code === 'same_password') throw new Error('Elegí una contraseña distinta de la anterior.');
    if (error.code === 'weak_password') throw new Error('La contraseña es muy débil: usá al menos 8 caracteres.');
    throw new Error(error.message || 'No se pudo cambiar la contraseña.');
  }
}

/* -------------------------------------------------------------------------- */
/* Auxiliares                                                                 */
/* -------------------------------------------------------------------------- */

/** Ejecuta una consulta y lanza un error legible si falla. */
async function ejecutar(consulta) {
  const { error } = await consulta;
  if (error) throw traducirError(error);
}

/** Convierte errores técnicos de la base en mensajes entendibles. */
function traducirError(error) {
  // Columna, tabla o función inexistente: la base no tiene la última migración.
  if (['42703', '42P01', '42883', 'PGRST202', 'PGRST204', 'PGRST205'].includes(error.code)) {
    return new Error(
      'Falta actualizar la base de datos: ejecutá en Supabase los archivos pendientes de supabase/migraciones/ (ver docs/SUPABASE.md).',
    );
  }
  // El producto cambió desde que se abrió el editor (función guardar_producto).
  if (error.code === 'MUN01') {
    return new Error(
      `${error.message} Para no pisar esos cambios no se guardó nada: anotá lo que cambiaste, recargá la página y volvé a hacerlo.`,
    );
  }
  if (error.code === '23505' && error.message.includes('categorias')) {
    return new Error('Ya existe una categoría con ese nombre en ese nivel.');
  }
  if (error.code === '23505') {
    return new Error('Ya existe otro producto con ese nombre. Cambiá el nombre e intentá de nuevo.');
  }
  if (error.code === '42501') {
    return new Error('Tu cuenta no tiene permiso para hacer este cambio.');
  }
  return new Error(error.message || 'Ocurrió un error al comunicarse con la base de datos.');
}
