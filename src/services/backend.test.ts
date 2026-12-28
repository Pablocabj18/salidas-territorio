import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DatosAplicacion } from "../types/domain";

const f = vi.hoisted(() => ({
  esAdmin: false,
  activas: new Map<string, (snapshot: unknown) => void>(),
  alCambiarSesion: null as null | ((user: unknown) => Promise<void>),
}));

vi.mock("../config/firebase", () => ({ default: { authDomain: "x" }, firebaseConfigurado: true, modoDemo: undefined }));
vi.mock("firebase/app", () => ({ initializeApp: () => ({}) }));
vi.mock("firebase/auth", () => ({
  getAuth: () => ({}),
  getRedirectResult: async () => null,
  onAuthStateChanged: (_: unknown, cb: (user: unknown) => Promise<void>) => { f.alCambiarSesion = cb; return () => undefined; },
  signOut: async () => { await f.alCambiarSesion!(null); },
}));
vi.mock("firebase/firestore", () => ({
  initializeFirestore: () => ({}),
  persistentLocalCache: () => ({}),
  persistentMultipleTabManager: () => ({}),
  collection: (_: unknown, nombre: string) => nombre,
  query: (nombre: string) => nombre,
  where: () => ({}),
  doc: () => ({}),
  getDoc: async () => ({ exists: () => f.esAdmin, data: () => ({ activo: true }) }),
  onSnapshot: (nombre: string, ...resto: unknown[]) => {
    f.activas.set(nombre, resto.find((item) => typeof item === "function") as (snapshot: unknown) => void);
    return () => { f.activas.delete(nombre); };
  },
}));

const persona = { uid: "u1", displayName: "Prueba", email: "", photoURL: "" };
const publicas = ["asignaciones", "configuracion", "progresoCuadras", "reservas"];
const documento = { metadata: { fromCache: false }, docs: [{ id: "a", data: () => ({}) }] };

describe("lectura de datos según el rol", () => {
  let datos: DatosAplicacion;
  let errores: unknown[];
  let servicio: typeof import("./backend");

  beforeEach(async () => {
    vi.resetModules();
    f.activas.clear();
    f.esAdmin = false;
    errores = [];
    servicio = await import("./backend");
    await servicio.iniciarBackend((d) => { datos = d; }, () => undefined, () => undefined, (e) => errores.push(e));
  });

  it("sin ingresar solo pide lo público", () => {
    expect([...f.activas.keys()].sort()).toEqual(publicas);
  });

  it("un publicador nunca pide registros ni campañas", async () => {
    await f.alCambiarSesion!(persona);
    expect([...f.activas.keys()].sort()).toEqual([...publicas, "solicitudes"].sort());
    expect(errores).toEqual([]);
  });

  it("un administrador los recibe y al salir se borran de la pantalla", async () => {
    f.esAdmin = true;
    await f.alCambiarSesion!(persona);
    f.activas.get("registros")!(documento);
    f.activas.get("campanas")!(documento);
    expect(datos.registros).toHaveLength(1);
    expect(datos.campanas).toHaveLength(1);

    await servicio.cerrarSesion();
    expect([...f.activas.keys()].sort()).toEqual(publicas);
    expect(datos.registros).toEqual([]);
    expect(datos.campanas).toEqual([]);
  });

  it("al pasar de un administrador a un publicador no quedan datos del anterior", async () => {
    f.esAdmin = true;
    await f.alCambiarSesion!(persona);
    f.activas.get("registros")!(documento);
    f.esAdmin = false;
    await f.alCambiarSesion!({ ...persona, uid: "u2" });
    expect(f.activas.has("registros")).toBe(false);
    expect(datos.registros).toEqual([]);
  });
});
