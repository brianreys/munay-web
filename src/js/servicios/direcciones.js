/**
 * Localidades por código postal y revisión de calles, para la compra.
 *
 *  - Localidades: public/cp/<primer número>.json (ver scripts/generar-localidades.mjs).
 *  - Calles: Georef, el servicio público de direcciones del Estado argentino. Le
 *    faltan calles, así que sirve para avisar, nunca para impedir la compra.
 */

const archivos = new Map();
export const TANDIL = { nombre: 'Tandil', provincia: 'Buenos Aires', id: '06791050' };

/**
 * Localidades de un código postal, las principales primero ([] = no existe).
 * @param {string} cp  4 números
 * @returns {Promise<Array<{ nombre: string, provincia: string, id?: string }>>}
 */
export async function localidadesDe(cp) {
  const archivo = cp[0];
  if (!archivos.has(archivo)) {
    const pedido = fetch(`${import.meta.env.BASE_URL}cp/${archivo}.json`).then((r) => {
      if (r.ok) return r.json();
      if (r.status === 404) return {}; // no hay códigos que empiecen con ese número
      throw new Error(String(r.status));
    });
    archivos.set(archivo, pedido);
    pedido.catch(() => archivos.delete(archivo));
  }
  return ((await archivos.get(archivo))[cp] ?? []).map(([nombre, provincia, id]) => ({ nombre, provincia, id }));
}

/**
 * ¿Existe la calle en esa localidad? Manda solo la calle, sin número ni datos personales.
 * @returns {Promise<boolean|null>} null = no se pudo saber
 */
export async function existeCalle(calle, idLocalidad) {
  if (!idLocalidad) return null;
  const filtro = idLocalidad === '02' ? 'provincia' : 'localidad_censal';
  const consulta = new URLSearchParams({ nombre: calle, [filtro]: idLocalidad, max: '1', campos: 'nombre' });
  try {
    const r = await fetch(`https://apis.datos.gob.ar/georef/api/calles?${consulta}`, { signal: AbortSignal.timeout(5000) });
    return r.ok ? (await r.json()).total > 0 : null;
  } catch {
    return null;
  }
}
