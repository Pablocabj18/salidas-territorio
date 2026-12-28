import type { Asignacion } from "../types/domain";
import { desplazarDias, fechaIsoLocal, rangoSemana } from "./programa";

export type PuntoTerritorio = { id: number; lng: number; lat: number };

export function idsDeSalida(a: Asignacion) {
  if (a.territorioIds?.length) return a.territorioIds;
  return typeof a.territorioId === "number" ? [a.territorioId] : [];
}

/** Salidas con territorios que faltan esta semana: desde hoy hasta el sábado, igual que el programa semanal. */
export function proximasSalidas(asignaciones: Asignacion[], hoy: Date) {
  const desde = fechaIsoLocal(hoy);
  const { hasta } = rangoSemana(hoy);
  return asignaciones
    .filter((a) => a.estado === "Programada" && !a.suspendida && (a.tipo ?? "Salida") === "Salida" && a.fecha >= desde && a.fecha <= hasta && idsDeSalida(a).length > 0)
    .sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
}

/** Un color por día de la semana, de domingo a sábado. Todos admiten texto blanco encima. */
const COLORES_DIA = ["#7449a8", "#1f6fb2", "#b4531a", "#1f7a52", "#b03a5b", "#8a6500", "#1d7480"];

export function colorDia(fecha: string) {
  return COLORES_DIA[new Date(`${fecha}T12:00:00`).getDay()];
}

/** "Hoy 9:40", "Mañana 9:40" o "Lunes 9:40". */
export function cuandoEs(fecha: string, hora: string, hoy: Date) {
  const horaCorta = hora.replace(/^0(?=\d)/, "");
  if (fecha === fechaIsoLocal(hoy)) return `Hoy ${horaCorta}`;
  if (fecha === fechaIsoLocal(desplazarDias(hoy, 1))) return `Mañana ${horaCorta}`;
  const dia = new Intl.DateTimeFormat("es-AR", { weekday: "long" }).format(new Date(`${fecha}T12:00:00`));
  return `${dia[0].toUpperCase()}${dia.slice(1)} ${horaCorta}`;
}

/** Junta territorios vecinos para poner un solo cartel por zona en vez de uno por territorio. */
export function agruparCercanos(puntos: PuntoTerritorio[], metros = 500) {
  const distancia = (a: PuntoTerritorio, b: PuntoTerritorio) => {
    const dy = (a.lat - b.lat) * 111_320;
    const dx = (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
    return Math.hypot(dx, dy);
  };
  return puntos.reduce<PuntoTerritorio[][]>((grupos, punto) => {
    const unidos = grupos.filter((grupo) => grupo.some((otro) => distancia(otro, punto) <= metros));
    return [...grupos.filter((grupo) => !unidos.includes(grupo)), [...unidos.flat(), punto]];
  }, []);
}
