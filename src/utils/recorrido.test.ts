import { describe, expect, it } from "vitest";
import { estadoDelPeriodo, validarVersion, resumenCuadras, participantes, salidasDelDia } from "./recorrido";

describe("recorrido", () => {
  const avance = { id: "C1", territorioId: 1, estado: "Completada" as const, fecha: "2026-12-01" };
  it("incluye el primer día del período", () => expect(estadoDelPeriodo(avance, avance.fecha)).toBe("Completada"));
  it("muestra como pendiente el avance anterior", () => expect(estadoDelPeriodo(avance, "2026-12-02")).toBe("Pendiente"));
  it("permite el primer registro", () => expect(() => validarVersion(undefined, null)).not.toThrow());
  it("permite deshacer la misma versión", () => expect(() => validarVersion("v1", "v1")).not.toThrow());
  it("evita pisar un avance nuevo", () => expect(() => validarVersion("v2", "v1")).toThrow("cambió"));
  it("detecta un alta simultánea", () => expect(() => validarVersion("v1", null)).toThrow("cambió"));
});

describe("salidas", () => {
  it("excluye la asistencia no informada", () => expect(participantes([{}, { hermanos: 5 }])).toEqual([5]));
  it("evita duplicar cuadras y excluye las ajenas", () => {
    expect(resumenCuadras(["a","b"], [], "2026-01-01", ["a","a","c"])).toEqual({ completas:1, pendientes:1, porcentaje:50 });
  });
  it("selecciona las salidas programadas del día en orden", () => {
    const a = { id:"a", estado:"Programada" as const, fecha:"2026-12-11", hora:"10:00", grupo:"A", puntoEncuentro:"Centro" };
    expect(salidasDelDia([a,{...a,hora:"08:00"},{...a,tipo:"Reunion"},{...a,estado:"Cancelada"},{...a,fecha:"2026-12-12"}],a.fecha).map(x=>x.hora)).toEqual(["08:00","10:00"]);
  });
});
