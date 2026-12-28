import { describe, expect, it } from "vitest";
import type { Asignacion } from "../types/domain";
import { salidasSinRegistrar, textoRecordatorio } from "./sinRegistrar";

const salida = (extra: Partial<Asignacion> = {}): Asignacion =>
  ({ id: "a", fecha: "2026-12-27", hora: "09:30", territorioId: 36, territorioIds: [36, 35], grupo: "", puntoEncuentro: "", encargado: "Juan", estado: "Programada", ...extra });

describe("salidas sin registrar", () => {
  it("recuerda solo las que pasaron y siguen sin datos, la más reciente primero", () => {
    const lista = [
      salida(), salida({ id: "hoy", fecha: "2026-12-28" }), salida({ id: "tarde", fecha: "2026-12-28", hora: "17:00" }),
      salida({ id: "hecha", estado: "Completada" }), salida({ id: "suspendida", suspendida: true }),
      salida({ id: "reunion", tipo: "Reunion" }), salida({ id: "vieja", fecha: "2026-12-10" }),
    ];
    expect(salidasSinRegistrar(lista, new Date("2026-12-28T13:00:00")).map((a) => a.id)).toEqual(["hoy", "a"]);
    expect(salidasSinRegistrar(lista, new Date("2026-12-28T11:00:00")).map((a) => a.id)).toEqual(["a"]);
  });

  it("arma la pregunta con y sin encargado", () => {
    expect(textoRecordatorio(salida())).toMatch(/^Hola Juan, ¿cómo fue la salida del domingo,? 27 de diciembre, 9:30 hs\?\n¿Se terminaron los territorios 35, 36 o/);
    expect(textoRecordatorio(salida({ encargado: "", territorioIds: [36] }))).toMatch(/^Hola, [\s\S]*¿Se terminó el territorio 36 o/);
  });
});
