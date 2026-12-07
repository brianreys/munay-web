/**
 * El modo demo y el modo Supabase tienen que ofrecer exactamente las mismas
 * funciones (ver src/admin/servicios/repositorio.js). Si alguien agrega una
 * función en uno y se olvida del otro, esta prueba falla.
 *
 * Además se prueba el comportamiento del repositorio demo, que imita lo que
 * hacen las funciones de la base (migración 05).
 */

import { beforeEach, describe, expect, it } from 'vitest';
import * as demo from '../src/admin/servicios/repositorio-demo.js';
import * as supabase from '../src/admin/servicios/repositorio-supabase.js';

/** Funciones que existen solo en uno de los dos modos, a propósito. */
const SOLO_DEMO = ['restablecer'];

describe('los dos repositorios', () => {
  it('exponen las mismas funciones', () => {
    const nombres = (modulo, excluir = []) =>
      Object.keys(modulo).filter((n) => !excluir.includes(n)).sort();
    expect(nombres(demo, SOLO_DEMO)).toEqual(nombres(supabase));
  });

  it('cada uno dice en qué modo está', () => {
    expect(demo.modo).toBe('demo');
    expect(supabase.modo).toBe('supabase');
  });
});

describe('repositorio demo', () => {
  beforeEach(() => {
    localStorage.clear();
    demo.restablecer();
  });

  it('guarda un producto y devuelve la versión nueva', async () => {
    const [producto] = await demo.listarProductos();
    const { actualizadoEn } = await demo.guardarProducto({ ...producto, nombre: 'Nombre nuevo' });
    const [guardado] = await demo.listarProductos();
    expect(guardado.nombre).toBe('Nombre nuevo');
    expect(guardado.actualizadoEn).toBe(actualizadoEn);
  });

  it('no pisa un producto que cambió mientras se editaba', async () => {
    const [producto] = await demo.listarProductos();
    await demo.guardarProducto(producto); // queda con versión
    const [abierto] = await demo.listarProductos(); // "abre el editor"
    await new Promise((r) => setTimeout(r, 5));
    await demo.actualizarVariante(abierto.variantes[0].id, { enStock: false }); // otro cambio
    await expect(demo.guardarProducto({ ...abierto, nombre: 'X' })).rejects.toThrow(/otro dispositivo/);
    const [actual] = await demo.listarProductos();
    expect(actual.nombre).toBe(producto.nombre);
  });

  it('una venta descuenta stock y cambia la versión del producto', async () => {
    const productos = await demo.listarProductos();
    const producto = productos[0];
    const variante = { ...producto.variantes[0], cantidad: 5 };
    await demo.guardarProducto({ ...producto, variantes: [variante, ...producto.variantes.slice(1)] });
    const [antes] = await demo.listarProductos();
    await new Promise((r) => setTimeout(r, 5));

    await demo.registrarVenta({ varianteId: variante.id, cantidad: 2, precioUnitario: 100, medioPago: 'Efectivo', cliente: 'Ana' });
    const [despues] = await demo.listarProductos();
    expect(despues.variantes[0].cantidad).toBe(3);
    expect(despues.actualizadoEn).not.toBe(antes.actualizadoEn);

    const [venta] = await demo.listarVentas();
    expect(venta).toMatchObject({ cantidad: 2, medioPago: 'Efectivo', cliente: 'Ana', anulada: false });

    await expect(demo.registrarVenta({ varianteId: variante.id, cantidad: 9 })).rejects.toThrow(/No alcanza el stock/);

    await demo.anularVenta(venta.id);
    const [devuelto] = await demo.listarProductos();
    expect(devuelto.variantes[0].cantidad).toBe(5);
  });

  it('lista las ventas de un período', async () => {
    const [producto] = await demo.listarProductos();
    await demo.registrarVenta({ varianteId: producto.variantes[0].id, cantidad: 1 });
    const ayer = new Date(Date.now() - 86400000);
    const manana = new Date(Date.now() + 86400000);
    expect(await demo.listarVentas({ desde: ayer, hasta: manana })).toHaveLength(1);
    expect(await demo.listarVentas({ desde: manana })).toHaveLength(0);
  });

  it('ajusta precios solo de la categoría elegida', async () => {
    const [productos, categorias] = await Promise.all([demo.listarProductos(), demo.listarCategorias()]);
    const categoria = categorias.find((c) => !c.padreId && productos.some((p) => p.fotos.some((f) => f.categorias.includes(c.id))));
    const enCategoria = (p) => p.fotos.some((f) => f.categorias.some((id) => id === categoria.id || categorias.find((c) => c.id === id)?.padreId === categoria.id));

    const cambiadas = await demo.ajustarPrecios({ categoriaId: categoria.id, tipo: 'porcentaje', valor: 10, redondeo: 1 });
    const despues = await demo.listarProductos();

    expect(cambiadas).toBe(productos.filter(enCategoria).reduce((n, p) => n + p.variantes.length, 0));
    for (const antes of productos) {
      const ahora = despues.find((p) => p.id === antes.id);
      antes.variantes.forEach((v, i) => {
        const esperado = enCategoria(antes) ? Math.round(v.precio * 1.1) : v.precio;
        expect(ahora.variantes[i].precio).toBe(esperado);
      });
    }
  });

  it('anota los cambios en el historial', async () => {
    const [producto] = await demo.listarProductos();
    const variante = producto.variantes[0];
    await demo.guardarProducto({
      ...producto,
      variantes: [{ ...variante, precio: variante.precio + 1000 }, ...producto.variantes.slice(1)],
    });
    const [entrada] = await demo.listarHistorial();
    expect(entrada).toMatchObject({
      tabla: 'variantes',
      accion: 'cambio',
      antes: { precio: variante.precio },
      despues: { precio: variante.precio + 1000 },
    });
  });
});

describe('repositorio demo: color de variantes y Sobre Munay', () => {
  beforeEach(() => {
    localStorage.clear();
    demo.restablecer();
  });

  it('guarda el color de cada variante y lo anota en el historial', async () => {
    const [producto] = await demo.listarProductos();
    const [variante] = producto.variantes;
    await demo.guardarProducto({ ...producto, variantes: [{ ...variante, color: '#1a1a1a' }, ...producto.variantes.slice(1)] });
    const [guardado] = await demo.listarProductos();
    expect(guardado.variantes[0].color).toBe('#1a1a1a');
    const [entrada] = await demo.listarHistorial();
    expect(entrada).toMatchObject({ tabla: 'variantes', despues: { color: '#1a1a1a' } });
  });

  it('guarda Sobre Munay con el texto limpio', async () => {
    await demo.guardarSobre({ sobretitulo: ' Historia ', titulo: 'Sobre nosotras', texto: '<p><b>Hola</b><script>x</script></p>', ruta: null });
    expect(await demo.obtenerSobre()).toMatchObject({
      sobretitulo: 'Historia',
      titulo: 'Sobre nosotras',
      texto: '<p><strong>Hola</strong></p>',
      ruta: null,
      url: null,
    });
  });

  it('guarda la foto de fondo con su versión de celular, y la de celular se va al quitar la foto', async () => {
    const foto = new Blob(['x'], { type: 'image/webp' });
    await demo.guardarSobre({
      sobretitulo: '', titulo: 'Sobre', texto: '', posicion: 'fondo', fotoPara: 'fondo', archivo: foto, archivoMovil: foto,
    });
    const guardado = await demo.obtenerSobre();
    expect(guardado).toMatchObject({ posicion: 'fondo', fotoPara: 'fondo', ruta: 'sobre-demo', rutaMovil: 'sobre-demo-movil' });
    expect(guardado.urlMovil).toMatch(/^data:/);

    await demo.guardarSobre({ ...guardado, ruta: null, url: null });
    expect(await demo.obtenerSobre()).toMatchObject({ ruta: null, rutaMovil: null, urlMovil: null, fotoPara: null });
  });
});
