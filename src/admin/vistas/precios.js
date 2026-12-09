/**
 * Precios en lote. Ruta: #/precios (botón "Precios en lote" en Productos)
 *
 * Sube o baja el precio de todas las variantes de:
 *  - todos los productos,
 *  - una categoría (con sus subcategorías), o
 *  - una subcategoría.
 * En porcentaje o en un monto fijo, con redondeo opcional, o poniendo un
 * precio exacto a todas. Antes de aplicar se ve una vista previa con cada
 * precio actual y el nuevo.
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { opcionesCategoriasHtml } from '../utilidades/categorias.js';
import { calcularPrecio, productosDeCategoria } from '../utilidades/precios.js';
import { formatearPrecio } from '../../js/utilidades/formato.js';
import { esc } from '../../js/utilidades/html.js';

const REDONDEOS = [
  { valor: 1, texto: 'Sin redondear' },
  { valor: 10, texto: 'A $10' },
  { valor: 50, texto: 'A $50' },
  { valor: 100, texto: 'A $100' },
  { valor: 500, texto: 'A $500' },
  { valor: 1000, texto: 'A $1.000' },
];

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaPrecios({ contenedor, repositorio }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';

  let productos;
  let categorias;
  try {
    [productos, categorias] = await Promise.all([repositorio.listarProductos(), repositorio.listarCategorias()]);
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudieron cargar los productos: ${esc(error.message)}</p>`;
    return {};
  }

  contenedor.innerHTML = `
    <div class="admin-titulo">
      <div>
        <a href="#/" class="volver">← Productos</a>
        <h1>Precios en lote</h1>
      </div>
    </div>

    <form class="panel precios" novalidate data-formulario>
      <label class="campo">
        <span class="campo__etiqueta">¿A qué productos?</span>
        <select class="campo__control" name="categoria">${opcionesCategoriasHtml(categorias)}</select>
        <span class="campo__ayuda">Un producto está en una categoría si tiene al menos una foto en ella (igual que en la web).</span>
      </label>

      <fieldset class="campo">
        <legend class="campo__etiqueta">Cambio</legend>
        <div class="precios__cambio">
          <div class="segmentado">
            <label><input type="radio" name="sentido" value="1" checked /><span>Aumentar</span></label>
            <label><input type="radio" name="sentido" value="-1" /><span>Bajar</span></label>
            <label><input type="radio" name="sentido" value="exacto" /><span>Precio exacto</span></label>
          </div>
          <span class="precios__signo" data-signo hidden>$</span>
          <input class="campo__control precios__valor" type="number" name="valor" min="0" step="any" inputmode="decimal"
                 placeholder="10" aria-label="Cuánto" />
          <div class="segmentado" data-tipo>
            <label><input type="radio" name="tipo" value="porcentaje" checked /><span>%</span></label>
            <label><input type="radio" name="tipo" value="monto" /><span>$</span></label>
          </div>
        </div>
      </fieldset>

      <label class="campo" data-campo-redondeo>
        <span class="campo__etiqueta">Redondear el precio nuevo</span>
        <select class="campo__control" name="redondeo">
          ${REDONDEOS.map((r) => `<option value="${r.valor}" ${r.valor === 100 ? 'selected' : ''}>${r.texto}</option>`).join('')}
        </select>
      </label>

      <p class="precios__resumen" data-resumen role="status"></p>
      <div class="precios__vista-previa" data-vista-previa></div>
      <button type="submit" class="boton" data-aplicar disabled>Aplicar cambio</button>
    </form>`;

  const formulario = contenedor.querySelector('[data-formulario]');
  const resumen = contenedor.querySelector('[data-resumen]');
  const vistaPrevia = contenedor.querySelector('[data-vista-previa]');
  const botonAplicar = contenedor.querySelector('[data-aplicar]');
  let aplicando = false;

  /** Ajuste elegido en el formulario, o null si falta el valor. */
  function ajusteElegido() {
    const datos = formulario.elements;
    const valor = Number(datos.valor.value);
    if (!datos.valor.value || !(valor > 0)) return null;
    if (datos.sentido.value === 'exacto') {
      return { categoriaId: datos.categoria.value || null, tipo: 'exacto', valor, redondeo: 1 };
    }
    return {
      categoriaId: datos.categoria.value || null,
      tipo: datos.tipo.value,
      valor: valor * Number(datos.sentido.value),
      redondeo: Number(datos.redondeo.value),
    };
  }

  /** Con "Precio exacto" no van el % / $ ni el redondeo. */
  function pintarControles() {
    const exacto = formulario.elements.sentido.value === 'exacto';
    formulario.querySelector('[data-tipo]').hidden = exacto;
    formulario.querySelector('[data-signo]').hidden = !exacto;
    formulario.querySelector('[data-campo-redondeo]').hidden = exacto;
    formulario.elements.valor.placeholder = exacto ? '18000' : '10';
    formulario.elements.valor.setAttribute('aria-label', exacto ? 'Precio nuevo' : 'Cuánto');
  }

  function pintar() {
    pintarControles();
    const ajuste = ajusteElegido();
    const alcanzados = productosDeCategoria(productos, categorias, formulario.elements.categoria.value || null);
    const variantes = alcanzados.flatMap((p) => p.variantes.map((v) => ({ producto: p, variante: v })));

    if (!variantes.length) {
      resumen.textContent = 'No hay productos en esa categoría.';
      vistaPrevia.innerHTML = '';
      botonAplicar.disabled = true;
      return;
    }

    const textoAlcance = `${alcanzados.length} ${alcanzados.length === 1 ? 'producto' : 'productos'} · ${variantes.length} ${variantes.length === 1 ? 'precio' : 'precios'}`;
    if (!ajuste) {
      resumen.textContent = formulario.elements.sentido.value === 'exacto'
        ? `${textoAlcance}. Escribí el precio nuevo para todos.`
        : `${textoAlcance}. Escribí cuánto querés aumentar o bajar.`;
      vistaPrevia.innerHTML = '';
      botonAplicar.disabled = true;
      return;
    }

    const filas = variantes
      .map(({ producto, variante }) => ({
        nombre: producto.variantes.length > 1 ? `${producto.nombre} · ${variante.nombre}` : producto.nombre,
        oculto: producto.estado === 'oculto',
        antes: variante.precio,
        despues: calcularPrecio(variante.precio, ajuste),
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));

    resumen.textContent = `${textoAlcance} (incluye productos ocultos).`;
    vistaPrevia.innerHTML = `
      <table class="tabla-precios">
        <thead><tr><th scope="col">Producto</th><th scope="col">Ahora</th><th scope="col">Nuevo</th></tr></thead>
        <tbody>
          ${filas.map((f) => `
            <tr>
              <th scope="row">${esc(f.nombre)}${f.oculto ? ' <small>(oculto)</small>' : ''}</th>
              <td>${formatearPrecio(f.antes)}</td>
              <td><strong>${formatearPrecio(f.despues)}</strong></td>
            </tr>`).join('')}
        </tbody>
      </table>`;
    botonAplicar.disabled = false;
  }

  async function aplicar() {
    const ajuste = ajusteElegido();
    if (!ajuste || aplicando) return;
    const datos = formulario.elements;
    const destino = datos.categoria.selectedOptions[0].textContent.trim();
    const descripcion = ajuste.tipo === 'exacto'
      ? `Poner ${formatearPrecio(ajuste.valor)} a todos los precios de "${destino}"`
      : `${Number(datos.sentido.value) > 0 ? 'Aumentar' : 'Bajar'} ${ajuste.tipo === 'porcentaje' ? `${Math.abs(ajuste.valor)} %` : formatearPrecio(Math.abs(ajuste.valor))} a "${destino}"`;
    if (!confirm(`${descripcion}?\n\nSe cambian todos los precios de la vista previa. Queda anotado en el Historial.`)) return;

    aplicando = true;
    botonAplicar.disabled = true;
    botonAplicar.textContent = 'Aplicando…';
    try {
      const cantidad = await repositorio.ajustarPrecios(ajuste);
      mostrarAviso(`Listo: ${cantidad} ${cantidad === 1 ? 'precio actualizado' : 'precios actualizados'}.`);
      productos = await repositorio.listarProductos();
      datos.valor.value = '';
      pintar();
    } catch (error) {
      mostrarAviso(error.message, 'error');
    } finally {
      aplicando = false;
      botonAplicar.textContent = 'Aplicar cambio';
    }
  }

  const control = new AbortController();
  const { signal } = control;
  formulario.addEventListener('input', pintar, { signal });
  formulario.addEventListener('change', pintar, { signal });
  formulario.addEventListener('submit', (e) => {
    e.preventDefault();
    aplicar();
  }, { signal });
  pintar();

  return { limpiar: () => control.abort() };
}

