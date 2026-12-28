type Paso = "cuadras" | "datos" | "mapa";

const TEXTOS: Record<Paso, string> = { cuadras: "Cargando las cuadras…", datos: "Buscando las salidas…", mapa: "Preparando el mapa…" };
const pendientes = new Set<Paso>(["cuadras", "datos", "mapa"]);
const pantalla = document.querySelector<HTMLElement>("#carga");

function terminar() {
  if (!pantalla || pantalla.classList.contains("lista")) return;
  document.querySelector("#app")?.removeAttribute("inert");
  pantalla.classList.add("lista");
  window.setTimeout(() => pantalla.remove(), 350);
}

function mostrarAvance() {
  if (!pantalla) return;
  pantalla.style.setProperty("--avance", String(1 - pendientes.size * 0.25));
  const siguiente = pendientes.values().next().value;
  const texto = pantalla.querySelector("#carga-texto");
  if (texto && siguiente) texto.textContent = TEXTOS[siguiente];
}

export function cargando() {
  return Boolean(pantalla && !pantalla.classList.contains("lista"));
}

export function pasoListo(paso: Paso) {
  if (!pendientes.delete(paso)) return;
  mostrarAvance();
  if (!pendientes.size) terminar();
}

/** La app se muestra igual aunque algo no termine de cargar: nadie queda trabado por una conexión lenta. */
export function iniciarCarga() {
  mostrarAvance();
  window.setTimeout(terminar, navigator.onLine ? 6000 : 1500);
}
