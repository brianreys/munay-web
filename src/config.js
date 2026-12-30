/**
 * Configuración y textos editables del sitio.
 * Todo lo que sea "contenido fijo" (contacto, textos institucionales) vive
 * acá para poder cambiarlo sin tocar la lógica de la web.
 */

export const SITIO = {
  nombre: 'Munay',
  lema: 'Piezas hechas a mano',

  instagram: {
    usuario: 'munay.piezas',
    url: 'https://www.instagram.com/munay.piezas/',
    // Abre directamente un mensaje directo (DM) con la cuenta.
    mensajeDirecto: 'https://ig.me/m/munay.piezas',
  },

  whatsapp: {
    // Formato internacional sin "+" ni espacios. Para celulares de Argentina
    // WhatsApp requiere el 9 después del 54: 54 9 2266 525892.
    numero: '5492266525892',
    visible: '+54 9 2266 52-5892',
  },

  /** Alias para las transferencias. Está también en la función `pagos` (emails): cambiarlo en los dos. */
  alias: 'MUNAY.PIEZAS',
  /** A nombre de quién está la cuenta del alias. También está en la función `pagos`. */
  titularAlias: 'FIORELLA LA BARBERA',

  /**
   * Quién vende: la ley pide mostrarlo antes de la compra (página "Términos de
   * compra"). Completar antes de encender la compra online.
   */
  titular: {
    nombre: '', // nombre y apellido o razón social
    cuit: '',
    domicilio: '',
    email: 'munaypiezas@gmail.com',
    atencion: '', // ej: 'lunes a viernes de 9 a 17'
  },

  /**
   * Medición (ver src/js/servicios/medicion.js). Vacío = apagado.
   *  - googleAnalytics: "ID de medición" de GA4, empieza con G- (ej: 'G-ABC123XYZ').
   *  - metaPixel: número del píxel de Meta (Administrador de eventos).
   *  - dominio: solo se mide en este dominio (no en las pruebas).
   */
  medicion: {
    googleAnalytics: '',
    metaPixel: '',
    dominio: 'munaypiezas.com.ar',
  },
};

/** Textos de la sección "Sobre Munay" (provisorios, para editar). */
export const SOBRE_MUNAY = {
  titulo: 'Sobre Munay',
  parrafos: [
    'Munay es una palabra quechua que habla de amor, del querer bonito. Así nace cada pieza: a mano, con tiempo y con intención.',
    'Trabajamos con piedras naturales y materiales nobles para crear collares, pulseras y dijes únicos, pensados para acompañarte todos los días.',
  ],
};
