/**
 * Sección Ventas. Ruta: #/ventas
 *
 * 1. Registrar venta: producto (y variante), cantidad, precio, medio de pago,
 *    cliente y nota. Al registrarla se descuenta el stock de esa variante.
 * 2. Resumen del período elegido (hoy, semana, mes, mes pasado, año o fechas a
 *    elección): total vendido, cantidad de ventas, piezas y ticket promedio;
 *    por medio de pago y los productos más vendidos.
 * 3. Listado del período con filtros (medio de pago, búsqueda, anuladas),
 *    para anular una venta cargada mal o exportarlas a Excel (CSV).
 *
 * Las variantes "sin contar" (sin cantidad cargada) se pueden vender igual:
 * la venta queda registrada pero no hay unidades que descontar.
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { formatearPrecio } from '../../js/utilidades/formato.js';
import { esc } from '../../js/utilidades/html.js';

export const MEDIOS_DE_PAGO = ['Efectivo', 'Transferencia', 'Mercado Pago', 'Tarjeta de débito', 'Tarjeta de crédito', 'Otro'];
const SIN_MEDIO = 'Sin especificar';

const PERIODOS = [
  { id: 'hoy', texto: 'Hoy' },
  { id: 'semana', texto: 'Esta semana' },
  { id: 'mes', texto: 'Este mes' },
  { id: 'mes-pasado', texto: 'Mes pasado' },
  { id: 'anio', texto: 'Este año' },
  { id: 'fechas', texto: 'Elegir fechas' },
];

/**
 * Rango de fechas de un período: { desde, hasta } con `hasta` no incluido.
 * @param {string} id
 * @param {{ desde?: string, hasta?: string }} [fechas]  'aaaa-mm-dd' para "Elegir fechas"
 * @param {Date} [hoy]
 */
export function rangoDePeriodo(id, fechas = {}, hoy = new Date()) {
  const dia = (fecha) => new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  const inicioHoy = dia(hoy);
  const sumarDias = (fecha, n) => new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + n);
  switch (id) {
    case 'hoy':
      return { desde: inicioHoy, hasta: sumarDias(inicioHoy, 1) };
    case 'semana': {
      const lunes = sumarDias(inicioHoy, -((inicioHoy.getDay() + 6) % 7));
      return { desde: lunes, hasta: sumarDias(lunes, 7) };
    }
    case 'mes-pasado':
      return { desde: new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1), hasta: new Date(hoy.getFullYear(), hoy.getMonth(), 1) };
    case 'anio':
      return { desde: new Date(hoy.getFullYear(), 0, 1), hasta: new Date(hoy.getFullYear() + 1, 0, 1) };
    case 'fechas': {
      const leer = (texto) => (texto ? new Date(`${texto}T00:00:00`) : null);
      const hasta = leer(fechas.hasta);
      return { desde: leer(fechas.desde), hasta: hasta ? sumarDias(hasta, 1) : null };
    }
    default: // 'mes'
      return { desde: new Date(hoy.getFullYear(), hoy.getMonth(), 1), hasta: new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1) };
  }
}

/**
 * Totales de un grupo de ventas (las anuladas no cuentan).
 * @returns {{ total, ventas, piezas, promedio, porMedio: Array, masVendidos: Array }}
 */
export function resumirVentas(ventas) {
  const validas = ventas.filter((v) => !v.anulada);
  const importe = (v) => v.cantidad * v.precioUnitario;
  const total = validas.reduce((suma, v) => suma + importe(v), 0);
  const piezas = validas.reduce((suma, v) => suma + v.cantidad, 0);

  const agrupar = (clave) => {
    const grupos = new Map();
    for (const venta of validas) {
      const nombre = clave(venta);
      const grupo = grupos.get(nombre) ?? { nombre, total: 0, piezas: 0, ventas: 0 };
      grupo.total += importe(venta);
      grupo.piezas += venta.cantidad;
      grupo.ventas += 1;
      grupos.set(nombre, grupo);
    }
    return [...grupos.values()];
  };

  return {
    total,
    ventas: validas.length,
    piezas,
    promedio: validas.length ? total / validas.length : 0,
    porMedio: agrupar((v) => v.medioPago || SIN_MEDIO).sort((a, b) => b.total - a.total),
    masVendidos: agrupar((v) => nombreVenta(v))
      .sort((a, b) => b.piezas - a.piezas || b.total - a.total)
      .slice(0, 5),
  };
}

/** Ventas en formato CSV para Excel (separado por ";" y con coma decimal, como lo abre Excel en español). */
export function ventasACsv(ventas) {
  const celda = (valor) => {
    const texto = String(valor ?? '');
    return /[";\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
  };
  const numero = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
  const encabezado = ['Fecha', 'Hora', 'Producto', 'Variante', 'Cantidad', 'Precio unitario', 'Total', 'Medio de pago', 'Cliente', 'Nota', 'Anulada'];
  const filas = ventas.map((v) => {
    const fecha = new Date(v.fecha);
    return [
      fecha.toLocaleDateString('es-AR'),
      fecha.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
      v.productoNombre,
      v.varianteNombre,
      v.cantidad,
      numero(v.precioUnitario),
      numero(v.cantidad * v.precioUnitario),
      v.medioPago,
      v.cliente,
      v.nota,
      v.anulada ? 'Sí' : 'No',
    ];
  });
  return [encabezado, ...filas].map((fila) => fila.map(celda).join(';')).join('\r\n');
}

/** Fecha local 'aaaa-mm-dd' (toISOString usaría la hora de Londres). */
const fechaCorta = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const nombreVenta = (v) => `${v.productoNombre}${v.varianteNombre ? ` (${v.varianteNombre})` : ''}`;

/* -------------------------------------------------------------------------- */
/* Vista                                                                      */
/* -------------------------------------------------------------------------- */

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaVentas({ contenedor, repositorio }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';

  const filtros = { periodo: 'mes', fechas: {}, medio: '', busqueda: '', anuladas: false };
  let productos;
  let ventas;

  async function cargarVentas() {
    ventas = await repositorio.listarVentas(rangoDePeriodo(filtros.periodo, filtros.fechas));
  }

  try {
    [productos] = await Promise.all([repositorio.listarProductos(), cargarVentas()]);
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudieron cargar las ventas: ${esc(error.message)}</p>`;
    return {};
  }

  let guardando = false;

  contenedor.innerHTML = `
    <div class="admin-titulo">
      <h1>Ventas</h1>
    </div>

    <form class="panel venta-nueva" novalidate data-formulario>
      <h2 class="panel__titulo">Registrar venta</h2>

      <label class="campo">
        <span class="campo__etiqueta">Producto</span>
        <select class="campo__control" name="variante" required data-variante></select>
      </label>

      <div class="venta-nueva__fila">
        <label class="campo">
          <span class="campo__etiqueta">Cantidad</span>
          <input class="campo__control" type="number" name="cantidad" inputmode="numeric" min="1" step="1" value="1" required />
        </label>
        <label class="campo">
          <span class="campo__etiqueta">Precio por unidad ($)</span>
          <input class="campo__control" type="number" name="precio" inputmode="numeric" min="0" step="1" required />
        </label>
        <label class="campo">
          <span class="campo__etiqueta">Medio de pago</span>
          <select class="campo__control" name="medio">
            <option value="">Sin especificar</option>
            ${MEDIOS_DE_PAGO.map((m) => `<option>${m}</option>`).join('')}
          </select>
        </label>
      </div>

      <div class="venta-nueva__fila">
        <label class="campo">
          <span class="campo__etiqueta">Cliente <small>(opcional)</small></span>
          <input class="campo__control" name="cliente" maxlength="80" autocomplete="off" placeholder="Ej: Ana Pérez" />
        </label>
        <label class="campo">
          <span class="campo__etiqueta">Nota <small>(opcional)</small></span>
          <input class="campo__control" name="nota" maxlength="200" autocomplete="off" placeholder="Ej: envío a Tandil, seña" />
        </label>
      </div>

      <div class="venta-nueva__pie">
        <div>
          <p class="venta-nueva__total" data-total></p>
          <p class="venta-nueva__aviso" data-aviso role="status"></p>
        </div>
        <button type="submit" class="boton">Registrar venta</button>
      </div>
    </form>

    <section class="panel" aria-labelledby="titulo-resumen">
      <div class="ventas-encabezado">
        <h2 class="panel__titulo" id="titulo-resumen">Resumen</h2>
        <button type="button" class="boton boton--contorno boton--chico" data-exportar>Descargar Excel (CSV)</button>
      </div>

      <div class="admin-filtros" role="group" aria-label="Período" data-periodos></div>
      <div class="ventas-fechas" data-fechas hidden>
        <label class="campo"><span class="campo__etiqueta">Desde</span><input class="campo__control" type="date" name="desde" /></label>
        <label class="campo"><span class="campo__etiqueta">Hasta</span><input class="campo__control" type="date" name="hasta" /></label>
      </div>

      <div class="ventas-metricas" data-metricas></div>
      <div class="ventas-detalle" data-detalle></div>
    </section>

    <section class="panel" aria-labelledby="titulo-listado">
      <h2 class="panel__titulo" id="titulo-listado">Ventas del período</h2>
      <div class="ventas-filtros">
        <label class="campo">
          <span class="visualmente-oculto">Buscar</span>
          <input class="campo__control" type="search" placeholder="Buscar producto, cliente o nota…" data-buscar />
        </label>
        <label class="campo">
          <span class="visualmente-oculto">Medio de pago</span>
          <select class="campo__control" data-medio>
            <option value="">Todos los medios de pago</option>
            ${[...MEDIOS_DE_PAGO, SIN_MEDIO].map((m) => `<option>${m}</option>`).join('')}
          </select>
        </label>
        <label class="interruptor">
          <input type="checkbox" data-anuladas />
          <span class="interruptor__texto">Mostrar anuladas</span>
        </label>
      </div>
      <ul class="ventas-lista" data-historial></ul>
    </section>`;

  const formulario = contenedor.querySelector('[data-formulario]');
  const selector = formulario.querySelector('[data-variante]');
  const campoCantidad = formulario.elements.cantidad;
  const campoPrecio = formulario.elements.precio;
  const botonRegistrar = formulario.querySelector('[type="submit"]');
  const historial = contenedor.querySelector('[data-historial]');
  const cajaFechas = contenedor.querySelector('[data-fechas]');

  /* ----- Registrar ----- */

  /** Variante elegida en el selector, con su producto. */
  function elegida() {
    for (const producto of productos) {
      const variante = producto.variantes.find((v) => v.id === selector.value);
      if (variante) return { producto, variante };
    }
    return null;
  }

  function pintarSelector() {
    const anterior = selector.value;
    selector.innerHTML = opcionesHtml(productos);
    if ([...selector.options].some((o) => o.value === anterior && !o.disabled)) selector.value = anterior;
    alElegir();
  }

  /** Al cambiar de producto: precio sugerido y límite de unidades. */
  function alElegir() {
    const actual = elegida();
    if (actual) {
      campoPrecio.value = actual.variante.precio;
      if (actual.variante.cantidad != null) campoCantidad.max = actual.variante.cantidad;
      else campoCantidad.removeAttribute('max');
    }
    pintarTotal();
  }

  function pintarTotal() {
    const actual = elegida();
    const cantidad = Number(campoCantidad.value);
    const precio = Number(campoPrecio.value);
    formulario.querySelector('[data-total]').textContent =
      actual && cantidad > 0 && campoPrecio.value !== '' ? `Total: ${formatearPrecio(cantidad * precio)}` : '';

    let aviso = '';
    if (!actual) aviso = productos.length ? '' : 'Todavía no hay productos cargados.';
    else if (actual.variante.cantidad == null) aviso = 'Sin unidades cargadas: la venta se registra sin descontar stock.';
    else if (cantidad > actual.variante.cantidad) aviso = `Solo quedan ${actual.variante.cantidad} unidades.`;
    else aviso = `Quedan ${actual.variante.cantidad} · después de la venta: ${actual.variante.cantidad - (cantidad || 0)}.`;
    formulario.querySelector('[data-aviso]').textContent = aviso;
  }

  async function registrar() {
    if (guardando) return;
    const actual = elegida();
    const cantidad = Number(campoCantidad.value);
    const precio = Number(campoPrecio.value);

    const error = !actual
      ? 'Elegí un producto.'
      : !(Number.isInteger(cantidad) && cantidad > 0)
        ? 'La cantidad tiene que ser un número entero mayor a cero.'
        : campoPrecio.value === '' || !(precio >= 0)
          ? 'Revisá el precio.'
          : actual.variante.cantidad != null && cantidad > actual.variante.cantidad
            ? `No alcanza el stock: quedan ${actual.variante.cantidad} unidades.`
            : '';
    if (error) return mostrarAviso(error, 'error');

    guardando = true;
    botonRegistrar.disabled = true;
    botonRegistrar.textContent = 'Registrando…';
    try {
      await repositorio.registrarVenta({
        varianteId: actual.variante.id,
        cantidad,
        precioUnitario: precio,
        medioPago: formulario.elements.medio.value,
        cliente: formulario.elements.cliente.value.trim(),
        nota: formulario.elements.nota.value.trim(),
      });
      mostrarAviso(`Venta registrada: ${cantidad} × ${nombreCompleto(actual.producto, actual.variante)}.`);
      formulario.elements.nota.value = '';
      formulario.elements.cliente.value = '';
      campoCantidad.value = 1;
      await recargar();
    } catch (e) {
      mostrarAviso(e.message, 'error');
    } finally {
      guardando = false;
      botonRegistrar.disabled = false;
      botonRegistrar.textContent = 'Registrar venta';
    }
  }

  /* ----- Resumen y listado ----- */

  /** Ventas del período que pasan los filtros del listado. */
  function filtradas() {
    const texto = filtros.busqueda.toLowerCase();
    return ventas.filter((v) =>
      (filtros.anuladas || !v.anulada) &&
      (!filtros.medio || (v.medioPago || SIN_MEDIO) === filtros.medio) &&
      (!texto || [v.productoNombre, v.varianteNombre, v.cliente, v.nota].some((c) => c?.toLowerCase().includes(texto))));
  }

  function pintarResumen() {
    contenedor.querySelector('[data-periodos]').innerHTML = PERIODOS.map((p) => `
      <button type="button" class="chip chip--secundario" data-periodo="${p.id}" aria-pressed="${p.id === filtros.periodo}">${p.texto}</button>`).join('');
    cajaFechas.hidden = filtros.periodo !== 'fechas';

    // El resumen respeta los filtros del listado (ej: solo Mercado Pago).
    const resumen = resumirVentas(filtradas());
    const metrica = (etiqueta, valor) => `<div class="metrica"><span>${etiqueta}</span><strong>${valor}</strong></div>`;
    contenedor.querySelector('[data-metricas]').innerHTML = [
      metrica('Total vendido', formatearPrecio(resumen.total)),
      metrica('Ventas', resumen.ventas),
      metrica('Piezas', resumen.piezas),
      metrica('Ticket promedio', formatearPrecio(Math.round(resumen.promedio))),
    ].join('');

    const lista = (titulo, grupos, detalle) => `
      <div>
        <h3 class="ventas-detalle__titulo">${titulo}</h3>
        ${grupos.length
          ? `<ul class="ventas-detalle__lista">${grupos.map((g) => `<li><span>${esc(g.nombre)}</span><span>${detalle(g)}</span></li>`).join('')}</ul>`
          : '<p class="panel__ayuda">Sin ventas en este período.</p>'}
      </div>`;
    contenedor.querySelector('[data-detalle]').innerHTML =
      lista('Por medio de pago', resumen.porMedio, (g) =>
        `${formatearPrecio(g.total)} <small>${resumen.total ? Math.round((g.total / resumen.total) * 100) : 0} %</small>`) +
      lista('Más vendidos', resumen.masVendidos, (g) => `${g.piezas} u. · ${formatearPrecio(g.total)}`);
  }

  function pintarHistorial() {
    const visibles = filtradas();
    historial.innerHTML = visibles.length
      ? visibles.map(ventaHtml).join('')
      : `<li class="vacio">${ventas.length ? 'Ninguna venta coincide con los filtros.' : 'No hay ventas en este período.'}</li>`;
  }

  function pintarTodo() {
    pintarResumen();
    pintarHistorial();
  }

  /** Vuelve a leer productos (stock) y ventas después de un cambio. */
  async function recargar() {
    [productos] = await Promise.all([repositorio.listarProductos(), cargarVentas()]);
    pintarSelector();
    pintarTodo();
  }

  async function cambiarPeriodo() {
    try {
      await cargarVentas();
      pintarTodo();
    } catch (e) {
      mostrarAviso(e.message, 'error');
    }
  }

  async function anular(id) {
    const venta = ventas.find((v) => v.id === id);
    if (!confirm(`¿Anular la venta de ${venta.cantidad} × ${nombreVenta(venta)}? Las unidades vuelven al stock.`)) return;
    try {
      await repositorio.anularVenta(id);
      mostrarAviso('Venta anulada. Las unidades volvieron al stock.');
      await recargar();
    } catch (e) {
      mostrarAviso(e.message, 'error');
    }
  }

  function exportar() {
    const lista = filtradas();
    if (!lista.length) return mostrarAviso('No hay ventas para exportar con estos filtros.', 'error');
    const { desde, hasta } = rangoDePeriodo(filtros.periodo, filtros.fechas);
    const fecha = (d) => (d ? fechaCorta(d) : 'inicio');
    const ultimoDia = hasta ? new Date(hasta.getTime() - 86400000) : null;
    // "﻿" al principio: así Excel reconoce los acentos.
    const archivo = new Blob([`﻿${ventasACsv(lista)}`], { type: 'text/csv;charset=utf-8' });
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(archivo);
    enlace.download = `ventas-munay-${fecha(desde)}-a-${ultimoDia ? fecha(ultimoDia) : 'hoy'}.csv`;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
  }

  /* ----- Eventos ----- */

  const control = new AbortController();
  const { signal } = control;

  selector.addEventListener('change', alElegir, { signal });
  formulario.addEventListener('input', (e) => {
    if (e.target !== selector) pintarTotal();
  }, { signal });
  formulario.addEventListener('submit', (e) => {
    e.preventDefault();
    registrar();
  }, { signal });

  contenedor.querySelector('[data-periodos]').addEventListener('click', (e) => {
    const boton = e.target.closest('[data-periodo]');
    if (!boton) return;
    filtros.periodo = boton.dataset.periodo;
    if (filtros.periodo === 'fechas' && !filtros.fechas.desde) {
      // Arranca con el mes en curso, para no mostrar todo el historial de golpe.
      const { desde } = rangoDePeriodo('mes');
      filtros.fechas = { desde: fechaCorta(desde), hasta: fechaCorta(new Date()) };
      cajaFechas.querySelector('[name="desde"]').value = filtros.fechas.desde;
      cajaFechas.querySelector('[name="hasta"]').value = filtros.fechas.hasta;
    }
    cambiarPeriodo();
  }, { signal });

  cajaFechas.addEventListener('change', () => {
    filtros.fechas = {
      desde: cajaFechas.querySelector('[name="desde"]').value,
      hasta: cajaFechas.querySelector('[name="hasta"]').value,
    };
    cambiarPeriodo();
  }, { signal });

  contenedor.querySelector('[data-buscar]').addEventListener('input', (e) => {
    filtros.busqueda = e.target.value.trim();
    pintarTodo();
  }, { signal });
  contenedor.querySelector('[data-medio]').addEventListener('change', (e) => {
    filtros.medio = e.target.value;
    pintarTodo();
  }, { signal });
  contenedor.querySelector('[data-anuladas]').addEventListener('change', (e) => {
    filtros.anuladas = e.target.checked;
    pintarHistorial();
  }, { signal });
  contenedor.querySelector('[data-exportar]').addEventListener('click', exportar, { signal });

  historial.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-anular]');
    if (boton) anular(boton.dataset.anular);
  }, { signal });

  pintarSelector();
  pintarTodo();

  return { limpiar: () => control.abort() };
}

/* -------------------------------------------------------------------------- */
/* HTML                                                                       */
/* -------------------------------------------------------------------------- */

function nombreCompleto(producto, variante) {
  return producto.variantes.length > 1 ? `${producto.nombre} (${variante.nombre})` : producto.nombre;
}

/** Opciones del selector: una por variante, por orden alfabético. Las agotadas no se pueden elegir. */
function opcionesHtml(productos) {
  const ordenados = [...productos].sort((a, b) => a.nombre.localeCompare(b.nombre));
  const opcion = (producto, variante) => {
    const agotada = !variante.enStock || variante.cantidad === 0;
    const stock = agotada ? 'agotado' : variante.cantidad != null ? `quedan ${variante.cantidad}` : 'sin contar';
    return `<option value="${esc(variante.id)}" ${agotada ? 'disabled' : ''}>${esc(nombreCompleto(producto, variante))} · ${stock}</option>`;
  };

  return [
    '<option value="">Elegí un producto…</option>',
    ...ordenados.flatMap((p) => p.variantes.map((v) => opcion(p, v))),
  ].join('');
}

function ventaHtml(venta) {
  const fecha = new Date(venta.fecha).toLocaleString('es-AR', {
    day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  const datos = [fecha, venta.medioPago, venta.cliente, venta.nota].filter(Boolean).map(esc);
  if (venta.anulada) datos.push('<strong>Anulada</strong>');
  return `
    <li class="venta${venta.anulada ? ' venta--anulada' : ''}">
      <div class="venta__texto">
        <strong>${venta.cantidad} × ${esc(venta.productoNombre)}${venta.varianteNombre ? ` <span>(${esc(venta.varianteNombre)})</span>` : ''}</strong>
        <small>${datos.join(' · ')}</small>
      </div>
      <span class="venta__total">${formatearPrecio(venta.cantidad * venta.precioUnitario)}</span>
      ${venta.anulada ? '' : `<button type="button" class="boton-texto boton-texto--peligro" data-anular="${esc(venta.id)}">Anular</button>`}
    </li>`;
}
