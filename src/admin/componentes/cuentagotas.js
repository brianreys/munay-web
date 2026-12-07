/**
 * Cuentagotas: ventana para tomar un color tocando un punto de una foto.
 * Se usa para el color de cada variante (ej: el color de una gorra).
 *
 * Muestra las fotos del producto (primero las de esa variante); se toca un
 * punto, se ve el color elegido y se confirma con "Usar este color".
 */

import { esc } from '../../js/utilidades/html.js';

/**
 * Las fotos ya subidas se piden de nuevo con permiso para leer sus colores
 * (si no, el navegador puede reusar la copia guardada sin ese permiso).
 */
const paraLeer = (url) => (/^https?:/.test(url) ? `${url}${url.includes('?') ? '&' : '?'}color=1` : url);

/**
 * @param {Array<{ url: string }>} fotos
 * @param {string} titulo
 * @returns {Promise<string|null>} color #rrggbb, o null si se canceló
 */
export function tomarColorDeFoto(fotos, titulo) {
  const dialogo = document.createElement('dialog');
  dialogo.className = 'cuentagotas';
  dialogo.setAttribute('aria-labelledby', 'cuentagotas-titulo');
  dialogo.innerHTML = `
    <div class="cuentagotas__caja">
      <h2 class="cuentagotas__titulo" id="cuentagotas-titulo">${esc(titulo)}</h2>
      <p class="cuentagotas__ayuda">Tocá un punto de la foto para tomar ese color.</p>
      ${fotos.length > 1
        ? `<div class="cuentagotas__fotos" role="group" aria-label="Elegir foto">
             ${fotos.map((f, i) => `
               <button type="button" class="cuentagotas__miniatura" data-foto="${i}" aria-label="Foto ${i + 1}"
                       aria-pressed="${i === 0}"><img src="${esc(f.url)}" alt="" /></button>`).join('')}
           </div>`
        : ''}
      <div class="cuentagotas__lienzo">
        <img src="${esc(paraLeer(fotos[0].url))}" alt="" crossorigin="anonymous" draggable="false" data-imagen />
        <span class="cuentagotas__marca" data-marca hidden></span>
      </div>
      <div class="cuentagotas__resultado">
        <span class="cuentagotas__muestra" data-muestra></span>
        <span data-codigo>Ningún color elegido</span>
      </div>
      <div class="cuentagotas__acciones">
        <button type="button" class="boton boton--contorno boton--chico" data-cancelar>Cancelar</button>
        <button type="button" class="boton boton--chico" data-usar disabled>Usar este color</button>
      </div>
    </div>`;
  document.body.append(dialogo);

  const imagen = dialogo.querySelector('[data-imagen]');
  const marca = dialogo.querySelector('[data-marca]');
  const muestra = dialogo.querySelector('[data-muestra]');
  const codigo = dialogo.querySelector('[data-codigo]');
  const usar = dialogo.querySelector('[data-usar]');
  let elegido = null;

  // La foto se copia a un canvas para leer el color de cada punto.
  const lienzo = document.createElement('canvas');
  const contexto = lienzo.getContext('2d', { willReadFrequently: true });

  function cargar(url) {
    elegido = null;
    marca.hidden = true;
    usar.disabled = true;
    muestra.style.background = '';
    codigo.textContent = 'Ningún color elegido';
    imagen.src = paraLeer(url);
  }

  /** Promedio de un cuadradito de 5×5 px alrededor del punto (evita tomar un píxel suelto). */
  function colorEn(x, y) {
    if (lienzo.width !== imagen.naturalWidth) {
      lienzo.width = imagen.naturalWidth;
      lienzo.height = imagen.naturalHeight;
      contexto.drawImage(imagen, 0, 0);
    }
    const radio = 2;
    const x0 = Math.max(0, Math.round(x) - radio);
    const y0 = Math.max(0, Math.round(y) - radio);
    const { data } = contexto.getImageData(x0, y0, radio * 2 + 1, radio * 2 + 1);
    const suma = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      suma[0] += data[i];
      suma[1] += data[i + 1];
      suma[2] += data[i + 2];
    }
    const cantidad = data.length / 4;
    return `#${suma.map((c) => Math.round(c / cantidad).toString(16).padStart(2, '0')).join('')}`;
  }

  imagen.addEventListener('load', () => {
    lienzo.width = 0; // obliga a redibujar con la foto nueva
  });

  imagen.addEventListener('click', (e) => {
    const caja = imagen.getBoundingClientRect();
    const x = ((e.clientX - caja.left) / caja.width) * imagen.naturalWidth;
    const y = ((e.clientY - caja.top) / caja.height) * imagen.naturalHeight;
    try {
      elegido = colorEn(x, y);
    } catch {
      codigo.textContent = 'No se pudo leer el color de esta foto. Elegilo con el selector de color.';
      return;
    }
    marca.hidden = false;
    marca.style.left = `${e.clientX - caja.left}px`;
    marca.style.top = `${e.clientY - caja.top}px`;
    marca.style.background = elegido;
    muestra.style.background = elegido;
    codigo.textContent = elegido;
    usar.disabled = false;
  });

  dialogo.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-foto]');
    if (!boton) return;
    dialogo.querySelectorAll('[data-foto]').forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
    cargar(fotos[Number(boton.dataset.foto)].url);
  });

  return new Promise((resolver) => {
    const cerrar = (resultado) => {
      dialogo.close();
      dialogo.remove();
      resolver(resultado);
    };
    dialogo.querySelector('[data-cancelar]').addEventListener('click', () => cerrar(null));
    usar.addEventListener('click', () => cerrar(elegido));
    dialogo.addEventListener('cancel', (e) => {
      e.preventDefault();
      cerrar(null);
    });
    dialogo.showModal();
  });
}
