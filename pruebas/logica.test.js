/**
 * Pruebas de la lógica compartida: precios en lote, ventas, migraciones,
 * lista de consulta y catálogo.
 */

import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { MIGRACIONES, migracionesPendientes } from '../src/admin/servicios/migraciones.js';
import { calcularPrecio, productosDeCategoria } from '../src/admin/utilidades/precios.js';
import { agruparVentas, filtrarOpciones, opcionesDeProducto, rangoDePeriodo, resumirVentas, saldosPorMedio, ventasACsv } from '../src/admin/vistas/ventas.js';
import { buscarCategoria, categoriaDeProducto, obtenerCatalogo } from '../src/js/servicios/catalogo.js';
import { formatearPrecio } from '../src/js/utilidades/formato.js';
import {
  agregarAConsulta,
  cantidadEnConsulta,
  mensajeDeConsulta,
  piezasDeConsulta,
  quitarDeConsulta,
  vaciarConsulta,
} from '../src/js/servicios/consulta.js';
import { SOBRE_PREDETERMINADO, sobreDesdeFilas } from '../src/js/servicios/sobre-munay.js';
import { limpiarHtml, textoEnriquecidoHtml, textoPlano } from '../src/js/utilidades/texto-enriquecido.js';

describe('precios en lote', () => {
  it('aumenta y baja por porcentaje, sin errores de coma flotante', () => {
    expect(calcularPrecio(10000, { tipo: 'porcentaje', valor: 10, redondeo: 1 })).toBe(11000);
    expect(calcularPrecio(10000, { tipo: 'porcentaje', valor: -15, redondeo: 1 })).toBe(8500);
    expect(calcularPrecio(19.99, { tipo: 'porcentaje', valor: 10, redondeo: 1 })).toBe(22);
  });

  it('suma montos fijos y nunca deja precios negativos', () => {
    expect(calcularPrecio(5000, { tipo: 'monto', valor: 750, redondeo: 1 })).toBe(5750);
    expect(calcularPrecio(500, { tipo: 'monto', valor: -800, redondeo: 1 })).toBe(0);
  });

  it('redondea al múltiplo elegido', () => {
    expect(calcularPrecio(18000, { tipo: 'porcentaje', valor: 7, redondeo: 100 })).toBe(19300); // 19260
    expect(calcularPrecio(18000, { tipo: 'porcentaje', valor: 7, redondeo: 500 })).toBe(19500);
  });

  it('elige productos por categoría, incluyendo sus subcategorías', () => {
    const categorias = [{ id: 'collares', padreId: null }, { id: 'collares-donas', padreId: 'collares' }, { id: 'dijes', padreId: null }];
    const productos = [
      { id: 'a', fotos: [{ categorias: ['collares-donas'] }] },
      { id: 'b', fotos: [{ categorias: ['dijes'] }] },
      { id: 'c', fotos: [] },
    ];
    expect(productosDeCategoria(productos, categorias, 'collares').map((p) => p.id)).toEqual(['a']);
    expect(productosDeCategoria(productos, categorias, 'collares-donas').map((p) => p.id)).toEqual(['a']);
    expect(productosDeCategoria(productos, categorias, null)).toHaveLength(3);
  });
});

describe('ventas', () => {
  const hoy = new Date(2026, 10, 27, 15, 30); // viernes 27/11/2026

  it('calcula los períodos', () => {
    expect(rangoDePeriodo('hoy', {}, hoy)).toEqual({ desde: new Date(2026, 10, 27), hasta: new Date(2026, 10, 28) });
    expect(rangoDePeriodo('semana', {}, hoy).desde).toEqual(new Date(2026, 10, 23)); // lunes
    expect(rangoDePeriodo('mes-pasado', {}, hoy)).toEqual({ desde: new Date(2026, 9, 1), hasta: new Date(2026, 10, 1) });
    expect(rangoDePeriodo('fechas', { desde: '2026-01-05', hasta: '2026-01-10' }, hoy)).toEqual({
      desde: new Date(2026, 0, 5),
      hasta: new Date(2026, 0, 11),
    });
  });

  const ventas = [
    { id: 'v1', productoNombre: 'Collar', varianteNombre: 'Solo', cantidad: 2, precioUnitario: 1000, medioPago: 'Efectivo', anulada: false, fecha: hoy.toISOString(), cliente: 'Ana; "Anita"', nota: '' },
    { id: 'v2', productoNombre: 'Dije', varianteNombre: '', cantidad: 1, precioUnitario: 500.5, medioPago: '', anulada: false, fecha: hoy.toISOString(), cliente: '', nota: '' },
    { id: 'v3', productoNombre: 'Dije', varianteNombre: '', cantidad: 5, precioUnitario: 500, medioPago: 'Efectivo', anulada: true, fecha: hoy.toISOString(), cliente: '', nota: '' },
  ];

  it('resume sin contar las anuladas', () => {
    const resumen = resumirVentas(ventas);
    expect(resumen).toMatchObject({ total: 2500.5, ventas: 2, piezas: 3 });
    expect(resumen.porMedio.map((m) => m.nombre)).toEqual(['Efectivo', 'Sin especificar']);
    expect(resumen.masVendidos[0]).toMatchObject({ nombre: 'Collar (Solo)', piezas: 2 });
  });

  it('los productos cargados juntos cuentan como una sola venta', () => {
    const juntas = [
      { id: 'a', grupo: 'g1', productoNombre: 'Collar', varianteNombre: '', cantidad: 1, precioUnitario: 1000, anulada: false },
      { id: 'b', grupo: 'g1', productoNombre: 'Aros', varianteNombre: '', cantidad: 2, precioUnitario: 500, anulada: false },
      { id: 'c', productoNombre: 'Dije', varianteNombre: '', cantidad: 1, precioUnitario: 1000, anulada: false },
    ];
    expect(agruparVentas(juntas).map((g) => g.map((v) => v.id))).toEqual([['a', 'b'], ['c']]);
    expect(resumirVentas(juntas)).toMatchObject({ total: 3000, ventas: 2, piezas: 4, promedio: 1500 });
    const filas = ventasACsv(juntas.map((v) => ({ ...v, fecha: '2026-12-01T12:00:00Z' }))).split('\r\n').slice(1);
    expect(filas.map((f) => f.split(';')[0])).toEqual(['1', '1', '2']);
  });

  it('busca el producto de la venta por nombre (sin tildes) o por ID', () => {
    const productos = [
      { nombre: 'Collar Ónix', codigo: 12, variantes: [{ id: 'a', nombre: 'Único', precio: 1, enStock: true, cantidad: null }] },
      { nombre: 'Aros Cuarzo', codigo: 3, variantes: [{ id: 'b', nombre: 'Rosa', precio: 1, enStock: true, cantidad: 2 }, { id: 'c', nombre: 'Blanco', precio: 1, enStock: false, cantidad: 0 }] },
      { nombre: 'Collar 3 vueltas', codigo: 40, variantes: [{ id: 'd', nombre: 'Único', precio: 1, enStock: true, cantidad: null }] },
    ];
    const opciones = opcionesDeProducto(productos);
    expect(opciones.find((o) => o.id === 'b').texto).toBe('ID 3 · Aros Cuarzo (Rosa) · quedan 2');
    expect(opciones.find((o) => o.id === 'c').agotada).toBe(true);
    expect(filtrarOpciones(opciones, 'onix').map((o) => o.id)).toEqual(['a']);
    expect(filtrarOpciones(opciones, 'cuarzo rosa').map((o) => o.id)).toEqual(['b']);
    expect(filtrarOpciones(opciones, '3').map((o) => o.id)).toEqual(['b', 'c', 'd']); // primero el ID exacto
  });

  it('exporta a CSV para Excel', () => {
    const [encabezado, primera, segunda] = ventasACsv(ventas).split('\r\n');
    expect(encabezado.split(';')).toContain('Medio de pago');
    expect(primera).toContain('"Ana; ""Anita"""'); // celdas con ; o comillas, entre comillas
    expect(segunda).toContain(';500,5;'); // coma decimal
  });
});

describe('migraciones', () => {
  it('la lista del panel coincide con los archivos de supabase/migraciones', () => {
    const archivos = fs.readdirSync(path.resolve('supabase/migraciones')).filter((a) => a.endsWith('.sql')).sort();
    expect(MIGRACIONES.map((m) => m.archivo)).toEqual(archivos);
  });

  it('detecta las pendientes', () => {
    expect(migracionesPendientes([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]).archivos).toEqual([]);
    expect(migracionesPendientes([1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]).archivos).toEqual(['03-color-letra-portada.sql']);
    expect(migracionesPendientes(null)).toMatchObject({ sinRegistro: true });
  });
});

describe('categorías renombradas', () => {
  const catalogo = {
    categorias: [
      { id: 'collares', slug: 'collares-de-plata', padreId: null, slugsAnteriores: ['collares'] },
      { id: 'collares-escallas', slug: 'escamas', padreId: 'collares', slugsAnteriores: ['escallas'] },
      { id: 'dijes', slug: 'dijes', padreId: null },
    ],
  };

  it('encuentra la categoría por su dirección vieja', () => {
    expect(buscarCategoria(catalogo, 'collares')?.id).toBe('collares');
    expect(buscarCategoria(catalogo, 'collares', 'escallas')?.id).toBe('collares-escallas');
    expect(buscarCategoria(catalogo, 'collares-de-plata', 'escamas')?.id).toBe('collares-escallas');
    expect(buscarCategoria(catalogo, 'no-existe')).toBeNull();
  });

  it('el nombre actual gana sobre una dirección vieja de otra categoría', () => {
    const conChoque = { categorias: [...catalogo.categorias, { id: 'collares-nueva', slug: 'collares', padreId: null }] };
    expect(buscarCategoria(conChoque, 'collares').id).toBe('collares-nueva');
  });
});

describe('lista de consulta y catálogo', () => {
  let catalogo;
  beforeEach(async () => {
    localStorage.clear();
    vaciarConsulta();
    catalogo ??= await obtenerCatalogo();
  });

  it('agrega sin repetir, quita y arma un mensaje con todas las piezas', () => {
    const [a, b] = catalogo.productos;
    agregarAConsulta(a, a.variantes[0]);
    agregarAConsulta(a, a.variantes[0]);
    agregarAConsulta(b, b.variantes[0]);
    expect(cantidadEnConsulta()).toBe(2);

    const mensaje = mensajeDeConsulta(piezasDeConsulta(catalogo), 'https://munay.test/');
    expect(mensaje).toContain(a.nombre);
    expect(mensaje).toContain(`https://munay.test/#/producto/${b.slug}`);

    // Con dos piezas con stock suma el total
    const piezas = piezasDeConsulta(catalogo).map((p) => ({ ...p, variante: { ...p.variante, enStock: true } }));
    const suma = piezas.reduce((t, p) => t + p.variante.precio, 0);
    expect(mensajeDeConsulta(piezas, 'https://munay.test/')).toContain(`Total: ${formatearPrecio(suma)}`);

    quitarDeConsulta(a.slug, a.variantes[0].id);
    expect(piezasDeConsulta(catalogo).map((p) => p.producto.slug)).toEqual([b.slug]);
  });

  it('guarda las unidades pedidas, sin pasarse de las que hay en stock', () => {
    const a = catalogo.productos[0];
    const conStock = { ...a, variantes: [{ ...a.variantes[0], enStock: true, cantidad: 3 }] };
    const conStockCatalogo = { ...catalogo, productos: [conStock] };
    agregarAConsulta(conStock, conStock.variantes[0], 2);
    let [pieza] = piezasDeConsulta(conStockCatalogo);
    expect(pieza.cantidad).toBe(2);
    expect(mensajeDeConsulta([pieza], 'https://munay.test/')).toContain(`2 × ${formatearPrecio(pieza.variante.precio)} = ${formatearPrecio(pieza.variante.precio * 2)}`);

    // Si después quedan menos unidades, cuentan las que hay
    conStock.variantes[0].cantidad = 1;
    [pieza] = piezasDeConsulta(conStockCatalogo);
    expect(pieza.cantidad).toBe(1);
  });

  it('las migas usan la categoría desde la que se llegó', () => {
    const producto = catalogo.productos.find((p) => p.fotos.some((f) => f.categorias.length));
    const propia = categoriaDeProducto(catalogo, producto);
    expect(propia).not.toBeNull();

    const padre = propia.padreId ? catalogo.categoriasPorId.get(propia.padreId) : propia;
    expect(categoriaDeProducto(catalogo, producto, `#/productos/${padre.rutaSlug}`).id).toBe(padre.id);
    // Desde una categoría donde el producto no está, usa la suya.
    expect(categoriaDeProducto(catalogo, producto, '#/productos/no-existe').id).toBe(propia.id);
  });
});

describe('texto con formato', () => {
  it('deja solo negrita, cursiva, subrayado, alineación y listas', () => {
    const sucio = '<div style="text-align: center; color: red" onclick="x()"><b>Hola</b> <span style="font-size:40px">mundo</span></div>'
      + '<script>alert(1)</script><p><i>a</i><u>b</u><a href="https://x">link</a><img src=x onerror=alert(1)></p><ul><li>uno</li></ul>';
    expect(limpiarHtml(sucio)).toBe(
      '<p style="text-align: center"><strong>Hola</strong> mundo</p><p><em>a</em><u>b</u>link</p><ul><li>uno</li></ul>',
    );
  });

  it('un editor vacío es texto vacío', () => {
    expect(limpiarHtml('<p><br></p>')).toBe('');
  });

  it('los textos viejos sin formato se muestran como párrafos', () => {
    expect(textoEnriquecidoHtml('Primera línea\n\nMedida < 45 cm & más')).toBe(
      '<p>Primera línea</p><p>Medida &lt; 45 cm &amp; más</p>',
    );
  });

  it('saca el texto plano para buscar', () => {
    expect(textoPlano('<p><strong>Cuarzo</strong> rosa</p><p>Plata 925</p>')).toBe('Cuarzo rosa Plata 925');
    expect(textoPlano('Sin formato')).toBe('Sin formato');
  });
});

describe('Sobre Munay', () => {
  it('sin nada guardado usa los textos de config.js', () => {
    expect(sobreDesdeFilas([])).toEqual(SOBRE_PREDETERMINADO);
  });

  it('lee lo guardado en ajustes (JSON o texto)', () => {
    const valor = {
      activa: false, sobretitulo: '', titulo: 'Quiénes somos', texto: '<p>Hola</p>',
      ruta: 'sobre/foto.webp', rutaMovil: 'sobre/foto-movil.webp', posicion: 'fondo', alineacionTitulo: 'centro', fotoPara: 'fondo',
    };
    expect(sobreDesdeFilas([{ clave: 'sobre_munay', valor }])).toEqual(valor);
    expect(sobreDesdeFilas([{ clave: 'sobre_munay', valor: JSON.stringify(valor) }]).titulo).toBe('Quiénes somos');
  });

  it('lo guardado antes de poder elegir la ubicación queda con la foto a la izquierda', () => {
    const viejo = { sobretitulo: '', titulo: 'Sobre Munay', texto: '', ruta: 'sobre/foto.webp' };
    expect(sobreDesdeFilas([{ clave: 'sobre_munay', valor: viejo }])).toMatchObject({
      activa: true, posicion: 'izquierda', rutaMovil: null, fotoPara: null,
    });
    expect(sobreDesdeFilas([{ clave: 'sobre_munay', valor: { ...viejo, posicion: 'arriba' } }]).posicion).toBe('izquierda');
  });
});

describe('dinero por medio de pago', () => {
  const venta = (medioPago, importe, extra = {}) => ({ medioPago, cantidad: 1, precioUnitario: importe, anulada: false, ...extra });

  it('suma ventas, aplica movimientos y deja aparte lo pendiente y lo anulado', () => {
    const { medios, porCobrar } = saldosPorMedio(
      [venta('Efectivo', 30000), venta('Mercado Pago', 12000), venta('Cobro pendiente', 8000), venta('Efectivo', 5000, { anulada: true })],
      [{ desde: 'Efectivo', hacia: 'Mercado Pago', monto: 20000 }],
    );
    expect(porCobrar).toBe(8000);
    expect(medios.map((m) => [m.nombre, m.saldo])).toEqual([['Efectivo', 10000], ['Mercado Pago', 32000]]);
    expect(medios[1]).toMatchObject({ ventas: 12000, entradas: 20000, salidas: 0 });
  });
});
