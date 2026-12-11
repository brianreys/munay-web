/**
 * Historial de cambios. Ruta: #/historial
 *
 * Quién cambió qué y cuándo: productos, variantes (precio, stock), fotos,
 * categorías, portada, apariencia y ventas. Lo llena la base de datos sola
 * (tabla `registro_cambios`, migración 05), así que también aparecen los
 * cambios hechos desde otro dispositivo.
 */

import { formatearPrecio } from '../../js/utilidades/formato.js';
import { esc } from '../../js/utilidades/html.js';
import { textoPlano } from '../../js/utilidades/texto-enriquecido.js';

const POR_PAGINA = 100;

const TABLAS = {
  productos: 'Productos',
  variantes: 'Precios y stock',
  fotos: 'Fotos',
  categorias: 'Categorías',
  portada: 'Portada',
  ajustes: 'Apariencia y secciones',
  ventas: 'Ventas',
};

const CAMPOS = {
  nombre: 'Nombre',
  descripcion: 'Descripción',
  etiqueta_variante: 'Nombre de las opciones',
  estado: 'Estado',
  destacado: 'Destacado',
  slug: 'Enlace',
  precio: 'Precio',
  en_stock: 'En stock',
  cantidad: 'Stock',
  visible: 'Visible',
  orden: 'Posición',
  en_menu: 'En el menú',
  padre_id: 'Categoría principal',
  alt: 'Descripción de la foto',
  variante_id: 'Variante de la foto',
  ruta: 'Archivo de la foto',
  ruta_movil: 'Foto de celular',
  ruta_mini: 'Miniatura',
  titulo: 'Título',
  subtitulo: 'Subtítulo',
  enlace: 'Botón lleva a',
  texto_boton: 'Texto del botón',
  activa: 'Activa',
  color_texto: 'Color de la letra',
  estilo: 'Estilo',
  valor: 'Valor',
  anulada: 'Anulada',
  medio_pago: 'Medio de pago',
  cliente: 'Cliente',
  nota: 'Nota',
  precio_unitario: 'Precio por unidad',
  color: 'Color',
  encuadre: 'Encuadre de la foto',
  // Modo demo (colores)
  color_fondo: 'Fondo',
  color_encabezado: 'Encabezado',
  color_encabezado_texto: 'Letra del encabezado',
  tipografia: 'Tipografía',
  fondos_secciones: 'Fondos de secciones',
};

/** Ajustes de la tabla `ajustes`, por clave. */
const AJUSTES = {
  color_fondo: 'Color de fondo',
  color_encabezado: 'Color del encabezado',
  color_texto: 'Color de la letra',
  color_encabezado_texto: 'Letra del encabezado',
  tipografia: 'Tipografía',
  fondos_secciones: 'Fondos de cada sección',
  paleta: 'Paleta de colores',
  secciones_inferiores: 'Secciones de la página de inicio',
  sobre_munay: 'Sobre Munay',
  orden_productos: 'Orden de los productos',
  orden_destacados: 'Orden de los destacados',
  enlaces_anteriores: 'Enlaces de productos',
};

/** Campos que no aportan al leer el historial. */
const OCULTOS = new Set(['id', 'producto_id', 'creado_en', 'creado_por', 'actualizado_en', 'slugs_anteriores', 'ruta_original', 'ruta_original_movil']);

/** El modo demo anota los campos como en el código (enStock): se pasan al nombre de la base (en_stock). */
const aBase = (campo) => campo.replace(/[A-Z]/g, (letra) => `_${letra.toLowerCase()}`);

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaHistorial({ contenedor, repositorio }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';

  let entradas;
  try {
    entradas = await repositorio.listarHistorial({ limite: POR_PAGINA });
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudo cargar el historial: ${esc(error.message)}</p>`;
    return {};
  }
  let hayMas = entradas.length === POR_PAGINA;
  const filtros = { tabla: '', usuario: '', busqueda: '' };

  contenedor.innerHTML = `
    <div class="admin-titulo">
      <h1>Historial</h1>
    </div>
    <p class="panel__ayuda">Quién cambió qué y cuándo. Se anota solo, también lo que se hace desde otro dispositivo.</p>

    <div class="ventas-filtros historial-filtros">
      <label class="campo">
        <span class="visualmente-oculto">Buscar</span>
        <input class="campo__control" type="search" placeholder="Buscar producto, categoría…" data-buscar />
      </label>
      <label class="campo">
        <span class="visualmente-oculto">Qué</span>
        <select class="campo__control" data-tabla>
          <option value="">Todo</option>
          ${Object.entries(TABLAS).map(([id, texto]) => `<option value="${id}">${texto}</option>`).join('')}
        </select>
      </label>
      <label class="campo">
        <span class="visualmente-oculto">Quién</span>
        <select class="campo__control" data-usuario></select>
      </label>
    </div>

    <div data-lista></div>
    <button type="button" class="boton boton--contorno boton--chico" data-mas hidden>Ver cambios anteriores</button>`;

  const lista = contenedor.querySelector('[data-lista]');
  const botonMas = contenedor.querySelector('[data-mas]');
  const selectorUsuario = contenedor.querySelector('[data-usuario]');

  function pintarUsuarios() {
    const usuarios = [...new Set(entradas.map((e) => e.usuario || 'Sistema'))].sort();
    selectorUsuario.innerHTML = `<option value="">Todas las personas</option>${usuarios
      .map((u) => `<option ${u === filtros.usuario ? 'selected' : ''}>${esc(u)}</option>`).join('')}`;
  }

  function pintar() {
    const texto = filtros.busqueda.toLowerCase();
    const visibles = entradas.filter((e) =>
      (!filtros.tabla || e.tabla === filtros.tabla) &&
      (!filtros.usuario || (e.usuario || 'Sistema') === filtros.usuario) &&
      (!texto || `${e.contexto} ${AJUSTES[e.contexto] ?? ''}`.toLowerCase().includes(texto)));

    if (!visibles.length) {
      lista.innerHTML = `<p class="vacio">${entradas.length ? 'Ningún cambio coincide con los filtros.' : 'Todavía no hay cambios anotados.'}</p>`;
    } else {
      // Agrupados por día.
      const dias = new Map();
      for (const entrada of visibles) {
        const dia = new Date(entrada.fecha).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        if (!dias.has(dia)) dias.set(dia, []);
        dias.get(dia).push(entrada);
      }
      lista.innerHTML = [...dias].map(([dia, del]) => `
        <section class="historial-dia">
          <h2 class="historial-dia__titulo">${esc(dia)}</h2>
          <ul class="historial">${del.map(entradaHtml).join('')}</ul>
        </section>`).join('');
    }
    botonMas.hidden = !hayMas;
  }

  const control = new AbortController();
  const { signal } = control;

  contenedor.querySelector('[data-buscar]').addEventListener('input', (e) => {
    filtros.busqueda = e.target.value.trim();
    pintar();
  }, { signal });
  contenedor.querySelector('[data-tabla]').addEventListener('change', (e) => {
    filtros.tabla = e.target.value;
    pintar();
  }, { signal });
  selectorUsuario.addEventListener('change', (e) => {
    filtros.usuario = e.target.value;
    pintar();
  }, { signal });
  botonMas.addEventListener('click', async () => {
    botonMas.disabled = true;
    try {
      const mas = await repositorio.listarHistorial({ antesDe: entradas.at(-1).id, limite: POR_PAGINA });
      entradas = [...entradas, ...mas];
      hayMas = mas.length === POR_PAGINA;
      pintarUsuarios();
      pintar();
    } finally {
      botonMas.disabled = false;
    }
  }, { signal });

  pintarUsuarios();
  pintar();
  return { limpiar: () => control.abort() };
}

/* -------------------------------------------------------------------------- */
/* Cómo se lee cada cambio                                                    */
/* -------------------------------------------------------------------------- */

/** Una entrada: "Fiore · 14:32 — Cambió Collar Cuarzo · Solo" y debajo los campos. */
export function entradaHtml(entrada) {
  const hora = new Date(entrada.fecha).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  const cambios = entrada.accion === 'cambio' ? camposCambiados(entrada) : [];
  return `
    <li class="historial__entrada historial__entrada--${esc(entrada.accion)}">
      <div class="historial__cabecera">
        <span class="historial__quien">${esc(entrada.usuario || 'Sistema')} · ${hora}</span>
        <span class="historial__que">${esc(titulo(entrada))}</span>
      </div>
      ${cambios.length ? `<ul class="historial__campos">${cambios.map((c) => `<li>${c}</li>`).join('')}</ul>` : ''}
    </li>`;
}

/** Frase principal de la entrada. */
export function titulo({ tabla, accion, contexto, despues }) {
  const nombre = tabla === 'ajustes' ? (AJUSTES[contexto] ?? contexto) : contexto;
  if (tabla === 'ventas' && accion === 'alta') {
    const cantidad = despues?.cantidad ?? '';
    return `Registró una venta: ${cantidad ? `${cantidad} × ` : ''}${nombre}`;
  }
  if (tabla === 'ventas' && despues?.anulada === true) return `Anuló una venta: ${nombre}`;

  const que = {
    productos: 'el producto',
    variantes: 'la variante',
    fotos: 'una foto de',
    categorias: 'la categoría',
    portada: 'la portada',
    ajustes: '',
    ventas: 'la venta',
  }[tabla] ?? '';
  const verbo = { alta: 'Agregó', baja: 'Eliminó', cambio: 'Cambió' }[accion];
  return [verbo, que, nombre].filter(Boolean).join(' ').replace('la portada Portada', 'la portada');
}

/** "Precio: $10.000 → $11.000", uno por campo cambiado. */
export function camposCambiados({ antes, despues }) {
  return Object.keys(despues ?? {})
    .filter((campo) => !OCULTOS.has(aBase(campo)))
    .map((campo) => {
      const clave = aBase(campo);
      const etiqueta = CAMPOS[clave] ?? clave;
      return `${esc(etiqueta)}: ${esc(valorLegible(clave, antes?.[campo]))} → <strong>${esc(valorLegible(clave, despues[campo]))}</strong>`;
    });
}

function valorLegible(campo, valor) {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if ((campo === 'precio' || campo === 'precio_unitario') && !Number.isNaN(Number(valor))) return formatearPrecio(Number(valor));
  if (campo === 'cantidad') return `${valor} u.`;
  if (campo === 'ruta' || campo === 'ruta_movil' || campo === 'ruta_mini') return 'archivo nuevo';
  if (typeof valor === 'object') return Array.isArray(valor) ? `${valor.length} elementos` : 'cambió';
  const texto = campo === 'descripcion' || campo === 'texto' ? textoPlano(String(valor)) : String(valor);
  return texto.length > 80 ? `${texto.slice(0, 77)}…` : texto;
}
