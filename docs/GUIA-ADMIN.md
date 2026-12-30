# Guía del panel de administración

Guía de uso para las administradoras. No hace falta saber programar.

**Dirección:** `https://<tu-dominio>/admin.html`. En desarrollo es <http://localhost:5173/admin.html>.

> Conviene guardarla como acceso directo en la pantalla de inicio del celular (Compartir → "Agregar a inicio").

## Ingresar

Usá el email y la contraseña que se crearon en Supabase (ver [SUPABASE.md](SUPABASE.md)). La sesión queda abierta en ese dispositivo hasta tocar **Salir**.

**¿Olvidaste tu contraseña?** Tocá el enlace debajo de **Ingresar**, escribí tu email y abrí el link que te llega (revisá Spam). Te lleva al panel para elegir una contraseña nueva. El link sirve una sola vez y vence en una hora.

> Si arriba del panel aparece **"Falta actualizar la base de datos"**, hay que ejecutar en Supabase los archivos que nombra el aviso (ver [SUPABASE.md](SUPABASE.md), punto 6).

> En **modo demo** (sin Supabase configurado) no se pide login y los cambios se guardan solo en ese navegador. Sirve para practicar.

## Lista de productos

Es la pantalla principal. Desde acá, sin entrar a editar, podés:

| Querés… | Hacé esto |
| --- | --- |
| Que un producto **no se vea** en la web | Apagá el interruptor **Publicado** |
| Marcar una variante **sin stock** | Abrí **Stock** y apagá la variante. En la web aparece "Sin stock". |
| Buscar un producto | Escribí en el buscador |
| Ver solo ocultos o con faltantes | Tocá los filtros de arriba |
| Ver con stock, agotados o todos | Filtro **Con stock / Agotado / Todos**. Arranca en "Con stock". |
| Ver solo nombres y unidades | Vista **Lista** (a la derecha). **Tarjetas** vuelve a la vista con interruptores. |

Tocá el nombre o la foto de un producto para editarlo.

**Miniaturas:** al subir una foto, el panel guarda también una versión chica para las tarjetas del catálogo, que así cargan mucho más rápido en el celular. Si aparece el aviso *"N fotos no tienen miniatura"* (fotos subidas antes de este cambio), tocá **Generar miniaturas** una vez.

## Precios en lote

**Productos → Precios en lote.** Sirve para actualizar precios de muchos productos juntos.

1. **¿A qué productos?:** todos, una categoría (incluye sus subcategorías) o una subcategoría.
2. **Cambio:** **Aumentar** o **Bajar**, cuánto, y si es en **%** o en **$**.
3. **Redondear:** el precio nuevo se redondea al múltiplo elegido (por ejemplo, a $100: $19.260 → $19.300).
4. Revisá la **vista previa** (precio actual y nuevo de cada uno) y tocá **Aplicar cambio**.

Cambia todas las variantes de esos productos, también las de productos ocultos. Queda anotado en el **Historial**.

## Cargar un producto nuevo

1. **+ Nuevo producto**.
2. **Datos**
   - **Nombre:** por ejemplo "Collar Cuarzo Rosa". Con el nombre se arma el link del producto.
   - **Descripción:** materiales, medidas y cuidados. Cada renglón se muestra como un párrafo.
   - **¿Cómo se llaman las opciones?:** se deja "Opciones", salvo casos como las gorras, donde se elige "Color". Si necesitás otro nombre (por ejemplo "Largo"), elegí **+ Nueva categoría…** al final de la lista y escribilo. Desde ese momento aparece en la lista para los demás productos.
   - **Estado:** *Publicado* se ve en la web; *Oculto* no.
   - **Destacado:** el producto aparece en la **Colección de la página de inicio** (hasta 8) y primero en los listados. Si no hay ninguno destacado, en el inicio se muestran los más nuevos.
3. **Variantes:** cada opción que se puede comprar, con su **precio**.
   - Si hay una sola, dejala como "Único".
   - Para combos, agregá una variante por combinación: "Solo", "Con dije en soga", etc.
   - **Stock (unidades):** cuántas hay. Con un número, **En stock** se calcula solo: en 0 la web muestra "Sin stock". Vacío = "sin contar": se maneja a mano con el interruptor.
   - **En stock** apagado: se muestra "Sin stock".
   - **Visible** apagado: esa opción y sus fotos desaparecen de la web.
4. **Fotos:** tocá **+ Agregar fotos**. En el celular se puede elegir de la galería o sacar la foto en el momento. Para cada foto:
   - **Variante que muestra:** por ejemplo, la foto del collar con dije va en "Con dije". Si la foto sirve para todas, dejá "General".
   - **Categorías:** marcá dónde tiene que aparecer, por ejemplo *Collares* y *Dijes*. Al marcar una categoría se despliegan sus subcategorías (*Escallas*, *Donas*…), que son **opcionales**. Si no marcás ninguna, la foto aparece solo en la categoría general. **Soga** no aparece en el menú de la web, pero queda guardada para filtros futuros.
   - **+ Nueva categoría / + Subcategoría:** si falta una sección, creala ahí mismo. Se guarda en el momento y la foto queda marcada en ella.
   - **Copiar categorías de la anterior:** atajo para cuando varias fotos van en las mismas secciones.
   - **← →** cambian el orden. La primera foto es la **portada** del producto.
   - **Descripción de la foto:** una frase corta de lo que se ve.
5. **Guardar**.

### ¿Dónde aparece cada foto?

- En **Todos los productos** se ve una tarjeta por producto, con la primera foto.
- En **cada categoría** se ve una tarjeta por variante que tenga una foto con esa categoría. Por eso el mismo collar puede aparecer "solo" en *Escallas* y "con dije" en *Dijes*.

## Categorías

Pestaña **Categorías**, arriba del panel. Son las secciones del menú de la web. Tocá una categoría para desplegar sus subcategorías. Todo se guarda solo, sin botón "Guardar".

| Querés… | Hacé esto |
| --- | --- |
| Cambiar el nombre | Editalo y tocá Enter o salí del campo. La dirección de la sección en la web cambia con el nombre. |
| Que no se vea en el menú | Apagá **En el menú**. Sirve para etiquetas internas, como *Soga*. |
| Cambiar el orden del menú | Flechas **↑ ↓** |
| Agregar una categoría | Campo **Nueva categoría** al final de la página |
| Agregar una subcategoría | Desplegá la categoría y usá el campo de abajo |
| Eliminar | **Eliminar**. Se borran también sus subcategorías. Las fotos **no** se borran: solo dejan de aparecer en esa sección. |

## Portada (carrusel de inicio)

Pestaña **Portada**. Son las fotos grandes que pasan solas al entrar a la web. Como en los productos, los cambios se aplican al tocar **Guardar**.

1. **+ Agregar diapositiva** y elegí una foto. Se abre el recortador dos veces:
   - **Versión escritorio (horizontal):** para computadoras y tablets.
   - **Versión celular (vertical):** podés recortar la misma foto o tocar **Usar otra foto**. Si cancelás este paso, en celulares se usa la horizontal recortada al centro.

   En el recortador, arrastrá la foto para encuadrarla y usá el **zoom** (en el celular también se puede pellizcar). Lo que queda dentro del marco es lo que se ve en la web.
2. Completá lo que quieras. Todo es **opcional** y la **vista previa** muestra cómo queda en escritorio y en celular mientras escribís:
   - **Título** y **subtítulo:** el texto sobre la foto.
   - **Botón:** a dónde lleva (una categoría, todos los productos, o "Sin botón") y su texto, por ejemplo "Ver escallas".
   - **Activa:** apagada, la diapositiva queda guardada pero no se muestra.
   - **Color de la letra** del título y el subtítulo: elegilo de la paleta, con el selector, escribiendo el código, o con **Tomar de la foto** (tocás un punto de la vista previa y usa ese color). **Color de marca** vuelve al beige. Con **+** el color queda guardado en la paleta.
   - **Fondo del botón:** "Color de la letra, más tenue" (se intensifica al pasar el puntero y al hacer clic) u **Otro color**. La letra del botón es la misma que la del título.
   - **Efecto en la letra:** Ninguno, **Sombra** o **Borde**, del color que elijas. Ayuda a que el texto se lea sobre fotos claras.
3. Debajo de cada vista previa, **Cambiar foto** vuelve a abrir el recortador para ese formato. **← →** cambian el orden.
4. **Guardar**.

> Si no hay ninguna diapositiva activa, la web muestra 3 de ejemplo para que la portada nunca quede vacía.

## Secciones

Pestaña **Secciones**. Son los mosaicos con foto que aparecen en la página de inicio, a continuación de los productos destacados, por ejemplo "Ver collares".

1. **+ Agregar sección** y elegí una foto: se recorta en formato horizontal.
2. Escribí el **texto** (ej: "Ver collares") y elegí **a dónde lleva**.
3. **← →** cambian el orden, **Cambiar foto** la reemplaza y **Activa** la muestra u oculta.
4. En **Texto sobre las fotos** elegí la altura, el lado, el tamaño y el color. Es igual para todas.
5. **Guardar**.

## Colores

Pestaña **Colores**. Cambia el **fondo de la página**, el **encabezado** (la barra con el logo y el menú), el color de la **letra** y la **tipografía** de títulos y texto. El logo "munay." mantiene siempre su letra.

- Elegí el color con el cuadradito, escribí el código (ej: `#e4ccbf`) o tocá uno de la paleta de Munay.
- **Color de marca** vuelve al original.
- **+** agrega a la paleta el color que tenés elegido, y queda guardado para siempre. La **×** sobre un color propio lo quita.
- El **panel usa la misma apariencia** que la web (fondo, encabezado, letra y tipografía): al guardar, el cambio se ve enseguida en el panel y en la web al recargarla.
- **Letra del encabezado:** el color del logo, el menú y el buscador. **Automática** la pone beige o chocolate, la que mejor se lea sobre el color del encabezado.
- **Tipografía:** elegí una de la lista; "Tipografía de marca" vuelve a Jost.
- **Fondo de cada sección:** Colección, Secciones (mosaicos), Sobre Munay, Contacto y pie de página pueden tener su propio color. "Por defecto" deja el de siempre. Si la letra no se lee sobre ese fondo, en esa sección se pone beige o chocolate sola.
- La letra del encabezado se pone beige o chocolate sola, según lo que se lea mejor.
- Si el fondo elegido hace difícil leer el texto, aparece un aviso.
- La vista previa muestra cómo queda. Se aplica al tocar **Guardar** y se ve en la web al recargarla.

## Ventas

Pestaña **Ventas**. Al registrar una venta se descuenta el stock.

**Registrar venta**

1. Elegí el **producto**: la lista muestra cuántas unidades quedan, y los agotados no se pueden elegir.
2. Poné la **cantidad** y revisá el **precio por unidad**, que viene del producto y se puede cambiar (por ejemplo, con descuento).
3. **Medio de pago** (efectivo, transferencia, Mercado Pago, tarjeta…), **cliente** y **nota**: opcionales.
4. **Registrar venta**.

**Resumen**

- Elegí el período: **Hoy**, **Esta semana**, **Este mes**, **Mes pasado**, **Este año** o **Elegir fechas**.
- Muestra el **total vendido**, la cantidad de **ventas** y **piezas**, el **ticket promedio**, cuánto entró **por cada medio de pago** y los **5 más vendidos**.
- **Descargar Excel (CSV)** baja las ventas del período (con los filtros aplicados) para abrirlas en Excel o Google Sheets.

**Ventas del período**

- Buscá por producto, cliente o nota, filtrá por medio de pago y activá **Mostrar anuladas** si querés verlas. El resumen de arriba respeta estos filtros.
- **Anular** sirve si una venta se cargó mal: queda tachada y las unidades vuelven al stock.

> Si dos personas venden la última unidad al mismo tiempo, la base acepta solo una venta y a la otra le avisa que no alcanza el stock.

## Historial

Pestaña **Historial**. Muestra **quién cambió qué y cuándo**, agrupado por día: productos nuevos o eliminados, cambios de precio y de stock, fotos, categorías, portada, colores y ventas. En cada cambio se ve el valor anterior y el nuevo (por ejemplo *Precio: $18.000 → $19.800*).

Se anota solo, también lo que se hace desde otro dispositivo. Se puede buscar y filtrar por tipo de cambio y por persona. **Ver cambios anteriores** carga los más viejos.

## Dar de baja

| Situación | Qué hacer |
| --- | --- |
| Se vendió y no hay más, pero querés que se siga viendo | Variante → **En stock** apagado |
| No querés que se vea por un tiempo | Producto → **Oculto** |
| No lo vas a vender nunca más | Abrilo → **Eliminar producto** al final. Es definitivo y borra las fotos. |

> Recomendación: preferí **Oculto** antes que eliminar; siempre se puede volver a publicar.

## Preguntas frecuentes

**¿Las fotos tienen que ser livianas?** No. El panel las achica solo antes de subirlas.

**¿Pueden editar las dos a la vez?** Sí. Si las dos abren el *mismo* producto, o se registra una venta de ese producto mientras está abierto, la que guarda segunda recibe un aviso y **no se pisa nada**: hay que recargar la página y volver a hacer el cambio.

**Cambié el nombre y el link sigue igual.** Es a propósito: así no se rompen los links que ya compartiste por Instagram o WhatsApp.

**Salí sin guardar.** El panel avisa antes de salir de un producto con cambios sin guardar.
