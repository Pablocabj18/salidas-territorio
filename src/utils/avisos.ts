import type { Asignacion } from "../types/domain";
import { desplazarDias, fechaIsoLocal } from "./programa";
import { idsDeSalida } from "./proximas";

export function tieneAviso(a: Asignacion) {
  return Boolean(a.suspendida || a.aviso);
}

/** Salidas con cambios desde hoy y durante los próximos seis días. */
export function avisosVigentes(asignaciones: Asignacion[], hoy: Date) {
  const desde = fechaIsoLocal(hoy);
  const hasta = fechaIsoLocal(desplazarDias(hoy, 6));
  return asignaciones
    .filter((a) => a.estado === "Programada" && tieneAviso(a) && a.fecha >= desde && a.fecha <= hasta)
    .sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
}

/** Cambia cuando cambia el aviso: así se vuelve a mostrar a quien ya había visto el anterior. */
export function claveAviso(a: Asignacion) {
  return [a.id, a.fecha, a.hora, a.suspendida ? "suspendida" : "cambio", a.aviso ?? ""].join("|");
}

/** Reemplaza el aviso; sin datos lo quita. Firestore no admite campos con valor undefined. */
export function conAviso(a: Asignacion, suspendida: boolean, aviso: string): Asignacion {
  const { suspendida: _suspendida, aviso: _aviso, ...base } = a;
  const texto = aviso.trim();
  return { ...base, ...(suspendida ? { suspendida: true } : {}), ...(texto ? { aviso: texto } : {}) };
}

/** Mensaje para WhatsApp. Lleva la fecha completa porque "hoy" o "mañana" confunden si se lee más tarde. */
export function textoSalida(a: Asignacion) {
  const fecha = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${a.fecha}T12:00:00`));
  const cuando = `${fecha}, ${a.hora.replace(/^0(?=\d)/, "")} hs`;
  const nombre = a.tipo === "Reunion" ? "reunión" : "salida";
  if (a.suspendida) return [`*Se suspende la ${nombre} del ${cuando}*`, a.aviso].filter(Boolean).join("\n");
  const ids = [...idsDeSalida(a)].sort((x, y) => x - y);
  return [
    a.aviso ? `*Cambio en la ${nombre} del ${cuando}*` : `*${nombre[0].toUpperCase()}${nombre.slice(1)} del ${cuando}*`,
    a.aviso,
    `Lugar: ${a.puntoEncuentro.trim() || "a confirmar"}`,
    ids.length ? `${ids.length === 1 ? "Territorio" : "Territorios"}: ${ids.join(", ")}` : "",
    a.encargado ? `Encargado: ${a.encargado}` : "",
  ].filter(Boolean).join("\n");
}
