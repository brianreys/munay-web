/**
 * Archivos de `supabase/migraciones/` que el código de esta versión necesita.
 * Al agregar una migración nueva: sumarla acá y terminar el archivo SQL con
 *   insert into public.migraciones (numero, archivo) values (N, '…') on conflict (numero) do nothing;
 * Así el panel avisa si falta ejecutarla en Supabase.
 */
export const MIGRACIONES = [
  { numero: 1, archivo: '01-portada-movil-y-colores.sql' },
  { numero: 2, archivo: '02-stock-y-ventas.sql' },
  { numero: 3, archivo: '03-color-letra-portada.sql' },
  { numero: 4, archivo: '04-estilo-portada.sql' },
  { numero: 5, archivo: '05-historial-precios-y-guardado-seguro.sql' },
  { numero: 6, archivo: '06-enlaces-de-categorias-renombradas.sql' },
  { numero: 7, archivo: '07-color-de-variantes-y-encuadre-de-portada.sql' },
  { numero: 8, archivo: '08-id-de-producto-y-precio-exacto.sql' },
  { numero: 9, archivo: '09-numero-de-variante.sql' },
  { numero: 10, archivo: '10-ventas-con-varios-productos.sql' },
  { numero: 11, archivo: '11-editar-ventas.sql' },
  { numero: 12, archivo: '12-movimientos-entre-medios.sql' },
  { numero: 13, archivo: '13-pedidos-online.sql' },
  { numero: 14, archivo: '14-seguimiento-de-pedidos.sql' },
  { numero: 15, archivo: '15-devoluciones.sql' },
  { numero: 16, archivo: '16-pedidos-a-cobrar.sql' },
];

/**
 * Migraciones que faltan ejecutar.
 * @param {number[]|null} aplicadas  null = la base no tiene el registro (antes de la 05)
 * @returns {{ archivos: string[], sinRegistro: boolean }}
 */
export function migracionesPendientes(aplicadas) {
  if (aplicadas === null) {
    // Sin registro solo se sabe que falta la 05 (que lo crea) y quizás alguna anterior.
    return { archivos: MIGRACIONES.filter((m) => m.numero >= 5).map((m) => m.archivo), sinRegistro: true };
  }
  const hechas = new Set(aplicadas);
  return { archivos: MIGRACIONES.filter((m) => !hechas.has(m.numero)).map((m) => m.archivo), sinRegistro: false };
}
