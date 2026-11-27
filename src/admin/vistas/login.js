/**
 * Pantallas de ingreso (solo en modo Supabase).
 * Las cuentas se crean desde el dashboard de Supabase: ver docs/SUPABASE.md.
 *
 * - Ingresar con email y contraseña.
 * - "¿Olvidaste tu contraseña?": manda un email con un link. El link vuelve al
 *   panel (admin.html?recuperar=1) y ahí se elige la contraseña nueva
 *   (`vistaNuevaClave`).
 */

/**
 * @param {HTMLElement} raiz
 * @param {{ repositorio: Object, alIngresar: (usuario: Object) => void, aviso?: string }} opciones
 */
export function vistaLogin(raiz, { repositorio, alIngresar, aviso = '' }) {
  raiz.innerHTML = `
    <main class="login">
      <form class="login__tarjeta" novalidate data-ingresar>
        <p class="logo logo--admin">munay.<span>admin</span></p>
        <h1 class="login__titulo">Ingresar al panel</h1>

        <label class="campo">
          <span class="campo__etiqueta">Email</span>
          <input class="campo__control" type="email" name="email" autocomplete="username" required />
        </label>
        <label class="campo">
          <span class="campo__etiqueta">Contraseña</span>
          <input class="campo__control" type="password" name="clave" autocomplete="current-password" required />
        </label>

        <p class="login__error" role="alert" ${aviso ? '' : 'hidden'}>${aviso}</p>
        <button class="boton boton--ancho" type="submit">Ingresar</button>
        <button class="boton-texto login__olvido" type="button" data-olvido>¿Olvidaste tu contraseña?</button>
      </form>

      <form class="login__tarjeta" novalidate data-recuperar hidden>
        <p class="logo logo--admin">munay.<span>admin</span></p>
        <h1 class="login__titulo">Recuperar contraseña</h1>
        <p class="login__texto">Escribí tu email y te mandamos un link para elegir una contraseña nueva.</p>

        <label class="campo">
          <span class="campo__etiqueta">Email</span>
          <input class="campo__control" type="email" name="email" autocomplete="username" required />
        </label>

        <p class="login__error" role="alert" hidden></p>
        <p class="login__ok" role="status" hidden></p>
        <button class="boton boton--ancho" type="submit">Mandar link</button>
        <button class="boton-texto login__olvido" type="button" data-volver>← Volver a ingresar</button>
      </form>
    </main>
  `;

  const ingresar = raiz.querySelector('[data-ingresar]');
  const recuperar = raiz.querySelector('[data-recuperar]');

  ingresar.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const { email, clave } = Object.fromEntries(new FormData(ingresar));
    if (!email || !clave) return mostrarError(ingresar, 'Completá email y contraseña.');

    const boton = ingresar.querySelector('[type="submit"]');
    boton.disabled = true;
    boton.textContent = 'Ingresando…';
    try {
      alIngresar(await repositorio.iniciarSesion(email.trim(), clave));
    } catch (e) {
      mostrarError(ingresar, e.message);
      boton.disabled = false;
      boton.textContent = 'Ingresar';
    }
  });

  raiz.querySelector('[data-olvido]').addEventListener('click', () => {
    recuperar.elements.email.value = ingresar.elements.email.value;
    ingresar.hidden = true;
    recuperar.hidden = false;
    recuperar.elements.email.focus();
  });

  raiz.querySelector('[data-volver]').addEventListener('click', () => {
    recuperar.hidden = true;
    ingresar.hidden = false;
    ingresar.elements.email.focus();
  });

  recuperar.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const email = recuperar.elements.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return mostrarError(recuperar, 'Escribí un email válido.');

    const boton = recuperar.querySelector('[type="submit"]');
    boton.disabled = true;
    boton.textContent = 'Mandando…';
    try {
      await repositorio.pedirRecuperacion(email);
      recuperar.querySelector('.login__error').hidden = true;
      const ok = recuperar.querySelector('.login__ok');
      ok.textContent = `Listo. Si ${email} es una cuenta del panel, en unos minutos te llega el email (revisá también Spam).`;
      ok.hidden = false;
      boton.textContent = 'Mandar de nuevo';
    } catch (e) {
      mostrarError(recuperar, e.message);
      boton.textContent = 'Mandar link';
    } finally {
      boton.disabled = false;
    }
  });
}

/**
 * Elegir la contraseña nueva (después de tocar el link del email).
 * @param {HTMLElement} raiz
 * @param {{ repositorio: Object, alTerminar: () => void }} opciones
 */
export function vistaNuevaClave(raiz, { repositorio, alTerminar }) {
  raiz.innerHTML = `
    <main class="login">
      <form class="login__tarjeta" novalidate>
        <p class="logo logo--admin">munay.<span>admin</span></p>
        <h1 class="login__titulo">Elegí tu contraseña nueva</h1>

        <label class="campo">
          <span class="campo__etiqueta">Contraseña nueva</span>
          <input class="campo__control" type="password" name="clave" autocomplete="new-password" minlength="8" required />
          <span class="campo__ayuda">Al menos 8 caracteres.</span>
        </label>
        <label class="campo">
          <span class="campo__etiqueta">Repetila</span>
          <input class="campo__control" type="password" name="repetida" autocomplete="new-password" required />
        </label>

        <p class="login__error" role="alert" hidden></p>
        <button class="boton boton--ancho" type="submit">Guardar contraseña</button>
      </form>
    </main>
  `;

  const formulario = raiz.querySelector('form');
  formulario.elements.clave.focus();

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const { clave, repetida } = Object.fromEntries(new FormData(formulario));
    if (clave.length < 8) return mostrarError(formulario, 'La contraseña tiene que tener al menos 8 caracteres.');
    if (clave !== repetida) return mostrarError(formulario, 'Las dos contraseñas no coinciden.');

    const boton = formulario.querySelector('[type="submit"]');
    boton.disabled = true;
    boton.textContent = 'Guardando…';
    try {
      await repositorio.cambiarClave(clave);
      alTerminar();
    } catch (e) {
      mostrarError(formulario, e.message);
      boton.disabled = false;
      boton.textContent = 'Guardar contraseña';
    }
  });
}

function mostrarError(formulario, texto) {
  const error = formulario.querySelector('.login__error');
  error.textContent = texto;
  error.hidden = false;
}
