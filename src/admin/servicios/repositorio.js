/**
 * Repositorio del panel: punto único de acceso a los datos para escribir.
 *
 * Elige la implementación según la configuración:
 *  - Supabase configurado (.env.local) → repositorio-supabase.js
 *  - Sin configurar                    → repositorio-demo.js (localStorage)
 *
 * Ambas implementaciones exponen exactamente las mismas funciones:
 *
 *   modo                                  'demo' | 'supabase'
 *   obtenerUsuario()                      → { email, nombre } | null
 *   iniciarSesion(email, clave)           → { email, nombre }
 *   cerrarSesion()
 *   pedirRecuperacion(email)              → manda el email para elegir otra contraseña
 *   cambiarClave(clave)                   → contraseña nueva (después del link del email)
 *   listarCategorias()                    → Categoria[]
 *   listarProductos()                     → Producto[] (incluye ocultos; con `actualizadoEn` y
 *                                           `codigo`, el ID de producto 1, 2, 3…)
 *   guardarProducto(producto)             → crea o actualiza todo el producto "todo o nada"
 *                                           → { actualizadoEn }. Si `producto.actualizadoEn`
 *                                           ya no coincide (otro lo cambió), falla sin pisar.
 *   guardarMiniatura(productoId, fotoId, blob) → miniatura de una foto ya guardada
 *   ajustarPrecios({ categoriaId, tipo, valor, redondeo }) → precios en lote; devuelve
 *                                           cuántas variantes cambiaron
 *   actualizarProducto(id, { estado })    → cambio rápido desde la lista
 *   actualizarVariante(id, { enStock })   → cambio rápido desde la lista
 *   eliminarProducto(producto)
 *   guardarCategorias(categorias)         → crea o actualiza (nombre, orden, menú)
 *   eliminarCategoria(id)                 → también borra sus subcategorías
 *   listarPortada()                       → Diapositiva[] (incluye inactivas)
 *   guardarPortada(diapositivas)          → reemplaza todas (sube fotos nuevas:
 *                                           `archivo` escritorio, `archivoMovil` celular)
 *   obtenerColores()                      → { colorFondo, colorEncabezado, colorTexto, tipografia }
 *   guardarColores(colores)
 *   obtenerPaleta() / guardarPaleta(lista) → colores propios (#rrggbb) de la paleta
 *   obtenerOrden()                        → { productos, destacados }: ids en el orden elegido
 *   guardarOrden({ productos?, destacados? }) → guarda solo la lista que venga
 *   cambiarEnlaces(cambios)               → [{ id, slugViejo, slugNuevo }]: cambia el enlace
 *                                           de esos productos y anota los viejos para que
 *                                           sigan funcionando (ver servicios/enlaces-anteriores.js)
 *   listarSecciones()                     → secciones inferiores { id, url, titulo, enlace, activa }
 *   obtenerEstiloSecciones()              → { vertical, horizontal, tamano, color } del texto, igual para todas
 *   guardarSecciones(lista, estilo)       → reemplaza todas (sube fotos nuevas: `archivo`)
 *   obtenerSobre()                        → sección "Sobre Munay" { sobretitulo, titulo, texto, posicion,
 *                                           fotoPara, ruta, url, rutaMovil, urlMovil }
 *   guardarSobre({ sobretitulo, titulo, texto, posicion, alineacionTitulo, fotoPara, ruta, archivo,
 *                  rutaMovil, archivoMovil })
 *                                         → `archivo`/`archivoMovil` = foto nueva; ruta null sin
 *                                           archivo = sin foto (la de celular, solo con foto de fondo)
 *   listarVentas({ desde, hasta })        → Venta[] del período (las más nuevas primero)
 *   registrarVenta({ varianteId, cantidad, precioUnitario, nota, medioPago, cliente })
 *                                         → descuenta el stock (si la variante lo cuenta)
 *   anularVenta(id)                       → devuelve las unidades al stock
 *   listarPedidos()                       → Pedido[] online, los más nuevos primero (con `avisos`:
 *                                           los emails que ya salieron)
 *   cambiarEstadoPedido(id, estado, seguimiento) → solo pedidos pagados; no toca stock ni ventas
 *   cerrarDevolucion(id)                  → de «Para revisar» a «Devuelto»: anula la venta (migración 15)
 *   recibirDevolucion(id)                 → suma al stock las piezas devueltas que estaban pendientes
 *   cobrarPedido(id, medio, entregado)    → pedido a cobrar: le pone el medio real a la venta
 *   cancelarPedido(id)                    → pedido a cobrar: anula la venta y devuelve las piezas
 *   avisarPedido(pedido, { repetir })     → email del estado actual a quien compró; false = ya
 *                                           había salido
 *   editarPedido(pedido, datos)           → solo lo que cambia: nombre, documento, email, telefono y
 *                                           direccion (o calle, numero y piso si hay `domicilio`).
 *                                           Con el envío creado, solo el email
 *   gestionarEnvio(pedido, hacer)         → envío en Zipnova. "crear" (descuenta del saldo) y
 *                                           "actualizar" → { guia }; "etiqueta" → { etiqueta,
 *                                           documento } en base64
 *   listarHistorial({ antesDe, limite })  → cambios, los más nuevos primero
 *   migracionesAplicadas()                → números de migración ejecutados (null = sin registro)
 *
 * Variantes: `cantidad` es un número de unidades, o null = "sin contar"
 * (funciona solo con En stock / Sin stock). Con número, "en stock" = cantidad > 0.
 *
 * Forma de un Producto: igual a la de `src/datos/catalogo-demo.js`. Las fotos
 * nuevas traen además `archivo` (Blob optimizado) y todavía no tienen `ruta`.
 */

import { supabaseConfigurado } from '../../js/servicios/supabase-cliente.js';
import * as repositorioDemo from './repositorio-demo.js';
import * as repositorioSupabase from './repositorio-supabase.js';

export const repositorio = supabaseConfigurado ? repositorioSupabase : repositorioDemo;
