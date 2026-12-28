import type { Asignacion } from "../types/domain";
import { desplazarDias, fechaIsoLocal } from "./programa";
import { idsDeSalida } from "./proximas";

const DIAS_ATRAS = 14;
const HORAS_DE_MARGEN = 3;

/** Salidas que ya pasaron y todavía no tienen anotado qué se trabajó. Más atrás de dos semanas nadie se acuerda. */
export function salidasSinRegistrar(asignaciones: Asignacion[], ahora: Date) {
  const desde = fechaIsoLocal(desplazarDias(ahora, -DIAS_ATRAS));
  const limite = ahora.getTime() - HORAS_DE_MARGEN * 3_600_000;
  return asignaciones
    .filter((a) => a.estado === "Programada" && !a.suspendida && (a.tipo ?? "Salida") === "Salida" && idsDeSalida(a).length > 0
      && a.fecha >= desde && new Date(`${a.fecha}T${a.hora}:00`).getTime() <= limite)
    .sort((a, b) => `${b.fecha}${b.hora}`.localeCompare(`${a.fecha}${a.hora}`));
}

/** Pregunta para el encargado: puede no ser administrador, así que responde por WhatsApp y otro lo anota. */
export function textoRecordatorio(a: Asignacion) {
  const fecha = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${a.fecha}T12:00:00`));
  const ids = [...idsDeSalida(a)].sort((x, y) => x - y);
  const nombre = a.encargado?.trim();
  return `Hola${nombre ? ` ${nombre}` : ""}, ¿cómo fue la salida del ${fecha}, ${a.hora.replace(/^0(?=\d)/, "")} hs?\n`
    + `${ids.length === 1 ? `¿Se terminó el territorio ${ids[0]}` : `¿Se terminaron los territorios ${ids.join(", ")}`} o quedaron cuadras? Contame así lo anoto. ¡Gracias!`;
}
