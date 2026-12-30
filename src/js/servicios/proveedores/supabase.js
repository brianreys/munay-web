/**
 * Proveedor de datos REAL: lee el catálogo desde Supabase.
 *
 * Traduce las filas de la base (snake_case) a la misma forma que usan los
 * datos de ejemplo (camelCase), para que el resto de la web sea agnóstica.
 * Las políticas RLS ya filtran lo que no es público (productos ocultos, etc.).
 */

import { coloresDesdeFilas } from '../apariencia.js';
import { estiloSeccionesDesdeFilas, seccionesDesdeFilas } from '../secciones.js';
import { ordenDesdeFilas } from '../orden-productos.js';
import { sobreDesdeFilas } from '../sobre-munay.js';
import { infoCompraDesdeFilas } from '../info-compra.js';
import { supabase, BUCKETS, urlPublica } from '../supabase-cliente.js';
import { enlacesDesdeFilas } from '../enlaces-anteriores.js';

const CONSULTA_PRODUCTOS = `
  id, slug, nombre, descripcion, etiqueta_variante, estado, destacado, orden, creado_en,
  variantes ( * ),
  fotos ( *, foto_categorias ( categoria_id ) )
`;

/** @returns {Promise<import('../catalogo.js').CatalogoCrudo>} */
export async function cargarCatalogo() {
  const [categorias, productos, portada, ajustes] = await Promise.all([
    supabase.from('categorias').select('*'), // todas: no falla si falta la migración 06
    supabase.from('productos').select(CONSULTA_PRODUCTOS).eq('estado', 'publicado'),
    supabase
      .from('portada')
      .select('*') // todas las columnas: no falla si una migración todavía no se ejecutó
      .eq('activa', true)
      .order('orden'),
    supabase.from('ajustes').select('clave, valor'),
  ]);

  // Sin categorías o productos no hay catálogo: eso sí es un error.
  for (const respuesta of [categorias, productos]) {
    if (respuesta.error) throw respuesta.error;
  }
  // La portada y los colores son secundarios: si fallan (ej: falta correr una
  // migración), la web sigue con las diapositivas y colores predeterminados.
  for (const [nombre, respuesta] of [['portada', portada], ['ajustes', ajustes]]) {
    if (respuesta.error) console.warn(`No se pudo leer "${nombre}":`, respuesta.error.message);
  }

  return {
    categorias: categorias.data.map(mapearCategoria),
    productos: productos.data.map(mapearProducto),
    portada: (portada.data ?? []).map(mapearDiapositiva),
    ajustes: coloresDesdeFilas(ajustes.data ?? []),
    sobre: conUrlSobre(sobreDesdeFilas(ajustes.data ?? [])),
    infoCompra: infoCompraDesdeFilas(ajustes.data ?? []),
    ordenManual: ordenDesdeFilas(ajustes.data ?? []),
    enlacesAnteriores: enlacesDesdeFilas(ajustes.data ?? []),
    estiloSecciones: estiloSeccionesDesdeFilas(ajustes.data ?? []),
    secciones: seccionesDesdeFilas(ajustes.data ?? []).map((s) => ({
      ...s,
      url: urlPublica(BUCKETS.portada, s.ruta),
    })),
  };
}

function conUrlSobre(sobre) {
  return {
    ...sobre,
    url: sobre.ruta ? urlPublica(BUCKETS.portada, sobre.ruta) : null,
    urlMovil: sobre.rutaMovil ? urlPublica(BUCKETS.portada, sobre.rutaMovil) : null,
  };
}

function mapearCategoria(fila) {
  return {
    id: fila.id,
    slug: fila.slug,
    nombre: fila.nombre,
    padreId: fila.padre_id,
    enMenu: fila.en_menu,
    orden: fila.orden,
    slugsAnteriores: fila.slugs_anteriores ?? [], // links viejos (migración 06)
  };
}

function mapearProducto(fila) {
  return {
    id: fila.id,
    slug: fila.slug,
    nombre: fila.nombre,
    descripcion: fila.descripcion,
    etiquetaVariante: fila.etiqueta_variante,
    estado: fila.estado,
    destacado: fila.destacado,
    orden: fila.orden,
    creadoEn: fila.creado_en, // para ordenar por "más nuevos"
    variantes: fila.variantes.map((variante) => ({
      id: variante.id,
      nombre: variante.nombre,
      precio: Number(variante.precio), // numeric llega como string
      enStock: variante.en_stock,
      cantidad: variante.cantidad ?? null, // unidades (null = sin contar): limita el selector de cantidad
      visible: variante.visible,
      orden: variante.orden,
      color: variante.color ?? null, // muestra de color en la web (migración 07)
      numero: variante.numero ?? null, // número corto para el enlace (migración 09)
    })),
    fotos: fila.fotos.map((foto) => ({
      id: foto.id,
      url: urlPublica(BUCKETS.productos, foto.ruta),
      urlMini: foto.ruta_mini ? urlPublica(BUCKETS.productos, foto.ruta_mini) : null, // miniatura para las tarjetas
      alt: foto.alt,
      orden: foto.orden,
      varianteId: foto.variante_id,
      categorias: foto.foto_categorias.map((relacion) => relacion.categoria_id),
    })),
  };
}

function mapearDiapositiva(fila) {
  return {
    orden: fila.orden,
    url: urlPublica(BUCKETS.portada, fila.ruta),
    urlMovil: fila.ruta_movil ? urlPublica(BUCKETS.portada, fila.ruta_movil) : null,
    colorTexto: fila.color_texto ?? null,
    estilo: fila.estilo ?? null,
    titulo: fila.titulo,
    subtitulo: fila.subtitulo,
    enlace: fila.enlace,
    textoBoton: fila.texto_boton,
  };
}
