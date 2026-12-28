import { describe, expect, it } from "vitest";
import type { DatosAplicacion } from "../types/domain";
import { conOpcion, esVisible } from "./visibilidad";

describe("qué ven los demás", () => {
  it("muestra todo mientras no se configure", () => {
    expect(esVisible([], "pedirTerritorio")).toBe(true);
  });

  it("cambia una opción sin tocar las otras", () => {
    const cobertura = { id: "operacion", modoCobertura: "Manual", coberturaDesde: "2026-01-01" } as const;
    let config: DatosAplicacion["configuracion"] = [cobertura, conOpcion([cobertura], "pedirTerritorio", false)];
    config = [cobertura, conOpcion(config, "verSemana", false)];
    expect(esVisible(config, "pedirTerritorio")).toBe(false);
    expect(esVisible(config, "verSemana")).toBe(false);
    expect(esVisible(config, "mandarWhatsApp")).toBe(true);
    config = [cobertura, conOpcion(config, "pedirTerritorio", true)];
    expect(esVisible(config, "pedirTerritorio")).toBe(true);
  });
});
