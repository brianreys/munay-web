/**
 * Planilla de productos (Excel / CSV). Ruta: #/planilla
 *
 * 1. Bajar: todos los productos, una fila por opción, con su estado y datos
 *    (menos las fotos). Se abre con Excel.
 * 2. Subir: la misma planilla con cambios o productos nuevos. Antes de
 *    guardar se muestra qué va a cambiar; si alguna fila tiene un error no se
 *    aplica nada. Las reglas están en utilidades/planilla.js.
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { generarCsv, leerCsv } from '../utilidades/csv.js';
import { interpretarPlanilla, productosAPlanilla } from '../utilidades/planilla.js';
import { ordenarProductos } from '../../js/servicios/orden-productos.js';
import { esc } from '../../js/utilidades/html.js';

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaPlanilla({ contenedor, repositorio }) {
  contenedor.innerHTML = `
    <div class="admin-titulo">
      <div>
        <a href="#/" class="volver">← Productos</a>
        <h1>Planilla de productos</h1>
      </div>
    </div>

    <div class="panel">
      <h2 class="panel__titulo">1. Bajar la planilla</h2>
      <p class="panel__ayuda">
        Todos los productos con su información (menos las fotos): una fila por cada opción.
        Se abre con Excel o Google Sheets.
      </p>
      <button type="button" class="boton" data-bajar>Descargar planilla</button>
    </div>

    <div class="panel">
      <h2 class="panel__titulo">2. Subir cambios o productos nuevos</h2>
      <ul class="planilla__reglas">
        <li><strong>Celda vacía = no se cambia nada.</strong> Completá solo lo que quieras modificar.</li>
        <li>El <strong>ID</strong> dice qué producto se actualiza. No lo cambies.</li>
        <li>Para cargar un <strong>producto nuevo</strong>, dejá el ID vacío y completá nombre, opción y precio.
          Para darle varias opciones, usá una fila por opción con el mismo nombre de producto.
          El ID se asigna solo. Se crea <strong>oculto</strong> (salvo que pongas "Sí" en Publicado): después agregale las fotos desde el editor.</li>
        <li>Una opción con un nombre que el producto no tiene (y sin "Opción N°") se agrega como opción nueva.</li>
        <li>La descripción puede ir como texto (cada renglón, un párrafo) o con el formato que trae la planilla.</li>
        <li>Las columnas "Categorías" y "Enlace" son informativas: las categorías se eligen en cada foto, desde el editor.</li>
        <li>En Excel, guardala como <strong>CSV</strong> (Archivo → Guardar como → "CSV UTF-8").</li>
      </ul>
      <label class="boton boton--contorno planilla__subir">
        Elegir planilla (.csv)
        <input type="file" accept=".csv,text/csv" data-archivo hidden />
      </label>
      <div data-resultado></div>
    </div>`;

  const resultado = contenedor.querySelector('[data-resultado]');
  const entrada = contenedor.querySelector('[data-archivo]');
  let cambios = [];
  let aplicando = false;

  async function bajar(boton) {
    boton.disabled = true;
    try {
      const [productos, categorias, orden] = await Promise.all([
        repositorio.listarProductos(),
        repositorio.listarCategorias(),
        repositorio.obtenerOrden(),
      ]);
      const filas = productosAPlanilla(ordenarProductos(productos, orden.productos), categorias, new URL('.', window.location.href).href);
      const archivo = new Blob([generarCsv(filas)], { type: 'text/csv;charset=utf-8' });
      const enlace = document.createElement('a');
      enlace.href = URL.createObjectURL(archivo);
      enlace.download = `productos-munay-${new Date().toLocaleDateString('sv-SE')}.csv`;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
    } catch (error) {
      mostrarAviso(`No se pudo armar la planilla: ${error.message}`, 'error');
    } finally {
      boton.disabled = false;
    }
  }

  async function leer(archivo) {
    cambios = [];
    resultado.innerHTML = '<p class="cargando" role="status">Leyendo la planilla…</p>';
    try {
      const texto = await archivo.text();
      const productos = await repositorio.listarProductos();
      const lectura = interpretarPlanilla(leerCsv(texto), productos);
      cambios = lectura.errores.length ? [] : lectura.cambios;
      resultado.innerHTML = resultadoHtml(lectura);
    } catch (error) {
      resultado.innerHTML = `<p class="planilla__error">No se pudo leer el archivo: ${esc(error.message)}</p>`;
    }
  }

  async function aplicar(boton) {
    if (aplicando || !cambios.length) return;
    aplicando = true;
    boton.disabled = true;
    const fallidos = [];
    let hechos = 0;
    for (const cambio of cambios) {
      boton.textContent = `Guardando ${hechos + fallidos.length + 1} de ${cambios.length}…`;
      try {
        await repositorio.guardarProducto(cambio.producto);
        hechos += 1;
      } catch (error) {
        fallidos.push(`${cambio.producto.nombre}: ${error.message}`);
      }
    }
    aplicando = false;
    cambios = [];
    entrada.value = '';
    resultado.innerHTML = `
      <p class="planilla__ok">${hechos === 1 ? 'Se guardó 1 producto.' : `Se guardaron ${hechos} productos.`}</p>
      ${fallidos.length ? `
        <p class="planilla__error">No se ${fallidos.length === 1 ? 'pudo guardar 1 producto' : `pudieron guardar ${fallidos.length} productos`}
          (los demás sí se guardaron). Bajá la planilla de nuevo y volvé a intentar con esos:</p>
        <ul class="planilla__lista">${fallidos.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}`;
    mostrarAviso(fallidos.length ? 'Algunos productos no se guardaron.' : 'Planilla aplicada.', fallidos.length ? 'error' : undefined);
  }

  const control = new AbortController();
  const { signal } = control;

  contenedor.querySelector('[data-bajar]').addEventListener('click', (e) => bajar(e.currentTarget), { signal });
  entrada.addEventListener('change', () => {
    if (entrada.files[0]) leer(entrada.files[0]);
  }, { signal });
  resultado.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-aplicar]');
    if (boton) aplicar(boton);
    if (e.target.closest('[data-cancelar]')) {
      cambios = [];
      entrada.value = '';
      resultado.innerHTML = '';
    }
  }, { signal });
  window.addEventListener('beforeunload', (e) => {
    if (aplicando) e.preventDefault();
  }, { signal });

  return {
    puedeSalir: () => !aplicando || confirm('Se están guardando los cambios. ¿Salir igual?'),
    limpiar: () => control.abort(),
  };
}

function resultadoHtml({ cambios, errores, sinCambios }) {
  if (errores.length) {
    return `
      <p class="planilla__error">
        La planilla tiene ${errores.length === 1 ? 'un error' : `${errores.length} errores`}. No se cambió nada:
        corregi${errores.length === 1 ? 'lo' : 'los'} y subila de nuevo.
      </p>
      <ul class="planilla__lista">${errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`;
  }
  if (!cambios.length) {
    return '<p class="planilla__ok">La planilla no tiene cambios: todo está igual que en la web.</p>';
  }
  const nuevos = cambios.filter((c) => c.tipo === 'nuevo');
  const actualizados = cambios.filter((c) => c.tipo === 'actualizar');
  const bloque = (titulo, lista) => (lista.length ? `
    <h3 class="planilla__subtitulo">${titulo}</h3>
    <ul class="planilla__lista">
      ${lista.map((c) => `
        <li>
          <strong>${esc(c.producto.nombre)}</strong>${c.producto.codigo ? ` <small>(ID ${c.producto.codigo})</small>` : ''}
          <ul>${c.detalles.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
        </li>`).join('')}
    </ul>` : '');
  return `
    <p class="planilla__ok">Revisá los cambios antes de aplicarlos${sinCambios ? ` (${sinCambios} ${sinCambios === 1 ? 'producto queda igual' : 'productos quedan iguales'})` : ''}:</p>
    ${bloque(`Productos nuevos (${nuevos.length})`, nuevos)}
    ${bloque(`Productos que cambian (${actualizados.length})`, actualizados)}
    <div class="planilla__acciones">
      <button type="button" class="boton boton--contorno" data-cancelar>Cancelar</button>
      <button type="button" class="boton" data-aplicar>Aplicar cambios (${cambios.length})</button>
    </div>`;
}
