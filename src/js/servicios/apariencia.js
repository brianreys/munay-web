/**
 * Apariencia editable del sitio (pestaña "Colores" del panel): colores de
 * fondo, encabezado y letra, la tipografía del texto y el fondo de cada
 * sección de la página de inicio.
 *
 * Se guarda en la tabla `ajustes` de Supabase (o en el modo demo) y la web la
 * aplica reemplazando variables CSS de `estilos/base.css`. El color de la
 * letra del encabezado se puede elegir; si no, se pone solo: beige sobre
 * fondos oscuros y chocolate sobre fondos claros, para que siempre se lea.
 *
 * La tipografía de la marca (la de "munay.") no se puede cambiar: es solo
 * para el logo. La elegible es la de todo lo demás (títulos y texto).
 *
 * Para que no "parpadeen" los valores de marca en cada visita, el último
 * valor se recuerda en el navegador y se aplica antes de cargar los datos.
 */

/** Valores de marca: los que se usan por defecto. */
export const COLORES_MARCA = {
  colorFondo: '#e4ccbf',
  colorEncabezado: '#63382c',
  colorTexto: '#63382c',
  colorEncabezadoTexto: null, // null = automática (beige o chocolate, la que mejor se lea)
  tipografia: 'Jost',
};

/** Atajos fijos para elegir rápido en el panel (además, los que se agregan con "+"). */
export const PALETA_MARCA = [
  { nombre: 'Beige', valor: '#e4ccbf' },
  { nombre: 'Beige claro', valor: '#ecdcd2' },
  { nombre: 'Chocolate', valor: '#63382c' },
  { nombre: 'Terracota', valor: '#93341d' },
  { nombre: 'Blanco', valor: '#ffffff' },
];

/**
 * Tipografías disponibles (Google Fonts). `pesos` son los grosores que se
 * descargan: 300 texto, 400 títulos, 500 botones y destacados.
 */
export const TIPOGRAFIAS = [
  { nombre: 'Jost', pesos: '300;400;500;600' }, // 600: nombre y precio del producto
  { nombre: 'Montserrat', pesos: '300;400;500' },
  { nombre: 'Lato', pesos: '300;400;700' },
  { nombre: 'Poppins', pesos: '300;400;500' },
  { nombre: 'Raleway', pesos: '300;400;500' },
  { nombre: 'Nunito Sans', pesos: '300;400;600' },
  { nombre: 'Work Sans', pesos: '300;400;500' },
  { nombre: 'Josefin Sans', pesos: '300;400;600' },
  { nombre: 'DM Sans', pesos: '300;400;500' },
  { nombre: 'Quicksand', pesos: '300;400;500' },
];

/**
 * Secciones de la página con fondo propio. Sin color elegido, cada una queda
 * como siempre (`porDefecto`: 'fondo' = el fondo de la página).
 */
export const SECCIONES_FONDO = [
  { id: 'coleccion', nombre: 'Colección (productos)', porDefecto: 'fondo' },
  { id: 'mosaicos', nombre: 'Secciones (mosaicos)', porDefecto: 'fondo' },
  { id: 'sobre', nombre: 'Sobre Munay', porDefecto: 'fondo-claro' },
  { id: 'contacto', nombre: 'Contacto', porDefecto: 'fondo' },
  { id: 'pie', nombre: 'Pie de página', porDefecto: 'chocolate' },
];

/** Clave de cada valor en la tabla `ajustes`. */
export const CLAVES_AJUSTES = {
  colorFondo: 'color_fondo',
  colorEncabezado: 'color_encabezado',
  colorTexto: 'color_texto',
  colorEncabezadoTexto: 'color_encabezado_texto',
  tipografia: 'tipografia',
  fondosSecciones: 'fondos_secciones', // JSON { coleccion: '#rrggbb', ... }
};

/** Clave de la paleta propia (colores agregados con "+" en el panel). */
export const CLAVE_PALETA = 'paleta';

const TEXTO_CLARO = '#e4ccbf';
const TEXTO_OSCURO = '#63382c';
const CLAVE_RECORDADA = 'munay-colores';

/** true si es un color en formato #rrggbb. */
export function esColorValido(valor) {
  return /^#[0-9a-f]{6}$/i.test(valor ?? '');
}

/** URL de Google Fonts para una tipografía de la lista. */
export function urlTipografia(nombre) {
  const fuente = TIPOGRAFIAS.find((t) => t.nombre === nombre) ?? TIPOGRAFIAS[0];
  return `https://fonts.googleapis.com/css2?family=${fuente.nombre.replaceAll(' ', '+')}:wght@${fuente.pesos}&display=swap`;
}

/** Completa los valores que falten (o sean inválidos) con los de marca. */
export function normalizarColores(valores = {}) {
  const color = (campo) =>
    esColorValido(valores[campo]) ? valores[campo].toLowerCase() : COLORES_MARCA[campo];
  return {
    colorFondo: color('colorFondo'),
    colorEncabezado: color('colorEncabezado'),
    colorTexto: color('colorTexto'),
    colorEncabezadoTexto: color('colorEncabezadoTexto'),
    tipografia: TIPOGRAFIAS.some((t) => t.nombre === valores.tipografia)
      ? valores.tipografia
      : COLORES_MARCA.tipografia,
    fondosSecciones: normalizarFondos(valores.fondosSecciones),
  };
}

/** Deja solo los fondos de secciones conocidas y con color válido. Acepta el JSON guardado. */
function normalizarFondos(fondos) {
  let objeto = fondos;
  if (typeof fondos === 'string') {
    try {
      objeto = JSON.parse(fondos);
    } catch {
      objeto = {};
    }
  }
  return Object.fromEntries(
    SECCIONES_FONDO.filter((s) => esColorValido(objeto?.[s.id])).map((s) => [s.id, objeto[s.id].toLowerCase()]),
  );
}

/** Color que tiene una sección cuando no se eligió uno (para mostrarlo en el panel). */
export function fondoPorDefecto(seccion, { colorFondo }) {
  const tipo = SECCIONES_FONDO.find((s) => s.id === seccion)?.porDefecto;
  if (tipo === 'chocolate') return '#63382c';
  if (tipo === 'fondo-claro') return mezclar(colorFondo, '#ffffff', 0.7); // igual que --color-beige-claro
  return colorFondo;
}

/** Convierte las filas de la tabla `ajustes` ({ clave, valor }) en la apariencia. */
export function coloresDesdeFilas(filas = []) {
  const porClave = Object.fromEntries(filas.map((f) => [f.clave, f.valor]));
  return normalizarColores(
    Object.fromEntries(Object.entries(CLAVES_AJUSTES).map(([campo, clave]) => [campo, porClave[clave]])),
  );
}

/** Lee la paleta propia guardada en `ajustes` (lista de códigos #rrggbb). */
export function paletaDesdeFilas(filas = []) {
  const fila = filas.find((f) => f.clave === CLAVE_PALETA);
  try {
    // Desde la migración 05 la columna es JSON (llega como lista); antes, texto.
    const valor = fila?.valor ?? [];
    const lista = typeof valor === 'string' ? JSON.parse(valor) : valor;
    return Array.isArray(lista) ? lista.filter(esColorValido) : [];
  } catch {
    return [];
  }
}

/**
 * Contraste entre dos colores según WCAG (1 = nada, 21 = máximo).
 * Para texto común se recomienda 4.5 o más.
 */
export function contraste(colorA, colorB) {
  const [claro, oscuro] = [luminancia(colorA), luminancia(colorB)].sort((a, b) => b - a);
  return (claro + 0.05) / (oscuro + 0.05);
}

/** Color de letra que mejor se lee sobre un fondo dado. */
export function textoSobre(fondo) {
  return contraste(fondo, TEXTO_CLARO) >= contraste(fondo, TEXTO_OSCURO) ? TEXTO_CLARO : TEXTO_OSCURO;
}

/** true si la letra se lee bien sobre el fondo (WCAG AA). */
export function fondoLegible(colorFondo, colorTexto = TEXTO_OSCURO) {
  return contraste(colorFondo, colorTexto) >= 4.5;
}

/**
 * Aplica la apariencia como variables CSS. Por defecto a toda la página; el
 * panel lo usa sobre un elemento para la vista previa.
 * @param {{ colorFondo?: string, colorEncabezado?: string, colorTexto?: string, tipografia?: string }} valores
 * @param {HTMLElement} [raiz]
 */
export function aplicarColores(valores, raiz = document.documentElement) {
  const { colorFondo, colorEncabezado, colorEncabezadoTexto, colorTexto, tipografia } = normalizarColores(valores);
  raiz.style.setProperty('--color-fondo', colorFondo);
  raiz.style.setProperty('--color-encabezado', colorEncabezado);
  raiz.style.setProperty('--color-encabezado-texto', colorEncabezadoTexto ?? textoSobre(colorEncabezado));
  raiz.style.setProperty('--color-texto', colorTexto);
  // El texto secundario se deriva de la letra elegida (con la de marca queda el del CSS).
  if (colorTexto === COLORES_MARCA.colorTexto) raiz.style.removeProperty('--color-texto-suave');
  else raiz.style.setProperty('--color-texto-suave', `color-mix(in srgb, ${colorTexto} 80%, ${colorFondo})`);

  cargarTipografia(tipografia);
  // Jost tiene una letra de respaldo ajustada (ver base.css) para que el texto no salte al cargar.
  const respaldo = tipografia === 'Jost' ? "'Jost respaldo', " : '';
  raiz.style.setProperty('--fuente-texto', `'${tipografia}', ${respaldo}system-ui, -apple-system, 'Segoe UI', sans-serif`);

  // Fondo de cada sección. La letra de la sección sigue siendo la elegida,
  // salvo que no se lea sobre ese fondo: ahí se usa beige o chocolate.
  const { fondosSecciones } = normalizarColores(valores);
  for (const { id } of SECCIONES_FONDO) {
    const fondo = fondosSecciones[id];
    if (fondo) {
      raiz.style.setProperty(`--fondo-${id}`, fondo);
      raiz.style.setProperty(`--texto-${id}`, fondoLegible(fondo, colorTexto) ? colorTexto : textoSobre(fondo));
    } else {
      raiz.style.removeProperty(`--fondo-${id}`);
      raiz.style.removeProperty(`--texto-${id}`);
    }
  }

  // Color de la barra del navegador en celulares.
  if (raiz === document.documentElement) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colorEncabezado);
  }
}

/**
 * Descarga una tipografía de Google Fonts si todavía no está en la página.
 * Jost viene incluida en el HTML.
 */
export function cargarTipografia(nombre) {
  if (nombre === 'Jost' || document.querySelector(`link[data-tipografia="${nombre}"]`)) return;
  const enlace = document.createElement('link');
  enlace.rel = 'stylesheet';
  enlace.href = urlTipografia(nombre);
  enlace.dataset.tipografia = nombre;
  document.head.append(enlace);
}

/** Aplica la última apariencia vista en este navegador (si hay). */
export function aplicarColoresRecordados() {
  try {
    const recordados = JSON.parse(localStorage.getItem(CLAVE_RECORDADA));
    if (recordados) aplicarColores(recordados);
  } catch {
    // Sin valores recordados: quedan los de marca del CSS.
  }
}

/** Recuerda la apariencia para la próxima visita. */
export function recordarColores(valores) {
  try {
    localStorage.setItem(CLAVE_RECORDADA, JSON.stringify(normalizarColores(valores)));
  } catch {
    // Navegador sin localStorage: no pasa nada, solo puede verse un parpadeo.
  }
}

/** Mezcla dos colores #rrggbb (proporción del primero entre 0 y 1). */
function mezclar(colorA, colorB, proporcion) {
  const canales = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [a, b] = [canales(colorA), canales(colorB)];
  return `#${a.map((c, i) => Math.round(c * proporcion + b[i] * (1 - proporcion)).toString(16).padStart(2, '0')).join('')}`;
}

function luminancia(hex) {
  const canales = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = canales.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
