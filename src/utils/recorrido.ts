import type { Asignacion, RegistroSalida, EstadoCuadra, ProgresoCuadra } from "../types/domain";

export function estadoDelPeriodo(avance: ProgresoCuadra | undefined, desde: string): EstadoCuadra {
  return avance && avance.fecha >= desde ? avance.estado : "Pendiente";
}

export function validarVersion(actual: string | undefined, esperada?: string | null) {
  if (esperada !== undefined && (actual ?? null) !== esperada) {
    throw new Error("La cuadra cambió. Revisá su estado antes de volver a tocarla.");
  }
}

export function participantes(registros: Pick<RegistroSalida, "hermanos">[]) {
  return registros.flatMap(r => r.hermanos ? [r.hermanos] : []);
}

export function salidasDelDia(asignaciones: Asignacion[], fecha: string) {
  return asignaciones.filter(a => a.estado === "Programada" && a.fecha === fecha &&
    a.tipo !== "Reunion" && a.tipo !== "Sin salida").sort((a,b) => a.hora.localeCompare(b.hora));
}

export function resumenCuadras(ids: string[], avances: ProgresoCuadra[], desde: string, nuevas: string[] = []) {
  const hechas = new Set([...nuevas, ...avances.filter(a => estadoDelPeriodo(a, desde) === "Completada").map(a => a.id)]);
  const total = new Set(ids);
  const completas = [...total].filter(id => hechas.has(id)).length;
  return { completas, pendientes: total.size - completas, porcentaje: total.size ? Math.round(completas * 100 / total.size) : 0 };
}
