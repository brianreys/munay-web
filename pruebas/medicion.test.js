/**
 * Medición (Analytics y píxel de Meta): con códigos y en el dominio real,
 * los eventos llegan con los nombres estándar de cada plataforma.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config.js', async (original) => {
  const real = await original();
  return {
    ...real,
    SITIO: { ...real.SITIO, medicion: { googleAnalytics: 'G-PRUEBA123', metaPixel: '1234567890', dominio: window.location.hostname } },
  };
});

const producto = { slug: 'aros-cuarzo-rosa', nombre: 'Aros Cuarzo Rosa', variantes: [{ nombre: 'Único', precio: 1100 }] };

describe('medición', () => {
  let medicion;
  const fbq = vi.fn();
  beforeAll(async () => {
    window.fbq = fbq; // el píxel real no se descarga en las pruebas
    medicion = await import('../src/js/servicios/medicion.js');
    medicion.iniciarMedicion();
  });

  const eventosGa = () => window.dataLayer.filter((e) => e[0] === 'event').map((e) => [e[1], e[2]]);

  it('envía producto visto, agregado y consulta por WhatsApp', () => {
    medicion.medirProductoVisto(producto, producto.variantes[0]);
    medicion.medirAgregadoAConsulta(producto, producto.variantes[0], 2);
    medicion.medirConsultaWhatsapp(2200);

    expect(eventosGa().map(([nombre]) => nombre)).toEqual(['view_item', 'add_to_cart', 'generate_lead']);
    expect(eventosGa()[1][1]).toMatchObject({ currency: 'ARS', value: 2200 });
    expect(fbq.mock.calls.filter((c) => c[0] === 'track').map((c) => c[1])).toEqual(['ViewContent', 'AddToCart', 'Contact']);
  });

  it('tocar cualquier enlace de WhatsApp cuenta como consulta', () => {
    document.body.innerHTML = '<a href="https://wa.me/549000?text=hola" data-medir-valor="1100">WhatsApp</a>';
    document.querySelector('a').addEventListener('click', (e) => e.preventDefault());
    document.querySelector('a').click();
    expect(eventosGa().at(-1)).toEqual(['generate_lead', { currency: 'ARS', value: 1100, method: 'WhatsApp' }]);
  });
});
