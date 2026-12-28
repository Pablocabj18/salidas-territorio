type Paso = "cuadras" | "datos" | "mapa";

const TEXTOS: Record<Paso, string> = { cuadras: "Cargando las cuadras…", datos: "Buscando las salidas…", mapa: "Preparando el mapa…" };
const pendientes = new Set<Paso>(["cuadras", "datos", "mapa"]);
/** Tiempo para llegar a ver los dibujos aunque todo cargue enseguida; ya vistos en el día, alcanza con uno corto. */
const MINIMO = document.documentElement.classList.contains("carga-corta") ? 1000 : 3500;
const MAXIMO_SIN_CONEXION = 3500;
const MAXIMO = 7000;
let inicio = 0;
const pantalla = document.querySelector<HTMLElement>("#carga");

function terminar() {
  if (!pantalla || pantalla.classList.contains("lista")) return;
  document.querySelector("#app")?.removeAttribute("inert");
  pantalla.classList.add("lista");
  try { localStorage.setItem("carga-vista", new Date().toDateString()); } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new Event("app-lista"));
  window.setTimeout(() => pantalla.remove(), 350);
}

function esperarMinimo() {
  const falta = Math.max(0, MINIMO - (performance.now() - inicio));
  const barra = pantalla?.querySelector<HTMLElement>(".carga-barra i");
  if (barra) barra.style.transitionDuration = `${falta}ms`;
  window.setTimeout(terminar, falta);
  // Ya está todo listo: quien no quiera esperar puede tocar la pantalla.
  pantalla?.addEventListener("click", terminar, { once: true });
}

function mostrarAvance() {
  if (!pantalla) return;
  pantalla.style.setProperty("--avance", String(1 - pendientes.size * 0.25));
  const siguiente = pendientes.values().next().value;
  const texto = pantalla.querySelector("#carga-texto");
  if (texto) texto.textContent = siguiente ? TEXTOS[siguiente] : "Abriendo la app…";
}

export function cargando() {
  return Boolean(pantalla && !pantalla.classList.contains("lista"));
}

export function pasoListo(paso: Paso) {
  if (!pendientes.delete(paso)) return;
  mostrarAvance();
  if (!pendientes.size) esperarMinimo();
}

/** La app se muestra igual aunque algo no termine de cargar: nadie queda trabado por una conexión lenta. */
export function iniciarCarga() {
  inicio = performance.now();
  mostrarAvance();
  window.setTimeout(terminar, navigator.onLine ? MAXIMO : MAXIMO_SIN_CONEXION);
}
