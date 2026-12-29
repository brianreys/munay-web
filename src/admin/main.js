/**
 * Punto de entrada del panel de administración (admin.html).
 *
 * 0. Aplica la misma apariencia que la web (colores, letra y tipografía
 *    elegidos en la pestaña Colores), así el panel se ve igual que el sitio.
 * 1. Verifica si hay una sesión iniciada (en modo demo siempre la hay).
 *    Si se llegó desde el link de "¿Olvidaste tu contraseña?" (?recuperar=1),
 *    primero se elige la contraseña nueva.
 * 2. Sin sesión → pantalla de login.
 * 3. Con sesión → estructura del panel + router, y aviso si falta ejecutar
 *    alguna migración de la base de datos.
 */

import '../estilos/base.css';
import './estilos/admin.css';

import { aplicarColores, aplicarColoresRecordados, recordarColores } from '../js/servicios/apariencia.js';
import { PAGOS_ACTIVOS } from '../js/servicios/pagos.js';
import { esc } from '../js/utilidades/html.js';
import { mostrarAviso } from './componentes/avisos.js';
import { iniciarRouterAdmin } from './router.js';
import { migracionesPendientes } from './servicios/migraciones.js';
import { repositorio } from './servicios/repositorio.js';
import { vistaLogin, vistaNuevaClave } from './vistas/login.js';

const raiz = document.getElementById('admin');

/**
 * Apariencia compartida con la web. Primero la última vista en este navegador
 * (sin parpadeo) y después la guardada, que se puede leer aun sin iniciar sesión.
 */
function aplicarApariencia() {
  aplicarColoresRecordados();
  repositorio
    .obtenerColores()
    .then((valores) => {
      aplicarColores(valores);
      recordarColores(valores);
    })
    .catch(() => {
      // Sin conexión o sin la tabla de ajustes: quedan los colores de marca.
    });
}

/** true si se llegó desde el link del email para recuperar la contraseña. */
const vieneDeRecuperar = new URLSearchParams(window.location.search).has('recuperar');
/** Supabase manda el error en la dirección si el link venció o ya se usó. */
const errorDelLink = /error_code=|error=/.test(window.location.hash);

/** Saca ?recuperar=1 y los datos del link de la dirección (sin recargar). */
function limpiarDireccion() {
  history.replaceState(null, '', `${window.location.pathname}#/`);
}

async function iniciar() {
  aplicarApariencia();

  let usuario = null;
  try {
    usuario = await repositorio.obtenerUsuario();
  } catch (error) {
    mostrarAviso(error.message, 'error');
  }

  if (vieneDeRecuperar) {
    limpiarDireccion();
    if (usuario && !errorDelLink) {
      vistaNuevaClave(raiz, {
        repositorio,
        alTerminar: () => {
          mostrarAviso('Contraseña cambiada.');
          arrancarPanel(usuario);
        },
      });
      return;
    }
    vistaLogin(raiz, {
      repositorio,
      alIngresar: arrancarPanel,
      aviso: 'El link para cambiar la contraseña venció o ya se usó. Pedí uno nuevo con "¿Olvidaste tu contraseña?".',
    });
    return;
  }

  if (usuario) arrancarPanel(usuario);
  else vistaLogin(raiz, { repositorio, alIngresar: arrancarPanel });
}

/** Aviso fijo arriba del panel si la base no tiene todas las migraciones. */
async function avisarMigraciones() {
  try {
    const { archivos, sinRegistro } = migracionesPendientes(await repositorio.migracionesAplicadas());
    if (!archivos.length) return;
    const aviso = document.createElement('div');
    aviso.className = 'aviso-migraciones';
    aviso.setAttribute('role', 'alert');
    aviso.innerHTML = `
      <strong>Falta actualizar la base de datos.</strong>
      Ejecutá en Supabase → SQL Editor, en orden: ${archivos.map((a) => `<code>${esc(a)}</code>`).join(', ')}
      ${sinRegistro ? ' (y cualquier migración anterior que no hayas corrido)' : ''}.
      Hasta entonces, algunas partes del panel pueden fallar. Ver docs/SUPABASE.md.`;
    raiz.prepend(aviso);
  } catch {
    // Sin conexión: no se puede saber; el resto del panel ya avisa si algo falla.
  }
}

async function arrancarPanel(usuario) {
  raiz.innerHTML = `
    ${repositorio.modo === 'demo' ? avisoDemoHtml() : ''}
    <header class="admin-encabezado">
      <a href="#/" class="logo logo--admin">munay.<span>admin</span></a>
      <nav class="admin-encabezado__acciones" aria-label="Cuenta">
        <a href="${import.meta.env.BASE_URL}" target="_blank" rel="noopener">Ver la web</a>
        ${repositorio.modo === 'supabase'
          ? `<button type="button" data-salir title="${esc(usuario.email)}">Salir</button>`
          : ''}
      </nav>
    </header>
    <nav class="admin-pestanas" aria-label="Secciones del panel">
      <a href="#/" data-seccion="productos">Productos</a>
      <a href="#/ventas" data-seccion="ventas">Ventas</a>
      ${PAGOS_ACTIVOS ? '<a href="#/pedidos" data-seccion="pedidos">Pedidos</a>' : ''}
      <a href="#/categorias" data-seccion="categorias">Categorías</a>
      <a href="#/portada" data-seccion="portada">Portada</a>
      <a href="#/secciones" data-seccion="secciones">Secciones</a>
      <a href="#/sobre" data-seccion="sobre">Sobre Munay</a>
      <a href="#/compra" data-seccion="compra">Info de compra</a>
      <a href="#/colores" data-seccion="colores">Colores</a>
      <a href="#/historial" data-seccion="historial">Historial</a>
    </nav>
    <main id="vista" class="admin-vista" tabindex="-1"></main>
  `;

  // Marca la pestaña de la sección actual (el editor cuenta como "Productos").
  const marcarSeccion = () => {
    const ruta = window.location.hash.replace(/^#\/?/, '').split('/')[0];
    const actual = ['ventas', 'pedidos', 'categorias', 'portada', 'secciones', 'sobre', 'compra', 'colores', 'historial'].includes(ruta) ? ruta : 'productos';
    raiz.querySelectorAll('[data-seccion]').forEach((enlace) => {
      if (enlace.dataset.seccion === actual) enlace.setAttribute('aria-current', 'page');
      else enlace.removeAttribute('aria-current');
    });
  };
  window.addEventListener('hashchange', marcarSeccion);
  marcarSeccion();

  raiz.querySelector('[data-salir]')?.addEventListener('click', async () => {
    await repositorio.cerrarSesion();
    window.location.reload();
  });

  raiz.querySelector('[data-restablecer]')?.addEventListener('click', () => {
    if (!confirm('¿Descartar todos los cambios del modo demo y volver a los datos de ejemplo?')) return;
    repositorio.restablecer();
    window.location.hash = '#/';
    window.location.reload();
  });

  // Cada vista carga sus propios datos (así ven siempre las categorías al día).
  iniciarRouterAdmin({ contenedor: raiz.querySelector('#vista'), repositorio });
  avisarMigraciones();
}

function avisoDemoHtml() {
  return `
    <p class="aviso-demo">
      <strong>Modo demo:</strong> los cambios se guardan solo en este navegador.
      <button type="button" data-restablecer>Restablecer datos de ejemplo</button>
    </p>`;
}

iniciar();
