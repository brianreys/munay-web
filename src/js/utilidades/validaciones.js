/**
 * Validaciones del formulario de compra. Cada una devuelve el mensaje de error,
 * o '' si el dato está bien. La función `pagos` vuelve a revisar lo importante.
 */

const soloNumeros = (texto) => texto.replace(/\D/g, '');

export function errorDeNombre(texto) {
  if (/\d/.test(texto)) return 'El nombre no puede tener números.';
  return /\S{2,}\s+\S{2,}/.test(texto.trim()) ? '' : 'Escribí nombre y apellido.';
}

export function errorDeEmail(texto) {
  return /^[^\s@,;]+@[^\s@,;]+\.[^\s@.,;]{2,}$/.test(texto.trim()) ? '' : 'Revisá el email. Tiene que ser como nombre@gmail.com';
}

/**
 * Celular o fijo argentino: siempre 10 números con el código de área, sin contar
 * +54, 9, 0 ni 15. Los códigos de área son el 11 o empiezan con 2 o 3.
 */
export function errorDeTelefono(texto) {
  let n = soloNumeros(texto);
  if (/^54/.test(n) && n.length > 10) n = n.slice(2);
  if (/^9/.test(n) && n.length > 10) n = n.slice(1);
  n = n.replace(/^0/, '');
  if (n.length === 12 && /^\d{2,4}15/.test(n)) n = n.replace(/^(\d{2,4}?)15/, '$1');
  if (n.length !== 10) return 'Escribilo con código de área: 10 números, sin 0 ni 15. Por ejemplo, 249 4123456';
  if (!/^(11|[23])/.test(n)) return 'Revisá el código de área: es 11 o empieza con 2 o 3. Por ejemplo, 249.';
  return /(\d)\1{5}$/.test(n) ? 'Ese teléfono no parece real. Revisalo.' : '';
}

export function errorDeDocumento(texto) {
  return /^\d{7,8}$/.test(texto.replace(/[.\s]/g, '')) ? '' : 'El DNI tiene 7 u 8 números.';
}

export function errorDeCalle(texto) {
  return texto.trim().length >= 2 ? '' : 'Escribí la calle.';
}

export function errorDeNumero(texto) {
  return /\d|^s\/?n$/i.test(texto.trim()) ? '' : 'Escribí el número, o S/N si no tiene.';
}

/** "B7000ABC" o "7000" → "7000" ('' si está incompleto). */
export const codigoPostalCorto = (texto) => /^[A-Z]?(\d{4})(?:[A-Z]{3})?$/i.exec(texto.trim())?.[1] ?? '';

const DOMINIOS = ['gmail.com', 'hotmail.com', 'hotmail.com.ar', 'outlook.com', 'outlook.com.ar', 'yahoo.com', 'yahoo.com.ar', 'live.com', 'live.com.ar', 'icloud.com'];

/** "ana@gmial.com" → "ana@gmail.com" ('' si no parece un error de tipeo). */
export function sugerirEmail(texto) {
  const [usuario, dominio] = texto.trim().toLowerCase().split('@');
  if (!usuario || !dominio || DOMINIOS.includes(dominio)) return '';
  if (dominio === 'gmail.com.ar') return `${usuario}@gmail.com`;
  const cercano = DOMINIOS.map((d) => [d, distancia(dominio, d)]).sort((a, b) => a[1] - b[1])[0];
  return cercano[1] <= 2 ? `${usuario}@${cercano[0]}` : '';
}

/** Cuántas letras hay que cambiar para pasar de una palabra a la otra. */
function distancia(a, b) {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) {
      nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    fila = nueva;
  }
  return fila[b.length];
}
