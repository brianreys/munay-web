/**
 * Pruebas de la planilla de productos (CSV), el orden manual y el precio exacto.
 */

import { describe, expect, it } from 'vitest';
import { generarCsv, leerCsv } from '../src/admin/utilidades/csv.js';
import { interpretarPlanilla, leerPrecio, leerSiNo, productosAPlanilla } from '../src/admin/utilidades/planilla.js';
import { calcularPrecio } from '../src/admin/utilidades/precios.js';
import { ordenarProductos, reordenarParte } from '../src/js/servicios/orden-productos.js';

const variante = (id, nombre, precio, extra = {}) => ({
  id, nombre, precio, cantidad: null, enStock: true, visible: true, color: null, orden: 0, ...extra,
});

const productos = () => [
  {
    id: 'p1', codigo: 1, slug: 'gorra', nombre: 'Gorra', descripcion: '<p>Tejida a <strong>mano</strong></p>',
    etiquetaVariante: 'Color', estado: 'publicado', destacado: false, orden: 0,
    variantes: [variante('v1', 'Negra', 18000), variante('v2', 'Roja', 18000)],
    fotos: [{ id: 'f1', categorias: ['c2'] }],
  },
  {
    id: 'p2', codigo: 2, slug: 'bolso', nombre: 'Bolso', descripcion: '',
    etiquetaVariante: 'Opciones', estado: 'oculto', destacado: true, orden: 1,
    variantes: [variante('v3', 'Único', 30000)],
    fotos: [],
  },
];
const categorias = [
  { id: 'c1', nombre: 'Accesorios', padreId: null },
  { id: 'c2', nombre: 'Gorras', padreId: 'c1' },
];

let contador = 0;
const nuevoId = () => `nuevo-${++contador}`;
/** Baja la planilla, la pasa por CSV y la vuelve a leer, como haría Excel. */
const ida = () => leerCsv(generarCsv(productosAPlanilla(productos(), categorias, 'https://munay.test/')));

describe('CSV', () => {
  it('ida y vuelta con ; comillas y saltos de línea', () => {
    const filas = [['a', 'b;c'], ['con "comillas"', 'dos\nrenglones']];
    expect(leerCsv(generarCsv(filas))).toEqual(filas);
  });

  it('acepta CSV con coma o tabulación', () => {
    expect(leerCsv('ID,Producto\n1,Gorra\n')).toEqual([['ID', 'Producto'], ['1', 'Gorra']]);
    expect(leerCsv('ID\tProducto\r\n1\tGorra')).toEqual([['ID', 'Producto'], ['1', 'Gorra']]);
  });
});

describe('planilla de productos', () => {
  it('baja una fila por opción con su estado', () => {
    const [encabezado, ...filas] = productosAPlanilla(productos(), categorias, 'https://munay.test/');
    expect(filas).toHaveLength(3);
    const fila = Object.fromEntries(encabezado.map((t, i) => [t, filas[0][i]]));
    expect(fila).toMatchObject({
      ID: 1, Producto: 'Gorra', Publicado: 'Sí', 'Opción N°': 1, Opción: 'Negra', Precio: '18000',
      'Categorías (no se modifica)': 'Accesorios › Gorras',
      'Enlace (no se modifica)': 'https://munay.test/#/producto/gorra',
    });
  });

  it('la planilla sin tocar no cambia nada', () => {
    const { cambios, errores, sinCambios } = interpretarPlanilla(ida(), productos(), { nuevoId });
    expect(errores).toEqual([]);
    expect(cambios).toEqual([]);
    expect(sinCambios).toBe(2);
  });

  it('celdas vacías no cambian nada; solo se aplica lo escrito', () => {
    const filas = [
      ['ID', 'Producto', 'Publicado', 'Descripción', 'Opción N°', 'Precio', 'En stock'],
      ['1', '', '', '', '2', '20.000', 'No'],
      ['2', '', 'Sí', '', '', '', ''],
    ];
    const { cambios, errores } = interpretarPlanilla(filas, productos(), { nuevoId });
    expect(errores).toEqual([]);
    const [gorra, bolso] = cambios.map((c) => c.producto);
    expect(gorra.descripcion).toBe('<p>Tejida a <strong>mano</strong></p>');
    expect(gorra.variantes[0].precio).toBe(18000);
    expect(gorra.variantes[1]).toMatchObject({ precio: 20000, enStock: false });
    expect(bolso.estado).toBe('publicado');
    expect(bolso.variantes[0].precio).toBe(30000);
  });

  it('producto nuevo sin ID: oculto, con sus opciones', () => {
    const filas = [
      ['ID', 'Producto', 'Opción', 'Precio', 'Descripción'],
      ['', 'Gorra', 'Azul', '15000', 'Primer renglón\nSegundo'],
      ['', 'Gorra', 'Verde', '$ 16.500,50', ''],
    ];
    const { cambios, errores } = interpretarPlanilla(filas, productos(), { nuevoId });
    expect(errores).toEqual([]);
    expect(cambios).toHaveLength(1);
    const [{ tipo, producto }] = cambios;
    expect(tipo).toBe('nuevo');
    expect(producto).toMatchObject({ nombre: 'Gorra', slug: 'gorra-2', estado: 'oculto', fotos: [] });
    expect(producto.variantes.map((v) => [v.nombre, v.precio])).toEqual([['Azul', 15000], ['Verde', 16500.5]]);
    expect(producto.descripcion).toContain('<p>Primer renglón');
  });

  it('opción con nombre nuevo se agrega al producto', () => {
    const filas = [['ID', 'Producto', 'Opción', 'Precio'], ['1', '', 'Azul', '19000']];
    const { cambios } = interpretarPlanilla(filas, productos(), { nuevoId });
    expect(cambios[0].producto.variantes.map((v) => v.nombre)).toEqual(['Negra', 'Roja', 'Azul']);
  });

  it('con un error no se aplica nada', () => {
    const filas = [
      ['ID', 'Producto', 'Precio', 'Opción N°'],
      ['1', '', '18000', '1'],
      ['9', '', '', ''],
      ['2', '', 'caro', '1'],
      ['', 'Nuevo sin precio', '', ''],
    ];
    const { cambios, errores } = interpretarPlanilla(filas, productos(), { nuevoId });
    expect(errores).toHaveLength(3);
    expect(errores[0]).toMatch(/^Fila 3: no hay ningún producto con ID 9/);
    expect(errores[1]).toMatch(/^Fila 4: "caro" no es un precio/);
    expect(errores[2]).toMatch(/^Fila 5: .*falta el precio/);
    expect(cambios).toEqual([]);
  });

  it('sin columnas ID y Producto, avisa', () => {
    expect(interpretarPlanilla([['Nombre', 'Precio']], productos()).errores).toHaveLength(1);
  });

  it('lee precios y Sí/No escritos de distintas formas', () => {
    expect([leerPrecio('18000'), leerPrecio('18.000'), leerPrecio('$ 18.000,50'), leerPrecio('18000.5'), leerPrecio('abc')])
      .toEqual([18000, 18000, 18000.5, 18000.5, null]);
    expect([leerSiNo('Sí'), leerSiNo('si'), leerSiNo('NO'), leerSiNo('quizás')]).toEqual([true, true, false, null]);
  });
});

describe('orden manual', () => {
  const lista = [{ id: 'a', nombre: 'A', orden: 0 }, { id: 'b', nombre: 'B', orden: 1 }, { id: 'c', nombre: 'C', orden: 2 }];

  it('ordena por la lista; los que no figuran van después', () => {
    expect(ordenarProductos(lista, ['c']).map((p) => p.id)).toEqual(['c', 'a', 'b']);
  });

  it('ordenar una categoría no mueve a los demás', () => {
    expect(reordenarParte(['a', 'x', 'b', 'y', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'x', 'a', 'y', 'b']);
  });
});

describe('precio exacto', () => {
  it('pone el mismo precio a todas', () => {
    expect(calcularPrecio(18000, { tipo: 'exacto', valor: 25000 })).toBe(25000);
    expect(calcularPrecio(18000, { tipo: 'exacto', valor: 99.999 })).toBe(100);
  });
});
