/** Validaciones de la compra y datos de códigos postales. */

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buscarCiudades } from '../src/js/servicios/direcciones.js';
import {
  codigoPostalCorto, errorDeDocumento, errorDeEmail, errorDeNombre, errorDeNumero, errorDeTelefono, sugerirEmail,
} from '../src/js/utilidades/validaciones.js';

describe('validaciones de la compra', () => {
  it('teléfono: acepta las formas comunes de escribirlo', () => {
    for (const t of ['2494123456', '249 412-3456', '0249 154123456', '+54 9 249 4123456', '5492494123456', '11 4123 4567', '011 15 4123-4567', '2266 525892']) {
      expect([t, errorDeTelefono(t)]).toEqual([t, '']);
    }
    for (const t of ['4123456', '15 4123456', '', '24941234567', '4491234567', '2491111111', '1111111111']) expect(errorDeTelefono(t)).not.toBe('');
  });

  it('nombre, email, DNI y número', () => {
    expect(errorDeNombre('Ana Pérez')).toBe('');
    expect(errorDeNombre('Ana')).not.toBe('');
    expect(errorDeEmail('ana@gmail.com')).toBe('');
    for (const e of ['ana@gmail', 'ana gmail.com', 'ana@gmail.', 'a@b,com']) expect(errorDeEmail(e)).not.toBe('');
    expect(errorDeDocumento('30.123.456')).toBe('');
    expect(errorDeDocumento('123')).not.toBe('');
    expect([errorDeNumero('S/N'), errorDeNumero('123 bis'), errorDeNumero('km 5')]).toEqual(['', '', '']);
    expect(errorDeNumero('no sé')).not.toBe('');
  });

  it('sugiere el email cuando parece mal escrito', () => {
    expect(sugerirEmail('ana@gmial.com')).toBe('ana@gmail.com');
    expect(sugerirEmail('ana@hotmail.con')).toBe('ana@hotmail.com');
    expect(sugerirEmail('ana@gmail.com')).toBe('');
    expect(sugerirEmail('ana@munaypiezas.com.ar')).toBe('');
  });
});

describe('códigos postales', () => {
  it('busca por ciudad, sin acentos', async () => {
    vi.stubGlobal('fetch', async () => new Response(readFileSync('public/cp/ciudades.json')));
    const primera = async (t) => { const [c] = await buscarCiudades(t); return c && `${c.nombre}, ${c.provincia} ${c.cp}`; };
    expect(await primera('olavarria')).toBe('Olavarría, Buenos Aires 7400');
    expect(await primera('Tandil')).toBe('Tandil, Buenos Aires 7000');
    expect(await primera('carlos paz')).toBe('Villa Carlos Paz, Córdoba 5152');
    expect(await primera('caba')).toMatch(/^Ciudad de Buenos Aires, Capital Federal 1\d{3}-14\d\d$/);
    expect(await primera('cordoba')).toMatch(/^Córdoba, Córdoba 5000-/);
    expect(await primera('zzzz')).toBeUndefined();
    vi.unstubAllGlobals();
  });

  const localidades = (cp) => JSON.parse(readFileSync(`public/cp/${cp[0]}.json`, 'utf8'))[cp];

  it('la localidad principal va primero', () => {
    const primera = (cp) => localidades(cp)[0].slice(0, 2);
    expect(primera('7000')).toEqual(['Tandil', 'Buenos Aires']);
    expect(primera('7400')).toEqual(['Olavarría', 'Buenos Aires']);
    expect(primera('1425')).toEqual(['Ciudad de Buenos Aires', 'Capital Federal']);
    expect(primera('8400')).toEqual(['San Carlos de Bariloche', 'Río Negro']);
    expect(localidades('9999')).toBeUndefined();
    expect(codigoPostalCorto('b7400xyz')).toBe('7400');
  });
});
