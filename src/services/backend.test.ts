import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DatosAplicacion } from "../types/domain";

const f = vi.hoisted(() => ({
  esAdmin: false,
  correos: [] as string[],
  errorCorreo: null as null | { code: string },
  guardados: [] as unknown[],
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
  doc: (_: unknown, coleccion: string, id: string) => ({ coleccion, id }),
  setDoc: async (ref: { coleccion: string; id: string }, datos: object) => { f.guardados.push({ ...ref, datos }); },
  getDoc: async (ref: { coleccion: string; id: string }) => {
    if (ref.coleccion !== "administradoresCorreo") return { exists: () => f.esAdmin, data: () => ({ activo: true }) };
    if (f.errorCorreo) throw f.errorCorreo;
    return { exists: () => f.correos.includes(ref.id) };
  },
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
    f.correos = [];
    f.errorCorreo = null;
    f.guardados = [];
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

  it("quien fue dado de alta por correo administra, pero no puede dar permisos", async () => {
    f.correos = ["ana@example.com"];
    await f.alCambiarSesion!({ ...persona, email: "Ana@Example.com" });
    expect(f.activas.has("registros")).toBe(true);
    expect(f.activas.has("administradoresCorreo")).toBe(false);
    await expect(servicio.agregarAdministrador("otro@example.com", "Otro")).rejects.toThrow("principal");
    expect(f.guardados).toEqual([]);
  });

  it("el principal agrega por correo en minúsculas", async () => {
    f.esAdmin = true;
    await f.alCambiarSesion!(persona);
    expect(f.activas.has("administradoresCorreo")).toBe(true);
    await servicio.agregarAdministrador(" Ana@Example.com ", "Ana");
    expect(f.guardados).toMatchObject([{ coleccion: "administradoresCorreo", id: "ana@example.com", datos: { nombre: "Ana", creadoPor: "u1" } }]);
  });

  it("con las reglas anteriores un publicador ingresa sin avisos de error", async () => {
    f.errorCorreo = { code: "permission-denied" };
    await f.alCambiarSesion!({ ...persona, email: "ana@example.com" });
    expect(errores).toEqual([]);
    expect(f.activas.has("registros")).toBe(false);
    expect(f.activas.has("solicitudes")).toBe(true);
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
