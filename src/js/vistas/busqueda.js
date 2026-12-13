/**
 * Resultados del buscador del encabezado. Ruta: #/buscar/<texto>
 *
 * Busca en el nombre, la descripción y los nombres de las variantes de los
 * productos publicados, sin importar mayúsculas ni tildes ("onix" encuentra
 * "Ónix"). Si se escriben varias palabras, cada una tiene que aparecer.
 */

import { activarRotacionDeFotos } from '../componentes/rotacion-fotos.js';
import { grillaHtml } from '../componentes/tarjeta.js';
import { tarjetasDeProductos } from '../servicios/catalogo.js';
import { esc } from '../utilidades/html.js';
import { productosDeInicio } from './inicio.js';
import { textoPlano } from '../utilidades/texto-enriquecido.js';
import { medirBusqueda } from '../servicios/medicion.js';

/** @type {import('../router.js').Vista} */
export function vistaBusqueda({ contenedor, catalogo, parametros }) {
  const texto = decodeURIComponent(parametros[0] ?? '').trim();
  const palabras = normalizar(texto).split(/\s+/).filter(Boolean);

  const resultados = catalogo.productos.filter((producto) => {
    const contenido = normalizar(
      [producto.nombre, textoPlano(producto.descripcion), ...producto.variantes.map((v) => v.nombre)].join(' '),
    );
    return palabras.every((palabra) => contenido.includes(palabra));
  });

  // El campo del encabezado muestra lo que se buscó (ej: al volver atrás).
  medirBusqueda(texto);
  const campo = document.getElementById('buscador-productos');
  if (campo) campo.value = texto;

  contenedor.innerHTML = `
    <section class="seccion contenedor">
      <header class="seccion__encabezado">
        <p class="sobretitulo">Búsqueda</p>
        <h1 class="seccion__titulo">“${esc(texto)}”</h1>
        <p class="seccion__conteo">${resultados.length} ${resultados.length === 1 ? 'pieza' : 'piezas'}</p>
      </header>
      ${resultados.length ? grillaHtml(tarjetasDeProductos(resultados)) : sinResultadosHtml(catalogo)}
    </section>`;

  return {
    titulo: `Buscar “${texto}” · Munay`,
    seccion: 'productos',
    limpiar: activarRotacionDeFotos(contenedor),
  };
}

/**
 * Sin resultados: el aviso y, debajo, los mismos productos destacados de la
 * página de inicio, con su "Ver más".
 */
function sinResultadosHtml(catalogo) {
  const destacados = productosDeInicio(catalogo.productos, catalogo.ordenDestacados);
  const hayMas = catalogo.productos.length > destacados.length;
  return `
    <div class="vacio">
      <p class="vacio__titulo">No encontramos piezas con esa búsqueda</p>
      <p>Probá con otra palabra o mirá estos productos destacados.</p>
    </div>
    ${grillaHtml(tarjetasDeProductos(destacados))}
    ${hayMas ? '<p class="seccion__accion"><a class="boton boton--contorno" href="#/productos">Ver más</a></p>' : ''}`;
}

/** Minúsculas y sin tildes, para comparar textos. */
function normalizar(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
