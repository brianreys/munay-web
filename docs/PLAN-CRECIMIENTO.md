# Plan de crecimiento · Munay (diciembre 2026)

Objetivo: **vender más**, paso a paso y sin gastar de más. Los productos ya
están y la web ya funciona bien; ahora falta **que llegue gente** y que
**comprar sea fácil**.

Situación de partida:

- Piezas hechas a mano con piedras naturales, entre ~$11.000 y ~$20.000.
- Las ventas se cierran por WhatsApp. La web arma la consulta con precio, cantidad y enlace.
- Instagram es la vidriera principal.
- Base en Tandil, con envíos a todo el país.
- Ya existen el stock por unidad, el registro de ventas y el panel.

---

## 1. Diagnóstico: dónde está el freno hoy

Hay que mejorar tres cosas, en este orden:

| # | Freno | Por qué importa |
|---|---|---|
| 1 | **No se mide nada** | Sin datos, no se sabe qué funciona: ni qué red trae gente, ni qué producto se mira y no se compra, ni si un anuncio rinde. |
| 2 | **Google no "ve" los productos** | Las direcciones son `/#/producto/...`. Google trata todo lo que va después de `#` como **una sola página**: la portada. Por eso los productos no aparecen en Google, Google Shopping, ni en las respuestas de IA (Gemini, ChatGPT). Además, al compartir un producto se ve la imagen general y no la de la pieza. Esto también bloquea los catálogos de anuncios de Meta y Google. |
| 3 | **Comprar requiere conversar** | WhatsApp funciona muy bien para quien ya está decidido o tiene dudas. Pero se pierde a quien compra a las 2 de la mañana, a quien no quiere escribir, y el regalo de último momento. |

Una aclaración importante: **la falta de cobro online no frena los anuncios.**
En Argentina, los anuncios que abren un chat de WhatsApp ("clic a WhatsApp")
funcionan muy bien. Se pueden empezar a vender con anuncios antes de tener
checkout.

---

## 2. Principios

1. **Primero medir, después invertir.** No se pone un peso en anuncios sin saber cuánto cuesta conseguir una venta.
2. **Ticket bajo = cuidar el envío y el ticket promedio.** Si una pieza cuesta $11.000 y el envío al interior cuesta una parte grande de eso, mucha gente abandona. Por eso son clave los sets, el "llevá 2" y el envío gratis desde cierto monto. Hay que verificar las tarifas reales en el cotizador de Paq.ar / MiCorreo y de Andreani.
3. **Instagram y WhatsApp siguen siendo el centro.** La web no los reemplaza: los potencia. La web es la vidriera "que se puede encontrar" (Google, IA) y donde termina la compra.
4. **Una cosa por vez, con fecha y con un número para medirla.**

---

## 3. Fases, en orden

### Fase 0 · Medir y ordenar la casa (semanas 1–2) · costo $0

**Sin código (lo hacen ustedes):**

- **Google Business Profile** ("Munay – piezas hechas a mano", Tandil): fotos, horarios o "solo envíos", enlace a la web y a WhatsApp. Aparece en Maps y en búsquedas locales ("collares Tandil", "regalos Tandil"). Pedirles reseñas a las clientas de Tandil.
- **Instagram:**
  - bio con propuesta clara ("Piezas con piedras naturales hechas a mano en Tandil · Envíos a todo el país") y enlace a la web;
  - historias destacadas de Envíos, Cuidados, Piedras y Opiniones;
  - etiquetas de producto (Instagram Shopping) si la cuenta califica.
- **WhatsApp Business:**
  - catálogo cargado;
  - mensaje de bienvenida y respuestas rápidas (envíos, medios de pago, cuidados);
  - etiquetas (nueva consulta / pagó / enviado).
- **Definir y escribir las políticas:** costos y tiempos de envío, cambios, medios de pago y cuidados de las piezas. Hacen falta para Google Merchant y dan confianza.

**Con código (lo hago yo):**

- **Google Analytics 4:** con eventos de "vio producto", "agregó a mi consulta", "tocó WhatsApp", "compartió" y "buscó". Así se sabe qué piezas interesan y de dónde viene la gente.
- **Píxel de Meta:** mide y arma públicos para anuncios ("vieron un producto y no consultaron").
- **Google Search Console:** para ver con qué búsquedas aparece la web.
- **Enlaces con UTM** en la bio de Instagram y en los anuncios, para saber qué red trae ventas.
- **Bloque de información de compra en cada producto** (envíos / medios de pago / cuidados). Ya estaba en "Para más adelante": sube de prioridad porque **saca dudas y baja consultas**.

**Cómo medir esta fase:** tener, al final de la semana 2, el número de visitas, el % que toca WhatsApp y el producto más mirado.

---

### Fase 1 · Que Google y las IA encuentren los productos (semanas 3–6) · costo $0

Es **la base técnica de todo lo que sigue**: SEO, GEO, Google Shopping gratis,
catálogo de Meta y vista previa al compartir. Ya figuraba en el ROADMAP como "el
cambio más grande". Ahora pasa a ser **prioridad 1 de código**.

- **Direcciones reales:** `munaypiezas.com.ar/producto/aros-cuarzo-rosa`, sin `#`. Los enlaces viejos con `#` siguen funcionando y redirigen.
- **Una página generada por producto:**
  - título y descripción propios;
  - foto para compartir (así WhatsApp e Instagram muestran la pieza);
  - **datos estructurados** de producto (`Product` + `Offer`: precio, stock, marca, envío, devoluciones).
- **Mapa del sitio** (`sitemap.xml`) y alta en Search Console.
- **Feed de productos** (archivo con todos los productos, fotos, precio y stock), generado solo. Sirve para:
  - **Google Merchant Center → listados gratuitos** en Google Shopping, Imágenes, Lens, YouTube y Gemini (gratis, sin anuncios);
  - **catálogo de Meta** (Instagram Shopping y anuncios de catálogo).
- **La web se vuelve a publicar sola** cuando cambia algo en el panel. Hay dos formas: un botón "Actualizar web" en el panel o una publicación automática cada hora.

**Cómo medir esta fase:**

- productos indexados en Search Console;
- productos aprobados en Merchant Center;
- clics desde Google al mes.

---

### Fase 2 · Primeros anuncios, sin esperar el checkout (desde la semana 3, en paralelo)

**Meta (Instagram + Facebook) primero:** es un producto visual, el público está
ahí y ya hay contenido.

- **Campaña 1 · Clic a WhatsApp:**
  - un anuncio con video o carrusel de 3–5 piezas que abre el chat;
  - se vende como hoy, con conversación;
  - zona: todo el país, más una prueba aparte en Tandil y alrededores.
- **Campaña 2 · Remarketing:** a quien vio productos en la web o interactuó con Instagram en los últimos 30 días. Es la más barata y la que más convierte.
- **Presupuesto de prueba:** chico y fijo por día, durante 2–3 semanas, sin tocarlo todos los días (el algoritmo necesita aprender).
- **Medir el costo por venta, no los "me gusta".**
- **Creatividad:** la variable que más pesa en 2026 es la **variedad de creatividades**, porque la segmentación la hace la IA de Meta (Advantage+). Conviene subir 4–6 piezas distintas, por ejemplo:
  - manos haciendo la pieza;
  - la pieza puesta;
  - "el significado de la piedra";
  - el packaging / regalo;
  - una opinión real de una clienta.

**Regla para no perder plata** (anotar al empezar):

- **Margen por venta** = precio − costo de la pieza − comisión − envío que absorben.
- **Costo por venta máximo** = ese margen. Si un anuncio consigue ventas por debajo de eso, se escala de a poco (+20% cada pocos días). Si no, se cambia la creatividad, no el público.

**Google Ads, más adelante:** recién cuando la Fase 1 esté lista y el seguimiento
de ventas funcione.

- Arranca con **Shopping / Performance Max** usando el feed. Hasta entonces, los listados **gratuitos** de Merchant ya dan tráfico.
- Búsqueda pagada solo para la marca ("munay piezas") y para búsquedas de intención alta ("collar cuarzo rosa", "aros piedra natural"), con presupuesto chico.

---

### Fase 3 · Checkout: cobrar y enviar desde la web (semanas 6–12)

Decisiones, opciones de envío y diseño del cobro: [CHECKOUT-Y-ENVIOS.md](CHECKOUT-Y-ENVIOS.md). **Los envíos en Tandil son gratis.**

Se reemplaza la Etapa 3–4 del ROADMAP y se hace **en este orden**:

1. **De "Mi consulta" a "Carrito":** ya existe la lista con cantidades. Se suman el cálculo del envío y el formulario de datos (nombre, DNI, dirección, teléfono, email).
2. **Envío, en dos pasos:**
   - **2a · Tabla simple:** precio fijo por zona (Tandil gratis / provincia de Buenos Aires / resto del país), a domicilio o a sucursal. Se configura desde el panel. Se arma en días y cubre al 90%.
   - **2b · Cotización real por código postal:** con la **API de Correo Argentino (MiCorreo)**, que pide credenciales que se tramitan con el Correo, o con un agregador (Envia.com, Zipnova) que suma Andreani, OCA y otros, y además genera etiquetas y seguimiento. Recién cuando el volumen lo justifique.
   - **Envío gratis desde $X** (por ejemplo, el precio de 2–3 piezas): es la palanca n.º 1 para subir el ticket promedio.
3. **Pago:**
   - **Transferencia** con descuento (por ejemplo, 10% OFF): sin comisión, se confirma desde el panel.
   - **Mercado Pago Checkout Pro:** tarjetas, cuotas, dinero en cuenta. Funciona con una función en Supabase (la clave privada no puede estar en la web) y un aviso automático de "pago acreditado" que marca el pedido como pagado y **descuenta el stock con la misma función que usan hoy las ventas**.
   - La comisión depende del plazo de acreditación (cuanto más rápido, más cara). Hay que revisarla en el panel de Mercado Pago antes de fijar precios.
4. **Pestaña "Pedidos" en el panel:** estados (nuevo → pagado → enviado → entregado), número de seguimiento y aviso por email/WhatsApp a la clienta.
5. **WhatsApp sigue disponible** al lado del botón "Comprar" para quien prefiera consultar.

**Construir vs. pasarse a Tiendanube.** Tiendanube trae pagos, envíos y apps
hechos. A cambio cobra un abono mensual y un % por venta si no se usa su
medio de pago, y la web pierde lo hecho a medida: diseño, consulta por WhatsApp,
panel, ventas y variantes. **Recomendación: seguir con la web propia.** Ya
tiene casi todo, y lo que falta (checkout con Mercado Pago y envío por zonas)
es acotado. Hay que revisarlo solo si en el futuro se necesitan muchas
integraciones que no valga la pena programar. Mercado Shops ya no existe (cerró
a fines de 2025).

**Cómo medir esta fase:**

- % de pedidos que se pagan solos;
- ticket promedio;
- tasa de abandono del carrito.

---

### Fase 4 · SEO y GEO con contenido (continuo, desde la semana 6)

**SEO** (aparecer en Google) y **GEO** (aparecer en las respuestas de ChatGPT,
Gemini, Perplexity y AI Overviews) se trabajan casi igual:

- **Contenido útil y concreto.** Las IA citan páginas que responden preguntas claras.
- **Datos estructurados.** Ya están en la Fase 1.
- **Menciones en otros sitios:** prensa local, blogs y colaboraciones.

**Contenido con más potencial** (ya tienen la base: el texto "Sobre la piedra"):

- **Guía de piedras:** una página por piedra ("Cuarzo rosa: significado, cuidados y cómo usarlo"), con las piezas de esa piedra abajo. Responde búsquedas muy frecuentes y lleva a comprar.
- **Guías de regalo:** "Regalos para el Día de la Madre", "Regalos para amigas", "Regalos de menos de $15.000".
- **Preguntas frecuentes:** envíos, cambios, cuidados, "¿la plata se oscurece?", "¿son piedras naturales?". Ya estaba en "Ideas sueltas" y sube de prioridad.
- **Textos en las categorías** (2–3 párrafos arriba o abajo de la grilla).
- **Tandil:** "hecho a mano en Tandil" en la web y en Google Business. Es local, auténtico y diferencial.

**Para la IA en particular:**

- Respuestas en formato pregunta → respuesta corta.
- Datos verificables: materiales, medidas, origen.
- Opiniones reales.
- Presencia en Google Merchant, que alimenta a Gemini y AI Mode.
- **ChatGPT Shopping** hoy funciona solo en EE. UU. Se deja anotado para cuando llegue a Argentina: el feed de la Fase 1 ya sirve.

**Cómo medir esta fase:** clics orgánicos al mes (Search Console) y visitas
desde chatgpt.com, perplexity.ai y gemini (Analytics).

---

### Fase 5 · Retener y hacer crecer el ticket (desde el mes 3)

- **Opiniones de clientas** (ya están en el ROADMAP):
  - pedirlas a los 7–10 días de la entrega;
  - mostrarlas en cada producto;
  - sumarlas a los datos estructurados (estrellas en Google).
- **Lista de contactos:** email y WhatsApp de cada compra, con permiso, para avisar novedades y fechas especiales. Vender a quien ya compró es lo más barato que hay.
- **Sets y combinaciones:** "completá el look" en cada producto (aros que van con el collar) y descuento por llevar 2.
- **Calendario comercial:**

  | Fecha | Cuándo |
  |---|---|
  | San Valentín | 14/2 |
  | Día de la Mujer | 8/3 |
  | Día del Amigo | 20/7 |
  | Día de la Madre | 3.er domingo de octubre: **la fecha más fuerte del año para joyería** |
  | Black Friday / Cyber Monday | noviembre |
  | Navidad | diciembre |

  Para cada fecha: contenido 3 semanas antes, anuncios 2 semanas antes, último día de envío avisado.
- **Packaging y tarjeta de regalo:** suben el valor percibido y generan contenido (las clientas lo comparten).

### Fase 6 · Compras, costos y resultado del negocio (cuando las ventas ya estén ordenadas)

Hoy en el panel ya están las ventas, los cobros pendientes y el dinero por medio de pago (con los movimientos entre medios, ej. efectivo → Mercado Pago). El siguiente paso es la otra mitad de la cuenta: lo que sale.

- **Sección Compras:** cargar la materia prima y los insumos (plata, piedras, cordones, packaging), con proveedor, fecha, cantidad, precio y medio de pago. Importar lo que ya está armado en Excel para no empezar de cero.
- **Costo por producto:** armar la "receta" de cada pieza (qué materiales lleva y cuánto) para saber el costo real, el margen de cada venta y si el precio cubre todo. Avisar cuando un precio quede por debajo del margen buscado.
- **Gastos del negocio:** anuncios, envíos, comisiones de Mercado Pago, dominio, ferias, etc., por categoría.
- **Resultado del mes:** ingresos − compras − gastos, por mes y por medio de pago. Los movimientos entre medios no cuentan como gasto ni ingreso: solo cambian dónde está la plata.
- **Saldos reales:** cargar el saldo inicial de cada medio (caja de efectivo, Mercado Pago, banco) para que el panel muestre cuánto hay en cada uno, y no solo lo que se movió en el período.
- **Exportar todo a Excel** como hoy se exportan las ventas.

---

## 4. IA aplicada a resultados (no a lo administrativo)

Hay que usarla donde mueve ventas:

| Uso | Para qué | Cómo |
|---|---|---|
| **Fotos** | Fondos parejos por categoría (ya se había detectado que los fondos mezclados desordenan la grilla) y fotos "puestas" | Editores con IA para cambiar o limpiar fondos, **sin alterar la pieza**: las piedras naturales tienen que verse como son. |
| **Creatividades para anuncios** | La variedad de anuncios es lo que más rinde en Meta 2026 | Generar variantes de textos y titulares; Meta también las genera dentro de Advantage+. Guiones de Reels: proceso, significado de la piedra, "3 formas de usar". |
| **Textos SEO / GEO** | Guías de piedras, preguntas frecuentes, descripciones | La IA escribe un borrador y ustedes lo corrigen con su voz y lo verifican. |
| **Análisis** | Entender los números | Exportar Analytics y ventas (el CSV del panel) y preguntarle a la IA qué productos, canales y días funcionan. |
| **Atención** (más adelante) | Responder rápido a la noche | Respuestas sugeridas en WhatsApp con la info de envíos y pagos. Siempre con una persona aprobando. |

**Límites:**

- No inventar opiniones.
- No usar modelos generados por IA que muestren una pieza distinta a la real.
- Revisar todo antes de publicar.

---

## 5. Cronograma resumido

| Semanas | Ustedes | Web (código) |
|---|---|---|
| 1–2 | Google Business, Instagram, WhatsApp Business, políticas | Analytics + Píxel + Search Console + información de compra en cada producto |
| 3–6 | Primeras campañas de Meta (clic a WhatsApp + remarketing) y 4–6 creatividades | Páginas reales por producto, sitemap, feed, Merchant Center |
| 6–12 | Contenido semanal, guía de piedras, preparar fecha comercial | Carrito + envío por zonas + transferencia + Mercado Pago + pestaña Pedidos |
| 12+ | Opiniones, lista de contactos, Google Shopping pago | Opiniones, cotización real de envíos, sugerencias "completá el look" |
| Después | Pasar el Excel de compras y costos | Compras, costo por producto, gastos y resultado del mes (fase 6) |

## 6. Números para seguir cada mes

- Visitas y de dónde vienen (Instagram / Google / anuncios / directo / IA).
- % de visitas que consultan o compran.
- Ticket promedio.
- Costo por venta en anuncios vs. margen por venta.
- Ventas por producto: el panel de Ventas ya lo muestra.
- Clientas que vuelven a comprar.

---

## Fuentes consultadas (diciembre 2026)

- Mercado Pago, comisiones de checkouts: https://www.mercadopago.com.ar/landing/herramientas-para-vender/checkouts
- iProfesional, comisiones de Mercado Pago (jul. 2026): https://www.iprofesional.com/tecnologia/386153-mercado-pago-que-debes-saber-sobre-comisiones-plazos-y-montos
- Google, fichas gratuitas de productos: https://support.google.com/merchants/answer/13889434?hl=es-419
- Tiendanube, planes y costos: https://www.tiendanube.com/planes-y-precios?c=AR
- Cierre de Mercado Shops: https://www.iproup.com/finanzas/52795-dos-unicornios-van-por-los-comercios-de-mercado-libre-tras-el-cierre-de-mercado-shops
- Integración MiCorreo (Correo Argentino, no oficial): https://github.com/YamilEzequiel/correo-argentino
- Envia.com (multicourier): https://www.tiendanube.com/tienda-aplicaciones-nube/envia-com
- Meta, novedades de IA para anunciantes (2026): https://about.fb.com/ltam/news/2026/10/advertising-week-new-york-2026-nuevas-capacidades-de-ia-para-guiar-campanas-y-llegar-a-los-clientes/
- GEO y ChatGPT Shopping: https://searchengineland.com/optimizing-chatgpt-shopping-463316 · https://www.semrush.com/blog/optimize-for-chatgpt-shopping/
