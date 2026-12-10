/**
 * Copia lo que está publicado en la web real (productos, fotos, portada,
 * colores, secciones, Sobre Munay, orden) a `src/datos/catalogo-publicado.json`,
 * para que las vistas previas de prueba (modo demo) arranquen igual que
 * munaypiezas.com.ar.
 *
 * Solo LEE, con la clave pública de `.env.production` (lo mismo que ve
 * cualquier visitante: los productos ocultos, ventas e historial no vienen).
 * Las vistas previas nunca escriben en la base: el modo demo guarda los
 * cambios en el navegador.
 *
 * Se ejecuta solo al compilar en modo demo (ver vite.config.js). Si falla
 * (sin internet, etc.), las vistas previas usan los datos de ejemplo.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

export const ARCHIVO_DATOS_PUBLICADOS = 'src/datos/catalogo-publicado.json';

/** @param {string} raiz carpeta del proyecto */
export async function copiarDatosPublicados(raiz) {
  const destino = path.join(raiz, ARCHIVO_DATOS_PUBLICADOS);
  fs.rmSync(destino, { force: true });

  // Un servidor de Vite en modo "production" carga `.env.production` y deja
  // usar el mismo código que la web real para leer y traducir los datos.
  const servidor = await createServer({
    root: raiz,
    mode: 'production',
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  try {
    const { supabase } = await servidor.ssrLoadModule('/src/js/servicios/supabase-cliente.js');
    if (!supabase) throw new Error('falta la configuración de Supabase en .env.production');
    const { cargarCatalogo } = await servidor.ssrLoadModule('/src/js/servicios/proveedores/supabase.js');
    const catalogo = await cargarCatalogo();

    // El ID de producto (migración 08) no lo usa la web pública; se suma acá
    // para que el panel de la vista previa muestre los mismos números.
    const { data: codigos } = await supabase.from('productos').select('id, codigo');
    const codigoDe = new Map((codigos ?? []).map((p) => [p.id, p.codigo]));
    catalogo.productos = catalogo.productos.map((p) => ({ ...p, codigo: codigoDe.get(p.id) ?? null }));

    fs.writeFileSync(destino, JSON.stringify(catalogo));
    return { productos: catalogo.productos.length };
  } finally {
    await servidor.close();
  }
}
