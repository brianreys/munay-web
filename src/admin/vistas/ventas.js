/**
 * Sección Ventas. Ruta: #/ventas
 *
 * 1. Registrar venta: uno o varios productos (cada uno con su cantidad y
 *    precio), medio de pago, cliente y nota. Al registrarla se descuenta el
 *    stock de cada producto (si no alcanza para alguno, no se guarda nada).
 * 2. Resumen del período elegido (hoy, semana, mes, mes pasado, año o fechas a
 *    elección): total vendido, cantidad de ventas, piezas y ticket promedio;
 *    por medio de pago y los productos más vendidos.
 * 3. Listado del período, agrupado por día, con filtros (medio de pago,
 *    búsqueda, anuladas): editar una venta (migración 11), anularla o dar de
 *    baja un producto, y exportarlas a Excel (CSV).
 *
 * Las variantes "sin contar" (sin cantidad cargada) se pueden vender igual:
 * la venta queda registrada pero no hay unidades que descontar.
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { formatearPrecio } from '../../js/utilidades/formato.js';
import { esc } from '../../js/utilidades/html.js';

/** "Cobro pendiente": la venta se registra ya, y al cobrarla se edita y se pone el medio real. */
export const PENDIENTE = 'Cobro pendiente';
export const MEDIOS_DE_PAGO = ['Efectivo', 'Transferencia', 'Mercado Pago', 'Tarjeta de débito', 'Tarjeta de crédito', 'Otro', PENDIENTE];
const SIN_MEDIO = 'Sin especificar';

/**
 * Dinero por medio de pago en un período: lo vendido (sin anuladas ni
 * pendientes) más lo que entró y menos lo que salió con los movimientos
 * (ej: efectivo depositado en Mercado Pago). Lo pendiente va aparte.
 * @returns {{ medios: Array<{ nombre, ventas, entradas, salidas, saldo }>, porCobrar: number }}
 */
export function saldosPorMedio(ventas, movimientos = []) {
  const medios = new Map();
  const de = (nombre) => {
    if (!medios.has(nombre)) medios.set(nombre, { nombre, ventas: 0, entradas: 0, salidas: 0, saldo: 0 });
    return medios.get(nombre);
  };
  let porCobrar = 0;
  for (const v of ventas) {
    if (v.anulada) continue;
    const importe = v.cantidad * v.precioUnitario;
    if (v.medioPago === PENDIENTE) porCobrar += importe;
    else de(v.medioPago || SIN_MEDIO).ventas += importe;
  }
  for (const m of movimientos) {
    de(m.desde).salidas += m.monto;
    de(m.hacia).entradas += m.monto;
  }
  const orden = [...MEDIOS_DE_PAGO, SIN_MEDIO];
  const lista = [...medios.values()]
    .map((m) => ({ ...m, saldo: m.ventas + m.entradas - m.salidas }))
    .sort((a, b) => (orden.indexOf(a.nombre) + 1 || 99) - (orden.indexOf(b.nombre) + 1 || 99));
  return { medios: lista, porCobrar };
}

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

  // Los productos cargados juntos son UNA venta
  const cantidadVentas = new Set(validas.map(claveVenta)).size;

  return {
    total,
    ventas: cantidadVentas,
    piezas,
    promedio: cantidadVentas ? total / cantidadVentas : 0,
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
  // N° de venta: los productos cargados juntos llevan el mismo número
  const numeros = new Map();
  const numeroDe = (v) => {
    if (!numeros.has(claveVenta(v))) numeros.set(claveVenta(v), numeros.size + 1);
    return numeros.get(claveVenta(v));
  };
  const encabezado = ['Venta', 'Fecha', 'Hora', 'Producto', 'Variante', 'Cantidad', 'Precio unitario', 'Total', 'Medio de pago', 'Cliente', 'Nota', 'Anulada'];
  const filas = ventas.map((v) => {
    const fecha = new Date(v.fecha);
    return [
      numeroDe(v),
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

/** Los productos cargados en la misma venta comparten `grupo`; las de antes, una por fila. */
const claveVenta = (v) => v.grupo ?? v.id;

/** Agrupa las filas por venta, en el orden en que llegan. */
export function agruparVentas(filas) {
  const grupos = new Map();
  for (const fila of filas) {
    const clave = claveVenta(fila);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(fila);
  }
  return [...grupos.values()];
}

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
  let movimientos = [];

  async function cargarVentas() {
    const rango = rangoDePeriodo(filtros.periodo, filtros.fechas);
    [ventas, movimientos] = await Promise.all([
      repositorio.listarVentas(rango),
      repositorio.listarMovimientos ? repositorio.listarMovimientos(rango) : [],
    ]);
  }

  try {
    [productos] = await Promise.all([repositorio.listarProductos(), cargarVentas()]);
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudieron cargar las ventas: ${esc(error.message)}</p>`;
    return {};
  }

  let guardando = false;

  contenedor.innerHTML = `
    <div class="ventas-tablero">
      <header class="ventas-cabecera">
        <div>
          <h1>Ventas</h1>
          <p class="ventas-cabecera__sub" data-subtitulo></p>
        </div>
        <div class="ventas-cabecera__acciones">
          <button type="button" class="boton boton--contorno boton--chico" data-exportar>Exportar a Excel</button>
          <button type="button" class="boton boton--chico" data-nueva aria-expanded="false" aria-controls="venta-nueva">+ Nueva venta</button>
        </div>
      </header>

      <form class="panel venta-nueva" id="venta-nueva" novalidate data-formulario hidden>
        <div class="venta-nueva__cabecera">
          <h2 class="panel__titulo">Nueva venta</h2>
          <button type="button" class="boton-icono" data-cerrar-nueva aria-label="Cerrar">×</button>
        </div>

        <div class="venta-lineas" data-lineas></div>
        <div class="venta-lineas__botones">
          <button type="button" class="boton boton--contorno boton--chico venta-lineas__agregar" data-agregar-linea>+ Agregar producto</button>
          <button type="button" class="boton boton--contorno boton--chico venta-lineas__agregar" data-agregar-libre>+ Ítem libre</button>
        </div>

        <div class="venta-nueva__fila">
          <label class="campo">
            <span class="campo__etiqueta">Medio de pago</span>
            <select class="campo__control" name="medio">
              <option value="">Sin especificar</option>
              ${MEDIOS_DE_PAGO.map((m) => `<option>${m}</option>`).join('')}
            </select>
          </label>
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

      <section class="ventas-periodo" aria-label="Período">
        <div class="ventas-periodo__opciones" role="group" aria-label="Período" data-periodos></div>
        <div class="ventas-fechas" data-fechas hidden>
          <label class="campo"><span class="campo__etiqueta">Desde</span><input class="campo__control" type="date" name="desde" /></label>
          <label class="campo"><span class="campo__etiqueta">Hasta</span><input class="campo__control" type="date" name="hasta" /></label>
        </div>
      </section>

      <div class="ventas-metricas" data-metricas></div>
      <div class="ventas-detalle" data-detalle></div>

      <section class="panel ventas-listado" aria-labelledby="titulo-listado">
        <div class="ventas-listado__cabecera">
          <h2 class="panel__titulo" id="titulo-listado">Ventas del período</h2>
          <label class="interruptor">
            <input type="checkbox" data-anuladas />
            <span class="interruptor__texto">Mostrar anuladas</span>
          </label>
        </div>
        <label class="campo ventas-buscar">
          <span class="visualmente-oculto">Buscar</span>
          <input class="campo__control" type="search" placeholder="Buscar producto, cliente o nota…" data-buscar />
        </label>
        <div class="ventas-medios" role="group" aria-label="Filtrar por medio de pago" data-medios></div>
        <ul class="ventas-lista" data-historial></ul>
      </section>
    </div>

    <dialog class="dialogo-venta" aria-labelledby="titulo-editar-venta" data-dialogo></dialog>`;

  const formulario = contenedor.querySelector('[data-formulario]');
  const cajaLineas = formulario.querySelector('[data-lineas]');
  const botonRegistrar = formulario.querySelector('[type="submit"]');
  const historial = contenedor.querySelector('[data-historial]');
  const cajaFechas = contenedor.querySelector('[data-fechas]');

  /* ----- Registrar ----- */

  // Un renglón por producto de la venta
  let siguienteLinea = 1;
  const lineaNueva = (libre = false) => ({ id: siguienteLinea++, varianteId: '', libre, nombre: '', cantidad: '1', precio: '' });
  let lineas = [lineaNueva()];
  let opciones = [];

  /** Producto y variante de un renglón (null si no se eligió). */
  function elegida(linea) {
    for (const producto of productos) {
      const variante = producto.variantes.find((v) => v.id === linea.varianteId);
      if (variante) return { producto, variante };
    }
    return null;
  }

  function pintarLineas() {
    // Si un producto se agotó (o se borró), su renglón queda sin elegir
    for (const linea of lineas) {
      const actual = elegida(linea);
      if (linea.varianteId && (!actual || !actual.variante.enStock || actual.variante.cantidad === 0)) linea.varianteId = '';
    }
    opciones = opcionesDeProducto(productos);
    cajaLineas.innerHTML = lineas.map((linea, indice) => lineaHtml(linea, indice, lineas.length, opciones)).join('');
    pintarTotal();
  }

  /** Unidades pedidas de cada variante entre todos los renglones. */
  function pedidasPorVariante() {
    const pedidas = new Map();
    for (const linea of lineas) {
      if (!linea.varianteId) continue;
      pedidas.set(linea.varianteId, (pedidas.get(linea.varianteId) ?? 0) + (Number(linea.cantidad) || 0));
    }
    return pedidas;
  }

  function pintarTotal() {
    const completas = lineas.filter((l) => (l.libre ? l.nombre.trim() : elegida(l)) && Number(l.cantidad) > 0 && l.precio !== '');
    const total = completas.reduce((suma, l) => suma + Number(l.cantidad) * Number(l.precio), 0);
    formulario.querySelector('[data-total]').textContent = completas.length ? `Total: ${formatearPrecio(total)}` : '';

    // Aviso de stock debajo de cada renglón
    const pedidas = pedidasPorVariante();
    for (const linea of lineas) {
      const caja = cajaLineas.querySelector(`[data-linea="${linea.id}"] [data-aviso-linea]`);
      if (!caja) continue;
      const actual = elegida(linea);
      const pedida = pedidas.get(linea.varianteId) ?? 0;
      caja.textContent = linea.libre
        ? 'Ítem libre: se registra en las ventas, sin tocar el stock.'
        : !actual
        ? ''
        : actual.variante.cantidad == null
          ? 'Sin unidades cargadas: se registra sin descontar stock.'
          : pedida > actual.variante.cantidad
            ? `Solo quedan ${actual.variante.cantidad} unidades.`
            : `Quedan ${actual.variante.cantidad} · después de la venta: ${actual.variante.cantidad - pedida}.`;
    }
    formulario.querySelector('[data-aviso]').textContent = productos.length ? '' : 'Todavía no hay productos cargados.';
  }

  async function registrar() {
    if (guardando) return;
    const usadas = lineas.filter((l) => (l.libre ? l.nombre.trim() : l.varianteId));
    const pedidas = pedidasPorVariante();

    let error = usadas.length ? '' : 'Elegí un producto.';
    if (!error && usadas.length < lineas.length) {
      error = lineas.some((l) => l.libre && !l.nombre.trim())
        ? 'Hay un ítem libre sin descripción: escribí qué se vendió o quitalo.'
        : 'Hay un renglón sin producto: elegilo o quitalo.';
    }
    for (const linea of usadas) {
      if (error) break;
      const { producto, variante } = linea.libre
        ? { producto: { nombre: linea.nombre.trim() }, variante: { cantidad: null } }
        : elegida(linea);
      const cantidad = Number(linea.cantidad);
      if (!(Number.isInteger(cantidad) && cantidad > 0)) error = `La cantidad de ${producto.nombre} tiene que ser un número entero mayor a cero.`;
      else if (linea.precio === '' || !(Number(linea.precio) >= 0)) error = `Revisá el precio de ${producto.nombre}.`;
      else if (!linea.libre && variante.cantidad != null && pedidas.get(variante.id) > variante.cantidad) {
        error = `No alcanza el stock de ${nombreCompleto(producto, variante)}: quedan ${variante.cantidad} unidades.`;
      }
    }
    if (error) return mostrarAviso(error, 'error');

    guardando = true;
    botonRegistrar.disabled = true;
    botonRegistrar.textContent = 'Registrando…';
    try {
      await repositorio.registrarVentaVarios({
        items: usadas.map((l) => (l.libre
          ? { libre: true, nombre: l.nombre.trim(), cantidad: Number(l.cantidad), precioUnitario: Number(l.precio) }
          : { varianteId: l.varianteId, cantidad: Number(l.cantidad), precioUnitario: Number(l.precio) })),
        medioPago: formulario.elements.medio.value,
        cliente: formulario.elements.cliente.value.trim(),
        nota: formulario.elements.nota.value.trim(),
      });
      const piezas = usadas.reduce((suma, l) => suma + Number(l.cantidad), 0);
      const unica = usadas.length === 1 ? elegida(usadas[0]) : null;
      const nombreUnica = usadas.length !== 1 ? null
        : usadas[0].libre ? usadas[0].nombre.trim() : nombreCompleto(unica.producto, unica.variante);
      mostrarAviso(nombreUnica
        ? `Venta registrada: ${usadas[0].cantidad} × ${nombreUnica}.`
        : `Venta registrada: ${usadas.length} productos (${piezas} piezas).`);
      formulario.elements.nota.value = '';
      formulario.elements.cliente.value = '';
      lineas = [lineaNueva()];
      cerrarNueva();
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

  /** Ventas del período que pasan los filtros del listado, agrupadas por venta
   *  (si la búsqueda encuentra un producto, se muestra la venta completa). */
  function gruposFiltrados() {
    const texto = filtros.busqueda.toLowerCase();
    return agruparVentas(ventas).filter((filas) => {
      const [v] = filas;
      return (filtros.anuladas || !filas.every((x) => x.anulada)) &&
        (!filtros.medio || (v.medioPago || SIN_MEDIO) === filtros.medio) &&
        (!texto || filas.some((x) => [x.productoNombre, x.varianteNombre, x.cliente, x.nota].some((c) => c?.toLowerCase().includes(texto))));
    });
  }

  /** Filas (un producto cada una) de las ventas que pasan los filtros. */
  const filtradas = () => gruposFiltrados().flat();

  function pintarResumen() {
    contenedor.querySelector('[data-periodos]').innerHTML = PERIODOS.map((p) => `
      <button type="button" class="ventas-periodo__boton" data-periodo="${p.id}" aria-pressed="${p.id === filtros.periodo}">${p.texto}</button>`).join('');
    cajaFechas.hidden = filtros.periodo !== 'fechas';

    // El resumen respeta los filtros del listado (ej: solo Mercado Pago).
    const resumen = resumirVentas(filtradas());
    const periodo = PERIODOS.find((p) => p.id === filtros.periodo)?.texto ?? '';
    contenedor.querySelector('[data-subtitulo]').textContent =
      `${periodo}${filtros.medio ? ` · ${filtros.medio}` : ''} · ${resumen.ventas} ${resumen.ventas === 1 ? 'venta' : 'ventas'}`;

    const metrica = (etiqueta, valor, clase = '') => `
      <div class="metrica${clase}"><span class="metrica__etiqueta">${etiqueta}</span><strong class="metrica__valor">${valor}</strong></div>`;
    contenedor.querySelector('[data-metricas]').innerHTML = [
      metrica('Total vendido', formatearPrecio(resumen.total), ' metrica--principal'),
      metrica('Ventas', resumen.ventas),
      metrica('Piezas', resumen.piezas),
      metrica('Ticket promedio', formatearPrecio(Math.round(resumen.promedio))),
    ].join('');

    // Por medio de pago: barras proporcionales; tocar una filtra el listado
    const medios = resumen.porMedio.length
      ? `<ul class="ventas-barras">${resumen.porMedio.map((g) => {
          const porcentaje = resumen.total ? Math.round((g.total / resumen.total) * 100) : 0;
          return `
            <li>
              <button type="button" class="ventas-barras__fila" data-filtrar-medio="${esc(g.nombre)}"
                      aria-pressed="${filtros.medio === g.nombre}" title="Ver solo ${esc(g.nombre)}">
                <span class="ventas-barras__nombre">${esc(g.nombre)}</span>
                <span class="ventas-barras__valor">${formatearPrecio(g.total)} <small>${porcentaje} %</small></span>
                <span class="ventas-barras__barra" style="--porcentaje: ${porcentaje}%"></span>
              </button>
            </li>`;
        }).join('')}</ul>`
      : '<p class="panel__ayuda">Sin ventas en este período.</p>';
    const vendidos = resumen.masVendidos.length
      ? `<ol class="ventas-ranking">${resumen.masVendidos.map((g) => `
          <li><span class="ventas-ranking__nombre">${esc(g.nombre)}</span><span class="ventas-ranking__valor">${g.piezas} u. · ${formatearPrecio(g.total)}</span></li>`).join('')}</ol>`
      : '<p class="panel__ayuda">Sin ventas en este período.</p>';
    contenedor.querySelector('[data-detalle]').innerHTML = `
      <section class="panel ventas-tarjeta"><h2 class="ventas-tarjeta__titulo">Por medio de pago</h2>${medios}</section>
      <section class="panel ventas-tarjeta"><h2 class="ventas-tarjeta__titulo">Más vendidos</h2>${vendidos}</section>
      ${cajaHtml()}`;
  }

  /** Saldo de cada medio de pago en el período, lo pendiente de cobro y los movimientos. */
  function cajaHtml() {
    const { medios, porCobrar } = saldosPorMedio(ventas, movimientos);
    const signo = (n) => (n ? `${n > 0 ? '+' : '−'} ${formatearPrecio(Math.abs(n))}` : '—');
    const filas = medios.map((m) => `
      <tr>
        <th scope="row">${esc(m.nombre)}</th>
        <td>${formatearPrecio(m.ventas)}</td>
        <td>${signo(m.entradas - m.salidas)}</td>
        <td><strong>${formatearPrecio(m.saldo)}</strong></td>
      </tr>`).join('');
    const lista = movimientos.map((m) => `
      <li class="caja-movimiento">
        <span class="caja-movimiento__texto">
          <span>${esc(m.desde)} → ${esc(m.hacia)}</span>
          <small>${new Date(m.fecha).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })}${m.nota ? ` · ${esc(m.nota)}` : ''}</small>
        </span>
        <strong>${formatearPrecio(m.monto)}</strong>
        <button type="button" class="boton-icono caja-movimiento__borrar" data-borrar-movimiento="${esc(m.id)}"
                aria-label="Borrar movimiento de ${esc(m.desde)} a ${esc(m.hacia)}" title="Borrar">×</button>
      </li>`).join('');
    return `
      <section class="panel ventas-tarjeta ventas-caja">
        <div class="ventas-caja__cabecera">
          <h2 class="ventas-tarjeta__titulo">Dinero por medio de pago</h2>
          <button type="button" class="boton boton--contorno boton--chico" data-mover-dinero>⇄ Mover dinero</button>
        </div>
        ${medios.length
          ? `<div class="caja-tabla__marco"><table class="caja-tabla">
              <thead><tr><th scope="col">Medio</th><th scope="col">Ventas</th><th scope="col">Movimientos</th><th scope="col">Saldo</th></tr></thead>
              <tbody>${filas}</tbody>
            </table></div>`
          : '<p class="panel__ayuda">Sin ventas ni movimientos en este período.</p>'}
        ${porCobrar ? `<p class="ventas-caja__pendiente">Pendiente de cobro: <strong>${formatearPrecio(porCobrar)}</strong> <button type="button" class="boton-texto" data-filtrar-medio="${PENDIENTE}">Ver ventas</button></p>` : ''}
        ${movimientos.length ? `<h3 class="ventas-caja__subtitulo">Movimientos del período</h3><ul class="caja-movimientos">${lista}</ul>` : ''}
      </section>`;
  }

  /* ----- Mover dinero entre medios de pago ----- */

  function abrirMovimiento() {
    const medios = MEDIOS_DE_PAGO.filter((m) => m !== PENDIENTE);
    const opciones = (elegido) => medios.map((m) => `<option${m === elegido ? ' selected' : ''}>${m}</option>`).join('');
    dialogo.innerHTML = `
      <form class="dialogo-venta__caja" method="dialog" novalidate data-movimiento>
        <header class="dialogo-venta__cabecera">
          <h2 class="dialogo-venta__titulo" id="titulo-editar-venta">Mover dinero</h2>
          <button type="button" class="boton-icono" data-cerrar-dialogo aria-label="Cerrar">×</button>
        </header>
        <div class="dialogo-venta__cuerpo">
          <p class="panel__ayuda">Para llevar el control de dónde está la plata: ej. el efectivo de una venta que después depositaste en Mercado Pago. No cambia las ventas.</p>
          <div class="dialogo-venta__fila">
            <label class="campo">
              <span class="campo__etiqueta">Sale de</span>
              <select class="campo__control" name="desde">${opciones('Efectivo')}</select>
            </label>
            <label class="campo">
              <span class="campo__etiqueta">Va a</span>
              <select class="campo__control" name="hacia">${opciones('Mercado Pago')}</select>
            </label>
          </div>
          <div class="dialogo-venta__fila">
            <label class="campo">
              <span class="campo__etiqueta">Monto ($)</span>
              <input class="campo__control" type="number" name="monto" inputmode="numeric" min="1" step="1" required />
            </label>
            <label class="campo">
              <span class="campo__etiqueta">Fecha y hora</span>
              <input class="campo__control" type="datetime-local" name="fecha" value="${fechaHoraLocal(new Date())}" required />
            </label>
          </div>
          <label class="campo">
            <span class="campo__etiqueta">Nota <small>(opcional)</small></span>
            <input class="campo__control" name="nota" maxlength="200" autocomplete="off" placeholder="Ej: depósito de la feria del sábado" />
          </label>
        </div>
        <footer class="dialogo-venta__pie">
          <span></span>
          <div class="dialogo-venta__botones">
            <button type="button" class="boton boton--contorno boton--chico" data-cerrar-dialogo>Cancelar</button>
            <button type="submit" class="boton boton--chico">Guardar movimiento</button>
          </div>
        </footer>
      </form>`;
    const form = dialogo.querySelector('[data-movimiento]');
    form.addEventListener('click', (e) => {
      if (e.target.closest('[data-cerrar-dialogo]')) dialogo.close();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const desde = form.elements.desde.value;
      const hacia = form.elements.hacia.value;
      const monto = Number(form.elements.monto.value);
      const error = desde === hacia ? 'Elegí dos medios de pago distintos.'
        : !(monto > 0) ? 'Escribí el monto.'
        : !form.elements.fecha.value ? 'Elegí la fecha.' : '';
      if (error) return mostrarAviso(error, 'error');
      const boton = form.querySelector('[type="submit"]');
      boton.disabled = true;
      try {
        await repositorio.registrarMovimiento({
          desde, hacia, monto, nota: form.elements.nota.value.trim(), fecha: new Date(form.elements.fecha.value),
        });
        dialogo.close();
        mostrarAviso(`Movimiento guardado: ${formatearPrecio(monto)} de ${desde} a ${hacia}.`);
        await recargar();
      } catch (err) {
        mostrarAviso(err.message, 'error');
        boton.disabled = false;
      }
    });
    dialogo.showModal();
    form.elements.monto.focus();
  }

  async function borrarMovimiento(id) {
    const m = movimientos.find((x) => x.id === id);
    if (!m || !confirm(`¿Borrar el movimiento de ${formatearPrecio(m.monto)} de ${m.desde} a ${m.hacia}?`)) return;
    try {
      await repositorio.eliminarMovimiento(id);
      mostrarAviso('Movimiento borrado.');
      await recargar();
    } catch (e) {
      mostrarAviso(e.message, 'error');
    }
  }

  /** Botones para filtrar por medio de pago, con cuántas ventas hay de cada uno. */
  function pintarMedios() {
    const grupos = agruparVentas(ventas).filter((filas) => !filas.every((f) => f.anulada));
    const cuantas = (medio) => grupos.filter(([v]) => (v.medioPago || SIN_MEDIO) === medio).length;
    const opciones = [...MEDIOS_DE_PAGO, SIN_MEDIO].filter((m) => cuantas(m) || filtros.medio === m);
    contenedor.querySelector('[data-medios]').innerHTML = [
      `<button type="button" class="chip chip--secundario" data-filtrar-medio="" aria-pressed="${!filtros.medio}">Todos <small>${grupos.length}</small></button>`,
      ...opciones.map((m) => `
        <button type="button" class="chip chip--secundario" data-filtrar-medio="${esc(m)}" aria-pressed="${filtros.medio === m}">${esc(m)} <small>${cuantas(m)}</small></button>`),
    ].join('');
  }

  function pintarHistorial() {
    const visibles = gruposFiltrados();
    const dias = new Map();
    for (const grupo of visibles) {
      const dia = new Date(grupo[0].fecha).toDateString();
      if (!dias.has(dia)) dias.set(dia, []);
      dias.get(dia).push(grupo);
    }
    historial.innerHTML = visibles.length
      ? [...dias.values()].map((grupos) => diaHtml(new Date(grupos[0][0].fecha), grupos) + grupos.map(ventaHtml).join('')).join('')
      : `<li class="vacio">${ventas.length ? 'Ninguna venta coincide con los filtros.' : 'No hay ventas en este período.'}</li>`;
  }

  function pintarTodo() {
    pintarResumen();
    pintarMedios();
    pintarHistorial();
  }

  /** Vuelve a leer productos (stock) y ventas después de un cambio. */
  async function recargar() {
    [productos] = await Promise.all([repositorio.listarProductos(), cargarVentas()]);
    pintarLineas();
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

  /** Da de baja un solo producto de una venta (ej: arrepentimiento de compra). */
  async function anularFila(id) {
    const venta = ventas.find((v) => v.id === id);
    if (!venta || venta.anulada) return;
    if (!confirm(`¿Dar de baja ${venta.cantidad} × ${nombreVenta(venta)} de esta venta? Las unidades vuelven al stock y el resto de la venta queda igual.`)) return;
    try {
      await repositorio.anularVenta(id);
      mostrarAviso('Producto dado de baja. Las unidades volvieron al stock.');
      await recargar();
    } catch (e) {
      mostrarAviso(e.message, 'error');
    }
  }

  /** Anula la venta completa (todos sus productos). */
  async function anular(clave) {
    const filas = ventas.filter((v) => claveVenta(v) === clave && !v.anulada);
    if (!filas.length) return;
    const detalle = filas.map((v) => `${v.cantidad} × ${nombreVenta(v)}`).join(', ');
    if (!confirm(`¿Anular la venta de ${detalle}? Las unidades vuelven al stock.`)) return;
    try {
      for (const fila of filas) await repositorio.anularVenta(fila.id);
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

  /* ----- Editar una venta ya cargada ----- */

  const dialogo = contenedor.querySelector('[data-dialogo]');

  /** Fecha local para un <input type="datetime-local">. */
  const fechaHoraLocal = (d) => `${fechaCorta(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  function abrirEditor(clave) {
    const filas = ventas.filter((v) => claveVenta(v) === clave);
    const vivas = filas.filter((v) => !v.anulada);
    if (!vivas.length) return;
    const [primera] = filas;
    const medios = [...MEDIOS_DE_PAGO];
    if (primera.medioPago && !medios.includes(primera.medioPago)) medios.push(primera.medioPago);
    const fechaOriginal = fechaHoraLocal(new Date(primera.fecha));

    dialogo.innerHTML = `
      <form class="dialogo-venta__caja" method="dialog" novalidate data-editor>
        <header class="dialogo-venta__cabecera">
          <h2 class="dialogo-venta__titulo" id="titulo-editar-venta">Editar venta</h2>
          <button type="button" class="boton-icono" data-cerrar-dialogo aria-label="Cerrar">×</button>
        </header>
        <div class="dialogo-venta__cuerpo">
          <fieldset class="dialogo-venta__grupo">
            <legend class="campo__etiqueta">${vivas.length > 1 ? 'Productos' : 'Producto'}</legend>
            ${filas.map((f) => (f.anulada
              ? `<p class="editar-fila editar-fila--baja"><span>${f.cantidad} × ${esc(nombreVenta(f))}</span><small>Dado de baja</small></p>`
              : `
              <div class="editar-fila" data-fila="${esc(f.id)}">
                <label class="campo editar-fila__nombre">
                  <span class="campo__etiqueta">Nombre${f.varianteNombre ? ` <small>(${esc(f.varianteNombre)})</small>` : ''}</span>
                  <input class="campo__control" name="nombre" maxlength="120" value="${esc(f.productoNombre)}" required />
                </label>
                <label class="campo">
                  <span class="campo__etiqueta">Cantidad</span>
                  <input class="campo__control" type="number" name="cantidad" inputmode="numeric" min="1" step="1" value="${f.cantidad}" required />
                </label>
                <label class="campo">
                  <span class="campo__etiqueta">Precio c/u ($)</span>
                  <input class="campo__control" type="number" name="precio" inputmode="numeric" min="0" step="1" value="${f.precioUnitario}" required />
                </label>
              </div>`)).join('')}
            ${vivas.some((f) => f.varianteId) ? '<p class="panel__ayuda">Si cambiás una cantidad, el stock se ajusta solo por la diferencia.</p>' : ''}
          </fieldset>
          <div class="dialogo-venta__fila">
            <label class="campo">
              <span class="campo__etiqueta">Fecha y hora</span>
              <input class="campo__control" type="datetime-local" name="fecha" value="${fechaOriginal}" required />
            </label>
            <label class="campo">
              <span class="campo__etiqueta">Medio de pago</span>
              <select class="campo__control" name="medio">
                <option value="">Sin especificar</option>
                ${medios.map((m) => `<option${m === primera.medioPago ? ' selected' : ''}>${esc(m)}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="dialogo-venta__fila">
            <label class="campo">
              <span class="campo__etiqueta">Cliente <small>(opcional)</small></span>
              <input class="campo__control" name="cliente" maxlength="80" autocomplete="off" value="${esc(primera.cliente ?? '')}" />
            </label>
            <label class="campo">
              <span class="campo__etiqueta">Nota <small>(opcional)</small></span>
              <input class="campo__control" name="nota" maxlength="200" autocomplete="off" value="${esc(primera.nota ?? '')}" />
            </label>
          </div>
        </div>
        <footer class="dialogo-venta__pie">
          <p class="dialogo-venta__total" data-total-editor></p>
          <div class="dialogo-venta__botones">
            <button type="button" class="boton boton--contorno boton--chico" data-cerrar-dialogo>Cancelar</button>
            <button type="submit" class="boton boton--chico">Guardar cambios</button>
          </div>
        </footer>
      </form>`;

    const editor = dialogo.querySelector('[data-editor]');
    const leerFilas = () => [...editor.querySelectorAll('[data-fila]')].map((caja) => ({
      id: caja.dataset.fila,
      nombre: caja.querySelector('[name="nombre"]').value.trim(),
      cantidad: Number(caja.querySelector('[name="cantidad"]').value),
      precioUnitario: Number(caja.querySelector('[name="precio"]').value),
    }));
    const pintarTotalEditor = () => {
      const total = leerFilas().reduce((suma, f) => suma + (f.cantidad > 0 ? f.cantidad : 0) * (f.precioUnitario >= 0 ? f.precioUnitario : 0), 0);
      editor.querySelector('[data-total-editor]').textContent = `Total: ${formatearPrecio(total)}`;
    };
    pintarTotalEditor();
    editor.addEventListener('input', pintarTotalEditor);
    editor.addEventListener('click', (e) => {
      if (e.target.closest('[data-cerrar-dialogo]')) dialogo.close();
    });

    editor.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nuevas = leerFilas();
      const error = nuevas.some((f) => !f.nombre) ? 'Cada producto necesita un nombre.'
        : nuevas.some((f) => !Number.isInteger(f.cantidad) || f.cantidad < 1) ? 'La cantidad tiene que ser un número entero mayor a cero.'
        : nuevas.some((f) => !(f.precioUnitario >= 0) || editor.querySelector('[name="precio"]:invalid')) ? 'Revisá los precios.'
        : !editor.elements.fecha.value ? 'Elegí la fecha de la venta.'
        : '';
      if (error) return mostrarAviso(error, 'error');

      // Las dadas de baja conservan sus datos, pero siguen a la venta en medio de pago, cliente, nota y fecha
      const bajas = filas.filter((f) => f.anulada).map((f) => ({ id: f.id, nombre: f.productoNombre, cantidad: f.cantidad, precioUnitario: f.precioUnitario }));
      const botonGuardar = editor.querySelector('[type="submit"]');
      botonGuardar.disabled = true;
      botonGuardar.textContent = 'Guardando…';
      try {
        await repositorio.editarVenta({
          filas: [...nuevas, ...bajas],
          medioPago: editor.elements.medio.value,
          cliente: editor.elements.cliente.value.trim(),
          nota: editor.elements.nota.value.trim(),
          fecha: editor.elements.fecha.value !== fechaOriginal ? new Date(editor.elements.fecha.value) : null,
        });
        dialogo.close();
        mostrarAviso('Venta actualizada.');
        await recargar();
      } catch (err) {
        mostrarAviso(err.message, 'error');
        botonGuardar.disabled = false;
        botonGuardar.textContent = 'Guardar cambios';
      }
    });

    dialogo.showModal();
    editor.querySelector('[name="nombre"]')?.focus();
  }

  /* ----- Mostrar / ocultar "Nueva venta" ----- */

  const botonNueva = contenedor.querySelector('[data-nueva]');
  function abrirNueva() {
    formulario.hidden = false;
    botonNueva.setAttribute('aria-expanded', 'true');
    formulario.scrollIntoView({ behavior: 'smooth', block: 'start' });
    formulario.querySelector('[name="buscar-producto"], [name="nombre"]')?.focus({ preventScroll: true });
  }
  function cerrarNueva() {
    formulario.hidden = true;
    botonNueva.setAttribute('aria-expanded', 'false');
  }

  /* ----- Eventos ----- */

  const control = new AbortController();
  const { signal } = control;

  const lineaDe = (elemento) => lineas.find((l) => String(l.id) === elemento.closest('[data-linea]')?.dataset.linea);

  /* Elegir producto escribiendo: la lista se filtra por nombre o ID */

  // Al elegir un producto: su precio sugerido y el límite de unidades
  function elegirProducto(linea, fila, varianteId) {
    linea.varianteId = varianteId;
    const actual = elegida(linea);
    linea.precio = actual ? String(actual.variante.precio) : '';
    fila.querySelector('[name="buscar-producto"]').value = opciones.find((o) => o.id === varianteId)?.texto ?? '';
    fila.querySelector('[name="precio"]').value = linea.precio;
    const campoCantidad = fila.querySelector('[name="cantidad"]');
    if (actual?.variante.cantidad != null) campoCantidad.max = actual.variante.cantidad;
    else campoCantidad.removeAttribute('max');
    cerrarLista(fila);
    pintarTotal();
  }

  function abrirLista(fila, texto) {
    const lista = fila.querySelector('.elegir-producto__lista');
    const campo = fila.querySelector('[name="buscar-producto"]');
    const encontradas = filtrarOpciones(opciones, texto);
    const primera = encontradas.findIndex((o) => !o.agotada);
    lista.innerHTML = encontradas.length
      ? encontradas.map((o, i) => `
          <li role="option" id="${lista.id}-${i}" data-opcion="${esc(o.id)}" aria-disabled="${o.agotada}"
              aria-selected="${i === primera}" class="${i === primera ? 'es-activa' : ''}">${esc(o.texto)}</li>`).join('')
      : '<li class="elegir-producto__vacio">No hay productos con ese nombre o ID.</li>';
    lista.hidden = false;
    campo.setAttribute('aria-expanded', 'true');
    if (primera >= 0) campo.setAttribute('aria-activedescendant', `${lista.id}-${primera}`);
    else campo.removeAttribute('aria-activedescendant');
  }

  function cerrarLista(fila) {
    const lista = fila.querySelector('.elegir-producto__lista');
    lista.hidden = true;
    lista.innerHTML = '';
    const campo = fila.querySelector('[name="buscar-producto"]');
    campo.setAttribute('aria-expanded', 'false');
    campo.removeAttribute('aria-activedescendant');
  }

  /** Mueve la opción marcada con las flechas del teclado. */
  function moverActiva(fila, paso) {
    const disponibles = [...fila.querySelectorAll('[data-opcion][aria-disabled="false"]')];
    if (!disponibles.length) return;
    const actual = disponibles.findIndex((o) => o.classList.contains('es-activa'));
    const siguiente = disponibles[(actual + paso + disponibles.length) % disponibles.length];
    disponibles.forEach((o) => { o.classList.remove('es-activa'); o.setAttribute('aria-selected', 'false'); });
    siguiente.classList.add('es-activa');
    siguiente.setAttribute('aria-selected', 'true');
    siguiente.scrollIntoView({ block: 'nearest' });
    fila.querySelector('[name="buscar-producto"]').setAttribute('aria-activedescendant', siguiente.id);
  }

  cajaLineas.addEventListener('focusin', (e) => {
    if (e.target.name !== 'buscar-producto') return;
    e.target.select();
    abrirLista(e.target.closest('[data-linea]'), '');
  }, { signal });

  document.addEventListener('mousedown', (e) => {
    if (e.target.closest('.elegir-producto')) return;
    cajaLineas.querySelectorAll('.elegir-producto__lista:not([hidden])').forEach((lista) => {
      if (document.activeElement?.closest('.elegir-producto') !== lista.parentElement) cerrarLista(lista.closest('[data-linea]'));
    });
  }, { signal });

  cajaLineas.addEventListener('focusout', (e) => {
    if (e.target.name !== 'buscar-producto') return;
    const fila = e.target.closest('[data-linea]');
    const linea = lineaDe(e.target);
    // Si se borró todo, queda sin producto; si quedó texto a medias, vuelve el elegido
    if (!e.target.value.trim()) {
      linea.varianteId = '';
      linea.precio = '';
      fila.querySelector('[name="precio"]').value = '';
      pintarTotal();
    } else {
      e.target.value = opciones.find((o) => o.id === linea.varianteId)?.texto ?? '';
    }
    cerrarLista(fila);
  }, { signal });

  cajaLineas.addEventListener('keydown', (e) => {
    if (e.target.name !== 'buscar-producto') return;
    const fila = e.target.closest('[data-linea]');
    const abierta = !fila.querySelector('.elegir-producto__lista').hidden;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!abierta) abrirLista(fila, e.target.value);
      else moverActiva(fila, e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && abierta) {
      e.preventDefault(); // no registra la venta: elige el producto
      const activa = fila.querySelector('[data-opcion].es-activa');
      if (activa) elegirProducto(lineaDe(e.target), fila, activa.dataset.opcion);
    } else if (e.key === 'Escape' && abierta) {
      e.preventDefault();
      e.target.value = opciones.find((o) => o.id === lineaDe(e.target).varianteId)?.texto ?? '';
      cerrarLista(fila);
    }
  }, { signal });

  // mousedown (no click): así se elige antes de que el campo pierda el foco
  cajaLineas.addEventListener('mousedown', (e) => {
    // Flecha: abre o cierra la lista completa sin abrir el teclado del celular
    const flecha = e.target.closest('[data-desplegar]');
    if (flecha) {
      e.preventDefault();
      const fila = flecha.closest('[data-linea]');
      if (fila.querySelector('.elegir-producto__lista').hidden) abrirLista(fila, '');
      else cerrarLista(fila);
      return;
    }
    const opcion = e.target.closest('[data-opcion]');
    if (!opcion) return;
    e.preventDefault();
    if (opcion.getAttribute('aria-disabled') === 'true') return;
    elegirProducto(lineaDe(opcion), opcion.closest('[data-linea]'), opcion.dataset.opcion);
  }, { signal });

  cajaLineas.addEventListener('input', (e) => {
    if (e.target.name === 'buscar-producto') {
      abrirLista(e.target.closest('[data-linea]'), e.target.value);
      return;
    }
    const linea = lineaDe(e.target);
    if (!linea || !['cantidad', 'precio', 'nombre'].includes(e.target.name)) return;
    linea[e.target.name] = e.target.value;
    pintarTotal();
  }, { signal });
  cajaLineas.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-quitar-linea]');
    if (!boton) return;
    const quitar = lineaDe(boton);
    lineas = lineas.filter((l) => l !== quitar);
    pintarLineas();
  }, { signal });
  formulario.querySelector('[data-agregar-libre]').addEventListener('click', () => {
    // Si el único renglón está vacío, el ítem libre lo reemplaza
    if (lineas.length === 1 && !lineas[0].varianteId && !lineas[0].libre) lineas = [];
    lineas.push(lineaNueva(true));
    pintarLineas();
    cajaLineas.querySelector('[data-linea]:last-child [name="nombre"]')?.focus();
  }, { signal });
  formulario.querySelector('[data-agregar-linea]').addEventListener('click', () => {
    lineas.push(lineaNueva());
    pintarLineas();
    cajaLineas.querySelector('[data-linea]:last-child [name="buscar-producto"]')?.focus();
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
  // Filtrar por medio de pago: con los botones del listado o tocando una barra del resumen
  const filtrarMedio = (e) => {
    const boton = e.target.closest('[data-filtrar-medio]');
    if (!boton) return;
    const medio = boton.dataset.filtrarMedio;
    filtros.medio = filtros.medio === medio ? '' : medio;
    pintarTodo();
  };
  contenedor.querySelector('[data-medios]').addEventListener('click', filtrarMedio, { signal });
  contenedor.querySelector('[data-detalle]').addEventListener('click', (e) => {
    if (e.target.closest('[data-mover-dinero]')) return abrirMovimiento();
    const borrar = e.target.closest('[data-borrar-movimiento]');
    if (borrar) return borrarMovimiento(borrar.dataset.borrarMovimiento);
    filtrarMedio(e);
  }, { signal });

  botonNueva.addEventListener('click', () => (formulario.hidden ? abrirNueva() : cerrarNueva()), { signal });
  formulario.querySelector('[data-cerrar-nueva]').addEventListener('click', () => {
    cerrarNueva();
    botonNueva.focus();
  }, { signal });
  dialogo.addEventListener('click', (e) => {
    if (e.target === dialogo) dialogo.close(); // tocar fuera de la caja
  }, { signal });
  contenedor.querySelector('[data-anuladas]').addEventListener('change', (e) => {
    filtros.anuladas = e.target.checked;
    pintarHistorial();
  }, { signal });
  contenedor.querySelector('[data-exportar]').addEventListener('click', exportar, { signal });

  historial.addEventListener('click', (e) => {
    const editar = e.target.closest('[data-editar]');
    if (editar) return abrirEditor(editar.dataset.editar);
    const fila = e.target.closest('[data-anular-fila]');
    if (fila) return anularFila(fila.dataset.anularFila);
    const boton = e.target.closest('[data-anular]');
    if (boton) anular(boton.dataset.anular);
  }, { signal });

  pintarLineas();
  pintarTodo();

  return {
    limpiar: () => {
      control.abort();
      if (dialogo.open) dialogo.close();
    },
  };
}

/* -------------------------------------------------------------------------- */
/* HTML                                                                       */
/* -------------------------------------------------------------------------- */

function nombreCompleto(producto, variante) {
  return producto.variantes.length > 1 ? `${producto.nombre} (${variante.nombre})` : producto.nombre;
}

/** Minúsculas y sin tildes, para buscar. */
const normalizar = (texto) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Opciones para elegir producto: una por variante, por orden alfabético, con
 * su ID adelante. Las agotadas se ven pero no se pueden elegir.
 * @returns {Array<{ id, texto, busqueda, codigo, agotada }>}
 */
export function opcionesDeProducto(productos) {
  return [...productos]
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
    .flatMap((producto) => producto.variantes.map((variante) => {
      const agotada = !variante.enStock || variante.cantidad === 0;
      const stock = agotada ? 'agotado' : variante.cantidad != null ? `quedan ${variante.cantidad}` : 'sin contar';
      const nombre = nombreCompleto(producto, variante);
      const id = producto.codigo != null ? `ID ${producto.codigo} · ` : '';
      return {
        id: variante.id,
        texto: `${id}${nombre} · ${stock}`,
        busqueda: normalizar(`${nombre} ${producto.codigo ?? ''}`),
        codigo: producto.codigo != null ? String(producto.codigo) : '',
        agotada,
      };
    }));
}

/**
 * Opciones que coinciden con lo escrito: todas las palabras tienen que estar
 * en el nombre; un número solo también busca por ID (primero el ID exacto).
 */
export function filtrarOpciones(opciones, texto) {
  const palabras = normalizar(texto.trim()).split(/\s+/).filter(Boolean);
  if (!palabras.length) return opciones;
  const coinciden = opciones.filter((o) => palabras.every((p) => o.busqueda.includes(p)));
  const numero = /^\d+$/.test(texto.trim()) ? texto.trim() : null;
  return numero ? [...coinciden.filter((o) => o.codigo === numero), ...coinciden.filter((o) => o.codigo !== numero)] : coinciden;
}

/** Un renglón del formulario: producto, cantidad, precio y quitar. */
function lineaHtml(linea, indice, total, opciones) {
  const elegida = opciones.find((o) => o.id === linea.varianteId);
  const lista = `lista-producto-${linea.id}`;
  if (linea.libre) return lineaLibreHtml(linea, indice, total);
  return `
    <div class="venta-linea" data-linea="${linea.id}">
      <div class="campo venta-linea__producto">
        <label class="campo__etiqueta" for="buscar-producto-${linea.id}">${total > 1 ? `Producto ${indice + 1}` : 'Producto'}</label>
        <div class="elegir-producto">
          <input class="campo__control" id="buscar-producto-${linea.id}" name="buscar-producto" type="text" autocomplete="off"
                 role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${lista}"
                 placeholder="Elegí o escribí el nombre o el ID…" value="${esc(elegida?.texto ?? '')}" />
          <button type="button" class="elegir-producto__flecha" data-desplegar tabindex="-1" aria-label="Ver todos los productos"></button>
          <ul class="elegir-producto__lista" id="${lista}" role="listbox" hidden></ul>
        </div>
      </div>
      <label class="campo">
        <span class="campo__etiqueta">Cantidad</span>
        <input class="campo__control" type="number" name="cantidad" inputmode="numeric" min="1" step="1" value="${esc(linea.cantidad)}" required />
      </label>
      <label class="campo">
        <span class="campo__etiqueta">Precio por unidad ($)</span>
        <input class="campo__control" type="number" name="precio" inputmode="numeric" min="0" step="1" value="${esc(linea.precio)}" required />
      </label>
      ${total > 1
        ? '<button type="button" class="boton-icono venta-linea__quitar" data-quitar-linea aria-label="Quitar este producto" title="Quitar este producto">×</button>'
        : ''}
      <p class="venta-linea__aviso" data-aviso-linea role="status"></p>
    </div>`;
}

/** Renglón de algo que no está en la web: se escribe qué fue; no mueve stock. */
function lineaLibreHtml(linea, indice, total) {
  return `
    <div class="venta-linea venta-linea--libre" data-linea="${linea.id}">
      <label class="campo venta-linea__producto">
        <span class="campo__etiqueta">${total > 1 ? `Ítem libre ${indice + 1}` : 'Ítem libre'}</span>
        <input class="campo__control" name="nombre" type="text" maxlength="120" autocomplete="off"
               placeholder="Qué se vendió (ej: pieza por encargo)" value="${esc(linea.nombre)}" />
      </label>
      <label class="campo">
        <span class="campo__etiqueta">Cantidad</span>
        <input class="campo__control" type="number" name="cantidad" inputmode="numeric" min="1" step="1" value="${esc(linea.cantidad)}" required />
      </label>
      <label class="campo">
        <span class="campo__etiqueta">Precio por unidad ($)</span>
        <input class="campo__control" type="number" name="precio" inputmode="numeric" min="0" step="1" value="${esc(linea.precio)}" required />
      </label>
      ${total > 1
        ? '<button type="button" class="boton-icono venta-linea__quitar" data-quitar-linea aria-label="Quitar este renglón" title="Quitar este renglón">×</button>'
        : ''}
      <p class="venta-linea__aviso" data-aviso-linea role="status"></p>
    </div>`;
}

/** Encabezado de cada día en el listado, con lo vendido ese día. */
function diaHtml(fecha, grupos) {
  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  const mismoDia = (a, b) => a.toDateString() === b.toDateString();
  const texto = mismoDia(fecha, hoy) ? 'Hoy'
    : mismoDia(fecha, ayer) ? 'Ayer'
    : fecha.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: fecha.getFullYear() === hoy.getFullYear() ? undefined : 'numeric' });
  const filas = grupos.flat().filter((f) => !f.anulada);
  const total = filas.reduce((suma, f) => suma + f.cantidad * f.precioUnitario, 0);
  const cantidad = grupos.filter((g) => !g.every((f) => f.anulada)).length;
  return `
    <li class="ventas-dia">
      <h3 class="ventas-dia__fecha">${esc(texto)}</h3>
      <span class="ventas-dia__total">${cantidad} ${cantidad === 1 ? 'venta' : 'ventas'} · ${formatearPrecio(total)}</span>
    </li>`;
}

/** Una venta del listado, con todos sus productos. */
function ventaHtml(filas) {
  const [primera] = filas;
  const anulada = filas.every((f) => f.anulada);
  const hora = new Date(primera.fecha).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  // Los productos dados de baja no suman (salvo que esté anulada entera, para ver cuánto era)
  const total = filas.filter((f) => anulada || !f.anulada).reduce((suma, f) => suma + f.cantidad * f.precioUnitario, 0);
  const extra = [primera.cliente, primera.nota].filter(Boolean).map(esc);
  const varios = filas.length > 1;
  return `
    <li class="venta${anulada ? ' venta--anulada' : ''}">
      <div class="venta__cabecera">
        <span class="venta__hora">${hora}</span>
        <span class="venta__medio${primera.medioPago === PENDIENTE ? ' venta__medio--pendiente' : ''}">${esc(primera.medioPago || SIN_MEDIO)}</span>
        ${anulada ? '<span class="venta__estado">Anulada</span>' : ''}
        <strong class="venta__total">${formatearPrecio(total)}</strong>
      </div>
      <ul class="venta__productos">
        ${filas.map((f) => `
          <li class="venta__producto${f.anulada && !anulada ? ' venta__producto--baja' : ''}">
            <span class="venta__producto-nombre">
              <span class="venta__cantidad">${f.cantidad} ×</span>
              ${esc(f.productoNombre)}${f.varianteNombre ? ` <small>(${esc(f.varianteNombre)})</small>` : ''}
              ${f.varianteId || f.varianteNombre ? '' : '<span class="venta__libre">Ítem libre</span>'}
            </span>
            <span class="venta__producto-precio">
              ${varios ? formatearPrecio(f.cantidad * f.precioUnitario) : `${formatearPrecio(f.precioUnitario)} c/u`}
              ${!varios || anulada ? '' : f.anulada
                ? '<small>Dado de baja</small>'
                : `<button type="button" class="boton-texto boton-texto--peligro" data-anular-fila="${esc(f.id)}">Dar de baja</button>`}
            </span>
          </li>`).join('')}
      </ul>
      ${extra.length ? `<p class="venta__extra">${extra.join(' · ')}</p>` : ''}
      ${anulada ? '' : `
        <div class="venta__acciones">
          <button type="button" class="boton-texto" data-editar="${esc(claveVenta(primera))}">Editar</button>
          <button type="button" class="boton-texto boton-texto--peligro" data-anular="${esc(claveVenta(primera))}">${varios ? 'Anular toda' : 'Anular'}</button>
        </div>`}
    </li>`;
}
