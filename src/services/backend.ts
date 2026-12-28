import { fechaIsoLocal } from "../utils/programa";
import { validarVersion } from "../utils/recorrido";
import type { Auth } from "firebase/auth";
import type { Firestore, Unsubscribe } from "firebase/firestore";
import firebaseConfig, { firebaseConfigurado } from "../config/firebase";
import type { AdministradorCorreo, Asignacion, Campana, DatosAplicacion, EstadoCuadra, EstadoDatos, ProgresoCuadra, RegistroSalida, ReservaTerritorial, SolicitudTerritorio, UsuarioSesion } from "../types/domain";
import { preferirRedireccionAuth } from "../utils/auth";
import { normalizarCorreo } from "../utils/permisos";
import {
  actualizarAsignacionLocal,
  actualizarCampanaLocal,
  actualizarCuadraLocal,
  cerrarSolicitudLocal,
  crearSolicitudLocal,
  completarAsignacionLocal,
  eliminarAsignacionLocal,
  guardarAdministradorLocal,
  guardarAsignacionLocal,
  guardarCampanaLocal,
  guardarRegistroLocal,
  obtenerDatosLocales,
  guardarConfiguracionLocal,
  quitarAdministradorLocal,
  resolverSolicitudLocal,
} from "./registros";

type Observador = (datos: DatosAplicacion) => void;
type ObservadorEstado = (estado: EstadoDatos) => void;
type ObservadorUsuario = (usuario: UsuarioSesion | null) => void;

let db: Firestore | null = null;
let auth: Auth | null = null;
let usuarioActual: UsuarioSesion | null = null;
let authSdk: typeof import("firebase/auth") | null = null;
let firestoreSdk: typeof import("firebase/firestore") | null = null;
let dejarDatosAdmin: () => void = () => undefined;

function estadoLocal(mensaje = "Datos de demostración guardados en este dispositivo"): EstadoDatos {
  return { modo: "local", conectado: true, configurado: false, mensaje };
}

export async function iniciarBackend(observar: Observador, observarEstado: ObservadorEstado, observarUsuario: ObservadorUsuario, informarError: (error: unknown) => void) {
  if (!firebaseConfigurado) {
    observar(obtenerDatosLocales());
    observarEstado(estadoLocal());
    observarUsuario(null);
    return () => undefined;
  }

  const [appModule, authModule, firestoreModule] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
    import("firebase/firestore"),
  ]);
  authSdk = authModule;
  firestoreSdk = firestoreModule;
  const app = appModule.initializeApp(firebaseConfig);
  db = firestoreModule.initializeFirestore(app, {
    localCache: firestoreModule.persistentLocalCache({ tabManager: firestoreModule.persistentMultipleTabManager() }),
  });
  auth = authModule.getAuth(app);
  void authModule.getRedirectResult(auth).catch(informarError);
  const datos: DatosAplicacion = { registros: [], asignaciones: [], campanas: [], progresoCuadras: [], solicitudes: [], reservas: [], configuracion: [], administradores: [] };
  const publicar = () => observar({
    registros: [...datos.registros],
    asignaciones: [...datos.asignaciones],
    campanas: [...datos.campanas],
    progresoCuadras: [...datos.progresoCuadras],
    solicitudes: [...datos.solicitudes],
    reservas: [...datos.reservas],
    configuracion: [...datos.configuracion],
    administradores: [...datos.administradores],
  });
  const subs: Unsubscribe[] = [];
  let cancelarSolicitudes: Unsubscribe | null = null;

  const escuchar = <T>(nombre: keyof DatosAplicacion, coleccion: string, destino = subs) => {
    destino.push(firestoreModule.onSnapshot(firestoreModule.collection(db!, coleccion), { includeMetadataChanges: true }, (snapshot) => {
      (datos[nombre] as T[]) = snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as T));
      publicar();
      observarEstado({
        modo: "firebase",
        conectado: !snapshot.metadata.fromCache,
        configurado: true,
        mensaje: snapshot.metadata.fromCache ? "Mostrando la copia disponible sin conexión" : "Datos compartidos sincronizados",
      });
    }, (error) => {
      console.error(`Error al escuchar ${coleccion}`, error);
      observarEstado({ modo: "firebase", conectado: false, configurado: true, mensaje: "No se pudo sincronizar. Revisá el acceso o la conexión." });
    }));
  };

  escuchar<Asignacion>("asignaciones", "asignaciones");
  escuchar<ProgresoCuadra>("progresoCuadras", "progresoCuadras");
  escuchar<ReservaTerritorial>("reservas", "reservas");
  escuchar<DatosAplicacion["configuracion"][number]>("configuracion", "configuracion");

  // Las reglas solo dejan leer registros y campañas a los administradores: se piden después de verificar el rol.
  const subsAdmin: Unsubscribe[] = [];
  dejarDatosAdmin = () => {
    subsAdmin.splice(0).forEach((cancelar) => cancelar());
    datos.registros = [];
    datos.campanas = [];
    datos.administradores = [];
  };

  subs.push(authModule.onAuthStateChanged(auth, async (user) => {
    dejarDatosAdmin();
    if (!user) {
      usuarioActual = null;
      cancelarSolicitudes?.();
      cancelarSolicitudes = null;
      datos.solicitudes = [];
      publicar();
      observarUsuario(null);
      return;
    }
    cancelarSolicitudes?.();
    cancelarSolicitudes = null;
    datos.solicitudes = [];
    usuarioActual = {
      uid: user.uid,
      nombre: user.displayName || "Usuario",
      email: user.email || "",
      foto: user.photoURL || undefined,
      rol: "visitante",
    };
    const sesion = usuarioActual;
    observarUsuario(sesion);
    publicar();
    try {
      const admin = await firestoreModule.getDoc(firestoreModule.doc(db!, "administradores", user.uid));
      if (usuarioActual !== sesion) return;
      const principal = admin.exists() && admin.data().activo === true;
      const porCorreo = !principal && await tienePermisoPorCorreo(sesion.email);
      if (usuarioActual !== sesion) return;
      if (principal || porCorreo) {
        usuarioActual = { ...sesion, rol: "administrador", principal };
        observarUsuario(usuarioActual);
        escuchar<RegistroSalida>("registros", "registros", subsAdmin);
        escuchar<Campana>("campanas", "campanas", subsAdmin);
        if (principal) subsAdmin.push(firestoreModule.onSnapshot(firestoreModule.collection(db!, "administradoresCorreo"), (snapshot) => {
          datos.administradores = snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as AdministradorCorreo));
          publicar();
        }, (error) => console.warn("No se pudo leer la lista de administradores", error)));
      }
    } catch (error) {
      if (usuarioActual !== sesion) return;
      console.error(error);
      informarError(new Error("Ingresaste como visitante. No se pudieron verificar tus permisos. Recargá para reintentar."));
    }
    const solicitudesBase = firestoreModule.collection(db!, "solicitudes");
    const solicitudesQuery = usuarioActual.rol === "administrador" ? solicitudesBase : firestoreModule.query(solicitudesBase, firestoreModule.where("solicitadoPorUid", "==", user.uid));
    cancelarSolicitudes = firestoreModule.onSnapshot(solicitudesQuery, (snapshot) => {
      datos.solicitudes = snapshot.docs.map((item) => ({ id:item.id, ...item.data() } as SolicitudTerritorio));
      publicar();
    });
  }));

  return () => {
    cancelarSolicitudes?.();
    dejarDatosAdmin();
    subs.forEach((cancelar) => cancelar());
  };
}

async function tienePermisoPorCorreo(email: string) {
  if (!email || !db || !firestoreSdk) return false;
  try {
    return (await firestoreSdk.getDoc(firestoreSdk.doc(db, "administradoresCorreo", normalizarCorreo(email)))).exists();
  } catch (error) {
    // Con las reglas anteriores esta lectura está prohibida: equivale a no tener el permiso.
    if ((error as { code?: string }).code === "permission-denied") return false;
    throw error;
  }
}

function exigirAdmin() {
  if (!db || usuarioActual?.rol !== "administrador") {
    throw new Error("Solo un administrador autorizado puede modificar los datos compartidos.");
  }
  return db;
}

export async function iniciarSesion() {
  if (!auth || !authSdk) throw new Error("Firebase todavía no está configurado.");
  const proveedor = new authSdk.GoogleAuthProvider();
  proveedor.setCustomParameters({ prompt: "select_account" });

  const mismoDominio = window.location.host === firebaseConfig.authDomain;
  if (preferirRedireccionAuth(window.innerWidth, navigator.userAgent, mismoDominio)) {
    await authSdk.signInWithRedirect(auth, proveedor);
    return;
  }

  try {
    await authSdk.signInWithPopup(auth, proveedor);
  } catch (error) {
    const codigo = (error as { code?: string }).code;
    const popupBloqueado = [
      "auth/popup-blocked",
      "auth/cancelled-popup-request",
      "auth/operation-not-supported-in-this-environment",
    ].includes(codigo ?? "");
    if (!popupBloqueado) throw error;
    if (!mismoDominio) throw new Error("Abrí el sitio en Chrome o Safari y permití las ventanas emergentes para ingresar con Google.");
    await authSdk.signInWithRedirect(auth, proveedor);
  }
}

export async function cerrarSesion() {
  if (!auth || !authSdk) return;
  dejarDatosAdmin();
  await authSdk.signOut(auth);
}

function exigirPrincipal() {
  const firestore = exigirAdmin();
  if (!usuarioActual?.principal) throw new Error("Solo un administrador principal puede cambiar los permisos.");
  return firestore;
}

function explicarPermiso(error: unknown): never {
  if ((error as { code?: string }).code === "permission-denied") throw new Error("Firebase no permitió el cambio. Revisá que las reglas nuevas estén publicadas.");
  throw error;
}

export async function agregarAdministrador(correo: string, nombre: string) {
  const id = normalizarCorreo(correo);
  const creadoEn = new Date().toISOString();
  if (!firebaseConfigurado) return guardarAdministradorLocal({ id, nombre, creadoEn });
  const firestore = exigirPrincipal();
  await firestoreSdk!.setDoc(firestoreSdk!.doc(firestore, "administradoresCorreo", id), { nombre, creadoPor: usuarioActual!.uid, creadoEn }).catch(explicarPermiso);
}

export async function quitarAdministrador(id: string) {
  if (!firebaseConfigurado) return quitarAdministradorLocal(id);
  const firestore = exigirPrincipal();
  await firestoreSdk!.deleteDoc(firestoreSdk!.doc(firestore, "administradoresCorreo", id)).catch(explicarPermiso);
}

export async function guardarRegistro(registro: Omit<RegistroSalida, "id">) {
  if (!firebaseConfigurado) return guardarRegistroLocal(registro);
  const firestore = exigirAdmin();
  if (!firestoreSdk) throw new Error("La sincronización todavía no está lista.");
  const id = crypto.randomUUID();
  const nuevo = { ...registro, id, demo: false, creadoPor: usuarioActual!.uid, creadoEn: new Date().toISOString() };
  await firestoreSdk.setDoc(firestoreSdk.doc(firestore, "registros", id), nuevo);
  return nuevo;
}

export async function guardarAsignacion(asignacion: Omit<Asignacion, "id">) {
  if (!firebaseConfigurado) return guardarAsignacionLocal(asignacion);
  const firestore = exigirAdmin();
  if (!firestoreSdk) throw new Error("La sincronización todavía no está lista.");
  const id = crypto.randomUUID();
  const nueva = { ...asignacion, id, demo: false, creadoPor: usuarioActual!.uid, creadoEn: new Date().toISOString() };
  await firestoreSdk.setDoc(firestoreSdk.doc(firestore, "asignaciones", id), nueva);
  return nueva;
}

export async function actualizarAsignacion(asignacion: Asignacion) {
  if (!firebaseConfigurado) return actualizarAsignacionLocal(asignacion);
  const firestore = exigirAdmin();
  if (!firestoreSdk) throw new Error("La sincronización todavía no está lista.");
  const actualizada = { ...asignacion, actualizadoEn: new Date().toISOString(), demo: false };
  await firestoreSdk.setDoc(firestoreSdk.doc(firestore, "asignaciones", asignacion.id), actualizada);
  return actualizada;
}

export async function completarAsignacion(asignacionId: string, registro: Omit<RegistroSalida, "id">, cuadrasCompletadas: string[]) {
  if (!firebaseConfigurado) return completarAsignacionLocal(asignacionId, registro, cuadrasCompletadas);
  const firestore = exigirAdmin();
  if (!firestoreSdk) throw new Error("La sincronización todavía no está lista.");
  const ahora = new Date().toISOString();
  const registroId = crypto.randomUUID();
  const nuevo: RegistroSalida = { ...registro, id: registroId, asignacionId, demo: false, creadoPor: usuarioActual!.uid, creadoEn: ahora };
  const asignacionRef = firestoreSdk.doc(firestore, "asignaciones", asignacionId);
  const progresoRefs = cuadrasCompletadas.map((id) => firestoreSdk!.doc(firestore, "progresoCuadras", id));
  await firestoreSdk.runTransaction(firestore, async (transaction) => {
    const [asignacionSnap, ...progresoSnaps] = await Promise.all([transaction.get(asignacionRef), ...progresoRefs.map((referencia) => transaction.get(referencia))]);
    if (!asignacionSnap.exists()) throw new Error("La salida ya no existe.");
    if (asignacionSnap.data().estado !== "Programada") throw new Error("La salida ya fue finalizada.");
    transaction.update(asignacionRef, { estado: "Completada", completadaEn: ahora, actualizadoEn: ahora });
    transaction.set(firestoreSdk!.doc(firestore, "registros", registroId), nuevo);
    progresoRefs.forEach((referencia, indice) => {
      const id = cuadrasCompletadas[indice];
      const anterior = progresoSnaps[indice].data() as ProgresoCuadra | undefined;
      const territorioId = Number(id.match(/^T(\d+)-/)?.[1] ?? registro.territorioId);
      const evento = { estado: "Completada" as const, fecha: registro.fecha, registradoEn: ahora };
      const progreso: ProgresoCuadra = { id, territorioId, estado: "Completada", fecha: registro.fecha, actualizadoPor: usuarioActual!.uid, actualizadoEn: ahora, historial: [...(anterior?.historial ?? []), evento].slice(-12) };
      transaction.set(referencia, progreso);
    });
  });
  return nuevo;
}

export async function guardarCampana(campana: Omit<Campana, "id">) {
  if (!firebaseConfigurado) return guardarCampanaLocal(campana);
  const firestore = exigirAdmin();
  if (!firestoreSdk) throw new Error("La sincronización todavía no está lista.");
  const id = crypto.randomUUID();
  const nueva = { ...campana, id, demo: false, creadoPor: usuarioActual!.uid, creadoEn: new Date().toISOString() };
  await firestoreSdk.setDoc(firestoreSdk.doc(firestore, "campanas", id), nueva);
  return nueva;
}

export async function actualizarCampana(campana: Campana) {
  if (!firebaseConfigurado) return actualizarCampanaLocal(campana);
  const firestore = exigirAdmin();
  if (!firestoreSdk) throw new Error("La sincronización todavía no está lista.");
  await firestoreSdk.setDoc(firestoreSdk.doc(firestore, "campanas", campana.id), campana);
}

export async function actualizarCuadra(id: string, territorioId: number, estado: EstadoCuadra, versionEsperada?: string | null) {
  const progreso: ProgresoCuadra = {
    id,
    territorioId,
    estado,
    fecha: fechaIsoLocal(new Date()),
    actualizadoPor: usuarioActual?.uid,
    actualizadoEn: new Date().toISOString(),
  };
  if (!firebaseConfigurado) {
    validarVersion(obtenerDatosLocales().progresoCuadras.find(item => item.id === id)?.actualizadoEn, versionEsperada);
    actualizarCuadraLocal(progreso);
    return progreso.actualizadoEn!;
  }
  if (!db || !usuarioActual) throw new Error("Iniciá sesión para actualizar una cuadra reservada.");
  if (!firestoreSdk) throw new Error("La sincronización todavía no está lista.");
  const referencia=firestoreSdk.doc(db,"progresoCuadras",id);
  await firestoreSdk.runTransaction(db,async(transaction)=>{
    const anterior=await transaction.get(referencia);
    validarVersion(anterior.data()?.actualizadoEn, versionEsperada);
    const historial=[...((anterior.data()?.historial as ProgresoCuadra["historial"])??[]),{estado,fecha:progreso.fecha,registradoEn:progreso.actualizadoEn!}].slice(-12);
    transaction.set(referencia,{...progreso,historial});
  });
  return progreso.actualizadoEn!;
}

export async function crearSolicitud(solicitud: Omit<SolicitudTerritorio,"id"|"estado"|"solicitadoPorUid"|"creadoEn">) {
  const uid=firebaseConfigurado?usuarioActual?.uid:"local-demo";
  if(!uid)throw new Error("Iniciá sesión con Google para solicitar un territorio.");
  const completa:SolicitudTerritorio={...solicitud,id:crypto.randomUUID(),estado:"Pendiente",solicitadoPorUid:uid,creadoEn:new Date().toISOString()};
  if(!firebaseConfigurado){crearSolicitudLocal(completa);return completa;}
  if(!db||!firestoreSdk)throw new Error("La sincronización todavía no está lista.");
  await firestoreSdk.setDoc(firestoreSdk.doc(db,"solicitudes",completa.id),completa);
  return completa;
}

export async function resolverSolicitud(id:string,estado:"Aprobada"|"Rechazada") {
  if(!firebaseConfigurado)return resolverSolicitudLocal(id,estado);
  const firestore=exigirAdmin();
  if(!firestoreSdk)throw new Error("La sincronización todavía no está lista.");
  const solicitudRef=firestoreSdk.doc(firestore,"solicitudes",id);
  await firestoreSdk.runTransaction(firestore,async(transaction)=>{
    const solicitudSnap=await transaction.get(solicitudRef);
    if(!solicitudSnap.exists())throw new Error("Solicitud no encontrada.");
    const solicitud={id,...solicitudSnap.data()} as SolicitudTerritorio;
    const privadas=solicitud.cuadraIds.map((cuadraId)=>firestoreSdk!.doc(firestore,"reservasPrivadas",cuadraId));
    const existentes=estado==="Aprobada"?await Promise.all(privadas.map((ref)=>transaction.get(ref))):[];
    const hoy=fechaIsoLocal(new Date());
    if(existentes.some((item)=>item.exists()&&item.data().hasta>=hoy&&item.data().solicitudId!==id))throw new Error("Una o más cuadras ya están reservadas.");
    transaction.update(solicitudRef,{estado,resueltoEn:new Date().toISOString(),resueltoPor:usuarioActual!.uid});
    if(estado==="Aprobada")solicitud.cuadraIds.forEach((cuadraId)=>{
      const publica:ReservaTerritorial={id:cuadraId,solicitudId:id,territorioId:solicitud.territorioId,cuadraId,desde:solicitud.desde,hasta:solicitud.hasta,estado:"Reservada"};
      transaction.set(firestoreSdk!.doc(firestore,"reservas",cuadraId),publica);
      transaction.set(firestoreSdk!.doc(firestore,"reservasPrivadas",cuadraId),{...publica,solicitadoPorUid:solicitud.solicitadoPorUid});
    });
  });
}

export async function cerrarSolicitud(id:string,estado:"Completada"|"Cancelada") {
  if(!firebaseConfigurado)return cerrarSolicitudLocal(id,estado);
  if(!db||!firestoreSdk||!usuarioActual)throw new Error("Iniciá sesión para modificar la solicitud.");
  const solicitudRef=firestoreSdk.doc(db,"solicitudes",id);
  await firestoreSdk.runTransaction(db,async(transaction)=>{
    const solicitudSnap=await transaction.get(solicitudRef);
    if(!solicitudSnap.exists())throw new Error("Solicitud no encontrada.");
    const solicitud={id,...solicitudSnap.data()} as SolicitudTerritorio;
    if(usuarioActual!.rol!=="administrador"&&solicitud.solicitadoPorUid!==usuarioActual!.uid)throw new Error("No podés modificar esta solicitud.");
    const privadas=solicitud.cuadraIds.map((cuadraId)=>firestoreSdk!.doc(db!,"reservasPrivadas",cuadraId));
    const reservas=solicitud.estado==="Aprobada"?await Promise.all(privadas.map((referencia)=>transaction.get(referencia))):[];
    transaction.update(solicitudRef,{estado,resueltoEn:new Date().toISOString()});
    solicitud.cuadraIds.forEach((cuadraId,index)=>{
      if(reservas[index]?.exists()&&reservas[index].data().solicitudId===id){transaction.delete(firestoreSdk!.doc(db!,"reservas",cuadraId));transaction.delete(privadas[index]);}
    });
  });
}

export async function guardarConfiguracion(configuracion:DatosAplicacion["configuracion"][number]){
  if(!firebaseConfigurado)return guardarConfiguracionLocal(configuracion);
  const firestore=exigirAdmin();
  if(!firestoreSdk)throw new Error("La sincronización todavía no está lista.");
  await firestoreSdk.setDoc(firestoreSdk.doc(firestore,"configuracion",configuracion.id),configuracion);
}

export async function eliminarAsignacion(id: string) {
  if (!firebaseConfigurado) return eliminarAsignacionLocal(id);
  if (!firestoreSdk) throw new Error("La sincronización todavía no está lista.");
  await firestoreSdk.deleteDoc(firestoreSdk.doc(exigirAdmin(), "asignaciones", id));
}

export { firebaseConfigurado };
