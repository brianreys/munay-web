/**
 * Genera public/cp/<1-9>.json: localidades por código postal, para el checkout.
 * Se ejecuta a mano, solo para actualizar los datos: node scripts/generar-localidades.mjs
 * y public/cp/ciudades.json: los códigos de cada localidad, para buscar por ciudad.
 *
 * Fuentes públicas: localidades de Andreani (código postal) y Georef, del Estado
 * argentino (nombres oficiales, con acentos).
 *
 * Formato: { "7400": [["Olavarría", "Buenos Aires", "06595080"], ["Colonia Rusa", "Buenos Aires"]] }.
 * El tercer valor es el código oficial (sirve para buscar calles): esas van primero.
 * El resto son barrios y parajes.
 */
import { mkdir, writeFile } from 'node:fs/promises';

const pedir = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
const [crudas, { localidades_censales: censo }] = await Promise.all([
  pedir('https://apis.andreani.com/v1/localidades'),
  pedir('https://apis.datos.gob.ar/georef/api/localidades-censales?max=5000&campos=id,nombre,provincia.nombre,departamento.nombre'),
]);

const clave = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const CABA = 'Capital Federal'; // como la espera el correo
const ULTIMO_CP = '9431'; // más allá, la lista de Andreani trae códigos de relleno (9999)
const provinciaCorta = (p) => (p.startsWith('Ciudad') ? CABA : p.startsWith('Tierra') ? 'Tierra del Fuego' : p);
const provincias = new Map(censo.map((c) => provinciaCorta(c.provincia.nombre)).map((p) => [clave(p), p]));

/** provincia → nombre normalizado → { nombre, cabecera } */
const oficiales = new Map([...provincias.values()].map((p) => [p, new Map()]));
for (const c of censo) {
  const lista = oficiales.get(provinciaCorta(c.provincia.nombre));
  // "Necochea - Quequén" son dos. Algunos nombres traen guiones invisibles
  for (const nombre of c.nombre.replace(/\u00ad/g, '').split(/\s*-\s*/)) {
    const k = clave(nombre);
    // Cabeceras: Olavarría en Olavarría, o Salta en Salta (su departamento es "Capital")
    const cabecera = k === clave(c.departamento.nombre ?? '') || k === clave(c.provincia.nombre);
    if (!lista.has(k) || cabecera) lista.set(k, { nombre, cabecera, id: c.id });
  }
}
/** "BARILOCHE" → "San Carlos de Bariloche", si hay una sola que termine así. */
function buscarOficial(provincia, k) {
  const lista = oficiales.get(provincia);
  if (lista.has(k)) return lista.get(k);
  const parecidas = [...lista].filter(([o]) => /^SANT?A? .* DE /.test(o) && o.endsWith(` DE ${k}`));
  return parecidas.length === 1 ? parecidas[0][1] : null;
}
const MENORES = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);
const enTitulo = (t) => t.toLowerCase().split(' ').map((p, i) => (i && MENORES.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' ');

const porCp = new Map();
for (const { localidad, provincia: cruda, codigosPostales } of crudas) {
  const provincia = provincias.get(clave(cruda));
  if (!provincia) throw new Error(`Provincia desconocida: ${cruda}`);
  const esCaba = provincia === CABA || /C\.?A\.?B\.?A|CIUDAD AUTONOMA/i.test(localidad);
  // "CORDOBA - ALBERDI" es un barrio: vale la ciudad
  const base = localidad.split(' - ')[0].trim();
  const oficial = esCaba ? null : buscarOficial(provincia, clave(base));
  const nombre = esCaba ? 'Ciudad de Buenos Aires' : oficial?.nombre ?? enTitulo(base);
  if (!esCaba && !oficial && /(^| )[A-Z]( |$)/.test(clave(base).replace(/ Y /g, ' '))) continue; // abreviaturas: "C DE LOS LEONES"
  const peso = esCaba || oficial?.cabecera ? 0 : oficial ? 1 : 2;
  for (const cp of codigosPostales) {
    if (!/^[1-9]\d{3}$/.test(cp) || cp > ULTIMO_CP) continue;
    if (!porCp.has(cp)) porCp.set(cp, new Map());
    const actual = porCp.get(cp);
    const id = `${clave(nombre)}|${esCaba ? CABA : provincia}`;
    if (!actual.has(id)) actual.set(id, { nombre, provincia: esCaba ? CABA : provincia, peso, id: esCaba ? '02' : oficial?.id });
  }
}

const archivos = {};
for (const [cp, mapa] of [...porCp].sort(([a], [b]) => a - b)) {
  // Los códigos de CABA son 1000-1499: afuera de ese rango es un dato suelto
  const lista = [...mapa.values()].filter((l) => l.provincia !== CABA || cp < '1500')
    .sort((a, b) => a.peso - b.peso || a.nombre.localeCompare(b.nombre, 'es'));
  if (lista.length) (archivos[cp[0]] ??= {})[cp] = lista.map((l) => [l.nombre, l.provincia, ...(l.id ? [l.id] : [])]);
}
// { "Buenos Aires": [["Olavarría", "7400 7436", 1], …] }: 1 = localidad oficial; "5000-5024" = son muchos
const ciudades = {};
const codigosDe = new Map();
for (const datos of Object.values(archivos)) {
  for (const [cp, lista] of Object.entries(datos)) {
    for (const [nombre, provincia, id] of lista) {
      if (nombre === 'Tandil' && cp !== '7000') continue; // el envío gratis en Tandil va con el 7000
      const k = `${provincia}|${nombre}`;
      if (!codigosDe.has(k)) codigosDe.set(k, { nombre, provincia, cps: [], oficial: false });
      const c = codigosDe.get(k);
      c.cps.push(cp);
      c.oficial ||= Boolean(id);
    }
  }
}
for (const { nombre, provincia, cps, oficial } of codigosDe.values()) {
  (ciudades[provincia] ??= []).push([nombre, cps.length > 4 ? `${cps[0]}-${cps.at(-1)}` : cps.join(' '), ...(oficial ? [1] : [])]);
}
await mkdir('public/cp', { recursive: true });
await writeFile('public/cp/ciudades.json', JSON.stringify(ciudades));
for (const [n, datos] of Object.entries(archivos)) {
  await writeFile(`public/cp/${n}.json`, JSON.stringify(datos));
  console.log(`${n}: ${Object.keys(datos).length} códigos`);
}
