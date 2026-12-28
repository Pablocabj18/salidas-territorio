const compartir = '<svg viewBox="0 0 24 24" class="icono-paso"><path d="M12 15V3m0 0L8 7m4-4 4 4M7 10H5v11h14V10h-2"/></svg>';
const agregar = '<svg viewBox="0 0 24 24" class="icono-paso"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8m-4-4h8"/></svg>';
const menu = '<svg viewBox="0 0 24 24" class="icono-paso"><path d="M12 5v.01M12 12v.01M12 19v.01" stroke-width="4"/></svg>';

const pasos = {
  iphone: [
    ["Tocá el botón <b>Compartir</b>. Si no lo ves, tocá antes los tres puntitos.", compartir],
    ["Bajá y tocá <b>Agregar a inicio</b>.", agregar],
    ["Tocá <b>Agregar</b>, arriba a la derecha.", ""],
  ],
  android: [
    ["Tocá los <b>tres puntitos</b> del navegador, arriba a la derecha.", menu],
    ["Tocá <b>Agregar a la pantalla principal</b> o <b>Instalar app</b>.", agregar],
    ["Tocá <b>Instalar</b> o <b>Agregar</b>.", ""],
  ],
};

export function pasosInstalar(modo: "iphone" | "android") {
  return `<h2>Instalar la app</h2><ol class="pasos-instalar">${pasos[modo].map(([texto, dibujo]) => `<li><span>${texto}</span>${dibujo ? `<i aria-hidden="true">${dibujo}</i>` : ""}</li>`).join("")}</ol>
    <p>¿No aparece la opción? Abrí esta página en ${modo === "iphone" ? "Safari" : "Chrome"} y probá de nuevo.</p>
    <button class="walk-link" data-cerrar>Entendido</button>`;
}

export function tarjetaInstalar(conCerrar: boolean) {
  return `<section class="instalar"><div><strong>Poné la app en tu pantalla de inicio</strong><p>Así la abrís con un toque, sin buscar el enlace.</p></div>
    <button class="walk-link" data-instalar>Instalar la app</button>${conCerrar ? '<button class="walk-link secondary" data-no-instalar>Ahora no</button>' : ""}</section>`;
}
