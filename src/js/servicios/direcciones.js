/**
 * Localidades por código postal y revisión de calles, para la compra.
 *
 *  - Localidades: public/cp/<primer número>.json y ciudades.json (ver scripts/generar-localidades.mjs).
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
  if (archivo === '0') return []; // ninguno empieza con 0
  if (!archivos.has(archivo)) {
    const pedido = fetch(`${import.meta.env.BASE_URL}cp/${archivo}.json`).then((r) => {
      if (r.ok) return r.json();
      throw new Error(String(r.status));
    });
    archivos.set(archivo, pedido);
    pedido.catch(() => archivos.delete(archivo));
  }
  return ((await archivos.get(archivo))[cp] ?? []).map(([nombre, provincia, id]) => ({ nombre, provincia, id }));
}

const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
let ciudades = null; // se baja recién cuando alguien busca por nombre

/**
 * Busca una ciudad por nombre, sin importar acentos. Las principales van primero.
 * @returns {Promise<Array<{ nombre, provincia, cp: string }>>} cp "5000-5024" = tiene muchos códigos
 */
export async function buscarCiudades(texto, limite = 8) {
  ciudades ??= fetch(`${import.meta.env.BASE_URL}cp/ciudades.json`).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }).then((datos) => Object.entries(datos).flatMap(([provincia, lista]) => lista.map(([nombre, cps, oficial]) => ({
    nombre, provincia, cps, oficial, clave: provincia === 'Capital Federal' ? 'ciudad de buenos aires caba capital federal' : simple(nombre),
  }))));
  let lista;
  try {
    lista = await ciudades;
  } catch (error) {
    ciudades = null; // para volver a probar
    throw error;
  }
  const buscado = simple(texto);
  const puntos = (c) => (c.clave === buscado ? 0 : 4) + (c.oficial ? 0 : 2) + (c.clave.startsWith(buscado) ? 0 : 1);
  return lista
    .filter((c) => ` ${c.clave}`.includes(` ${buscado}`))
    .sort((a, b) => puntos(a) - puntos(b) || a.nombre.length - b.nombre.length || a.nombre.localeCompare(b.nombre, 'es'))
    .flatMap(({ nombre, provincia, cps }) => cps.split(' ').map((cp) => ({ nombre, provincia, cp })))
    .slice(0, limite);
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
