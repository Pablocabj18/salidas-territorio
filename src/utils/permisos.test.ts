import { describe, expect, it } from "vitest";
import { panelPermitido, tienePermisoAdmin } from "./permisos";

describe("permisos de la interfaz", () => {
  it("no trata como administrador a quien todavía no fue verificado", () => {
    expect(tienePermisoAdmin(undefined, true)).toBe(false);
    expect(tienePermisoAdmin("visitante", true)).toBe(false);
    expect(tienePermisoAdmin("administrador", true)).toBe(true);
  });
  it("con Firebase ignora el modo de demostración", () => {
    expect(tienePermisoAdmin("visitante", true, "admin")).toBe(false);
  });
  it("permite probar ambas vistas en la demostración local", () => {
    expect(tienePermisoAdmin(undefined, false, "admin")).toBe(true);
    expect(tienePermisoAdmin(undefined, false, "publicador")).toBe(false);
  });
  it("reserva los paneles de gestión a administradores", () => {
    expect(panelPermitido("informe", false)).toBe("mapa");
    expect(panelPermitido("estadisticas", false)).toBe("mapa");
    expect(panelPermitido("mas", false)).toBe("mapa");
    expect(panelPermitido("planificacion", false)).toBe("planificacion");
    expect(panelPermitido("informe", true)).toBe("informe");
  });
});
