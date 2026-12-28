import { estadoDelPeriodo, resumenCuadras, participantes, salidasDelDia } from "./utils/recorrido";
import { GeolocateControl, LngLatBounds, Map, Marker, NavigationControl, Popup, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import { categorias, colorCategoria, territorios } from "./data/territorios";
import {
  actualizarAsignacion,
  actualizarCampana,
  actualizarCuadra,
  cerrarSolicitud,
  cerrarSesion,
  crearSolicitud,
  completarAsignacion,
  eliminarAsignacion,
  firebaseConfigurado,
  guardarAsignacion,
  guardarCampana,
  guardarConfiguracion,
  guardarRegistro,
  agregarAdministrador,
  iniciarBackend,
  quitarAdministrador,
  iniciarSesion,
  resolverSolicitud,
} from "./services/backend";
import { obtenerDatosLocales, restaurarDemo } from "./services/registros";
import { diasTranscurridos, diferenciaPorcentual, perteneceAlMes, promedio, territoriosDeRegistro } from "./services/metricas";
import type { AlcanceSolicitud, Asignacion, Categoria, ConfiguracionOperacion, DatosAplicacion, EstadoCuadra, EstadoDatos, Modalidad, OpcionVisible, RegistroSalida, SolicitudTerritorio, Territorio, UsuarioSesion } from "./types/domain";
import { modoDemo } from "./config/firebase";
import { agruparCercanos, colorDia, cuandoEs, idsDeSalida, proximasSalidas } from "./utils/proximas";
import { cargando, iniciarCarga, pasoListo } from "./utils/carga";
import { avisosVigentes, claveAviso, conAviso, textoSalida, tieneAviso } from "./utils/avisos";
import { archivoCalendario, enlaceGoogleCalendar } from "./utils/calendario";
import { escucharInstalacion, instalarConBoton, modoInstalar } from "./utils/instalar";
import { sugerirTerritorios } from "./utils/sugerencias";
import { pasosInstalar, tarjetaInstalar } from "./views/instalar";
import { salidasSinRegistrar, textoRecordatorio } from "./utils/sinRegistrar";
import { conOpcion, esVisible, opcionesVisibles } from "./utils/visibilidad";
import { panelAyuda } from "./views/ayuda";
import { correoValido, normalizarCorreo, panelPermitido, tienePermisoAdmin } from "./utils/permisos";
import { casita, salones } from "./data/salones";
import { desplazarDias, fechaIsoLocal, parsearTerritorios, rangoSemana } from "./utils/programa";

const app = document.querySelector<HTMLDivElement>("#app")!;
setWorkerUrl(workerUrl);
const HOY = new Date();
const GEO_BOUNDS = {
  north: -31.3976478,
  south: -31.4418611,
  west: -62.1238658,
  east: -62.0938876,
};
/** Todos los territorios más el salón de San Francisco, que queda justo al este. */
const VISTA_GENERAL: [[number, number], [number, number]] = [[GEO_BOUNDS.west, GEO_BOUNDS.south], [salones[0].lngLat[0], GEO_BOUNDS.north]];
type Panel = "ayuda" | "propios" | "mas" | "mapa" | "estadisticas" | "planificacion" | "informe";
type Estado = "Al dia" | "Atencion" | "Atrasado" | "Sin datos";

const territorioEnUrl = Number(new URLSearchParams(location.search).get("t"));
let seleccionado = territorioEnUrl >= 1 && territorioEnUrl <= 96 ? territorioEnUrl : 36;
let territorioElegido = territorioEnUrl >= 1 && territorioEnUrl <= 96;
let enfoquePendiente: number | null = null;
let renderPendiente = false;
let categoriaActiva: Categoria | "Todas" = "Todas";
let busqueda = "";
let panelActivo: Panel = "mapa";
let mapa: Map | null = null;
let controlUbicacion: GeolocateControl | null = null;
let geometriasTerritorios: any = null;
let geometriasCuadras: any = null;
let cuadraSeleccionada: string | null = null;
let capasListas = false;
/** Perspectiva suave al acercarse; al ver todo el mapa vuelve a quedar plano. */
const INCLINACION = 40;
let siguiendoUbicacion = false;
let idsVisibles = new Set<number>();
let salidaCartelId: string | null = null;
let encuadrePendiente = false;
let ayudaAbierta = -1;
let carteles: Marker[] = [];
let inicioResuelto = territorioEnUrl >= 1 && territorioEnUrl <= 96;
let mapaInicializado = false;
// Con Firebase se empieza vacío: los datos de ejemplo no deben verse como reales mientras carga.
let datosAplicacion: DatosAplicacion = firebaseConfigurado
  ? { registros: [], asignaciones: [], campanas: [], progresoCuadras: [], solicitudes: [], reservas: [], configuracion: [], administradores: [] }
  : obtenerDatosLocales();
let estadoDatos: EstadoDatos = { modo: "local", conectado: true, configurado: firebaseConfigurado, mensaje: "Cargando datos" };
let usuario: UsuarioSesion | null = null;
let modoCampana = false;
let tarjetaMinimizada = window.innerWidth <= 760;
let semanaPrograma = rangoSemana(HOY).desde;
let asignacionEditandoId: string | null = null;
let asignacionFinalizandoId: string | null = null;

const fechaCorta = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short" });
const mesNombre = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" });

function esPrincipal() {
  return esAdmin() && (!firebaseConfigurado || Boolean(usuario?.principal));
}

function esAdmin() {
  return tienePermisoAdmin(usuario?.rol, firebaseConfigurado, modoDemo);
}

/** Territorio resaltado: 0 cuando una persona sin rol de administrador todavía no eligió ninguno. */
function territorioMarcado() {
  return territorioElegido || esAdmin() ? seleccionado : 0;
}

function fechaLarga(fecha: string) {
  return capitalizar(new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${fecha}T12:00:00`)));
}

function formatearRango(desde: string, hasta: string) {
  return `${fechaCorta.format(new Date(`${desde}T12:00:00`))} – ${fechaCorta.format(new Date(`${hasta}T12:00:00`))}`;
}

function capitalizar(texto: string) {
  return texto ? texto[0].toUpperCase() + texto.slice(1) : texto;
}

function nombreDiaPrograma(fecha: string) {
  return capitalizar(new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric" }).format(new Date(`${fecha}T12:00:00`)));
}

function rangoProgramaTexto(desde: string, hasta: string) {
  const formatear = (fecha: string) => {
    const valor = new Date(`${fecha}T12:00:00`);
    const mes = capitalizar(new Intl.DateTimeFormat("es-AR", { month: "long" }).format(valor));
    return `${valor.getDate()} de ${mes}`;
  };
  return `${formatear(desde)} al ${formatear(hasta)}`;
}

function tipoAsignacion(asignacion: Asignacion) {
  return asignacion.tipo ?? "Salida";
}

function territoriosAsignacion(asignacion: Asignacion) {
  if (asignacion.territorioIds?.length) return asignacion.territorioIds;
  return typeof asignacion.territorioId === "number" ? [asignacion.territorioId] : [];
}

function etiquetaTerritorioAsignacion(asignacion: Asignacion) {
  const tipo = tipoAsignacion(asignacion);
  if (tipo === "Telefonica") return "Telefónico";
  if (tipo === "Revisitas") return "Revisitas";
  if (tipo === "Reunion" || tipo === "Sin salida") return "—";
  return territoriosAsignacion(asignacion).join("-") || "A definir";
}

function asignacionesDeSemana() {
  const { desde, hasta } = rangoSemana(new Date(`${semanaPrograma}T12:00:00`));
  return datosAplicacion.asignaciones
    .filter((item) => item.estado === "Programada" && item.fecha >= desde && item.fecha <= hasta)
    .sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
}

function escaparHtml(valor: unknown) {
  return String(valor ?? "").replace(/[&<>"]/g, (caracter) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[caracter]!);
}

const diasDesde = (fecha?: string) => diasTranscurridos(fecha, HOY);

function estadoTerritorio(registros: RegistroSalida[]): Estado {
  if (!registros.length) return "Sin datos";
  const ultima = [...registros].sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  const dias = diasDesde(ultima.fecha);
  if (dias <= 21) return "Al dia";
  if (dias <= 35) return "Atencion";
  return "Atrasado";
}

function registrosDe(id: number) { return datosAplicacion.registros.filter((r) => territoriosDeRegistro(r).includes(id)); }
function enMes(registro: RegistroSalida, desplazamiento = 0) { return perteneceAlMes(registro, HOY, desplazamiento); }

function configuracionCobertura(): ConfiguracionOperacion {
  return datosAplicacion.configuracion.find((item): item is ConfiguracionOperacion => item.id === "operacion") ?? {
    id: "operacion",
    modoCobertura: "Manual",
    coberturaDesde: "2000-01-01",
  };
}

/** Los administradores ven siempre todo; las opciones se aplican a los demás. */
function visible(opcion: OpcionVisible) {
  return esAdmin() || esVisible(datosAplicacion.configuracion, opcion);
}

/** Aunque los pedidos estén apagados, quien tiene un territorio o una respuesta pendiente conserva su sección. */
function veMisTerritorios() {
  return visible("pedirTerritorio") || respuestasSinVer().length > 0 || datosAplicacion.solicitudes.some((s) =>
    (!firebaseConfigurado || s.solicitadoPorUid === usuario?.uid) && (s.estado === "Pendiente" || (s.estado === "Aprobada" && s.hasta >= fechaIsoLocal(HOY))));
}

function inicioCobertura() {
  const config = configuracionCobertura();
  if (config.modoCobertura === "Mensual") return new Date(HOY.getFullYear(), HOY.getMonth(), 1, 12).toISOString().slice(0, 10);
  if (config.modoCobertura === "Campaña") return datosAplicacion.campanas.find((item) => item.activa)?.desde ?? config.coberturaDesde;
  return config.coberturaDesde;
}

function reservaActiva(cuadraId: string) {
  const hoy = fechaIsoLocal(HOY);
  return datosAplicacion.reservas.find((item) => item.cuadraId === cuadraId && item.hasta >= hoy);
}

function solicitudPropiaPara(cuadraId: string) {
  const hoy = fechaIsoLocal(HOY);
  if (estadoDatos.modo === "local") return datosAplicacion.solicitudes.find((item) => item.estado === "Aprobada" && item.hasta >= hoy && item.cuadraIds.includes(cuadraId));
  return datosAplicacion.solicitudes.find((item) => item.estado === "Aprobada" && item.hasta >= hoy && item.solicitadoPorUid === usuario?.uid && item.cuadraIds.includes(cuadraId));
}

function puedeEditarCuadra(cuadraId: string) {
  return esAdmin() || Boolean(solicitudPropiaPara(cuadraId));
}

function metricasTerritorio(territorio: Territorio) {
  const registros = registrosDe(territorio.id);
  const actuales = registros.filter((r) => enMes(r));
  const anteriores = registros.filter((r) => enMes(r, -1));
  const ultima = [...registros].sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  const cuadras = geometriasCuadras?.features?.filter((feature:any) => Number(feature.properties?.territorioId) === territorio.id) ?? [];
  const progresos = new globalThis.Map(datosAplicacion.progresoCuadras.map((item) => [item.id, item]));
  const desde = inicioCobertura();
  const cuadrasCompletadas = cuadras.filter((feature:any) => {
    const progreso = progresos.get(String(feature.properties?.id));
    return progreso?.estado === "Completada" && progreso.fecha >= desde;
  }).length;
  const cuadrasRevisar = cuadras.some((feature:any) => feature.properties?.needsReview === true);
  const coberturaCuadras = cuadras.length ? Math.round(cuadrasCompletadas / cuadras.length * 100) : null;
  return {
    registros, actuales, anteriores, ultima,
    estado: estadoTerritorio(registros),
    apoyo: promedio(participantes(actuales)),
    cobertura: coberturaCuadras ?? Math.min(100, actuales.reduce((total, r) => total + r.cobertura, 0)),
    coberturaFuente: coberturaCuadras === null ? "estimada" : "cuadras",
    cuadrasTotal: cuadras.length,
    cuadrasCompletadas,
    cuadrasRevisar,
  };
}

function datosGlobales() {
  const registros = datosAplicacion.registros;
  const actuales = registros.filter((r) => enMes(r));
  const anteriores = registros.filter((r) => enMes(r, -1));
  const territoriosMes = new Set(actuales.flatMap(territoriosDeRegistro)).size;
  return {
    registros, actuales, anteriores, territoriosMes,
    hermanos: participantes(actuales).reduce((t, n) => t + n, 0),
    apoyo: promedio(participantes(actuales)),
    cobertura: Math.round(territoriosMes / 96 * 100),
  };
}

const diferencia = diferenciaPorcentual;

/** Para cambios que llegan solos: si hay un formulario abierto, espera a que se cierre para no borrar lo escrito. */
function renderDesdeDatos() {
  if (!recorrido && document.querySelector("dialog[open]")) { renderPendiente = true; return; }
  render();
}
document.addEventListener("close", () => {
  if (renderPendiente && !document.querySelector("dialog[open]")) render();
}, true);

function render() {
  renderPendiente = false;
  if (recorrido) { actualizarRecorrido(); return; }
  const admin = esAdmin();
  panelActivo = panelPermitido(panelActivo, admin);
  // Si justo está leyendo la respuesta, la sección se cierra recién al salir.
  const conPropios = panelActivo === "propios" || veMisTerritorios();
  if (!admin) { categoriaActiva = "Todas"; modoCampana = false; }
  document.body.classList.toggle("vista-simple", !admin);
  if (panelActivo === "propios") marcarRespuestasVistas();
  const global = datosGlobales();
  const actual = territorios.find((t) => t.id === seleccionado) ?? territorios[0];
  const metrica = metricasTerritorio(actual);
  const filtrados = territorios.filter((t) => (categoriaActiva === "Todas" || t.categoria === categoriaActiva) && (!busqueda || String(t.id).includes(busqueda)));
  const diferenciaSalidas = diferencia(global.actuales.length, global.anteriores.length);
  const nombreMesActual = new Intl.DateTimeFormat("es-AR", { month: "long" }).format(HOY);
  const nombreMesAnterior = new Intl.DateTimeFormat("es-AR", { month: "long" }).format(new Date(HOY.getFullYear(), HOY.getMonth() - 1, 1));
  const campanaActiva = datosAplicacion.campanas.find((campana) => campana.activa);

  app.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#" aria-label="Territorios Oeste, San Francisco"><span class="brand-mark">${icono("mapa")}</span><span class="brand-text"><strong>Territorios</strong><small>Oeste · San Francisco</small></span></a>
      <nav class="main-nav" aria-label="Secciones">
        ${navButton("mapa", "Mapa")}${navButton("planificacion", "Salidas", sinRegistrar().length)}${conPropios ? navButton("propios", "Mis territorios", respuestasSinVer().length) : ""}${admin ? navButton("mas", "Administrar", datosAplicacion.solicitudes.filter((s) => s.estado === "Pendiente").length) : navButton("ayuda", "Ayuda")}
      </nav>
      <div class="header-actions">
        ${admin || (estadoDatos.modo === "firebase" && !estadoDatos.conectado) ? `<button id="data-status" class="sync-pill ${estadoDatos.conectado ? "online" : "offline"}" title="${estadoDatos.mensaje}"><i></i>${estadoDatos.modo === "firebase" ? (estadoDatos.conectado ? "Sincronizado" : "Sin conexión") : firebaseConfigurado ? "Conectando" : "Demo local"}</button>` : ""}
        ${firebaseConfigurado ? (usuario ? `<button id="auth-action" class="account-button" title="Cerrar sesión">${usuario.foto ? `<img src="${escaparHtml(usuario.foto)}" alt="">` : "👤"}<span>${usuario.rol === "administrador" ? "Admin" : "Salir"}</span></button>` : '<button id="auth-action" class="account-button logged-out" aria-label="Ingresar con Google"><b class="google-mark" aria-hidden="true">G</b><span>Ingresar</span></button>') : ""}
        ${admin ? '<button id="new-record-top" class="header-primary" aria-label="Registrar salida">+ Registrar salida</button>' : ""}
      </div>
    </header>
    <main class="dashboard ${panelActivo === "mapa" ? "map-mode" : ""} ${tarjetaMinimizada ? "selection-collapsed" : ""}">
      <aside class="sidebar">
        <div class="sidebar-heading"><div><h1>Territorios</h1></div>${admin ? `<span class="count">${filtrados.length}/96</span>` : ""}</div>
        <label class="search"><span>⌕</span><input id="search" value="${busqueda}" inputmode="numeric" placeholder="Buscar por número" aria-label="Buscar territorio por número"></label>
        ${admin ? `<div class="filter-label">CATEGORÍA DEL PLANO</div>
        <div class="category-list">
          <button class="category ${categoriaActiva === "Todas" ? "active" : ""}" data-category="Todas"><span class="all-dots">•••</span><span>Todas</span><b>96</b></button>
          ${categorias.map((c) => `<button class="category ${categoriaActiva === c ? "active" : ""}" data-category="${c}"><i style="background:${colorCategoria[c]}"></i><span>${c}</span><b>${territorios.filter((t) => t.categoria === c).length}</b></button>`).join("")}
        </div>
        <div class="filter-label">ESTADO DE ATENCIÓN</div>
        <div class="status-legend"><span><i class="status-dot current"></i>Al dia</span><span><i class="status-dot warning"></i>Atencion</span><span><i class="status-dot late"></i>Atrasado</span></div>
        ${campanaActiva ? `<button id="campaign-map-toggle" class="campaign-toggle ${modoCampana ? "active" : ""}"><span>◎</span><div><strong>${modoCampana ? "Vista de campaña" : "Ver campaña"}</strong><small>${campanaActiva.completados.length}/${campanaActiva.territorioIds.length} territorios</small></div></button>` : ""}
        <div class="sidebar-note"><span>i</span><p>El color exterior indica la categoria original. El punto superior muestra cuanto tiempo paso desde la ultima salida.</p></div>
        <button id="reset" class="reset-button">Restablecer filtros</button>` : ""}
      </aside>
      <section class="workspace">
        ${admin ? `<div class="summary-row">
          <article><span>Territorios trabajados</span><strong>${global.territoriosMes}</strong><small>de 96 este mes</small></article>
          <article><span>Salidas en ${nombreMesActual}</span><strong>${global.actuales.length}</strong><small><em class="${diferenciaSalidas >= 0 ? "up" : "down"}">${diferenciaSalidas >= 0 ? "↑" : "↓"} ${Math.abs(diferenciaSalidas)}%</em> vs. ${nombreMesAnterior}</small></article>
          <article><span>Apoyo promedio</span><strong>${global.apoyo || "—"}</strong><small>hermanos por salida</small></article>
        </div>` : ""}
        <div class="map-card">
          <div class="map-toolbar"><div><h2>San Francisco</h2></div><div class="map-tools">${admin ? '<button id="map-dimension" class="round-map-action">3D</button>' : ""}<button id="locate-me" class="round-map-action" aria-label="Mostrar mi ubicación" title="Mi ubicación">${icono("ubicacion")}</button><button id="fit-map" class="round-map-action" aria-label="Ver todos los territorios" title="Ver todos">${icono("encuadrar")}</button></div></div>
          <div id="territory-map" aria-label="Mapa interactivo de territorios y cuadras"></div>
          ${panelActivo === "mapa" ? cartelSalida() : ""}
          ${editorCuadra()}
          <div class="route-bar"><strong id="route-count"></strong><button id="route-exit">Terminar</button><span id="route-message" role="status"></span><button id="route-undo" hidden>Deshacer</button></div>
          <div class="map-footer"><span><i class="pulse"></i> ${filtrados.length} territorios visibles</span><span>Cartografía © OpenStreetMap · límites: KML del 28/09/2026</span></div>
        </div>
      </section>
      <aside class="detail-panel">${panelActivo === "mapa" ? panelMapa(actual, metrica) : panelActivo === "estadisticas" ? panelTerritorio(actual, metrica) : panelActivo === "planificacion" ? panelPlanificacion() : panelActivo === "propios" ? panelPropios() : panelActivo === "ayuda" ? panelAyuda(ayudaAbierta, modoInstalar() === "no" ? "" : tarjetaInstalar(false), (condicion) => condicion === "misTerritorios" ? veMisTerritorios() : visible(condicion)) : panelActivo === "mas" ? panelMas() : panelInforme(global)}</aside>
    </main>
    <dialog id="route-summary"><div class="route-result"><h2></h2><p></p><small>Avance del período · Los cambios ya se guardaron.</small>
    <button id="route-done" class="walk-link">Finalizar recorrido</button>
    <button id="route-pause">Pausar y salir</button><button id="route-back">Seguir recorriendo</button></div></dialog>
    ${admin ? modalRegistro() + modalAsignacion() + modalFinalizarAsignacion() + modalCampana() + (esPrincipal() ? modalAdministrador() : "") : ""}${modalSolicitud()}${modalPrograma()}`;
  iniciarMapa(filtrados);
  bindEvents();
  bindCartel();
  atenderPendientes();
  mostrarAvisos();
}

function icono(nombre: "ayuda"|"propios"|"mas"|"mapa"|"estadisticas"|"planificacion"|"informe"|"ubicacion"|"encuadrar"|"compartir") {
  const paths = {
    ayuda:`<circle cx="12" cy="12" r="9"/><path d="M9.4 9.2a2.7 2.7 0 1 1 4 2.4c-.9.5-1.4 1-1.4 2M12 16.8v.2"/>`,
    propios:'<path d="M6 4h12v17l-6-4-6 4Z"/>',
    mas:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    mapa:'<path d="m3 6 5-3 8 3 5-3v15l-5 3-8-3-5 3V6Z"/><path d="M8 3v15M16 6v15"/>',
    estadisticas:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    planificacion:'<path d="M6 3v3M18 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z"/><path d="m8 14 2 2 5-5"/>',
    informe:'<path d="M5 3h10l4 4v14H5V3Z"/><path d="M14 3v5h5M8 13h8M8 17h6"/>',
    ubicacion:'<path d="M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12Z"/><circle cx="12" cy="9" r="2.5"/>',
    encuadrar:'<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
    compartir:'<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5"/>'
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[nombre]}</svg>`;
}
function navButton(panel: Panel, texto: string, avisos = 0) { return `<button data-panel="${panel}" class="nav-button ${panelActivo === panel || (panel === "mas" && ["informe","estadisticas","ayuda"].includes(panelActivo)) ? "active" : ""}">${icono(panel)}<span>${texto}</span>${avisos ? `<b class="nav-aviso" aria-label="${avisos} ${panel === "planificacion" ? "sin anotar" : "sin ver"}">${avisos}</b>` : ""}</button>`; }

function claveRespuestas() { return "territorios:respuestas-vistas:" + (usuario?.uid ?? "visitante"); }

function respuestasVistas(): string[] {
  try { const guardadas = JSON.parse(localStorage.getItem(claveRespuestas()) ?? "[]"); return Array.isArray(guardadas) ? guardadas : []; }
  catch { return []; }
}

/** Pedidos propios ya respondidos y todavía vigentes que la persona no miró. */
function respuestasSinVer() {
  const vistas = respuestasVistas();
  const hoy = fechaIsoLocal(HOY);
  return datosAplicacion.solicitudes.filter((s) => ["Aprobada", "Rechazada"].includes(s.estado) && s.hasta >= hoy
    && (!firebaseConfigurado || s.solicitadoPorUid === usuario?.uid) && !vistas.includes(s.id + s.estado));
}

function marcarRespuestasVistas() {
  const nuevas = respuestasSinVer().map((s) => s.id + s.estado);
  if (nuevas.length) localStorage.setItem(claveRespuestas(), JSON.stringify([...respuestasVistas(), ...nuevas].slice(-100)));
}

/** Abre WhatsApp con el texto listo; la persona elige a quién mandarlo. */
function enlaceWhatsApp(texto: string, territorioId?: number) {
  const url = new URL(location.origin + location.pathname);
  if (territorioId) url.searchParams.set("t", String(territorioId));
  return "https://wa.me/?text=" + encodeURIComponent(texto + " " + url);
}

const CLAVE_AVISOS = "avisos-vistos";
function avisosVistos(): string[] {
  try { return JSON.parse(localStorage.getItem(CLAVE_AVISOS) ?? "[]"); } catch { return []; }
}
function marcarAvisosVistos(avisos: Asignacion[]) {
  localStorage.setItem(CLAVE_AVISOS, JSON.stringify([...new Set([...avisosVistos(), ...avisos.map(claveAviso)])].slice(-60)));
}

function abrirDialogo(id: string, contenido: string) {
  document.querySelector(`#${id}`)?.remove();
  const dialogo = document.createElement("dialog");
  dialogo.id = id;
  dialogo.className = "dialogo-aviso";
  dialogo.innerHTML = contenido;
  dialogo.addEventListener("close", () => dialogo.remove());
  document.body.append(dialogo);
  dialogo.showModal();
  dialogo.querySelectorAll("[data-cerrar]").forEach((boton) => boton.addEventListener("click", () => dialogo.close()));
  return dialogo;
}

function detalleAviso(a: Asignacion) {
  return `<div class="aviso-salida ${a.suspendida ? "suspendida" : ""}"><b>${a.suspendida ? "Se suspende" : "Hay un cambio"}</b>${a.aviso ? `<p>${escaparHtml(a.aviso)}</p>` : ""}</div>`;
}

/** Ya mostrados desde que se abrió la app: al cerrar el cartel puede redibujarse todo antes de guardarlos como vistos. */
const avisosMostrados = new Set<string>();

/** Cada aviso se muestra una sola vez por dispositivo; después queda a la vista en Salidas. */
function mostrarAvisos() {
  if (cargando() || recorrido || document.querySelector("dialog[open]")) return;
  const vistos = avisosVistos();
  const nuevos = avisosVigentes(datosAplicacion.asignaciones, HOY).filter((a) => !vistos.includes(claveAviso(a)) && !avisosMostrados.has(claveAviso(a)));
  if (!nuevos.length) return;
  nuevos.forEach((a) => avisosMostrados.add(claveAviso(a)));
  const dialogo = abrirDialogo("avisos-dialog", `<h2>${nuevos.length === 1 ? "Aviso importante" : "Avisos importantes"}</h2>
    ${nuevos.map((a) => `<section><h3>${fechaLarga(a.fecha)} · ${escaparHtml(horaCorta(a.hora))}</h3>${detalleAviso(a)}${a.suspendida ? "" : `<p>Lugar: ${escaparHtml(a.puntoEncuentro || "a confirmar")}</p>`}</section>`).join("")}
    <button class="walk-link" data-cerrar>Entendido</button>`);
  dialogo.addEventListener("close", () => marcarAvisosVistos(nuevos));
}
window.addEventListener("app-lista", mostrarAvisos);

function abrirAviso(id: string) {
  const salida = datosAplicacion.asignaciones.find((a) => a.id === id);
  if (!salida) return;
  const opcion = (valor: string, titulo: string, marcada: boolean) => `<label class="aviso-opcion"><input type="radio" name="clase" value="${valor}" ${marcada ? "checked" : ""}><span>${titulo}</span></label>`;
  const dialogo = abrirDialogo("aviso-dialog", `<form method="dialog"><h2>Avisar un cambio</h2>
    <p>${fechaLarga(salida.fecha)} · ${escaparHtml(horaCorta(salida.hora))}</p>
    <fieldset><legend>¿Qué pasó?</legend>${opcion("suspendida", "Se suspende", !salida.aviso || Boolean(salida.suspendida))}${opcion("cambio", "Hay un cambio", Boolean(salida.aviso && !salida.suspendida))}</fieldset>
    <label class="aviso-texto"><span></span><textarea name="aviso" rows="3" maxlength="160">${escaparHtml(salida.aviso ?? "")}</textarea></label>
    <small>Lo va a ver cualquiera que abra la app. Si cambió la hora o el lugar, corregilo también en “Ver la semana”.</small>
    <button type="submit" class="walk-link">Guardar aviso</button>
    ${tieneAviso(salida) ? '<button type="button" class="walk-link secondary" data-quitar>Quitar el aviso</button>' : ""}
    <button type="button" class="walk-link secondary" data-cerrar>Cancelar</button></form>`);
  const form = dialogo.querySelector("form")!;
  const texto = form.querySelector("textarea")!;
  const suspende = () => new FormData(form).get("clase") === "suspendida";
  const actualizar = () => {
    texto.required = !suspende();
    texto.placeholder = suspende() ? "Ej.: por lluvia" : "Ej.: nos encontramos en la plaza";
    form.querySelector(".aviso-texto span")!.textContent = suspende() ? "Motivo (si querés)" : "¿Qué cambió?";
  };
  actualizar();
  form.addEventListener("change", actualizar);
  const guardar = async (suspendida: boolean, aviso: string) => {
    const botones = form.querySelectorAll<HTMLButtonElement>("button");
    botones.forEach((boton) => { boton.disabled = true; });
    try {
      // Se parte de la versión más nueva por si otra persona la editó con el formulario abierto.
      const actual = datosAplicacion.asignaciones.find((a) => a.id === id);
      if (!actual) throw new Error("La salida ya no existe.");
      const guardada = await actualizarAsignacion(conAviso(actual, suspendida, aviso));
      datosAplicacion.asignaciones = datosAplicacion.asignaciones.map((a) => a.id === id ? guardada : a);
      if (tieneAviso(guardada)) marcarAvisosVistos([guardada]);
      dialogo.close();
      refrescarDatosLocales();
      render();
      if (tieneAviso(guardada)) abrirDialogo("aviso-listo", `<h2>Aviso guardado</h2><p>Aparece al abrir la app. Para que llegue enseguida, mandalo también al grupo.</p>
        ${botonWhatsApp(guardada)}<button class="walk-link secondary" data-cerrar>Cerrar</button>`);
    } catch (error) {
      mostrarError(error);
      botones.forEach((boton) => { boton.disabled = false; });
    }
  };
  form.addEventListener("submit", (evento) => {
    evento.preventDefault();
    if (!suspende() && !texto.value.trim()) { texto.value = ""; texto.reportValidity(); return; }
    void guardar(suspende(), texto.value);
  });
  form.querySelector("[data-quitar]")?.addEventListener("click", () => void guardar(false, ""));
}

function agregarAlCalendario(id: string) {
  const salida = datosAplicacion.asignaciones.find((a) => a.id === id);
  if (!salida) return;
  const url = location.origin + location.pathname;
  const google = enlaceGoogleCalendar(salida, url);
  // En Android, Google Calendar es el habitual; en Apple cada persona puede usar uno distinto.
  if (/Android/.test(navigator.userAgent)) { window.open(google, "_blank", "noopener"); return; }
  const archivo = URL.createObjectURL(new Blob([archivoCalendario(salida, url)], { type: "text/calendar;charset=utf-8" }));
  const dialogo = abrirDialogo("calendario-dialog", `<h2>Agregar al calendario</h2><p>${fechaLarga(salida.fecha)} · ${escaparHtml(horaCorta(salida.hora))}</p>
    <a class="walk-link" href="${archivo}" download="salida-${salida.fecha}.ics">${/iPhone|iPad/.test(navigator.userAgent) ? "Calendario del iPhone" : "Calendario de este equipo"}</a>
    <a class="walk-link secondary" href="${escaparHtml(google)}" target="_blank" rel="noopener noreferrer">Google Calendar</a>
    <button class="walk-link secondary" data-cerrar>Cancelar</button>`);
  dialogo.addEventListener("close", () => window.setTimeout(() => URL.revokeObjectURL(archivo), 60_000));
  dialogo.querySelectorAll("a").forEach((enlace) => enlace.addEventListener("click", () => window.setTimeout(() => dialogo.close(), 300)));
}

const CLAVE_NO_INSTALAR = "no-instalar";
function ofrecerInstalar() {
  return window.innerWidth <= 760 && !localStorage.getItem(CLAVE_NO_INSTALAR) && modoInstalar() !== "no";
}

async function instalar() {
  const modo = modoInstalar();
  if (modo === "iphone" || modo === "android") abrirDialogo("instalar-dialog", pasosInstalar(modo));
  else if (modo === "boton") {
    await instalarConBoton();
    renderDesdeDatos();
  }
}
escucharInstalacion(() => { if (panelActivo === "ayuda" || panelActivo === "planificacion") renderDesdeDatos(); });

/** Última vez que se trabajó, sea por una salida registrada o por cuadras marcadas en un recorrido. */
function territoriosSugeridos() {
  const ultimas = new globalThis.Map<number, string>();
  const anotar = (id: number, fecha: string) => { if (fecha > (ultimas.get(id) ?? "")) ultimas.set(id, fecha); };
  datosAplicacion.registros.forEach((r) => territoriosDeRegistro(r).forEach((id) => anotar(id, r.fecha)));
  datosAplicacion.progresoCuadras.filter((c) => c.estado === "Completada").forEach((c) => anotar(c.territorioId, c.fecha));
  const hoy = fechaIsoLocal(HOY);
  const ocupados = new Set([
    ...datosAplicacion.asignaciones.filter((a) => a.estado === "Programada" && !a.suspendida && a.fecha >= hoy && a.id !== asignacionEditandoId).flatMap(territoriosAsignacion),
    ...datosAplicacion.reservas.filter((r) => r.hasta >= hoy).map((r) => r.territorioId),
  ]);
  return sugerirTerritorios(territorios.map(({ id }) => ({ id, ultima: ultimas.get(id) })), ocupados);
}

function botonWhatsApp(a: Asignacion) {
  return `<a class="whatsapp" target="_blank" rel="noopener noreferrer" href="${escaparHtml(enlaceWhatsApp(textoSalida(a) + "\n"))}">Mandar por WhatsApp</a>`;
}

/** Texto del lugar en la planilla, la imagen y el mensaje semanal. */
function lugarPrograma(a: Asignacion, vacio: string) {
  return (a.suspendida ? "SUSPENDIDA · " : "") + (a.puntoEncuentro || vacio);
}

/** Al abrir la app un día con salida, lo primero que se ve es la hora y el lugar. */
function elegirInicio() {
  if (inicioResuelto || !datosAplicacion.asignaciones.length) return;
  inicioResuelto = true;
  if (panelActivo === "mapa" && salidasDelDia(datosAplicacion.asignaciones, fechaIsoLocal(HOY)).length) panelActivo = "planificacion";
}
["pointerdown", "keydown"].forEach((tipo) => window.addEventListener(tipo, () => { if (!cargando()) inicioResuelto = true; }, { capture: true }));

function panelMapa(territorio: Territorio, m: ReturnType<typeof metricasTerritorio>) {
  return continuar() + fichaMapa(territorio, m);
}

function fichaMapa(territorio: Territorio, m: ReturnType<typeof metricasTerritorio>) {
  const admin = esAdmin();
  if (!territorioMarcado()) return `<div class="map-selection-card map-hint"><p><strong>Elegí un territorio</strong>Tocalo en el mapa o escribí su número arriba.</p></div>`;
  const propio = pedidoPropio(territorio.id, "Aprobada");
  const enEspera = !propio && pedidoPropio(territorio.id, "Pendiente");
  const estadoClase = m.estado === "Al dia" ? "current" : m.estado === "Atencion" ? "warning" : "late";
  const campana = datosAplicacion.campanas.find((item) => item.activa);
  const completado = campana?.completados.includes(territorio.id);
  const reservadas = datosAplicacion.reservas.filter((item) => item.territorioId === territorio.id && item.hasta >= fechaIsoLocal(HOY)).length;
  const salidas = datosAplicacion.asignaciones.filter((a) => a.estado === "Programada" && !a.suspendida && a.fecha >= fechaIsoLocal(HOY) && territoriosAsignacion(a).includes(territorio.id))
    .sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`)).slice(0, 2);
  return `<div class="map-selection-card ${tarjetaMinimizada ? "collapsed" : ""}">
    <button id="toggle-selection-card" class="selection-toggle" aria-label="${tarjetaMinimizada ? "Expandir" : "Minimizar"} ficha"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
    <div class="selection-color" style="--selection:${colorCategoria[territorio.categoria]}"></div>
    <div class="selection-main"><h2>Territorio ${territorio.id}</h2>${salidas.length ? `<p class="ficha-salidas">${salidas.map((a) => `<b style="--dia:${colorDia(a.fecha)}">${nombreDiaPrograma(a.fecha)} · ${escaparHtml(horaCorta(a.hora))}</b>`).join("")}</p>` : ""}${admin ? `<p><i class="status-dot ${estadoClase}"></i>${m.estado}${m.ultima ? ` · hace ${diasDesde(m.ultima.fecha)} días` : " · sin registros"}</p>` : ""}${m.cuadrasTotal ? `<small class="block-summary">${textoCuadras(m, reservadas)}</small><div class="block-legend"><span><i class="pending"></i>Pendiente</span><span><i class="progress"></i>En curso</span><span><i class="reserved"></i>Reservada</span><span><i class="complete"></i>Completa</span></div>` : ""}</div>
    <div class="selection-buttons"><button id="share-territory" class="share-action" aria-label="Compartir territorio">${icono("compartir")}<span>Compartir</span></button>${modoCampana && campana ? `<button id="toggle-campaign-complete" class="campaign-complete ${completado ? "done" : ""}">${completado ? "✓ Completado" : "Marcar completo"}</button>` : ""}${propio && !admin ? "" : enEspera && !admin ? '<button data-panel-ficha="propios" class="request-action">Pedido enviado</button>' : !visible("pedirTerritorio") ? "" : `<button id="request-territory" class="request-action ${admin ? "" : "principal"}">Pedir territorio</button>`}${admin ? '<button id="view-stats" class="selection-action">Estadísticas <span>→</span></button>' : ""}</div>
    ${propio || visible("verRecorrido") ? `<button id="route-start" class="route-start ${admin || propio ? "" : "secondary"}" ${m.cuadrasTotal && capasListas ? "" : "disabled"}>${admin || propio ? "Iniciar recorrido" : "Ver recorrido"}</button>` : ""}
  </div>`;
}

function textoCuadras(m: ReturnType<typeof metricasTerritorio>, reservadas: number) {
  return `${m.cuadrasCompletadas} de ${m.cuadrasTotal} cuadras completadas${reservadas ? ` · ${reservadas} reservadas` : ""}${m.cuadrasRevisar && esAdmin() ? " · revisar división" : ""}`;
}

function pedidoPropio(territorioId: number, estado: SolicitudTerritorio["estado"]) {
  const hoy = fechaIsoLocal(HOY);
  return datosAplicacion.solicitudes.some((item) => item.territorioId === territorioId && item.estado === estado && item.hasta >= hoy
    && (!firebaseConfigurado || item.solicitadoPorUid === usuario?.uid));
}

function editorCuadra() {
  const feature = geometriasCuadras?.features?.find((item:any) => String(item.properties?.id) === cuadraSeleccionada);
  const progreso = datosAplicacion.progresoCuadras.find((item) => item.id === cuadraSeleccionada);
  const estado = progreso?.estado ?? "Pendiente";
  const reserva = cuadraSeleccionada ? reservaActiva(cuadraSeleccionada) : undefined;
  const puedeEditar = Boolean(cuadraSeleccionada && puedeEditarCuadra(cuadraSeleccionada));
  const historial = progreso?.historial?.slice(-3).reverse() ?? [];
  return `<aside id="block-editor" class="block-editor ${feature ? "" : "hidden"}" aria-live="polite">
    <button id="close-block-editor" class="block-close" aria-label="Cerrar cuadra">×</button>
    <div><strong id="block-title">${feature ? `Cuadra ${feature.properties.numero} · Territorio ${feature.properties.territorioId}` : "Seleccioná una cuadra"}</strong><small id="block-state">Estado: ${estado}${progreso?.fecha ? ` · ${fechaCorta.format(new Date(`${progreso.fecha}T12:00:00`))}` : ""}</small>${reserva ? `<small class="reservation-note">Reservada hasta ${fechaCorta.format(new Date(`${reserva.hasta}T12:00:00`))}</small>` : ""}</div>
    ${puedeEditar ? `<div class="block-state-actions">
      ${(["Pendiente","En curso","Completada"] as EstadoCuadra[]).map((item)=>`<button data-block-state="${item}" class="${estado===item?"active":""}">${item === "Completada" ? "✓ " : ""}${item}</button>`).join("")}
    </div>` : ""}
    ${historial.length && esAdmin() ? `<div class="block-history"><span>Actividad reciente</span>${historial.map((item)=>`<small>${item.estado} · ${fechaCorta.format(new Date(`${item.fecha}T12:00:00`))}</small>`).join("")}</div>` : ""}
    ${feature && !puedeEditar ? `<p class="block-locked">${reserva ? "Otra persona tiene reservada esta cuadra." : "Para marcar esta cuadra, primero pedí el territorio."}</p>` : ""}
  </aside>`;
}

/** Lugar que ocupa la ficha en la computadora, para que no tape el territorio. */
function margenFicha() {
  return Math.max(250,(document.querySelector<HTMLElement>(".map-selection-card")?.offsetHeight??0)+45);
}

function enfocarTerritorio(id:number) {
  const territorio=territorios.find(item=>item.id===id);
  const feature=geometriasTerritorios?.features?.find((item:any)=>Number(item.properties?.id)===id);
  if(!territorio||!mapa||!feature) return;
  seleccionado=id;
  territorioElegido=true;
  const ficha=document.querySelector<HTMLElement>(".map-selection-card");
  if(ficha){ficha.outerHTML=fichaMapa(territorio,metricasTerritorio(territorio));bindFicha();}
  const dialogoSolicitud=document.querySelector<HTMLDialogElement>("#request-dialog");
  if(dialogoSolicitud&&!dialogoSolicitud.open){dialogoSolicitud.outerHTML=modalSolicitud();bindSolicitud();}
  pintarMapa();
  cuadraSeleccionada=null;
  document.querySelector("#block-editor")?.classList.add("hidden");
  const points=feature.geometry.coordinates[0] as number[][];
  const bounds=points.reduce((result,point)=>result.extend(point as [number,number]),new LngLatBounds(points[0] as [number,number],points[0] as [number,number]));
  const mobile=window.innerWidth<=760;
  mapa.fitBounds(bounds,{padding:recorrido?{top:80,right:30,bottom:180,left:30}:mobile?{top:document.querySelector(".cartel-salida")&&tarjetaMinimizada?200:115,right:34,bottom:tarjetaMinimizada?150:270,left:34}:{top:90,right:90,bottom:margenFicha(),left:285},pitch:recorrido?0:INCLINACION,maxZoom:17,duration:720,essential:true});
  const url=new URL(location.href);url.searchParams.set("t",String(id));history.replaceState({},"",url);
}

function panelTerritorio(territorio: Territorio, m: ReturnType<typeof metricasTerritorio>) {
  const estadoClase = m.estado === "Al dia" ? "current" : m.estado === "Atencion" ? "warning" : "late";
  const puedeEditar = esAdmin();
  return `<div class="detail-head"><div><span class="eyebrow">DETALLE ACTUAL</span><h2>Territorio ${territorio.id}</h2></div><span class="category-badge" style="--badge:${colorCategoria[territorio.categoria]}"><i></i>${territorio.categoria}</span></div>
    <div class="attention-card ${estadoClase}"><div><span>Estado de atencion</span><strong>${m.estado}</strong><small>${m.ultima ? `Ultima salida hace ${diasDesde(m.ultima.fecha)} dias` : "No hay registros"}</small></div><i class="attention-light"></i></div>
    <div class="coverage-card"><div class="coverage-copy"><span>Cobertura actual</span><strong>${m.cobertura}%</strong><small>${m.coberturaFuente === "cuadras" ? `${m.cuadrasCompletadas} de ${m.cuadrasTotal} cuadras completas${m.cuadrasRevisar ? " · división a revisar" : ""}` : "Estimación de las salidas del mes"}</small></div><div class="ring" style="--value:${m.cobertura * 3.6}deg;--ring:${colorCategoria[territorio.categoria]}"><span>${m.cobertura}</span></div></div>
    <div class="detail-metrics"><article><span>Salidas</span><strong>${m.actuales.length}</strong><small>${m.anteriores.length} el mes anterior</small></article><article><span>Apoyo promedio</span><strong>${m.apoyo || "—"}</strong><small>hermanos por salida</small></article></div>
    <div class="recent-list"><div class="section-title"><span>Salidas recientes</span><button id="new-record-inline" ${puedeEditar ? "" : "disabled"}>+ Agregar</button></div>${m.registros.sort((a,b)=>b.fecha.localeCompare(a.fecha)).slice(0,4).map((r)=>`<div class="record-row"><time>${fechaCorta.format(new Date(`${r.fecha}T12:00:00`))}</time><div><strong>${r.modalidad}</strong><small>${r.hermanos ? `${r.hermanos} participantes · ` : ""}${r.cobertura}% de cobertura</small></div>${r.demo ? '<span class="demo-tag">DEMO</span>' : '<span class="real-tag">REAL</span>'}</div>`).join("") || '<p class="empty">Todavia no hay salidas registradas.</p>'}</div>
    <button class="primary-action" id="new-record-detail" ${puedeEditar ? "" : "disabled"}>Registrar una salida <span>→</span></button>
    <p class="data-warning">Se guardan cantidades agregadas, no nombres de publicadores.</p>`;
}

function horaCorta(hora: string) { return hora.replace(/^0(?=\d)/, ""); }

function enlaceComoLlegar(lugar: string) {
  const destino = encodeURIComponent(lugar);
  return /iPhone|iPad/i.test(navigator.userAgent)
    ? "https://maps.apple.com/?daddr=" + destino
    : "https://www.google.com/maps/dir/?api=1&destination=" + destino;
}

function tarjetaSalida(a: Asignacion, conDia: boolean) {
  const esHoy = a.fecha === fechaIsoLocal(HOY);
  const punto = a.puntoEncuentro.trim();
  const enlace = enlaceComoLlegar(punto + ", San Francisco, Córdoba, Argentina");
  const ids = [...territoriosAsignacion(a)].sort((x, y) => x - y);
  const [dia, fecha] = fechaLarga(a.fecha).split(", ");
  return `${conDia ? `<h3 class="salida-dia"><span>${dia}</span>${esHoy ? "<b>Hoy</b>" : ""}<time datetime="${a.fecha}">${fecha ?? ""}</time></h3>` : ""}
  <article class="today-card ${esHoy ? "" : "upcoming"} ${a.suspendida ? "suspendida" : ""}" style="--dia:${colorDia(a.fecha)}">
    ${tieneAviso(a) ? detalleAviso(a) : ""}
    <div class="salida-cuerpo"><b class="salida-hora">${escaparHtml(horaCorta(a.hora))}</b><div>
      <strong>${escaparHtml(punto || "Lugar a confirmar")}</strong>
      ${a.encargado ? `<p>Encargado: ${escaparHtml(a.encargado)}</p>` : ""}
      ${a.grupo ? `<p>${escaparHtml(a.grupo)}</p>` : ""}
      ${ids.length ? `<p>${ids.length === 1 ? "Territorio" : "Territorios"} ${ids.join(", ")}</p>` : ""}</div></div>
    <div class="salida-acciones">${territoriosAsignacion(a).map(id => esHoy && !a.suspendida ? `<button data-walk="${id}">Recorrer territorio ${id}</button>` : "").join("")}${!esHoy && salidasDelMapa().some((s) => s.id === a.id) ? `<button data-ver-salida="${escaparHtml(a.id)}">Ver en el mapa</button>` : ""}
    ${punto && !a.suspendida ? `<a href="${enlace}" target="_blank" rel="noopener noreferrer">Cómo llegar</a>` : ""}
    ${a.tipo !== "Sin salida" && !esHoy && !a.suspendida ? `<button data-calendario="${escaparHtml(a.id)}">Agregar al calendario</button>` : ""}
    ${a.tipo === "Sin salida" ? "" : (visible("mandarWhatsApp") ? botonWhatsApp(a) : "") + (esAdmin() ? `<button class="avisar" data-aviso="${escaparHtml(a.id)}">${tieneAviso(a) ? "Cambiar el aviso" : "Avisar un cambio"}</button>` : "")}</div>
  </article>`;
}

let volverAlPrograma = false;

/** Solo administradores: son quienes pueden anotar los resultados. */
function sinRegistrar() {
  return esAdmin() ? salidasSinRegistrar(datosAplicacion.asignaciones, new Date()) : [];
}

function recordatorioRegistro() {
  const faltan = sinRegistrar();
  if (!faltan.length) return "";
  return `<section class="sin-registrar"><h3>${faltan.length === 1 ? "Falta anotar una salida" : `Falta anotar ${faltan.length} salidas`}</h3>
    ${faltan.map((a) => `<article><strong>${fechaLarga(a.fecha)} · ${escaparHtml(horaCorta(a.hora))}</strong>
      <p>${territoriosAsignacion(a).length === 1 ? "Territorio" : "Territorios"} ${[...territoriosAsignacion(a)].sort((x, y) => x - y).join(", ")}${a.encargado ? ` · Encargado: ${escaparHtml(a.encargado)}` : ""}</p>
      <button class="walk-link" data-complete-assignment="${escaparHtml(a.id)}">Anotar qué se trabajó</button>
      <a class="whatsapp" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${escaparHtml(encodeURIComponent(textoRecordatorio(a)))}">Preguntar por WhatsApp</a>
      <button class="walk-link secondary" data-no-se-hizo="${escaparHtml(a.id)}">No se hizo</button></article>`).join("")}</section>`;
}

async function marcarNoSeHizo(id: string) {
  const salida = datosAplicacion.asignaciones.find((a) => a.id === id);
  if (!salida || !confirm("¿Seguro que esta salida no se hizo? Va a quedar como suspendida en la planilla.")) return;
  try {
    const guardada = await actualizarAsignacion(conAviso(salida, true, ""));
    datosAplicacion.asignaciones = datosAplicacion.asignaciones.map((a) => a.id === id ? guardada : a);
    refrescarDatosLocales();
    render();
  } catch (error) { mostrarError(error); }
}

function panelPlanificacion() {
  const hoy = salidasDelDia(datosAplicacion.asignaciones, fechaIsoLocal(HOY));
  const proximas = [...datosAplicacion.asignaciones].filter((item) => item.estado === "Programada" && item.fecha > fechaIsoLocal(HOY)).sort((a,b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`)).slice(0,4);
  const finalizadas = [...datosAplicacion.asignaciones].filter((item) => item.estado === "Completada").sort((a,b) => (b.completadaEn??b.fecha).localeCompare(a.completadaEn??a.fecha)).slice(0,3);
  const puedeEditar = esAdmin();
  return `<div class="detail-head"><div><h2>Salidas</h2></div>${visible("verSemana") ? '<button id="open-program" class="print-button">Ver la semana</button>' : ""}</div>
    ${recordatorioRegistro()}
    ${hoy.length ? hoy.map((a, i) => tarjetaSalida(a, i === 0)).join("") : '<p class="empty">Hoy no hay salidas programadas.</p>'}
    <div class="section-title"><span>Próximas salidas</span>${puedeEditar ? '<button id="new-assignment">+ Nueva salida</button>' : ""}</div>
    <div class="assignment-list">${proximas.map((a, i) => tarjetaSalida(a, a.fecha !== proximas[i - 1]?.fecha)).join("") || '<p class="empty">Todavía no hay próximas salidas cargadas.</p>'}</div>
    ${puedeEditar&&finalizadas.length?`<div class="section-title"><span>Finalizadas recientemente</span></div><div class="assignment-list completed-list">${finalizadas.map(tarjetaAsignacion).join("")}</div>`:""}
    ${ofrecerInstalar() ? tarjetaInstalar(true) : ""}
    ${puedeEditar ? pendientes() : ""}`;
}

function pendientes() {
  const prioridades = territorios.map((t) => ({ t, m: metricasTerritorio(t) })).filter(({m}) => m.cobertura < 100).sort((a,b) => diasDesde(b.m.ultima?.fecha) - diasDesde(a.m.ultima?.fecha));
  return `<details class="pending-list"><summary>Territorios pendientes · ${prioridades.length}</summary>
    <div class="priority-list">${prioridades.map(({t,m},i)=>`<button data-walk="${t.id}" class="priority-item"><span class="priority-number">${i+1}</span><div><strong>Territorio ${t.id}</strong><small>${m.ultima ? `${diasDesde(m.ultima.fecha)} días sin salida` : "Sin registros"}</small></div><span class="priority-arrow">→</span></button>`).join("")}</div>
  </details>`;
}

function panelPropios() {
  const falta = firebaseConfigurado && !usuario;
  const solicitudes = datosAplicacion.solicitudes.filter(s => !firebaseConfigurado || s.solicitadoPorUid === usuario?.uid)
    .sort((a,b) => b.creadoEn.localeCompare(a.creadoEn));
  return `<div class="detail-head"><h2>Mis territorios</h2></div>
    ${falta ? '<p class="panel-help">Ingresá con tu cuenta de Google para pedir un territorio y ver los que tenés.</p><button class="login-callout" data-login><b class="google-mark" aria-hidden="true">G</b><span><strong>Ingresar con Google</strong></span><i>→</i></button>' : ""}
    ${continuar()}
    ${falta ? "" : `<div class="request-list">${solicitudes.map(s => {
      const avance = resumenCuadras(s.cuadraIds, datosAplicacion.progresoCuadras, inicioCobertura());
      return tarjetaSolicitud(s) + (s.estado === "Aprobada" && s.hasta >= fechaIsoLocal(HOY)
        ? `<button class="walk-link" data-walk="${s.territorioId}">Recorrer territorio ${s.territorioId} · ${avance.completas} de ${s.cuadraIds.length} cuadras</button>` : "");
    }).join("") || '<p class="empty">Todavía no pediste ningún territorio.</p>'}</div>
    ${territorioMarcado() && !pedidoPropio(seleccionado, "Pendiente") && !pedidoPropio(seleccionado, "Aprobada") ? `<button id="request-from-planning" class="walk-link">Pedir el territorio ${seleccionado}</button>` : ""}
    <button data-panel="mapa" class="walk-link secondary">Elegir ${territorioMarcado() ? "otro" : "un territorio"} en el mapa</button>`}`;
}

function panelMas() {
  const campana = datosAplicacion.campanas.find((item) => item.activa);
  const porcentajeCampana = campana ? Math.round(campana.completados.length / Math.max(1, campana.territorioIds.length) * 100) : 0;
  const puedeEditar = esAdmin();
  return `<div class="detail-head"><h2>Administrar</h2></div>
    <h3 class="group-label">Pedidos de territorio</h3>
    <div class="request-list">${datosAplicacion.solicitudes.filter(s=>["Pendiente","Aprobada"].includes(s.estado)).sort((a,b)=>b.estado.localeCompare(a.estado)).map(tarjetaSolicitud).join("") || '<p class="empty">No hay pedidos activos.</p>'}</div>
    ${puedeEditar ? panelVisibilidad() : ""}
    <h3 class="group-label">Informes</h3>
    <div class="more-list"><button data-panel="estadisticas">Estadísticas · T${seleccionado} →</button>
    <button data-panel="informe">Informe mensual →</button>
    <button data-panel="ayuda">Ayuda para publicadores →</button></div>
    <h3 class="group-label">Campañas</h3>
    ${campana ? `<div class="campaign-card"><div class="campaign-heading"><span>CAMPAÑA ACTIVA</span><b>${escaparHtml(campana.nombre)}</b></div><strong>${campana.completados.length}<small>/${campana.territorioIds.length}</small></strong><div class="report-progress"><i style="width:${porcentajeCampana}%"></i></div><p>${porcentajeCampana}% completado · ${formatearRango(campana.desde, campana.hasta)}</p></div>` : '<div class="empty-campaign"><strong>Sin campaña activa</strong></div>'}
    ${puedeEditar ? `<button class="walk-link" id="new-campaign">Crear campaña</button>
      <h3 class="group-label">Administración</h3>
      <div class="more-list"><button id="open-program">Gestionar programa →</button>
      <button id="new-record-inline">Registrar salida →</button></div>
` : ""}
    ${esPrincipal() ? listaAdministradores() : ""}`;
}

function panelVisibilidad() {
  return `<h3 class="group-label">Qué ven los demás</h3>
    <p class="panel-help">Elegí qué aparece para quienes no son administradores. Vos seguís viendo todo.</p>
    <div class="opciones-visibles">${opcionesVisibles.map(({ id, titulo, detalle }) => {
      const activa = esVisible(datosAplicacion.configuracion, id);
      return `<button type="button" role="switch" aria-checked="${activa}" aria-describedby="detalle-${id}" data-visibilidad="${id}"><span><strong>${titulo}</strong><small id="detalle-${id}">${detalle}</small></span><b aria-hidden="true">${activa ? "Se ve" : "Oculto"}</b></button>`;
    }).join("")}</div>`;
}

async function cambiarVisibilidad(boton: HTMLButtonElement) {
  const opcion = boton.dataset.visibilidad as OpcionVisible;
  document.querySelectorAll<HTMLButtonElement>("[data-visibilidad]").forEach((otro) => { otro.disabled = true; });
  try {
    const nueva = conOpcion(datosAplicacion.configuracion, opcion, !esVisible(datosAplicacion.configuracion, opcion));
    await guardarConfiguracion(nueva);
    datosAplicacion.configuracion = [...datosAplicacion.configuracion.filter((item) => item.id !== "visibilidad"), nueva];
    refrescarDatosLocales();
  } catch (error) { mostrarError(error); }
  render();
  document.querySelector<HTMLButtonElement>(`[data-visibilidad="${opcion}"]`)?.focus();
}

function listaAdministradores() {
  const personas = [...datosAplicacion.administradores].sort((a, b) => a.nombre.localeCompare(b.nombre));
  return `<h3 class="group-label">Administradores</h3>
    <p class="panel-help">Pueden organizar salidas y aprobar pedidos. Solo vos podés agregar o quitar personas.</p>
    ${personas.map((persona) => `<div class="admin-item"><div><strong>${escaparHtml(persona.nombre)}</strong><small>${escaparHtml(persona.id)}</small></div><button type="button" data-remove-admin="${escaparHtml(persona.id)}" aria-label="Quitar a ${escaparHtml(persona.nombre)}">Quitar</button></div>`).join("") || '<p class="empty">Todavía no agregaste a nadie.</p>'}
    <button class="walk-link" id="new-admin">+ Agregar administrador</button>`;
}

function modalAdministrador() {
  return `<dialog id="admin-dialog"><form id="admin-form" method="dialog"><div class="modal-head"><h2>Agregar administrador</h2><button type="button" data-close="admin-dialog" aria-label="Cerrar">×</button></div><p class="modal-copy">Va a poder crear y borrar salidas, aprobar pedidos y ver los registros.</p><div class="form-grid"><label class="full">Nombre<input required name="nombre" maxlength="60" autocomplete="off" placeholder="Nombre y apellido"></label><label class="full">Correo de Google<input required name="correo" type="email" maxlength="120" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="nombre@gmail.com"><small>El mismo con el que toca “Ingresar”.</small></label></div><div class="modal-actions"><button type="button" data-close="admin-dialog">Cancelar</button><button type="submit">Agregar</button></div></form></dialog>`;
}

function tarjetaAsignacion(asignacion: Asignacion) {
  const territorioPrincipal = territoriosAsignacion(asignacion)[0];
  const contenido = `<time>${fechaCorta.format(new Date(`${asignacion.fecha}T12:00:00`))}<b>${escaparHtml(asignacion.hora)}</b></time><div><strong>${escaparHtml(etiquetaTerritorioAsignacion(asignacion))} · ${escaparHtml(asignacion.encargado || asignacion.grupo || "Sin encargado")}</strong><small>${escaparHtml(asignacion.puntoEncuentro || "Punto a confirmar")}${asignacion.grupo ? ` · ${escaparHtml(asignacion.grupo)}` : ""}</small></div>${asignacion.estado==="Completada"?'<span class="done-tag">✓ HECHA</span>':asignacion.demo ? '<span class="demo-tag">DEMO</span>' : ""}`;
  return territorioPrincipal
    ? `<button data-select="${territorioPrincipal}" class="assignment-item">${contenido}</button>`
    : `<article class="assignment-item static">${contenido}</article>`;
}

function tarjetaSolicitud(solicitud: SolicitudTerritorio) {
  const admin = esAdmin();
  const propia = !firebaseConfigurado || solicitud.solicitadoPorUid === usuario?.uid;
  const privada = admin || propia;
  const estados: Partial<Record<SolicitudTerritorio["estado"], string>> = { Pendiente: "Esperando respuesta", Aprobada: "Aprobado", Completada: "Terminado", Cancelada: "Cancelado", Rechazada: "No aprobado" };
  return `<article class="request-card">
    <div class="request-card-head"><div><strong>Territorio ${solicitud.territorioId}</strong><small>${solicitud.alcance} · ${solicitud.cuadraIds.length} cuadras</small></div><span class="request-status ${solicitud.estado.toLowerCase()}">${admin ? solicitud.estado : estados[solicitud.estado] ?? solicitud.estado}</span></div>
    <p>${formatearRango(solicitud.desde, solicitud.hasta)} · ${solicitud.modalidad}${privada && solicitud.aliasPrivado ? ` · ${escaparHtml(solicitud.aliasPrivado)}` : ""}</p>
    ${privada && solicitud.observacion ? `<small class="request-note">${escaparHtml(solicitud.observacion)}</small>` : ""}
    ${admin && solicitud.estado === "Pendiente" ? `<div class="request-actions"><button data-request-reject="${solicitud.id}">Rechazar</button><button data-request-approve="${solicitud.id}">Aprobar</button></div>` : ""}
    ${(admin || propia) && solicitud.estado === "Aprobada" ? `<div class="request-actions"><button data-request-close="Cancelada" data-request-id="${solicitud.id}">${admin ? "Cancelar" : "Devolver sin terminar"}</button><button data-request-close="Completada" data-request-id="${solicitud.id}">${admin ? "Finalizar" : "Ya lo terminé"}</button></div>` : ""}
    ${propia && solicitud.estado === "Pendiente" && !admin ? `<div class="request-actions"><button data-request-close="Cancelada" data-request-id="${solicitud.id}">Cancelar pedido</button></div>` : ""}
    ${admin && solicitud.estado === "Aprobada" ? `<a class="whatsapp" target="_blank" rel="noopener noreferrer" href="${escaparHtml(enlaceWhatsApp(`Hola, ya tenés asignado el territorio ${solicitud.territorioId} hasta el ${fechaLarga(solicitud.hasta).toLowerCase()}. Podés verlo acá:`, solicitud.territorioId))}">Avisar por WhatsApp</a>` : ""}
    ${!admin && propia && solicitud.estado === "Pendiente" ? `<a class="whatsapp" target="_blank" rel="noopener noreferrer" href="${escaparHtml(enlaceWhatsApp(`Hola, pedí el territorio ${solicitud.territorioId} en la aplicación. ¿Me lo podés aprobar?`))}">Avisar al administrador por WhatsApp</a>` : ""}
  </article>`;
}

function panelInforme(g: ReturnType<typeof datosGlobales>) {
  const salidasAnt = g.anteriores.length;
  const apoyoAnt = promedio(participantes(g.anteriores));
  const nombreAnterior = new Intl.DateTimeFormat("es-AR", { month: "long" }).format(new Date(HOY.getFullYear(), HOY.getMonth()-1, 1));
  const config = configuracionCobertura();
  const puedeConfigurar = esAdmin();
  return `<div class="detail-head"><div><span class="eyebrow">RESUMEN CONGREGACIONAL</span><h2>${mesNombre.format(HOY)}</h2></div><button id="print-report" class="print-button">Imprimir</button></div>
    <div class="report-hero"><span>Cobertura territorial</span><strong>${g.territoriosMes}<small>/96</small></strong><div class="report-progress"><i style="width:${g.cobertura}%"></i></div><p>${g.cobertura}% de los territorios tuvo al menos una salida este mes.</p></div>
    <div class="report-grid"><article><span>Salidas</span><strong>${g.actuales.length}</strong><small>${diferencia(g.actuales.length,salidasAnt)}% vs. ${nombreAnterior}</small></article><article><span>Participaciones</span><strong>${g.hermanos || "—"}</strong><small>suma de asistentes por salida</small></article><article><span>Apoyo promedio</span><strong>${g.apoyo || "—"}</strong><small>${g.apoyo && apoyoAnt ? `${diferencia(g.apoyo,apoyoAnt)}% vs. ${nombreAnterior}` : "Solo salidas con asistencia"}</small></article></div>
    <div class="report-section"><strong>Atencion territorial</strong>${(["Al dia","Atencion","Atrasado"] as Estado[]).map(e=>{const n=territorios.filter(t=>estadoTerritorio(registrosDe(t.id))===e).length;return `<div class="report-line"><span><i class="status-dot ${e==="Al dia"?"current":e==="Atencion"?"warning":"late"}"></i>${e}</span><b>${n}</b></div>`}).join("")}</div>
    <div class="coverage-settings"><div><strong>Período de cuadras</strong><p>Las cuadras completadas se cuentan desde ${fechaCorta.format(new Date(`${inicioCobertura()}T12:00:00`))}.</p></div><select id="coverage-mode" ${puedeConfigurar ? "" : "disabled"}>${(["Mensual","Campaña","Manual"] as const).map((modo)=>`<option ${config.modoCobertura===modo?"selected":""}>${modo}</option>`).join("")}</select><button id="reset-coverage" ${puedeConfigurar ? "" : "disabled"}>Reiniciar hoy</button></div>
    <div class="privacy-box"><strong>Criterio de las métricas</strong><p>Salidas y apoyo: mes calendario. Cobertura por cuadras: período configurable. No se publican nombres; las notas personales de solicitudes son privadas.</p></div>
    ${estadoDatos.modo === "local" ? '<button id="restore-demo" class="reset-button danger">Restaurar datos demostrativos</button>' : ""}`;
}

function cuadrasConEstado() {
  if (!geometriasCuadras) return null;
  const progresos = new globalThis.Map(datosAplicacion.progresoCuadras.map((item) => [item.id, item]));
  return {
    ...geometriasCuadras,
    features: geometriasCuadras.features.map((feature:any) => {
      const progreso = progresos.get(String(feature.properties?.id));
      const reserva = reservaActiva(String(feature.properties?.id));
      return { ...feature, properties: { ...feature.properties, estado: recorrido ? estadoRecorrido(String(feature.properties.id)) : progreso?.estado ?? "Pendiente", fechaEstado: progreso?.fecha ?? "", reservada: Boolean(reserva), reservaHasta: reserva?.hasta ?? "" } };
    }),
  };
}

function mostrarEditorCuadra(id: string) {
  cuadraSeleccionada = id;
  const actual = document.querySelector<HTMLElement>("#block-editor");
  if (actual) actual.outerHTML = editorCuadra();
  bindBlockEditor();
}

function bindBlockEditor() {
  document.querySelector("#close-block-editor")?.addEventListener("click",()=>{cuadraSeleccionada=null;document.querySelector("#block-editor")?.classList.add("hidden");});
  document.querySelectorAll<HTMLButtonElement>("[data-block-state]").forEach((boton)=>boton.addEventListener("click",async()=>{
    const id=cuadraSeleccionada;
    const feature=geometriasCuadras?.features?.find((item:any)=>String(item.properties?.id)===id);
    if(!id||!feature)return;
    try{
      await actualizarCuadra(id,Number(feature.properties.territorioId),boton.dataset.blockState as EstadoCuadra);
      refrescarDatosLocales();
      const source=mapa?.getSource("cuadras") as any;
      source?.setData(cuadrasConEstado());
      mostrarEditorCuadra(id);
      const resumen=document.querySelector<HTMLElement>(".block-summary");
      const territorio=territorios.find((item)=>item.id===Number(feature.properties.territorioId));
      if(resumen&&territorio){const metrica=metricasTerritorio(territorio);const reservadas=datosAplicacion.reservas.filter((item)=>item.territorioId===territorio.id&&item.hasta>=fechaIsoLocal(HOY)).length;resumen.textContent=`${metrica.cuadrasCompletadas}/${metrica.cuadrasTotal} cuadras completadas${reservadas?` · ${reservadas} reservadas`:""}${metrica.cuadrasRevisar?" · revisar división":""}`;}
    }catch(error){mostrarError(error);}
  }));
}

function actualizarBotonPerspectiva() {
  const boton = document.querySelector<HTMLButtonElement>("#map-dimension");
  if (!boton || !mapa) return;
  const modo = mapa.getPitch() > 0 ? "2D" : "3D";
  boton.textContent = modo;
  boton.title = "Cambiar a vista " + modo;
  boton.setAttribute("aria-label", boton.title);
  boton.onclick = () => {
    if (!mapa) return;
    const plano = mapa.getPitch() > 0;
    mapa.easeTo({ pitch: plano ? 0 : 55, bearing: plano ? 0 : mapa.getBearing(), duration: 550 });
  };
}

/** Base clara y neutra para que se destaquen los territorios de la semana y se lean las calles. */
function suavizarBase(map: Map) {
  const colores: [string, string, string][] = [
    ["background","background-color","#f4f4ee"],["landuse_residential","fill-color","#ebece4"],["park","fill-color","#dbe6d6"],["building","fill-color","#e1e2d9"],["building","fill-outline-color","#d3d5ca"],
    ["highway_minor","line-color","#ffffff"],["highway_major_casing","line-color","#c9ccc2"],["highway-name-minor","text-color","#4a5149"],["highway-name-major","text-color","#363d36"],
  ];
  colores.forEach(([capa, propiedad, color]) => { if (map.getLayer(capa)) map.setPaintProperty(capa, propiedad as any, color); });
}

/** Fondo redondeado que se estira según el número del territorio. */
function crearPastilla(map: Map) {
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 48;
  const c = lienzo.getContext("2d");
  if (!c) return;
  c.beginPath();
  c.roundRect(3, 3, 42, 42, 12);
  c.fillStyle = "#fffffff2";
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = "#b9beb3";
  c.stroke();
  map.addImage("pastilla", c.getImageData(0, 0, 48, 48), { pixelRatio: 2, stretchX: [[16, 32]], stretchY: [[16, 32]], content: [10, 7, 38, 41] });
}

function agregarEdificios(map: Map) {
  const edificios = map.getStyle().layers.find(layer => layer.type === "fill" && layer["source-layer"] === "building");
  if (edificios?.type !== "fill") return;
  map.addLayer({
    id: "edificios-3d",
    type: "fill-extrusion",
    source: edificios.source,
    "source-layer": "building",
    minzoom: 15,
    layout: { visibility: map.getPitch() > 0 ? "visible" : "none" },
    paint: {
      "fill-extrusion-color": "#d9dad1",
      "fill-extrusion-height": ["to-number", ["get", "render_height"], 4],
      "fill-extrusion-base": ["to-number", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": 0.65,
    },
  });
  map.on("pitchend", () => map.setLayoutProperty("edificios-3d", "visibility", map.getPitch() > 0 ? "visible" : "none"));
}

/** El mapa se crea una sola vez; en cada render se vuelve a ubicar el mismo y se actualizan sus colores. */
function iniciarMapa(visibles: Territorio[]) {
  idsVisibles = new Set(visibles.map((t) => t.id));
  if (mapa) {
    document.querySelector("#territory-map")!.replaceWith(mapa.getContainer());
    mapa.resize();
    actualizarBotonPerspectiva();
    actualizarCapas();
    return;
  }
  capasListas = false;
  const nuevo = new Map({
    container:"territory-map",
    style:"https://tiles.openfreemap.org/styles/positron",
    center:[-62.10888, -31.41975],
    zoom:14,
    minZoom:11,
    maxZoom:20,
    maxBounds:[[GEO_BOUNDS.west-.025,GEO_BOUNDS.south-.02],[GEO_BOUNDS.east+.055,GEO_BOUNDS.north+.02]],
    attributionControl:{compact:true},
    locale:{"Popup.Close":"Cerrar"},
    dragPan:true,
    scrollZoom:true,
    touchZoomRotate:true,
    doubleClickZoom:true,
    cooperativeGestures:false,
  });
  mapa = nuevo;
  nuevo.addControl(new NavigationControl({showCompass:true,visualizePitch:true}),"bottom-right");
  controlUbicacion = new GeolocateControl({positionOptions:{enableHighAccuracy:true},trackUserLocation:true,showUserLocation:true,showAccuracyCircle:true});
  controlUbicacion.on("trackuserlocationstart",()=>{siguiendoUbicacion=true;});
  controlUbicacion.on("trackuserlocationend",()=>{siguiendoUbicacion=false;});
  controlUbicacion.on("error",()=>{siguiendoUbicacion=false;if(recorrido)avisoRecorrido("GPS no disponible. Podés seguir usando el mapa.");});
  nuevo.addControl(controlUbicacion,"bottom-right");
  nuevo.on("pitchend",actualizarBotonPerspectiva);
  actualizarBotonPerspectiva();
  nuevo.on("load",async()=>{
    try {
      const response=await fetch(`${import.meta.env.BASE_URL}territorios.geojson`);
      if(!response.ok) throw new Error("GeoJSON no disponible");
      const original=await response.json();
      if (mapa !== nuevo) return;
      geometriasTerritorios=original;
      suavizarBase(nuevo);
      agregarEdificios(nuevo);
      crearPastilla(nuevo);
      crearCapas(nuevo);
      ponerSalones(nuevo);
      capasListas=true;
      pasoListo("mapa");
      actualizarCapas();
      const iniciar = document.querySelector<HTMLButtonElement>("#route-start");
      if (iniciar) iniciar.disabled = !metricasTerritorio(territorios.find((t) => t.id === seleccionado)!).cuadrasTotal;
      if(cuadraSeleccionada) mostrarEditorCuadra(cuadraSeleccionada);
      atenderPendientes();
    } catch(error) {
      console.error("No se pudieron cargar los territorios",error);
    }
  });
}

// Si el mapa no llegó a cargar por falta de conexión, se intenta de nuevo al recuperarla.
window.addEventListener("online", () => {
  if (!mapa || capasListas) return;
  mapa.remove();
  mapa = null;
  renderDesdeDatos();
});

function crearCapas(map: Map) {
  const vacio = { type:"FeatureCollection", features:[] } as any;
  ["territorios","centros","cuadras"].forEach((id)=>map.addSource(id,{type:"geojson",data:vacio}));
  map.addLayer({id:"territorios-fill",type:"fill",source:"territorios"});
  map.addLayer({id:"territorios-line",type:"line",source:"territorios"});
  map.addLayer({id:"territorios-selected",type:"line",source:"territorios",paint:{
    "line-color":"#2b2f2a","line-width":4,
  }});
  // De lejos se muestran los números que entran sin pisarse; los de la semana y el elegido van aparte y están siempre.
  const numeros=(id:string,siempre:boolean):any=>({id,type:"symbol",source:"centros",layout:{
    "text-field":["to-string",["get","id"]],"text-font":["Noto Sans Bold"],"text-size":["interpolate",["linear"],["zoom"],12,siempre?10:11,13,siempre?14:12,16,siempre?16:14,19,17],
    "text-allow-overlap":siempre||["step",["zoom"],false,14.4,true],"text-padding":1,
    "icon-image":["step",["zoom"],"",14.4,"pastilla"],"icon-text-fit":"both","icon-text-fit-padding":[1,5,1,5],"icon-allow-overlap":true,
  },paint:{"text-color":"#141615","text-halo-color":"rgba(255,255,255,.96)","text-halo-width":2.2}});
  map.addLayer(numeros("territorios-labels",false));
  map.addLayer(numeros("territorios-labels-semana",true));
  map.addLayer({id:"territorios-status",type:"circle",source:"centros",minzoom:12.4,layout:{visibility:"none"},paint:{
    "circle-radius":["interpolate",["linear"],["zoom"],12,2.5,17,4],"circle-color":["get","statusColor"],"circle-stroke-color":"#fff","circle-stroke-width":1.5,"circle-translate":[10,-10],
  }});
  map.addLayer({id:"cuadras-fill",type:"fill",source:"cuadras",minzoom:14.6},"territorios-labels");
  map.addLayer({id:"cuadras-line",type:"line",source:"cuadras",minzoom:14.2,paint:{
    "line-color":["case",["get","reservada"],"#4f3eb6",["match",["get","estado"],"Completada","#247a49","En curso","#a86c0b","#52605a"]],"line-width":2,"line-dasharray":[2,1],"line-opacity":.9,
  }});
  map.addLayer({id:"cuadras-labels",type:"symbol",source:"cuadras",minzoom:15.2,layout:{
    "text-font":["Noto Sans Bold"],"text-size":11,"text-allow-overlap":false,
  },paint:{"text-color":"#25302a","text-halo-color":"rgba(255,255,255,.95)","text-halo-width":2}});
  map.on("click","cuadras-fill",(event:any)=>{
    const id=String(event.features?.[0]?.properties?.id||"");
    if (!id) return;
    if (recorrido) void marcarPaso(id, Number(event.features[0].properties.numero));
    else mostrarEditorCuadra(id);
  });
  map.on("click","territorios-fill",(event:any)=>{
    if(recorrido||map.queryRenderedFeatures(event.point,{layers:["cuadras-fill"]}).length)return;
    const id=Number(event.features?.[0]?.properties?.id);
    if(!id)return;
    tarjetaMinimizada=false;
    document.querySelector(".dashboard")?.classList.remove("selection-collapsed");
    enfocarTerritorio(id);
  });
  ["cuadras-fill","territorios-fill"].forEach((capa)=>{
    map.on("mouseenter",capa,()=>{map.getCanvas().style.cursor="pointer";});
    map.on("mouseleave",capa,()=>{map.getCanvas().style.cursor="";});
  });
}

function centroTerritorio(feature: any): [number, number] {
  const puntos=feature.geometry.coordinates[0] as number[][];
  const xs=puntos.map((p)=>p[0]);
  const ys=puntos.map((p)=>p[1]);
  return [(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];
}

function ponerDatos(fuente: string, datos: any) {
  mapa?.getSource<import("maplibre-gl").GeoJSONSource>(fuente)?.setData(datos);
}

function actualizarCapas() {
  if (!mapa || !capasListas) return;
  const campana=datosAplicacion.campanas.find((item)=>item.activa);
  const features=geometriasTerritorios.features.filter((feature:any)=>idsVisibles.has(Number(feature.properties?.id))).map((feature:any)=>{
    const id=Number(feature.properties.id);
    const territorio=territorios.find(item=>item.id===id)!;
    const estado=estadoTerritorio(registrosDe(id));
    const statusColor=estado==="Al dia"?"#48a365":estado==="Atencion"?"#dfa72f":"#bd4037";
    const campanaEstado=!campana||!campana.territorioIds.includes(id)?"fuera":campana.completados.includes(id)?"completo":"pendiente";
    return {...feature,properties:{...feature.properties,id,color:colorCategoria[territorio.categoria],statusColor,campanaEstado}};
  });
  ponerDatos("territorios",{type:"FeatureCollection",features});
  ponerDatos("centros",{type:"FeatureCollection",features:features.map((feature:any)=>({type:"Feature",properties:feature.properties,geometry:{type:"Point",coordinates:centroTerritorio(feature)}}))});
  const cuadras=cuadrasConEstado();
  if(cuadras)ponerDatos("cuadras",cuadras);
  pintarMapa();
  ponerCarteles();
}

function pintarMapa() {
  if (!mapa || !capasListas) return;
  const marcado=["==",["get","id"],territorioMarcado()] as any;
  // Durante el recorrido no se pinta el programa: esos colores se confundirían con los de las cuadras.
  const salidas=recorrido||modoCampana?[]:salidasDelMapa();
  const enLista=(ids:number[])=>["in",["get","id"],["literal",ids]] as any;
  const actuales=salidas.length?idsDeSalida(salidaDelCartel(salidas)):[];
  const colores=new globalThis.Map<number,string>();
  salidas.forEach((salida)=>idsDeSalida(salida).forEach((id)=>{if(!colores.has(id))colores.set(id,colorDia(salida.fecha));}));
  actuales.forEach((id)=>colores.set(id,colorDia(salidaDelCartel(salidas).fecha)));
  // La persona común ve los demás territorios en un tono neutro; las categorías del plano son para administrar.
  const base:any=esAdmin()||modoCampana?["get","color"]:"#6d786f";
  const color:any=colores.size?["match",["get","id"],...[...colores].flat(),base]:base;
  const programado=enLista(salidas.flatMap(idsDeSalida));
  const actual=enLista(actuales);
  const haySalidas=salidas.length>0;
  mapa.setPaintProperty("territorios-fill","fill-color",modoCampana
    ?["match",["get","campanaEstado"],"completo","#35a768","pendiente","#f0a52b","#a7aaa4"]
    :color);
  mapa.setPaintProperty("territorios-fill","fill-opacity",modoCampana?["case",marcado,.52,.34]:["case",actual,.68,programado,.48,marcado,.24,esAdmin()?(haySalidas?.07:.12):(haySalidas?.03:.07)]);
  mapa.setPaintProperty("territorios-line","line-color",color);
  mapa.setPaintProperty("territorios-line","line-width",["case",marcado,4,actual,4.5,programado,3.5,esAdmin()?(haySalidas?1.5:2):(haySalidas?1.1:1.4)]);
  mapa.setPaintProperty("territorios-line","line-opacity",["case",marcado,1,programado,1,haySalidas?.55:.82]);
  mapa.setLayoutProperty("territorios-line","line-sort-key",["case",programado,1,0]);
  const destacado=["any",marcado,programado] as any;
  mapa.setFilter("territorios-labels",["!",destacado]);
  mapa.setFilter("territorios-labels-semana",destacado);
  mapa.setFilter("territorios-selected",marcado);
  mapa.setLayoutProperty("territorios-status","visibility",esAdmin()?"visible":"none");
  ["cuadras-fill","cuadras-line","cuadras-labels"].forEach((capa)=>mapa!.setFilter(capa,["==",["get","territorioId"],territorioMarcado()]));
  const numero=["concat","C",["to-string",["get","numero"]]] as any;
  mapa.setPaintProperty("cuadras-fill","fill-color",recorrido
    ?["match",["get","estado"],"Completada","#24935b","En curso","#e39a1b","#3182ec"]
    :["case",["get","reservada"],"#7566d5",["match",["get","estado"],"Completada","#35a768","En curso","#f0a52b","#ffffff"]]);
  mapa.setPaintProperty("cuadras-fill","fill-opacity",recorrido
    ?["match",["get","estado"],"Completada",.24,.52]
    :["case",["get","reservada"],.48,["match",["get","estado"],"Completada",.5,"En curso",.5,.25]]);
  mapa.setLayoutProperty("cuadras-labels","text-field",recorrido?["concat",["case",["==",["get","estado"],"Completada"],"✓ ",""],numero]:numero);
}

/** Encuadres y recorridos pedidos desde otra sección, que esperan a que el mapa esté cargado y a la vista. */
function atenderPendientes() {
  if (!mapa || !capasListas || !mapa.getContainer().clientWidth) return;
  if (!mapaInicializado) {
    const mobile=window.innerWidth<=760;
    mapa.fitBounds(VISTA_GENERAL,{duration:0,padding:panelActivo==="mapa"
      ? (mobile?{top:90,right:85,bottom:210,left:35}:{top:85,right:75,bottom:115,left:285})
      : 30});
    mapa.setZoom(mapa.getZoom()-.7);
    mapaInicializado=true;
    if(!inicioPendiente&&!enfoquePendiente&&!encuadrePendiente&&territorioEnUrl>=1&&territorioEnUrl<=96) enfocarTerritorio(territorioEnUrl);
  }
  if (encuadrePendiente) { encuadrePendiente=false; encuadrarSalida(); }
  if (enfoquePendiente) { const id=enfoquePendiente; enfoquePendiente=null; enfocarTerritorio(id); }
  if (inicioPendiente && geometriasCuadras) {
    inicioPendiente=null;
    if (geometriasCuadras.features.some((f:any)=>Number(f.properties.territorioId)===seleccionado)) iniciarRecorrido();
    else mostrarError(new Error("No hay cuadras disponibles para este territorio."));
  }
}

function salidasDelMapa() { return proximasSalidas(datosAplicacion.asignaciones, HOY); }
function salidaDelCartel(salidas: Asignacion[]) { return salidas.find((a) => a.id === salidaCartelId) ?? salidas[0]; }

function cartelSalida() {
  const salidas=salidasDelMapa();
  if (!salidas.length || modoCampana) return "";
  const salida=salidaDelCartel(salidas);
  const ids=[...idsDeSalida(salida)].sort((a,b)=>a-b);
  const varias=salidas.length>1;
  return `<section class="cartel-salida" style="--dia:${colorDia(salida.fecha)}" aria-label="Próximas salidas">
    ${varias ? '<button data-cartel="-1" class="cartel-flecha" aria-label="Salida anterior">‹</button>' : ""}
    <button id="cartel-ver" class="cartel-texto"><small>${salida.aviso ? `Cambio: ${escaparHtml(salida.aviso)}` : varias ? `Próximas salidas · ${salidas.indexOf(salida)+1} de ${salidas.length}` : "Próxima salida"}</small>
      <strong>${escaparHtml(cuandoEs(salida.fecha, salida.hora, HOY))}</strong>
      <span>${ids.length===1?"Territorio":"Territorios"} ${ids.join(", ")}${salida.puntoEncuentro ? ` · ${escaparHtml(salida.puntoEncuentro)}` : ""}</span></button>
    ${varias ? '<button data-cartel="1" class="cartel-flecha" aria-label="Salida siguiente">›</button>' : ""}
  </section>`;
}

function bindCartel() {
  document.querySelector("#cartel-ver")?.addEventListener("click", encuadrarSalida);
  document.querySelectorAll<HTMLButtonElement>("[data-cartel]").forEach((boton) => boton.addEventListener("click", () => {
    const salidas=salidasDelMapa();
    if (!salidas.length) return;
    const paso=Number(boton.dataset.cartel);
    mostrarSalida(salidas[(salidas.indexOf(salidaDelCartel(salidas))+paso+salidas.length)%salidas.length].id);
    document.querySelector<HTMLButtonElement>(`[data-cartel="${paso}"]`)?.focus({preventScroll:true});
  }));
}

function mostrarSalida(id: string) {
  salidaCartelId=id;
  const cartel=document.querySelector(".cartel-salida");
  if (cartel) { cartel.outerHTML=cartelSalida(); bindCartel(); }
  pintarMapa();
  ponerCarteles();
  encuadrarSalida();
}

function encuadrarSalida() {
  const salidas=salidasDelMapa();
  if (!mapa || !capasListas || !salidas.length) return;
  const ids=idsDeSalida(salidaDelCartel(salidas));
  const bounds=new LngLatBounds();
  geometriasTerritorios.features.filter((f:any)=>ids.includes(Number(f.properties?.id)))
    .forEach((f:any)=>(f.geometry.coordinates[0] as [number,number][]).forEach((p)=>bounds.extend(p)));
  if (bounds.isEmpty()) return;
  const mobile=window.innerWidth<=760;
  mapa.fitBounds(bounds,{padding:mobile?{top:225,right:60,bottom:215,left:60}:{top:185,right:110,bottom:margenFicha(),left:285},pitch:INCLINACION,maxZoom:16,duration:720,essential:true});
}

function ponerSalones(map: Map) {
  salones.forEach(({ nombre, direccion, lngLat }) => {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "salon-mapa";
    boton.innerHTML = casita;
    const ficha = new Popup({ offset: 24, className: "salon-ficha", maxWidth: "270px" })
      .setHTML(`<strong>${nombre}</strong>${direccion}<a href="${enlaceComoLlegar(`${lngLat[1]},${lngLat[0]}`)}" target="_blank" rel="noopener noreferrer">Cómo llegar</a>`);
    new Marker({ element: boton }).setLngLat(lngLat).setPopup(ficha).addTo(map);
    boton.addEventListener("click", () => map.easeTo({ center: lngLat }));
    boton.setAttribute("aria-label", `${nombre}: ${direccion}`);
  });
}

/** Cartelitos con día y hora sobre cada zona pintada. */
function ponerCarteles() {
  carteles.forEach((cartel)=>cartel.remove());
  carteles=[];
  if (!mapa || !capasListas || modoCampana) return;
  const salidas=salidasDelMapa();
  if (!salidas.length) return;
  const actual=salidaDelCartel(salidas);
  const zonas=new globalThis.Map<string,{ lngLat:[number,number]; salidas:Asignacion[] }>();
  salidas.forEach((salida)=>{
    const ids=idsDeSalida(salida);
    const features=geometriasTerritorios.features.filter((f:any)=>ids.includes(Number(f.properties?.id)));
    const puntos=features.map((f:any)=>{const [lng,lat]=centroTerritorio(f);return {id:Number(f.properties.id),lng,lat};});
    agruparCercanos(puntos).forEach((grupo)=>{
      const clave=grupo.map((p)=>p.id).sort((a,b)=>a-b).join("-");
      const zona=zonas.get(clave);
      if (zona) { zona.salidas.push(salida); return; }
      const norte=Math.max(...features.filter((f:any)=>grupo.some((p)=>p.id===Number(f.properties.id))).flatMap((f:any)=>f.geometry.coordinates[0].map((p:number[])=>p[1])));
      zonas.set(clave,{lngLat:[grupo.reduce((t,p)=>t+p.lng,0)/grupo.length,norte],salidas:[salida]});
    });
  });
  zonas.forEach(({lngLat,salidas:deZona})=>{
    const elemento=document.createElement("button");
    elemento.type="button";
    const esActual=deZona.includes(actual);
    elemento.className="cartel-mapa"+(esActual?" actual":"");
    elemento.style.setProperty("--dia",colorDia((esActual?actual:deZona[0]).fecha));
    const tela=document.createElement("span");
    tela.className="bandera";
    elemento.append(tela);
    deZona.forEach((salida)=>{const linea=document.createElement("span");linea.textContent=cuandoEs(salida.fecha,salida.hora,HOY);tela.append(linea);});
    elemento.addEventListener("click",(evento)=>{evento.stopPropagation();mostrarSalida(deZona[0].id);});
    carteles.push(new Marker({element:elemento,anchor:"bottom-left",offset:[-8,8]}).setLngLat(lngLat).addTo(mapa!));
  });
}

function modalidadSalida(a: Asignacion): Modalidad {
  return a.tipo === "Revisitas" ? "Revisitas" : a.tipo === "Telefonica" ? "Telefonica" : "Casa en casa";
}

function calcularCobertura(ids: number[], adicionales: string[] = []) {
  const cuadras: string[] = (geometriasCuadras?.features ?? [])
    .filter((f:any) => ids.includes(Number(f.properties.territorioId)))
    .map((f:any) => String(f.properties.id));
  if (!cuadras.length) throw new Error("No se cargaron las cuadras. Volvé a intentar.");
  return resumenCuadras(cuadras, datosAplicacion.progresoCuadras, inicioCobertura(), adicionales).porcentaje;
}

function modalRegistro() {
  const fechaHoy = fechaIsoLocal(HOY);
  const salida = salidasDelDia(datosAplicacion.asignaciones, fechaHoy).find(a => territoriosAsignacion(a).includes(seleccionado));
  const sugerida = salida ? modalidadSalida(salida) : "Casa en casa";
  const opciones = territorios.map(t=>`<option value="${t.id}" ${t.id===seleccionado?"selected":""}>Territorio ${t.id}</option>`).join("");
  const modalidades: Modalidad[]=["Casa en casa","Revisitas","Exhibidores","Cartas","Telefonica","Informal"];
  return `<dialog id="record-dialog"><form id="record-form" method="dialog"><div class="modal-head"><div><span class="eyebrow">NUEVO REGISTRO</span><h2>Registrar salida</h2></div><button type="button" id="close-dialog" aria-label="Cerrar">×</button></div><p class="modal-copy">Registra cantidades generales. No incluyas nombres ni informacion personal.</p><div class="form-grid"><label>Fecha<input required name="fecha" type="date" value="${fechaHoy}"></label><label>Territorio<select name="territorioId">${opciones}</select></label><label>Participantes (opcional)<input name="hermanos" placeholder="Sin informar" type="number" min="1" max="99" inputmode="numeric"></label><label>Modalidad<select name="modalidad">${modalidades.map(m=>`<option ${m===sugerida?"selected":""}>${m}</option>`).join("")}</select></label><label class="full">Observación (opcional)<textarea name="observacion" maxlength="180" placeholder="Ej.: se completo el sector norte"></textarea></label></div><div class="modal-actions"><button type="button" id="cancel-dialog">Cancelar</button><button type="submit">Guardar salida</button></div></form></dialog>`;
}

function modalAsignacion() {
  const manana = new Date(HOY); manana.setDate(manana.getDate() + 1);
  const edicion = asignacionEditandoId ? datosAplicacion.asignaciones.find((item) => item.id === asignacionEditandoId) : undefined;
  const idsSeleccionados = edicion ? territoriosAsignacion(edicion) : territorioElegido ? [seleccionado] : [];
  const seleccionados = new Set(idsSeleccionados);
  const tipoActual = edicion ? tipoAsignacion(edicion) : "Salida";
  const tipos: Array<{ valor: NonNullable<Asignacion["tipo"]>; etiqueta: string }> = [
    { valor:"Salida", etiqueta:"Salida al ministerio" }, { valor:"Telefonica", etiqueta:"Predicación telefónica" }, { valor:"Revisitas", etiqueta:"Revisitas" }, { valor:"Reunion", etiqueta:"Reunión" }, { valor:"Sin salida", etiqueta:"No hay salida" },
  ];
  const opcionesTerritorio = territorios.map((territorio) => `<button type="button" class="territory-option ${seleccionados.has(territorio.id) ? "selected" : ""}" data-territory-option="${territorio.id}" aria-pressed="${seleccionados.has(territorio.id)}">${territorio.id}</button>`).join("");
  const cuadrasSeleccionadas = new Set(edicion?.cuadraIds ?? []);
  const cuadrasDisponibles = geometriasCuadras?.features?.filter((feature:any) => seleccionados.has(Number(feature.properties?.territorioId))) ?? [];
  const opcionesCuadra = cuadrasDisponibles.map((feature:any) => { const id=String(feature.properties.id);const territorioId=Number(feature.properties.territorioId);return `<label><input type="checkbox" name="cuadraIds" value="${escaparHtml(id)}" ${cuadrasSeleccionadas.has(id)?"checked":""}><span>T${territorioId} · C${feature.properties.numero}</span></label>`; }).join("");
  return `<dialog id="assignment-dialog" class="assignment-dialog"><form id="assignment-form" method="dialog"><div class="modal-head"><div><span class="eyebrow">PROGRAMA SEMANAL</span><h2>${edicion ? "Editar salida" : "Nueva salida"}</h2></div><button type="button" data-close="assignment-dialog" aria-label="Cerrar">×</button></div><p class="modal-copy">${edicion ? "Corregí los datos sin perder el registro del programa." : "Armá la fila tal como aparecerá en el programa."} Podés elegir varios territorios y las cuadras previstas.</p><div class="form-grid assignment-grid">
    <label class="full">Tipo de actividad<select required name="tipo" id="assignment-type">${tipos.map((item)=>`<option value="${item.valor}" ${item.valor===tipoActual?"selected":""}>${item.etiqueta}</option>`).join("")}</select></label>
    <label>Fecha<input required name="fecha" type="date" value="${escaparHtml(edicion?.fecha ?? fechaIsoLocal(manana))}"></label><label>Hora<input required name="hora" type="time" value="${escaparHtml(edicion?.hora ?? "09:30")}"></label>
    <label class="full meeting-field">Lugar de encuentro<textarea required name="puntoEncuentro" maxlength="140" rows="2" placeholder="Ej.: Flia. Quiroga (Gral. Savio 549)">${escaparHtml(edicion?.puntoEncuentro ?? "")}</textarea><small>Este dato tendrá el espacio principal en la planilla y en la imagen.</small></label>
    <div id="assignment-territories-field" class="form-field full"><span class="field-label">Territorios</span><div class="territory-picker">
      <div class="territory-picker-summary"><div id="territory-selection" class="territory-selection"></div><strong id="territory-count">${idsSeleccionados.length} seleccionados</strong></div>
      <input type="hidden" name="territorios" value="${idsSeleccionados.join(",")}">
      <div class="territorios-sugeridos"><strong>Sugeridos: hace más que no se trabajan</strong><div>${territoriosSugeridos().map(({ id, ultima }) => `<button type="button" class="territory-option ${seleccionados.has(id) ? "selected" : ""}" data-territory-option="${id}" aria-pressed="${seleccionados.has(id)}"><b>${id}</b> ${ultima ? `${diasDesde(ultima)} días` : "sin registros"}</button>`).join("") || "<p>Todos están programados o reservados.</p>"}</div></div>
      <label class="territory-search"><span aria-hidden="true">⌕</span><input id="territory-filter" type="search" inputmode="numeric" placeholder="Buscar un número" aria-label="Buscar territorio"></label>
      <div id="territory-options" class="territory-options" aria-label="Elegir territorios">${opcionesTerritorio}</div>
    </div></div>
    <div id="assignment-blocks-field" class="form-field full"><div class="field-heading"><span class="field-label">Cuadras previstas</span><button type="button" id="select-all-assignment-blocks">Seleccionar todas</button></div><div id="assignment-block-options" class="assignment-block-options">${opcionesCuadra || '<p>Elegí territorios para ver sus cuadras.</p>'}</div><small>Al finalizar la salida podrás confirmar cuáles se completaron realmente.</small></div>
    <label>Encargado<input name="encargado" maxlength="55" value="${escaparHtml(edicion?.encargado ?? "")}" placeholder="Nombre corto o rol"></label>
    <label>Grupos<input name="grupo" maxlength="55" value="${escaparHtml(edicion?.grupo ?? "")}" placeholder="Ej.: Grupo 1, Grupo 2 o -"></label>
  </div><div class="modal-actions"><button type="button" data-close="assignment-dialog">Cancelar</button><button type="submit">${edicion ? "Guardar cambios" : "Agregar al programa"}</button></div></form></dialog>`;
}

function modalFinalizarAsignacion() {
  const asignacion = asignacionFinalizandoId ? datosAplicacion.asignaciones.find((item) => item.id === asignacionFinalizandoId) : undefined;
  if (!asignacion) return `<dialog id="complete-assignment-dialog"></dialog>`;
  const ids = territoriosAsignacion(asignacion);
  const cuadras = asignacion.cuadraIds ?? [];
  const modalidadSugerida = modalidadSalida(asignacion);
  const modalidades: Modalidad[] = ["Casa en casa","Revisitas","Exhibidores","Cartas","Telefonica","Informal"];
  return `<dialog id="complete-assignment-dialog" class="assignment-dialog complete-assignment-dialog"><form id="complete-assignment-form" method="dialog"><div class="modal-head"><div><span class="eyebrow">RESULTADOS GENERALES</span><h2>Finalizar salida</h2></div><button type="button" data-close="complete-assignment-dialog" aria-label="Cerrar">×</button></div>
    <div class="completion-summary"><div><span>${nombreDiaPrograma(asignacion.fecha)} · ${escaparHtml(asignacion.hora)}</span><strong>${escaparHtml(asignacion.puntoEncuentro || "Punto a confirmar")}</strong></div><b>Territorios ${escaparHtml(ids.join(" · "))}</b></div>
    <p class="modal-copy">Solo cantidades, sin nombres. El apoyo se cuenta una vez por salida.</p>
    <div class="form-grid assignment-grid">
      <label>Fecha realizada<input required name="fecha" type="date" value="${asignacion.fecha < fechaIsoLocal(HOY) ? asignacion.fecha : fechaIsoLocal(HOY)}"></label>
      <label>Modalidad<select required name="modalidad">${modalidades.map((item)=>`<option ${item===modalidadSugerida?"selected":""}>${item}</option>`).join("")}</select></label>
      <label>Participantes (opcional)<input name="hermanos" placeholder="Sin informar" type="number" min="1" max="99" inputmode="numeric"></label>
      ${cuadras.length ? `<fieldset class="full completion-blocks"><legend>Cuadras completadas</legend><p>Marcá solo las que se completaron en esta salida.</p><div>${cuadras.map((id)=>`<label><input type="checkbox" name="cuadraId" value="${escaparHtml(id)}" ${datosAplicacion.progresoCuadras.some(p=>p.id===id && p.estado==="Completada" && p.fecha===asignacion.fecha) ? "checked" : ""}><span>${escaparHtml(id.replace("-C"," · C"))}</span></label>`).join("")}</div></fieldset>` : ""}
      <label class="full">Observación (opcional)<textarea name="observacion" maxlength="180" placeholder="Ej.: quedaron dos cuadras para la próxima salida"></textarea></label>
    </div><div class="modal-actions"><button type="button" data-close="complete-assignment-dialog">Cancelar</button><button type="submit">Guardar resultados</button></div></form></dialog>`;
}

function modalPrograma() {
  const { desde, hasta } = rangoSemana(new Date(`${semanaPrograma}T12:00:00`));
  const asignaciones = asignacionesDeSemana();
  const porFecha = new globalThis.Map<string, Asignacion[]>();
  asignaciones.forEach((item) => porFecha.set(item.fecha, [...(porFecha.get(item.fecha) ?? []), item]));
  const inicio = new Date(`${desde}T12:00:00`);
  const filas = Array.from({ length: 7 }, (_, indice) => fechaIsoLocal(desplazarDias(inicio, indice))).map((fecha, indiceDia) => {
    const delDia = porFecha.get(fecha) ?? [];
    const tono = indiceDia % 2 === 0 ? "light" : "strong";
    if (!delDia.length) return `<tr class="program-empty-row day-${tono}"><td class="program-day">${nombreDiaPrograma(fecha)}</td><td class="program-time"></td><td></td><td></td><td></td><td></td></tr>`;
    return delDia.map((item, indiceSalida) => {
      const tipo = tipoAsignacion(item);
      const dia = indiceSalida === 0 ? nombreDiaPrograma(fecha) : "";
      const inicioFila = `<td class="program-day">${dia}</td><td class="program-time">${escaparHtml(item.hora)}</td>`;
      const acciones = puedeEditarPrograma() ? `<span class="program-row-actions">${tipo === "Salida" && !item.suspendida && territoriosAsignacion(item).length ? `<button type="button" class="program-complete" data-complete-assignment="${escaparHtml(item.id)}" aria-label="Finalizar esta salida" title="Finalizar y cargar resultados">✓</button>` : ""}<button type="button" class="program-edit" data-edit-assignment="${escaparHtml(item.id)}" aria-label="Editar esta salida" title="Editar salida">✎</button><button type="button" class="program-delete" data-delete-assignment="${escaparHtml(item.id)}" aria-label="Eliminar esta salida" title="Eliminar salida">×</button></span>` : "";
      if (tipo === "Sin salida" || tipo === "Reunion") {
        const texto = lugarPrograma(item, tipo === "Sin salida" ? "No hay salida" : "Reunión");
        return `<tr class="day-${tono} program-special-row">${inicioFila}<td colspan="4" class="program-special"><span>${escaparHtml(texto)}</span>${acciones}</td></tr>`;
      }
      return `<tr class="day-${tono}">${inicioFila}<td class="program-meeting">${escaparHtml(lugarPrograma(item, "A confirmar"))}</td><td class="program-territories"><span>${escaparHtml(etiquetaTerritorioAsignacion(item))}</span>${item.cuadraIds?.length?`<small>${item.cuadraIds.length} cuadras</small>`:""}</td><td>${escaparHtml(item.encargado || "")}</td><td class="program-groups"><span>${escaparHtml(item.grupo || "")}</span>${acciones}</td></tr>`;
    }).join("");
  }).join("");
  const puedeEditar = puedeEditarPrograma();
  const lista = [...porFecha].map(([fecha, items]) => `<section><h3>${nombreDiaPrograma(fecha)}</h3>${items.map((item) => {
    const ids = territoriosAsignacion(item);
    const tipo = tipoAsignacion(item);
    const datos = [ids.length ? `Territorio ${ids.join(", ")}` : tipo === "Telefonica" ? "Telefónica" : tipo === "Revisitas" ? "Revisitas" : "", item.encargado && `Encargado: ${item.encargado}`, item.grupo].filter(Boolean);
    return `<article><strong>${tipo === "Sin salida" ? "" : `${escaparHtml(item.hora)} hs · `}${escaparHtml(lugarPrograma(item, tipo === "Reunion" ? "Reunión" : tipo === "Sin salida" ? "No hay salida" : "Lugar a confirmar"))}</strong>${datos.length ? `<p>${datos.map(escaparHtml).join(" · ")}</p>` : ""}
      ${puedeEditar ? `<div class="program-list-actions">${tipo === "Salida" && !item.suspendida && ids.length ? `<button type="button" data-complete-assignment="${escaparHtml(item.id)}">Finalizar</button>` : ""}<button type="button" data-edit-assignment="${escaparHtml(item.id)}">Editar</button><button type="button" data-delete-assignment="${escaparHtml(item.id)}">Eliminar</button></div>` : ""}</article>`;
  }).join("")}</section>`).join("") || '<p class="empty">No hay salidas cargadas para esta semana.</p>';
  return `<dialog id="program-dialog" class="program-dialog"><div class="program-shell">
    <div class="program-toolbar"><div class="program-week-nav"><button id="program-prev" aria-label="Semana anterior">←</button><span>Cambiar semana</span><button id="program-next" aria-label="Semana siguiente">→</button></div><div class="program-toolbar-actions">${puedeEditar ? '<button id="program-duplicate-week">Duplicar anterior</button><button id="program-new-assignment">+ Nueva salida</button>' : ""}<button id="share-program">Compartir</button>${puedeEditar ? '<button id="image-program">Guardar imagen</button><button id="print-program" class="primary">Imprimir / PDF</button>' : ""}<button type="button" class="program-close" data-close="program-dialog" aria-label="Cerrar">×</button></div></div>
    <div class="program-list"><h2>${rangoProgramaTexto(desde, hasta)}</h2>${lista}</div>
    <div class="program-scroll"><table class="program-table"><colgroup><col class="col-day"><col class="col-time"><col class="col-meeting"><col class="col-territory"><col class="col-manager"><col class="col-groups"></colgroup><thead><tr class="program-title-row"><th colspan="6"><strong>Salidas al ministerio</strong><span>${rangoProgramaTexto(desde, hasta)}</span></th></tr><tr class="program-column-row"><th>Día</th><th>Hora</th><th>Lugar de encuentro</th><th>Territorio</th><th>Encargado</th><th>Grupos</th></tr></thead><tbody>${filas}</tbody></table></div>
  </div></dialog>`;
}

function puedeEditarPrograma() {
  return esAdmin();
}

function firmaAsignacion(asignacion: Pick<Asignacion,"fecha"|"hora"|"tipo"|"puntoEncuentro"|"territorioIds"|"territorioId">) {
  const ids = asignacion.territorioIds?.length ? asignacion.territorioIds : typeof asignacion.territorioId === "number" ? [asignacion.territorioId] : [];
  return [asignacion.fecha, asignacion.hora, asignacion.tipo ?? "Salida", asignacion.puntoEncuentro, ids.join(",")].join("|");
}

async function duplicarSemanaAnterior() {
  const inicioActual = new Date(`${semanaPrograma}T12:00:00`);
  const inicioAnterior = fechaIsoLocal(desplazarDias(inicioActual, -7));
  const finAnterior = fechaIsoLocal(desplazarDias(inicioActual, -1));
  const anteriores = datosAplicacion.asignaciones.filter((item) => item.fecha >= inicioAnterior && item.fecha <= finAnterior && item.estado !== "Cancelada");
  if (!anteriores.length) return alert("La semana anterior no tiene actividades para copiar.");
  if (!confirm(`Se copiarán ${anteriores.length} actividades a la semana actual. Las repetidas se omitirán. ¿Continuar?`)) return;
  const existentes = new Set(datosAplicacion.asignaciones.filter((item) => item.fecha >= semanaPrograma && item.fecha <= fechaIsoLocal(desplazarDias(inicioActual,6))).map(firmaAsignacion));
  const nuevas: Array<Omit<Asignacion,"id">> = anteriores.map((item) => {
    const { id: _id, creadoPor: _creadoPor, creadoEn: _creadoEn, actualizadoEn: _actualizadoEn, completadaEn: _completadaEn, demo: _demo, suspendida: _suspendida, aviso: _aviso, ...base } = item;
    return { ...base, fecha: fechaIsoLocal(desplazarDias(new Date(`${item.fecha}T12:00:00`),7)), estado:"Programada" as const };
  }).filter((item) => !existentes.has(firmaAsignacion(item)));
  if (!nuevas.length) return alert("La semana actual ya contiene esas actividades.");
  const guardadas = await Promise.all(nuevas.map((item) => guardarAsignacion(item)));
  const combinadas = new globalThis.Map([...datosAplicacion.asignaciones, ...guardadas].map((item) => [item.id,item]));
  datosAplicacion.asignaciones = [...combinadas.values()];
  refrescarDatosLocales();
  render();
  document.querySelector<HTMLDialogElement>("#program-dialog")?.showModal();
}

function modalCampana() {
  const primero = new Date(HOY.getFullYear(), HOY.getMonth(), 1, 12).toISOString().slice(0,10);
  const ultimo = new Date(HOY.getFullYear(), HOY.getMonth() + 1, 0, 12).toISOString().slice(0,10);
  return `<dialog id="campaign-dialog"><form id="campaign-form" method="dialog"><div class="modal-head"><div><span class="eyebrow">COBERTURA ESPECIAL</span><h2>Nueva campaña</h2></div><button type="button" data-close="campaign-dialog" aria-label="Cerrar">×</button></div><p class="modal-copy">La campaña incluirá los 96 territorios. Después podrás marcar cada territorio como completado desde el mapa.</p><div class="form-grid"><label class="full">Nombre<input required name="nombre" maxlength="70" placeholder="Ej.: Campaña de invitación"></label><label>Desde<input required name="desde" type="date" value="${primero}"></label><label>Hasta<input required name="hasta" type="date" value="${ultimo}"></label></div><div class="modal-actions"><button type="button" data-close="campaign-dialog">Cancelar</button><button type="submit">Crear campaña</button></div></form></dialog>`;
}

function modalSolicitud() {
  const desde = fechaIsoLocal(HOY);
  const fin = fechaIsoLocal(desplazarDias(HOY, 7));
  const cuadras = geometriasCuadras?.features?.filter((item:any)=>Number(item.properties?.territorioId)===seleccionado) ?? [];
  const alias = usuario?.nombre ?? "";
  return `<dialog id="request-dialog"><form id="request-form" method="dialog"><div class="modal-head"><h2>Pedir territorio ${seleccionado}</h2><button type="button" data-close="request-dialog" aria-label="Cerrar">×</button></div><p class="modal-copy">Un administrador va a revisar tu pedido. La respuesta aparece en “Mis territorios”.</p><div class="form-grid">
    <label class="full">Tu nombre<input required name="aliasPrivado" maxlength="45" value="${escaparHtml(alias)}" placeholder="Nombre y apellido"><small>Solo lo ven los administradores.</small></label>
    <label class="full">¿Hasta qué día lo vas a usar?<input required name="hasta" type="date" min="${desde}" value="${fin}"></label>
    <details class="full more-options"><summary>Más opciones</summary><div class="form-grid">
      <label class="full">¿Qué parte querés?<select name="alcance" id="request-scope"><option value="Territorio completo">Todo el territorio</option><option value="Cuadras seleccionadas">Solo algunas cuadras</option></select></label>
      <fieldset id="request-blocks" class="full request-blocks" disabled hidden><legend>Elegí las cuadras</legend>${cuadras.map((item:any)=>`<label><input type="checkbox" name="cuadraId" value="${escaparHtml(item.properties.id)}" checked><span>${item.properties.numero}</span></label>`).join("")}</fieldset>
      <label>Desde<input required name="desde" type="date" value="${desde}"></label>
      <label>Modalidad<select name="modalidad">${(["Casa en casa","Revisitas","Exhibidores","Cartas","Telefonica","Informal"] as Modalidad[]).map((item)=>`<option value="${item}">${item === "Telefonica" ? "Telefónica" : item}</option>`).join("")}</select></label>
      <label class="full">Nota para el administrador<textarea name="observacion" maxlength="180" placeholder="Ej.: salimos el sábado por la mañana"></textarea></label>
    </div></details>
  </div><div class="modal-actions"><button type="button" data-close="request-dialog">Cancelar</button><button type="submit">Enviar pedido</button></div></form></dialog>`;
}

function textoPrograma() {
  const { desde, hasta } = rangoSemana(new Date(`${semanaPrograma}T12:00:00`));
  const filas = asignacionesDeSemana().map((item) => `${nombreDiaPrograma(item.fecha)} · ${item.hora} · ${lugarPrograma(item, "A confirmar")} · ${etiquetaTerritorioAsignacion(item)} · Enc.: ${item.encargado || "—"} · Grupos: ${item.grupo || "—"}`);
  return [`Salidas al ministerio`, capitalizar(rangoProgramaTexto(desde, hasta)), "", ...(filas.length ? filas : ["Sin salidas cargadas."])].join("\n");
}

function imprimirPrograma() {
  document.body.classList.add("printing-program");
  const limpiar = () => document.body.classList.remove("printing-program");
  window.addEventListener("afterprint", limpiar, { once: true });
  window.print();
  window.setTimeout(limpiar, 2000);
}

type CeldaImagen = { texto: string; desde: number; hasta?: number; fondo?: string; negrita?: boolean; alineacion?: CanvasTextAlign };

function ajustarTextoCanvas(contexto: CanvasRenderingContext2D, texto: string, anchoMaximo: number, maximoLineas = 2) {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  if (!palabras.length) return [""];
  const lineas: string[] = [];
  let linea = "";
  palabras.forEach((palabra) => {
    const candidata = linea ? `${linea} ${palabra}` : palabra;
    if (contexto.measureText(candidata).width <= anchoMaximo || !linea) linea = candidata;
    else { lineas.push(linea); linea = palabra; }
  });
  if (linea) lineas.push(linea);
  if (lineas.length > maximoLineas) {
    const visibles = lineas.slice(0, maximoLineas);
    let ultima = visibles[maximoLineas - 1];
    while (ultima.length > 1 && contexto.measureText(`${ultima}…`).width > anchoMaximo) ultima = ultima.slice(0, -1);
    visibles[maximoLineas - 1] = `${ultima}…`;
    return visibles;
  }
  return lineas;
}

function crearImagenPrograma() {
  const { desde, hasta } = rangoSemana(new Date(`${semanaPrograma}T12:00:00`));
  const porFecha = new globalThis.Map<string, Asignacion[]>();
  asignacionesDeSemana().forEach((item) => porFecha.set(item.fecha, [...(porFecha.get(item.fecha) ?? []), item]));
  const inicio = new Date(`${desde}T12:00:00`);
  const filas = Array.from({ length: 7 }, (_, indice) => fechaIsoLocal(desplazarDias(inicio, indice))).flatMap((fecha, indiceDia) => {
    const salidas = porFecha.get(fecha) ?? [];
    const items: Array<Asignacion | null> = salidas.length ? salidas : [null];
    return items.map((item, indiceSalida) => ({ fecha, indiceDia, item, mostrarDia: indiceSalida === 0 }));
  });
  const ancho = 1800;
  const tituloAlto = 112;
  const cabeceraAlto = 72;
  const filaAlto = 70;
  const alto = tituloAlto + cabeceraAlto + filas.length * filaAlto + 4;
  const columnas = [0, 234, 396, 1152, 1368, 1656, ancho];
  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const contexto = canvas.getContext("2d");
  if (!contexto) throw new Error("No se pudo preparar la imagen.");
  contexto.textBaseline = "middle";
  contexto.fillStyle = "#ffffff";
  contexto.fillRect(0, 0, ancho, alto);

  const rectangulo = (x: number, y: number, w: number, h: number, fondo: string) => {
    contexto.fillStyle = fondo;
    contexto.fillRect(x, y, w, h);
    contexto.strokeStyle = "#aebbc5";
    contexto.lineWidth = 2;
    contexto.strokeRect(x, y, w, h);
  };
  const textoCentrado = (texto: string, x: number, y: number, w: number, h: number, color: string, fuente: string, maximoLineas = 2, alineacion: CanvasTextAlign = "center") => {
    contexto.fillStyle = color;
    contexto.font = fuente;
    contexto.textAlign = alineacion;
    const padding = 18;
    const lineas = ajustarTextoCanvas(contexto, texto, w - padding * 2, maximoLineas);
    const interlineado = 28;
    const centroX = alineacion === "left" ? x + padding : alineacion === "right" ? x + w - padding : x + w / 2;
    const inicioY = y + h / 2 - ((lineas.length - 1) * interlineado) / 2;
    lineas.forEach((linea, indice) => contexto.fillText(linea, centroX, inicioY + indice * interlineado));
  };

  rectangulo(0, 0, ancho, tituloAlto, "#c8dfee");
  textoCentrado("Salidas al ministerio", 0, 10, ancho, 54, "#555b60", "700 38px Arial");
  textoCentrado(rangoProgramaTexto(desde, hasta), 0, 60, ancho, 42, "#555b60", "400 27px Arial");
  const cabeceras = ["Día", "Hora", "Lugar de encuentro", "Territorio", "Encargado", "Grupos"];
  cabeceras.forEach((cabecera, indice) => {
    rectangulo(columnas[indice], tituloAlto, columnas[indice + 1] - columnas[indice], cabeceraAlto, "#0b3d63");
    textoCentrado(cabecera, columnas[indice], tituloAlto, columnas[indice + 1] - columnas[indice], cabeceraAlto, "#ffffff", "700 28px Arial");
  });

  filas.forEach(({ fecha, indiceDia, item, mostrarDia }, indiceFila) => {
    const y = tituloAlto + cabeceraAlto + indiceFila * filaAlto;
    const azul = indiceDia % 2 === 0 ? "#c9deef" : "#70a8d5";
    const tipo = item ? tipoAsignacion(item) : "Salida";
    const celdas: CeldaImagen[] = [
      { texto: mostrarDia ? nombreDiaPrograma(fecha) : "", desde: 0, fondo: azul, negrita: true, alineacion: "left" },
      { texto: item?.hora ?? "", desde: 1, fondo: azul },
    ];
    if (item && (tipo === "Sin salida" || tipo === "Reunion")) {
      celdas.push({ texto: lugarPrograma(item, tipo === "Sin salida" ? "No hay salida" : "Reunión"), desde: 2, hasta: 6 });
    } else {
      celdas.push(
        { texto: item ? lugarPrograma(item, "") : "", desde: 2 },
        { texto: item ? etiquetaTerritorioAsignacion(item) : "", desde: 3 },
        { texto: item?.encargado || "", desde: 4 },
        { texto: item?.grupo || "", desde: 5 },
      );
    }
    celdas.forEach((celda) => {
      const hasta = celda.hasta ?? celda.desde + 1;
      const x = columnas[celda.desde];
      const w = columnas[hasta] - x;
      rectangulo(x, y, w, filaAlto, celda.fondo ?? "#ffffff");
      textoCentrado(celda.texto, x, y, w, filaAlto, "#35393c", `${celda.negrita ? "700" : "500"} 25px Arial`, 2, celda.alineacion);
    });
  });
  return new Promise<Blob>((resolver, rechazar) => canvas.toBlob((blob) => blob ? resolver(blob) : rechazar(new Error("No se pudo generar la imagen.")), "image/png"));
}

async function guardarProgramaComoImagen() {
  const blob = await crearImagenPrograma();
  const { desde } = rangoSemana(new Date(`${semanaPrograma}T12:00:00`));
  const nombre = `programa-salidas-${desde}.png`;
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(blob);
  enlace.download = nombre;
  enlace.style.display = "none";
  document.body.append(enlace);
  enlace.click();
  window.setTimeout(() => { URL.revokeObjectURL(enlace.href); enlace.remove(); }, 1000);
}

async function compartirPrograma() {
  const texto = textoPrograma();
  try {
    if (navigator.share) await navigator.share({ title: "Salidas al ministerio", text: texto });
    else {
      await navigator.clipboard.writeText(texto);
      alert("Programa copiado para compartir.");
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    mostrarError(error);
  }
}

function refrescarDatosLocales() {
  if (estadoDatos.modo === "local") datosAplicacion = obtenerDatosLocales();
}

function mostrarError(error: unknown) {
  const codigo = (error as { code?: string })?.code ?? "";
  if (["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"].includes(codigo)) return;
  if (codigo === "auth/network-request-failed" || codigo === "unavailable") { alert("No hay conexión a internet. Revisala y volvé a intentar."); return; }
  if ((error as {code?:string})?.code === "permission-denied" && document.querySelector('dialog[open] input[name="hermanos"]:placeholder-shown')) {
    alert("Firestore rechazó el registro. Probá indicando la cantidad real de participantes o revisá tus permisos.");
    return;
  }
  alert(error instanceof Error ? error.message : "No se pudo completar la acción.");
}

let ingresando = false;
async function accederConGoogle(origen?: HTMLButtonElement) {
  if (ingresando) return;
  ingresando = true;
  const textoOriginal = origen?.innerHTML;
  if (origen) {
    origen.disabled = true;
    origen.setAttribute("aria-busy", "true");
    if (origen.id === "auth-action") origen.innerHTML = '<b class="google-mark" aria-hidden="true">G</b><span>Abriendo…</span>';
  }
  try {
    await iniciarSesion();
  } finally {
    ingresando = false;
    if (origen && textoOriginal) origen.innerHTML = textoOriginal;
    if (origen) {
      origen.disabled = false;
      origen.removeAttribute("aria-busy");
    }
  }
}

let inicioPendiente: number | null = null;
function claveRecorrido() {
  return "territorios:recorrido:" + (usuario?.uid ?? "visitante");
}

function continuar() {
  const id = Number(localStorage.getItem(claveRecorrido()));
  return territorios.some(t=>t.id === id) ? `<button class="walk-link" data-walk="${id}">Continuar territorio ${id}</button>` : "";
}

function verEnMapa(id: number) {
  seleccionado = id;
  territorioElegido = true;
  tarjetaMinimizada = false;
  panelActivo = "mapa";
  enfoquePendiente = id;
  render();
}

function abrirRecorrido(id: number) {
  seleccionado = id;
  territorioElegido = true;
  categoriaActiva = "Todas";
  busqueda = "";
  panelActivo = "mapa";
  inicioPendiente = id;
  render();
}

function resumenRecorrido() {
  if (!recorrido || guardandoPaso) return;
  const t = territorios.find(item=>item.id===seleccionado)!;
  const m = metricasTerritorio(t);
  const modal = document.querySelector<HTMLDialogElement>("#route-summary")!;
  modal.querySelector("h2")!.textContent = "Territorio " + seleccionado;
  modal.querySelector("p")!.textContent = m.cuadrasCompletadas + " completadas · " + (m.cuadrasTotal - m.cuadrasCompletadas) + " pendientes";
  modal.showModal();
}

let recorrido = false;
let guardandoPaso = false;
let ultimoPaso: { id: string; anterior: EstadoCuadra; numero: number; version: string } | null = null;

function configurarFicha() {
  const ficha = document.querySelector<HTMLElement>(".map-selection-card");
  const boton = ficha?.querySelector<HTMLButtonElement>("#toggle-selection-card");
  const zona = ficha?.querySelector<HTMLElement>(".selection-main");
  if (!ficha || !boton || !zona) return;
  function minimizar(valor: boolean) {
    tarjetaMinimizada = valor;
    ficha!.classList.toggle("collapsed", valor);
    ficha!.closest(".dashboard")?.classList.toggle("selection-collapsed", valor);
    boton!.setAttribute("aria-expanded", String(!valor));
    boton!.setAttribute("aria-label", valor ? "Expandir ficha" : "Minimizar ficha");
  }
  minimizar(tarjetaMinimizada);
  boton.onclick = () => minimizar(!tarjetaMinimizada);
  let inicio: number | null = null;
  zona.onpointerdown = e => {
    if (window.innerWidth > 760 || !e.isPrimary || e.button !== 0) return;
    inicio = e.clientY;
    zona.setPointerCapture(e.pointerId);
  };
  zona.onpointermove = e => {
    if (inicio === null || !zona.hasPointerCapture(e.pointerId)) return;
    const delta = e.clientY - inicio;
    ficha.style.transform = "translateY(" + Math.max(-38, Math.min(65, delta)) + "px)";
  };
  zona.onlostpointercapture = () => { inicio = null; ficha.style.transform = ""; };
  zona.onpointerup = e => {
    if (inicio === null || !zona.hasPointerCapture(e.pointerId)) return;
    const delta = e.clientY - inicio;
    if (Math.abs(delta) >= 28) minimizar(delta > 0);
    else if (Math.abs(delta) < 5 && tarjetaMinimizada) minimizar(false);
  };
}

function estadoRecorrido(id: string): EstadoCuadra {
  const avance = datosAplicacion.progresoCuadras.find(item => item.id === id);
  return estadoDelPeriodo(avance, inicioCobertura());
}

function actualizarRecorrido() {
  const territorio = territorios.find(t => t.id === seleccionado);
  if (!recorrido || !territorio) return;
  const m = metricasTerritorio(territorio);
  document.querySelector("#route-count")!.textContent = "Territorio " + seleccionado + " · " + m.cuadrasCompletadas + " de " + m.cuadrasTotal + " cuadras";
  const fuente = mapa?.getSource<import("maplibre-gl").GeoJSONSource>("cuadras");
  fuente?.setData(cuadrasConEstado());
}

function avisoRecorrido(texto: string) {
  const aviso = document.querySelector("#route-message");
  if (aviso) aviso.textContent = texto;
}

async function marcarPaso(id: string, numero: number, deshacer = false) {
  if (!recorrido || guardandoPaso) return;
  if (!puedeEditarCuadra(id) || (firebaseConfigurado && !usuario)) {
    avisoRecorrido("Para marcar cuadras, primero pedí este territorio");
    return;
  }
  const anterior = estadoRecorrido(id);
  if (deshacer && (ultimoPaso?.id !== id || anterior !== "Completada")) return;
  if (!deshacer && anterior === "Completada") {
    avisoRecorrido("Cuadra " + numero + " ya está completada");
    return;
  }
  guardandoPaso = true;
  const salir = document.querySelector<HTMLButtonElement>("#route-exit")!;
  const revertir = document.querySelector<HTMLButtonElement>("#route-undo")!;
  salir.disabled = revertir.disabled = true;
  avisoRecorrido("Guardando cuadra " + numero + "…");
  try {
    const esperada = deshacer ? ultimoPaso!.version : datosAplicacion.progresoCuadras.find(item => item.id === id)?.actualizadoEn ?? null;
    const version = await actualizarCuadra(id, seleccionado, deshacer ? ultimoPaso!.anterior : "Completada", esperada);
    refrescarDatosLocales();
    ultimoPaso = deshacer ? null : { id, numero, anterior, version };
    revertir.hidden = !ultimoPaso;
    revertir.textContent = "Deshacer cuadra " + numero;
    actualizarRecorrido();
    avisoRecorrido("Cuadra " + numero + (deshacer ? " restaurada" : " completada"));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("La cuadra cambió")) {
      ultimoPaso = null;
      revertir.hidden = true;
      avisoRecorrido(error.message);
      return;
    }
    avisoRecorrido("No se guardó la cuadra " + numero + ". Revisá la conexión y los permisos.");
  } finally {
    guardandoPaso = false;
    salir.disabled = revertir.disabled = false;
  }
}

window.addEventListener("keydown", event => { if (event.key === "Escape" && !document.querySelector("dialog[open]")) resumenRecorrido(); });

function iniciarRecorrido() {
  if (!mapa || !capasListas) return;
  recorrido = true;
  localStorage.setItem(claveRecorrido(), String(seleccionado));
  ultimoPaso = null;
  cuadraSeleccionada = null;
  document.body.classList.add("en-recorrido");
  mapa.resize();
  enfocarTerritorio(seleccionado);
  actualizarRecorrido();
  const editable = geometriasCuadras.features.some((f:any) => Number(f.properties.territorioId) === seleccionado && puedeEditarCuadra(String(f.properties.id)));
  avisoRecorrido(editable ? "Tocá cada cuadra cuando la termines" : "Azul: falta hacer. Verde: ya está hecha.");
  // trigger() alterna: si ya sigue la ubicación, volver a llamarlo la apagaría.
  if (!siguiendoUbicacion) controlUbicacion?.trigger();
}

function salirRecorrido() {
  if (!recorrido || guardandoPaso) return;
  recorrido = false;
  if (siguiendoUbicacion) controlUbicacion?.trigger();
  document.body.classList.remove("en-recorrido");
  render();
}

/** Eventos de la ficha del mapa: se vuelven a conectar cada vez que se elige otro territorio. */
function bindFicha() {
  document.querySelector("#route-start")?.addEventListener("click", iniciarRecorrido);
  document.querySelector("#request-territory")?.addEventListener("click", pedirTerritorio);
  document.querySelector("[data-panel-ficha]")?.addEventListener("click", () => { panelActivo = "propios"; render(); });
  document.querySelector("#share-territory")?.addEventListener("click",async()=>{const url=new URL(location.href);url.searchParams.set("t",String(seleccionado));const data={title:`Territorio ${seleccionado}`,text:`Territorio ${seleccionado} · San Francisco`,url:url.toString()};try{if(navigator.share)await navigator.share(data);else{await navigator.clipboard.writeText(url.toString());alert("Enlace copiado");}}catch{/* compartir cancelado */}});
  document.querySelector("#view-stats")?.addEventListener("click",()=>{panelActivo="estadisticas";render();});
  document.querySelector("#toggle-campaign-complete")?.addEventListener("click",async()=>{const campana=datosAplicacion.campanas.find((item)=>item.activa);if(!campana)return;const completados=campana.completados.includes(seleccionado)?campana.completados.filter((id)=>id!==seleccionado):[...campana.completados,seleccionado];try{await actualizarCampana({...campana,completados});refrescarDatosLocales();render();}catch(error){mostrarError(error);}});
  configurarFicha();
}

function bindSolicitud() {
  const formulario = document.querySelector<HTMLFormElement>("#request-form");
  // Un campo inválido dentro de "Más opciones" cerrado bloquearía el envío sin explicar por qué.
  formulario?.addEventListener("invalid", () => { formulario.querySelector("details")!.open = true; }, true);
  document.querySelectorAll('[data-close="request-dialog"]').forEach((boton) => boton.addEventListener("click", () => document.querySelector<HTMLDialogElement>("#request-dialog")?.close()));
  document.querySelector<HTMLSelectElement>("#request-scope")?.addEventListener("change",(event)=>{const seleccion=(event.currentTarget as HTMLSelectElement).value;const fieldset=document.querySelector<HTMLFieldSetElement>("#request-blocks");if(fieldset)fieldset.disabled=fieldset.hidden=seleccion==="Territorio completo";});
  document.querySelector<HTMLFormElement>("#request-form")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget as HTMLFormElement;const data=new FormData(form);const alcance=String(data.get("alcance")) as AlcanceSolicitud;const boton=form.querySelector<HTMLButtonElement>("button[type=submit]");const todas=geometriasCuadras?.features?.filter((item:any)=>Number(item.properties?.territorioId)===seleccionado).map((item:any)=>String(item.properties.id))??[];const elegidas=alcance==="Territorio completo"?todas:data.getAll("cuadraId").map(String);const desde=String(data.get("desde"));const hasta=String(data.get("hasta"));if(!elegidas.length)return alert("Elegí al menos una cuadra.");if(hasta<desde)return alert("La fecha final debe ser posterior al inicio.");if(boton)boton.disabled=true;try{await crearSolicitud({territorioId:seleccionado,cuadraIds:elegidas,alcance,desde,hasta,modalidad:String(data.get("modalidad")) as Modalidad,aliasPrivado:String(data.get("aliasPrivado")),observacion:String(data.get("observacion")||"")});form.closest("dialog")?.close();refrescarDatosLocales();panelActivo="propios";render();}catch(error){mostrarError(error);if(boton)boton.disabled=false;}});
}

const CLAVE_PEDIDO = "territorios:pedido-pendiente";
/** Si falta ingresar, recuerda el territorio para seguir con el pedido al volver de Google. */
async function pedirTerritorio() {
  if (!visible("pedirTerritorio")) return;
  if (!firebaseConfigurado || usuario) { document.querySelector<HTMLDialogElement>("#request-dialog")?.showModal(); return; }
  sessionStorage.setItem(CLAVE_PEDIDO, String(seleccionado));
  try { await accederConGoogle(); }
  catch (error) { sessionStorage.removeItem(CLAVE_PEDIDO); mostrarError(error); }
}

function retomarPedido() {
  const id = Number(sessionStorage.getItem(CLAVE_PEDIDO));
  if (!id || !usuario || !geometriasCuadras || recorrido) return;
  sessionStorage.removeItem(CLAVE_PEDIDO);
  if (!visible("pedirTerritorio")) return;
  seleccionado = id;
  territorioElegido = true;
  render();
  document.querySelector<HTMLDialogElement>("#request-dialog")?.showModal();
}

function bindEvents() {
  document.querySelector("#route-exit")?.addEventListener("click", resumenRecorrido);
  document.querySelector("#route-pause")?.addEventListener("click", salirRecorrido);
  document.querySelector("#route-back")?.addEventListener("click", () => document.querySelector<HTMLDialogElement>("#route-summary")?.close());
  document.querySelector("#route-done")?.addEventListener("click", () => {
    localStorage.removeItem(claveRecorrido());
    salirRecorrido();
  });
  document.querySelectorAll<HTMLButtonElement>("[data-walk]").forEach(b=>b.onclick=()=>abrirRecorrido(Number(b.dataset.walk)));
  document.querySelector("#route-undo")?.addEventListener("click", () => {
    if (ultimoPaso) void marcarPaso(ultimoPaso.id, ultimoPaso.numero, true);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-ver-salida]").forEach((b) => b.addEventListener("click", () => {
    salidaCartelId = b.dataset.verSalida!;
    panelActivo = "mapa";
    tarjetaMinimizada = window.innerWidth <= 760;
    encuadrePendiente = true;
    render();
  }));
  document.querySelectorAll<HTMLDetailsElement>("[data-ayuda]").forEach((tema) => tema.addEventListener("toggle", () => {
    const indice = Number(tema.dataset.ayuda);
    if (tema.open) ayudaAbierta = indice;
    else if (ayudaAbierta === indice) ayudaAbierta = -1;
  }));
  bindBlockEditor();
  bindFicha();
  bindSolicitud();
  document.querySelectorAll<HTMLButtonElement>("[data-panel]").forEach(b=>b.addEventListener("click",()=>{inicioPendiente=null;panelActivo=b.dataset.panel as Panel;render();}));
  document.querySelectorAll<HTMLButtonElement>("[data-category]").forEach(b=>b.addEventListener("click",()=>{categoriaActiva=b.dataset.category as Categoria|"Todas";render();}));
  document.querySelectorAll<HTMLButtonElement>("[data-select]").forEach(b=>b.addEventListener("click",()=>{const id=Number(b.dataset.select);if(!esAdmin()){verEnMapa(id);return;}seleccionado=id;territorioElegido=true;panelActivo="estadisticas";render();}));
  document.querySelector<HTMLInputElement>("#search")?.addEventListener("input",e=>{busqueda=(e.target as HTMLInputElement).value.replace(/\D/g,"").slice(0,2);const input=e.target as HTMLInputElement;input.value=busqueda;const t=territorios.find(t=>String(t.id)===busqueda);if(t)enfocarTerritorio(t.id);});
  document.querySelector("#reset")?.addEventListener("click",()=>{categoriaActiva="Todas";busqueda="";render();});
  document.querySelector("#fit-map")?.addEventListener("click",()=>{const mobile=window.innerWidth<=760;mapa?.fitBounds(VISTA_GENERAL,{pitch:0,bearing:0,padding:mobile?{top:85,right:85,bottom:tarjetaMinimizada?135:240,left:30}:{top:85,right:75,bottom:115,left:285}});if(mapa)mapa.setZoom(mapa.getZoom()-.7);});
  document.querySelector("#locate-me")?.addEventListener("click",()=>controlUbicacion?.trigger());
  document.querySelector("#campaign-map-toggle")?.addEventListener("click",()=>{modoCampana=!modoCampana;render();});
  document.querySelector("#data-status")?.addEventListener("click",()=>alert(estadoDatos.mensaje));
  document.querySelector<HTMLButtonElement>("#auth-action")?.addEventListener("click",async(event)=>{try{if(usuario){if(confirm("¿Querés cerrar tu sesión?"))await cerrarSesion();}else await accederConGoogle(event.currentTarget as HTMLButtonElement);}catch(error){mostrarError(error);}});
  document.querySelectorAll<HTMLButtonElement>("[data-login]").forEach((boton)=>boton.addEventListener("click",async()=>{try{await accederConGoogle(boton);}catch(error){mostrarError(error);}}));
  document.querySelector("#open-report")?.addEventListener("click",()=>{panelActivo="informe";render();});
  document.querySelector("#print-report")?.addEventListener("click",()=>window.print());
  document.querySelector("#open-program")?.addEventListener("click",()=>document.querySelector<HTMLDialogElement>("#program-dialog")?.showModal());
  document.querySelector("#print-program")?.addEventListener("click",imprimirPrograma);
  document.querySelector("#image-program")?.addEventListener("click",async()=>{try{await guardarProgramaComoImagen();}catch(error){mostrarError(error);}});
  document.querySelector("#share-program")?.addEventListener("click",compartirPrograma);
  document.querySelector("#program-prev")?.addEventListener("click",()=>{semanaPrograma=fechaIsoLocal(desplazarDias(new Date(`${semanaPrograma}T12:00:00`),-7));render();document.querySelector<HTMLDialogElement>("#program-dialog")?.showModal();});
  document.querySelector("#program-next")?.addEventListener("click",()=>{semanaPrograma=fechaIsoLocal(desplazarDias(new Date(`${semanaPrograma}T12:00:00`),7));render();document.querySelector<HTMLDialogElement>("#program-dialog")?.showModal();});
  document.querySelector("#restore-demo")?.addEventListener("click",()=>{if(estadoDatos.modo==="local"&&confirm("Se reemplazarán los datos locales por la demostración. ¿Continuar?")){restaurarDemo();refrescarDatosLocales();render();}});
  const dialog=document.querySelector<HTMLDialogElement>("#record-dialog");
  ["#new-record-top","#new-record-inline","#new-record-detail"].forEach(id=>document.querySelector(id)?.addEventListener("click",()=>{const campo=dialog?.querySelector<HTMLSelectElement>("[name=territorioId]");if(campo)campo.value=String(seleccionado);dialog?.showModal();}));
  ["#close-dialog","#cancel-dialog"].forEach(id=>document.querySelector(id)?.addEventListener("click",()=>dialog?.close()));
  document.querySelectorAll<HTMLButtonElement>("[data-aviso]").forEach((boton)=>boton.addEventListener("click",()=>abrirAviso(boton.dataset.aviso!)));
  document.querySelectorAll<HTMLButtonElement>("[data-calendario]").forEach((boton)=>boton.addEventListener("click",()=>agregarAlCalendario(boton.dataset.calendario!)));
  document.querySelectorAll<HTMLButtonElement>("[data-no-se-hizo]").forEach((boton)=>boton.addEventListener("click",()=>void marcarNoSeHizo(boton.dataset.noSeHizo!)));
  document.querySelectorAll<HTMLButtonElement>("[data-visibilidad]").forEach((boton)=>boton.addEventListener("click",()=>void cambiarVisibilidad(boton)));
  document.querySelector("[data-instalar]")?.addEventListener("click",()=>void instalar());
  document.querySelector("[data-no-instalar]")?.addEventListener("click",(evento)=>{localStorage.setItem(CLAVE_NO_INSTALAR,"1");(evento.target as HTMLElement).closest(".instalar")?.remove();});
  document.querySelector("#new-assignment")?.addEventListener("click",()=>{asignacionEditandoId=null;render();document.querySelector<HTMLDialogElement>("#assignment-dialog")?.showModal();});
  document.querySelector("#program-new-assignment")?.addEventListener("click",()=>{asignacionEditandoId=null;render();document.querySelector<HTMLDialogElement>("#assignment-dialog")?.showModal();});
  document.querySelector("#program-duplicate-week")?.addEventListener("click",async()=>{try{await duplicarSemanaAnterior();}catch(error){mostrarError(error);}});
  document.querySelector("#new-admin")?.addEventListener("click", () => document.querySelector<HTMLDialogElement>("#admin-dialog")?.showModal());
  document.querySelector<HTMLFormElement>("#admin-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const nombre = String(data.get("nombre")).trim();
    const correo = normalizarCorreo(String(data.get("correo")));
    if (!nombre) return alert("Escribí el nombre de la persona.");
    if (!correoValido(correo)) return alert("Revisá el correo: tiene que ser como nombre@gmail.com.");
    if (datosAplicacion.administradores.some((item) => item.id === correo)) return alert("Esa persona ya es administradora.");
    if (!confirm(`¿Darle permiso de administrador a ${nombre} (${correo})?`)) return;
    const enviar = form.querySelector<HTMLButtonElement>("button[type=submit]");
    if (enviar) enviar.disabled = true;
    try {
      await agregarAdministrador(correo, nombre);
      form.closest("dialog")?.close();
      refrescarDatosLocales();
      render();
    } catch (error) { mostrarError(error); if (enviar) enviar.disabled = false; }
  });
  document.querySelectorAll<HTMLButtonElement>("[data-remove-admin]").forEach((boton) => boton.addEventListener("click", async () => {
    const id = boton.dataset.removeAdmin!;
    if (!confirm(`¿Quitarle el permiso de administrador a ${id}?`)) return;
    boton.disabled = true;
    try { await quitarAdministrador(id); refrescarDatosLocales(); render(); }
    catch (error) { mostrarError(error); boton.disabled = false; }
  }));
  document.querySelector("#new-campaign")?.addEventListener("click",()=>document.querySelector<HTMLDialogElement>("#campaign-dialog")?.showModal());
  document.querySelector("#request-from-planning")?.addEventListener("click",pedirTerritorio);
  document.querySelectorAll<HTMLButtonElement>("[data-close]:not([data-close=request-dialog])").forEach((boton)=>boton.addEventListener("click",()=>document.querySelector<HTMLDialogElement>(`#${boton.dataset.close}`)?.close()));
  const tipoAsignacionSelect=document.querySelector<HTMLSelectElement>("#assignment-type");
  const campoTerritorios=document.querySelector<HTMLElement>("#assignment-territories-field");
  const campoCuadras=document.querySelector<HTMLElement>("#assignment-blocks-field");
  const territoriosInput=campoTerritorios?.querySelector<HTMLInputElement>("input[name=territorios]");
  const seleccionTerritorios=new Set(parsearTerritorios(territoriosInput?.value??""));
  const seleccionCuadras=new Set(Array.from(document.querySelectorAll<HTMLInputElement>("#assignment-block-options input:checked")).map((input)=>input.value));
  const actualizarSelectorCuadras=()=>{
    const contenedor=document.querySelector<HTMLElement>("#assignment-block-options");
    if(!contenedor)return;
    const disponibles=geometriasCuadras?.features?.filter((feature:any)=>seleccionTerritorios.has(Number(feature.properties?.territorioId)))??[];
    const idsDisponibles=new Set(disponibles.map((feature:any)=>String(feature.properties.id)));
    [...seleccionCuadras].forEach((id)=>{if(!idsDisponibles.has(id))seleccionCuadras.delete(id);});
    contenedor.innerHTML=disponibles.length?disponibles.map((feature:any)=>{const id=String(feature.properties.id);return `<label><input type="checkbox" name="cuadraIds" value="${escaparHtml(id)}" ${seleccionCuadras.has(id)?"checked":""}><span>T${feature.properties.territorioId} · C${feature.properties.numero}</span></label>`;}).join(""):'<p>Elegí territorios para ver sus cuadras.</p>';
  };
  const actualizarSelectorTerritorios=()=>{
    const ids=[...seleccionTerritorios].sort((a,b)=>a-b);
    if(territoriosInput)territoriosInput.value=ids.join(",");
    const resumen=document.querySelector<HTMLElement>("#territory-selection");
    if(resumen)resumen.innerHTML=ids.length?ids.map((id)=>`<button type="button" data-remove-territory="${id}" aria-label="Quitar territorio ${id}"><span>T${id}</span><b>×</b></button>`).join(""):'<span class="territory-placeholder">Elegí uno o más territorios</span>';
    const contador=document.querySelector<HTMLElement>("#territory-count");
    if(contador)contador.textContent=`${ids.length} ${ids.length===1?"seleccionado":"seleccionados"}`;
    document.querySelectorAll<HTMLButtonElement>("[data-territory-option]").forEach((boton)=>{const activo=seleccionTerritorios.has(Number(boton.dataset.territoryOption));boton.classList.toggle("selected",activo);boton.setAttribute("aria-pressed",String(activo));});
    actualizarSelectorCuadras();
  };
  document.querySelectorAll<HTMLButtonElement>("[data-territory-option]").forEach((boton)=>boton.addEventListener("click",()=>{const id=Number(boton.dataset.territoryOption);if(seleccionTerritorios.has(id))seleccionTerritorios.delete(id);else seleccionTerritorios.add(id);actualizarSelectorTerritorios();}));
  document.querySelector("#territory-selection")?.addEventListener("click",(evento)=>{const boton=(evento.target as HTMLElement).closest<HTMLButtonElement>("[data-remove-territory]");if(!boton)return;seleccionTerritorios.delete(Number(boton.dataset.removeTerritory));actualizarSelectorTerritorios();});
  document.querySelector<HTMLInputElement>("#territory-filter")?.addEventListener("input",(evento)=>{const filtro=(evento.currentTarget as HTMLInputElement).value.replace(/\D/g,"");document.querySelectorAll<HTMLButtonElement>("#territory-options [data-territory-option]").forEach((boton)=>boton.hidden=Boolean(filtro)&&!String(boton.dataset.territoryOption).includes(filtro));});
  document.querySelector("#assignment-block-options")?.addEventListener("change",(evento)=>{const input=(evento.target as HTMLElement).closest<HTMLInputElement>("input[name=cuadraIds]");if(!input)return;if(input.checked)seleccionCuadras.add(input.value);else seleccionCuadras.delete(input.value);});
  document.querySelector("#select-all-assignment-blocks")?.addEventListener("click",()=>{document.querySelectorAll<HTMLInputElement>("#assignment-block-options input[name=cuadraIds]").forEach((input)=>seleccionCuadras.add(input.value));actualizarSelectorCuadras();});
  actualizarSelectorTerritorios();
  const actualizarCamposAsignacion=()=>{const tipo=tipoAsignacionSelect?.value;const encuentro=document.querySelector<HTMLTextAreaElement>("#assignment-form [name=puntoEncuentro]");const esSalida=tipo==="Salida";[campoTerritorios,campoCuadras].forEach((campo)=>{campo?.classList.toggle("field-disabled",!esSalida);campo?.querySelectorAll<HTMLInputElement|HTMLButtonElement>("input,button").forEach((control)=>control.disabled=!esSalida);});if(encuentro){const sugerencias:Record<string,string>={Telefonica:"Zoom",Reunion:"Reunión","Sin salida":"No hay salida"};if(sugerencias[tipo??""])encuentro.value=sugerencias[tipo??""];else if(["Zoom","Reunión","No hay salida"].includes(encuentro.value))encuentro.value="";}};
  tipoAsignacionSelect?.addEventListener("change",actualizarCamposAsignacion);
  actualizarCamposAsignacion();
  document.querySelectorAll<HTMLButtonElement>("[data-edit-assignment]").forEach((boton)=>boton.addEventListener("click",()=>{asignacionEditandoId=boton.dataset.editAssignment??null;render();document.querySelector<HTMLDialogElement>("#assignment-dialog")?.showModal();}));
  document.querySelectorAll<HTMLButtonElement>("[data-complete-assignment]").forEach((boton)=>boton.addEventListener("click",()=>{asignacionFinalizandoId=boton.dataset.completeAssignment??null;volverAlPrograma=Boolean(boton.closest("#program-dialog"));render();document.querySelector<HTMLDialogElement>("#complete-assignment-dialog")?.showModal();}));
  document.querySelector(".completion-blocks")?.addEventListener("change",()=>{const todas=[...document.querySelectorAll<HTMLInputElement>(".completion-blocks input[name=cuadraId]")];const completas=todas.filter((input)=>input.checked).length;const cobertura=document.querySelector<HTMLInputElement>("#complete-assignment-form [name=cobertura]");if(cobertura&&todas.length)cobertura.value=String(Math.round(completas/todas.length*100));});
  document.querySelectorAll<HTMLButtonElement>("[data-delete-assignment]").forEach((boton)=>boton.addEventListener("click",async()=>{const id=boton.dataset.deleteAssignment;if(!id||!confirm("¿Eliminar esta salida del programa? Esta acción no se puede deshacer."))return;boton.disabled=true;try{await eliminarAsignacion(id);datosAplicacion.asignaciones=datosAplicacion.asignaciones.filter((item)=>item.id!==id);refrescarDatosLocales();render();document.querySelector<HTMLDialogElement>("#program-dialog")?.showModal();}catch(error){mostrarError(error);boton.disabled=false;}}));
  document.querySelectorAll<HTMLButtonElement>("[data-request-approve]").forEach((boton)=>boton.addEventListener("click",async()=>{try{await resolverSolicitud(boton.dataset.requestApprove!,"Aprobada");refrescarDatosLocales();render();}catch(error){mostrarError(error);}}));
  document.querySelectorAll<HTMLButtonElement>("[data-request-reject]").forEach((boton)=>boton.addEventListener("click",async()=>{try{await resolverSolicitud(boton.dataset.requestReject!,"Rechazada");refrescarDatosLocales();render();}catch(error){mostrarError(error);}}));
  document.querySelectorAll<HTMLButtonElement>("[data-request-close]").forEach((boton)=>boton.addEventListener("click",async()=>{if(!confirm(boton.dataset.requestClose==="Completada"?"¿Confirmás que ya terminaste este territorio? Dejará de estar reservado.":"¿Confirmás la cancelación? El territorio quedará libre para otra persona."))return;try{await cerrarSolicitud(boton.dataset.requestId!,boton.dataset.requestClose as "Completada"|"Cancelada");refrescarDatosLocales();render();}catch(error){mostrarError(error);}}));
  document.querySelector<HTMLFormElement>("#record-form")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget as HTMLFormElement;const data=new FormData(form);const submit=form.querySelector<HTMLButtonElement>("button[type=submit]");if(submit)submit.disabled=true;try{await guardarRegistro({fecha:String(data.get("fecha")),territorioId:Number(data.get("territorioId")),...(data.get("hermanos") ? { hermanos:Number(data.get("hermanos")) } : {}),modalidad:String(data.get("modalidad")) as Modalidad,cobertura:calcularCobertura([Number(data.get("territorioId"))]),observacion:String(data.get("observacion")||"")});seleccionado=Number(data.get("territorioId"));panelActivo="estadisticas";dialog?.close();refrescarDatosLocales();render();}catch(error){mostrarError(error);if(submit)submit.disabled=false;}});
  document.querySelector<HTMLFormElement>("#assignment-form")?.addEventListener("submit",async e=>{
    e.preventDefault();
    const form=e.currentTarget as HTMLFormElement;
    const data=new FormData(form);
    const tipo=String(data.get("tipo")) as NonNullable<Asignacion["tipo"]>;
    const submit=form.querySelector<HTMLButtonElement>("button[type=submit]");
    try{
      const territorioIds=tipo==="Salida"?parsearTerritorios(String(data.get("territorios")||"")):[];
      if(tipo==="Salida"&&!territorioIds.length)return alert("Ingresá al menos un territorio.");
      submit?.setAttribute("disabled","");
      const fecha=String(data.get("fecha"));
      const anterior=asignacionEditandoId?datosAplicacion.asignaciones.find((item)=>item.id===asignacionEditandoId):undefined;
      const cuadraIds=geometriasCuadras?data.getAll("cuadraIds").map(String):(anterior?.cuadraIds??[]);
      const base:Omit<Asignacion,"id">={...(territorioIds.length?{territorioId:territorioIds[0],territorioIds,cuadraIds}:{}),fecha,hora:String(data.get("hora")),grupo:String(data.get("grupo")||""),puntoEncuentro:String(data.get("puntoEncuentro")||""),encargado:String(data.get("encargado")||""),tipo,estado:"Programada"};
      let guardada:Asignacion;
      if(anterior){const {territorioId:_territorioId,territorioIds:_territorioIds,cuadraIds:_cuadraIds,...sinTerritorio}=anterior;guardada=await actualizarAsignacion({...sinTerritorio,...base,id:anterior.id});}
      else guardada=await guardarAsignacion(base);
      datosAplicacion.asignaciones=[...datosAplicacion.asignaciones.filter((item)=>item.id!==guardada.id),guardada];
      semanaPrograma=rangoSemana(new Date(`${fecha}T12:00:00`)).desde;
      asignacionEditandoId=null;
      form.closest("dialog")?.close();
      refrescarDatosLocales();
      render();
      document.querySelector<HTMLDialogElement>("#program-dialog")?.showModal();
    }catch(error){mostrarError(error);if(submit)submit.disabled=false;}
  });
  document.querySelector<HTMLFormElement>("#complete-assignment-form")?.addEventListener("submit",async e=>{
    e.preventDefault();
    const form=e.currentTarget as HTMLFormElement;
    const data=new FormData(form);
    const asignacion=asignacionFinalizandoId?datosAplicacion.asignaciones.find((item)=>item.id===asignacionFinalizandoId):undefined;
    if(!asignacion)return;
    const territorioIds=territoriosAsignacion(asignacion);
    if(!territorioIds.length)return alert("La salida no tiene territorios asociados.");
    const submit=form.querySelector<HTMLButtonElement>("button[type=submit]");
    submit?.setAttribute("disabled","");
    try{
      const cuadraIds=data.getAll("cuadraId").map(String);
      const registro=await completarAsignacion(asignacion.id,{fecha:String(data.get("fecha")),territorioId:territorioIds[0],territorioIds,cuadraIds,...(data.get("hermanos") ? { hermanos:Number(data.get("hermanos")) } : {}),modalidad:String(data.get("modalidad")) as Modalidad,cobertura:calcularCobertura(territorioIds, cuadraIds),observacion:String(data.get("observacion")||"")},cuadraIds);
      datosAplicacion.asignaciones=datosAplicacion.asignaciones.map((item)=>item.id===asignacion.id?{...item,estado:"Completada",completadaEn:new Date().toISOString()}:item);
      datosAplicacion.registros=[...datosAplicacion.registros.filter((item)=>item.id!==registro.id),registro];
      asignacionFinalizandoId=null;
      seleccionado=territorioIds[0];
      form.closest("dialog")?.close();
      refrescarDatosLocales();
      render();
      if(volverAlPrograma)document.querySelector<HTMLDialogElement>("#program-dialog")?.showModal();
    }catch(error){mostrarError(error);if(submit)submit.disabled=false;}
  });
  document.querySelector<HTMLFormElement>("#campaign-form")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget as HTMLFormElement;const data=new FormData(form);const desde=String(data.get("desde"));const hasta=String(data.get("hasta"));if(hasta<desde)return alert("La fecha de finalización debe ser posterior al inicio.");try{await guardarCampana({nombre:String(data.get("nombre")),desde,hasta,territorioIds:Array.from({length:96},(_,i)=>i+1),completados:[],activa:true});if(configuracionCobertura().modoCobertura==="Campaña")await guardarConfiguracion({id:"operacion",modoCobertura:"Campaña",coberturaDesde:desde,actualizadaEn:new Date().toISOString()});form.closest("dialog")?.close();modoCampana=true;refrescarDatosLocales();render();}catch(error){mostrarError(error);}});
  document.querySelector<HTMLSelectElement>("#coverage-mode")?.addEventListener("change",async(event)=>{const modo=(event.currentTarget as HTMLSelectElement).value as ConfiguracionOperacion["modoCobertura"];const campana=datosAplicacion.campanas.find((item)=>item.activa);if(modo==="Campaña"&&!campana){alert("Primero creá una campaña activa.");render();return;}const coberturaDesde=modo==="Mensual"?new Date(HOY.getFullYear(),HOY.getMonth(),1,12).toISOString().slice(0,10):modo==="Campaña"?campana!.desde:configuracionCobertura().coberturaDesde;try{await guardarConfiguracion({id:"operacion",modoCobertura:modo,coberturaDesde,actualizadaEn:new Date().toISOString()});refrescarDatosLocales();render();}catch(error){mostrarError(error);}});
  document.querySelector("#reset-coverage")?.addEventListener("click",async()=>{if(!confirm("La cobertura comenzará a contarse desde hoy. El historial no se borra. ¿Continuar?"))return;try{await guardarConfiguracion({id:"operacion",modoCobertura:"Manual",coberturaDesde:fechaIsoLocal(HOY),actualizadaEn:new Date().toISOString()});refrescarDatosLocales();render();}catch(error){mostrarError(error);}});
}

iniciarCarga();
render();
fetch(`${import.meta.env.BASE_URL}cuadras.geojson`).then((response)=>response.ok?response.json():null).then((data)=>{if(data){geometriasCuadras=data;renderDesdeDatos();retomarPedido();}}).catch((error)=>console.warn("No se pudieron cargar las cuadras",error)).finally(()=>pasoListo("cuadras"));
iniciarBackend((datos)=>{datosAplicacion=datos;elegirInicio();renderDesdeDatos();if(datos.asignaciones.length)pasoListo("datos");},(estado)=>{estadoDatos=estado;renderDesdeDatos();if(estado.conectado)pasoListo("datos");},(sesion)=>{usuario=sesion;renderDesdeDatos();retomarPedido();},mostrarError).catch(mostrarError);
if(import.meta.env.PROD&&"serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then((registro)=>registro.update()).catch(()=>undefined));
