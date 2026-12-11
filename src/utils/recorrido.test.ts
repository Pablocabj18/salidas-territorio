import { describe, expect, it } from "vitest";
import { estadoDelPeriodo, validarVersion } from "./recorrido";

describe("recorrido", () => {
  const avance = { id: "C1", territorioId: 1, estado: "Completada" as const, fecha: "2026-12-01" };
  it("incluye el primer día del período", () => expect(estadoDelPeriodo(avance, avance.fecha)).toBe("Completada"));
  it("muestra como pendiente el avance anterior", () => expect(estadoDelPeriodo(avance, "2026-12-02")).toBe("Pendiente"));
  it("permite el primer registro", () => expect(() => validarVersion(undefined, null)).not.toThrow());
  it("permite deshacer la misma versión", () => expect(() => validarVersion("v1", "v1")).not.toThrow());
  it("evita pisar un avance nuevo", () => expect(() => validarVersion("v2", "v1")).toThrow("cambió"));
  it("detecta un alta simultánea", () => expect(() => validarVersion("v1", null)).toThrow("cambió"));
});
