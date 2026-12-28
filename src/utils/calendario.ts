import type { Asignacion } from "../types/domain";
import { idsDeSalida } from "./proximas";

/** El programa no guarda cuánto dura una salida; se reserva un tiempo habitual. */
const DURACION_MINUTOS = 120;

function datosEvento(a: Asignacion, url: string) {
  // Argentina usa UTC-3 todo el año.
  const inicio = new Date(`${a.fecha}T${a.hora}:00-03:00`);
  const fin = new Date(inicio.getTime() + DURACION_MINUTOS * 60_000);
  const utc = (fecha: Date) => fecha.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const ids = [...idsDeSalida(a)].sort((x, y) => x - y);
  return {
    titulo: a.tipo === "Reunion" ? "Reunión" : "Salida al ministerio",
    inicio: utc(inicio),
    fin: utc(fin),
    lugar: a.puntoEncuentro.trim(),
    detalle: [
      ids.length ? `${ids.length === 1 ? "Territorio" : "Territorios"}: ${ids.join(", ")}` : "",
      a.encargado ? `Encargado: ${a.encargado}` : "",
      `Antes de salir, fijate si hubo cambios: ${url}`,
    ].filter(Boolean).join("\n"),
  };
}

export function enlaceGoogleCalendar(a: Asignacion, url: string) {
  const { titulo, inicio, fin, lugar, detalle } = datosEvento(a, url);
  return "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: titulo, dates: `${inicio}/${fin}`, location: lugar, details: detalle });
}

/** El formato pide líneas de hasta 75 bytes; las siguientes empiezan con un espacio. */
function plegar(linea: string) {
  const codificador = new TextEncoder();
  const partes: string[] = [];
  let actual = "";
  for (const letra of linea) {
    if (codificador.encode(actual + letra).length > 73) { partes.push(actual); actual = ""; }
    actual += letra;
  }
  return [...partes, actual].join("\r\n ");
}

/** Archivo para el calendario del iPhone o de la computadora, con aviso una hora antes. */
export function archivoCalendario(a: Asignacion, url: string, ahora = new Date()) {
  const { titulo, inicio, fin, lugar, detalle } = datosEvento(a, url);
  const texto = (valor: string) => valor.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Territorios Oeste//ES", "BEGIN:VEVENT",
    `UID:${a.id}@territorios-oeste`, `DTSTAMP:${ahora.toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
    `DTSTART:${inicio}`, `DTEND:${fin}`, `SUMMARY:${texto(titulo)}`, `LOCATION:${texto(lugar)}`, `DESCRIPTION:${texto(detalle)}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${texto(titulo)}`, "TRIGGER:-PT1H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(plegar).join("\r\n");
}
