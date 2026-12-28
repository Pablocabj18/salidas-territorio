type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
export type ModoInstalar = "boton" | "iphone" | "android" | "no";

let evento: EventoInstalar | null = null;
let instalada = false;

/** Chrome ofrece instalar con un botón; en iPhone solo se puede desde el menú Compartir. */
export function modoSegun(datos: { instalada: boolean; ofrece: boolean; agente: string; dedos: number }): ModoInstalar {
  if (datos.instalada) return "no";
  if (datos.ofrece) return "boton";
  // El iPad se presenta como una Mac, pero con pantalla táctil.
  if (/iPhone|iPad|iPod/.test(datos.agente) || (/Macintosh/.test(datos.agente) && datos.dedos > 1)) return "iphone";
  return /Android/.test(datos.agente) ? "android" : "no";
}

export function modoInstalar() {
  const abierta = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return modoSegun({ instalada: instalada || abierta, ofrece: Boolean(evento), agente: navigator.userAgent, dedos: navigator.maxTouchPoints });
}

export function escucharInstalacion(alCambiar: () => void) {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); evento = e as EventoInstalar; alCambiar(); });
  window.addEventListener("appinstalled", () => { evento = null; instalada = true; alCambiar(); });
}

export async function instalarConBoton() {
  const actual = evento;
  if (!actual) return;
  // El navegador permite usar cada ofrecimiento una sola vez.
  evento = null;
  await actual.prompt();
  if ((await actual.userChoice).outcome === "accepted") instalada = true;
}
