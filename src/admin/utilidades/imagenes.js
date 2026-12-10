/**
 * Procesamiento de fotos en el navegador ANTES de subirlas.
 *
 * Las fotos del celular pesan 3–5 MB. Reducirlas a ~1400px y comprimirlas
 * en WebP deja cada foto en ~100–200 KB: la web carga rápido y se cuida el
 * espacio gratuito de Supabase. Los navegadores que no saben generar WebP
 * (Safari, en iPhone y Mac) usan un codificador propio que se descarga solo
 * en ese caso; si fallara, queda JPEG.
 */

const LADO_MAXIMO = 1400; // px del lado más largo
const CALIDAD = 0.82;

/** Lado más largo de las miniaturas que usan las tarjetas del catálogo (px). */
export const LADO_MINIATURA = 500;

/**
 * @param {Blob} archivo  Imagen elegida por el usuario.
 * @param {number} [ladoMaximo]  px del lado más largo (LADO_MINIATURA para la miniatura)
 * @returns {Promise<Blob>} Imagen optimizada (image/webp o image/jpeg).
 */
export async function optimizarImagen(archivo, ladoMaximo = LADO_MAXIMO) {
  // createImageBitmap respeta la orientación de la foto (EXIF) del celular.
  const imagen = await createImageBitmap(archivo);
  const escala = Math.min(1, ladoMaximo / Math.max(imagen.width, imagen.height));
  const ancho = Math.round(imagen.width * escala);
  const alto = Math.round(imagen.height * escala);

  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  lienzo.getContext('2d').drawImage(imagen, 0, 0, ancho, alto);
  imagen.close();

  return comprimirLienzo(lienzo);
}

/**
 * Comprime lo dibujado en un canvas como WebP. El navegador lo hace solo si
 * sabe (si no, devuelve PNG, que pesa mucho): en ese caso se usa el
 * codificador propio y, si tampoco se puede, JPEG.
 * @param {HTMLCanvasElement} lienzo
 * @returns {Promise<Blob>}
 */
export async function comprimirLienzo(lienzo) {
  const webp = await lienzoABlob(lienzo, 'image/webp');
  if (webp.type === 'image/webp') return webp;
  try {
    return await codificarWebp(lienzo);
  } catch (error) {
    console.warn('No se pudo generar WebP; se usa JPEG.', error);
    return lienzoABlob(lienzo, 'image/jpeg');
  }
}

async function codificarWebp(lienzo) {
  const { default: encode } = await import('@jsquash/webp/encode.js');
  const pixeles = lienzo.getContext('2d').getImageData(0, 0, lienzo.width, lienzo.height);
  const datos = await encode(pixeles, { quality: CALIDAD * 100 });
  return new Blob([datos], { type: 'image/webp' });
}

/** Indica si una foto guardada está en WebP (por su dirección). */
export function esWebp(url) {
  return /\.webp(\?|$)/i.test(url ?? '') || (url ?? '').startsWith('data:image/webp');
}

/** Extensión de archivo según el tipo de imagen. */
export function extensionDe(blob) {
  return blob.type === 'image/webp' ? 'webp' : 'jpg';
}

/** Convierte un Blob en texto "data:..." (lo usa el modo demo para guardar fotos). */
export function blobADataUrl(blob) {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(lector.result);
    lector.onerror = () => rechazar(lector.error);
    lector.readAsDataURL(blob);
  });
}

function lienzoABlob(lienzo, tipo) {
  return new Promise((resolver, rechazar) => {
    lienzo.toBlob(
      (blob) => (blob ? resolver(blob) : rechazar(new Error('No se pudo procesar la imagen.'))),
      tipo,
      CALIDAD,
    );
  });
}
