// ==========================================================
// 1. CONFIGURACIÓN: URL /exec DE GOOGLE APPS SCRIPT
// ==========================================================
const SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbx5VZ0HkBDLsgp8xuJod4ousnSlOViWQv0h67mb3_6ORpR9AO1druVo-C8edZjkWkNA/exec'

const STORAGE_KEY_USER = 'IBEROTECA_TOTH_USER_SESSION'
const STORAGE_KEY_SUPERVISORES = 'IBEROTECA_SUPERVISORES_CACHE'
const OFICINA_SUPER_ADMIN_NORM = 'innovacion y desarrollo'

function obtenerRangoSemanaActualCalendario(fechaRefISO) {
  let hoyDt = new Date()
  if (fechaRefISO && String(fechaRefISO).length >= 10) {
    const partes = String(fechaRefISO).substring(0, 10).split('-')
    if (partes.length === 3) {
      hoyDt = new Date(
        parseInt(partes[0], 10),
        parseInt(partes[1], 10) - 1,
        parseInt(partes[2], 10),
        12,
        0,
        0,
      )
    }
  }
  hoyDt.setHours(12, 0, 0, 0)
  const dow = hoyDt.getDay()
  const diffLunes = hoyDt.getDate() - dow + (dow === 0 ? -6 : 1)
  const iniDt = new Date(
    hoyDt.getFullYear(),
    hoyDt.getMonth(),
    diffLunes,
    12,
    0,
    0,
  )
  const finDt = new Date(iniDt)
  finDt.setDate(iniDt.getDate() + 4)

  const fmtISO = (dt) => {
    const y = dt.getFullYear()
    const m = String(dt.getMonth() + 1).padStart(2, '0')
    const d = String(dt.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  return {
    inicio: fmtISO(iniDt),
    fin: fmtISO(finDt),
    currentYear: finDt.getFullYear(),
    currentMonth: finDt.getMonth(),
  }
}

function crearEstadoInicialCalendario(fechaRefISO) {
  const semanaActual = obtenerRangoSemanaActualCalendario(fechaRefISO)
  return {
    currentYear: semanaActual.currentYear,
    currentMonth: semanaActual.currentMonth,
    selectedDateStr: null,
    rangoActivo: true,
    fechaInicio: semanaActual.inicio,
    fechaFin: semanaActual.fin,
    presetActivo: 'SEMANA',
    filtroSede: 'TODAS',
    filtroEstado: 'TODOS',
    sideFilterSearch: '',
    sideGroupBy: 'DIA',
    sideSortBy: 'FECHA_DESC',
    sideCollapsedGroups: {},
    drawerAbierto: false,
    drawerModo: 'periodo',
    drawerTab: 'TODOS',
    drawerExpandedGroups: {},
    expandedSummaryRows: {},
    drilldownPracticanteId: null,
    drilldownPracticanteNombre: '',
    resumenSortCol: 'nombre',
    resumenSortDir: 'asc',
  }
}

let appState = {
  tabActual: 'hoy', // 'resumen' | 'hoy' | 'reporte' | 'auditoria'
  supervisoresDisponibles: [],
  supervisoresGestion: [],
  supervisor: null,
  esAdmin: false,
  modoSuperAdmin: false,
  cambiandoModoSuperAdmin: false,
  recargaVersion: 0,
  fechaHoy: null,
  promesaPrecarga: null,
  promesaHistorico: null,
  operacionesEscrituraPendientes: 0,
  colaErroresCriticos: [],
  loginIdSupervisorSeleccionado: null,
  gestionUsuarios: {
    cargado: false,
    cargando: false,
    administradores: [],
    otrosUsuarios: [],
    practicantes: [],
    oficinasDisponibles: [],
    filtroGrupo: 'TODOS',
    filtroEstado: 'ACTIVO',
    filtroOficina: 'TODAS',
    filtroTexto: '',
  },
  filtroSupervisor: 'TODOS',
  filtroTextoPracticante: '',
  filtroEstadoHoy: 'TODOS',
  filtroSupervisoresResumen: 'CON_EQUIPO',
  practicantes: [],
  registrosAuditoria: [],
  auditoriaCargada: false,
  feriado: { esFeriado: false, motivo: '' },
  forzarFeriado: false,
  pendienteAnular: null,
  pendienteIncidencia: null,
  borradoresMarcacion: {},
  semanasDisponibles: [],
  semanaSeleccionadaLunes: null,
  practicantesReporteSemana: null,
  cacheReporteSemanal: {},
  precargaEnCurso: false,
  historicoCompletoCargado: false,
  historicoCompletoCargando: false,
  vistaReporte: 'puntualidad', // 'puntualidad' | 'horarios'
  calendar: crearEstadoInicialCalendario(),
  reporteDescuentos: {
    abierto: false,
    filtroVeredicto: 'TODOS', // 'TODOS' | 'CALIFICA' | 'NO_CUMPLE'
    filtroTexto: '',
    excluirHoy: false,
    toleranciaMinutos: 0,
    diasPersonalizados: {}, // { [clavePracticante]: number }
    filasExpandidas: {}, // { [clavePracticante]: boolean }
  },
}

// ==========================================================
// CONTROL DE SPLASH SCREEN
// ==========================================================
function mostrarSplashScreen(texto = 'Iniciando sistema...') {
  const splash = document.getElementById('splash-screen')
  const status = document.getElementById('splash-status-text')
  if (status && texto) status.textContent = texto
  if (splash) {
    splash.classList.remove('hidden')
    splash.classList.remove('fade-out')
  }
}

function ocultarSplashScreen(delayMs = 300) {
  const splash = document.getElementById('splash-screen')
  if (!splash) return
  setTimeout(() => {
    splash.classList.add('fade-out')
    setTimeout(() => {
      splash.classList.add('hidden')
    }, 450)
  }, delayMs)
}

window.addEventListener('DOMContentLoaded', () => {
  iniciarReloj()
  restaurarEstadoSidebar()

  // Cargar lista desde caché local si existe para mostrar inmediatamente
  const supervisoresCached = localStorage.getItem(STORAGE_KEY_SUPERVISORES)
  if (supervisoresCached) {
    try {
      appState.supervisoresDisponibles = JSON.parse(supervisoresCached)
    } catch (e) {}
  }
  const promesaSupervisores = cargarListaSupervisores()

  document.addEventListener('click', (e) => {
    const searchWrapper = document.querySelector('.search-wrapper')
    if (searchWrapper && !searchWrapper.contains(e.target)) {
      ocultarDropdownSugerencias()
    }
  })

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    if (appState.reporteDescuentos && appState.reporteDescuentos.abierto) {
      const modalDetalle = document.getElementById('modal-detalle-jornada')
      const detalleAbierto =
        modalDetalle && !modalDetalle.classList.contains('hidden')
      if (!detalleAbierto) {
        cerrarModalReporteDescuentos()
        return
      }
    }
    if (appState.calendar && appState.calendar.drawerAbierto) {
      const modalesAbiertos = document.querySelectorAll(
        '.modal-backdrop:not(.hidden)',
      )
      if (modalesAbiertos.length === 0) {
        cerrarDrawerCalendario()
      }
    }
  })

  setInterval(actualizarMinutosEnVivo, 30000)

  // Proteger contra cierre accidental de pestaña mientras un cambio InLive aún se está guardando en Sheets
  window.addEventListener('beforeunload', (e) => {
    if (appState.operacionesEscrituraPendientes > 0) {
      e.preventDefault()
      e.returnValue = ''
    }
  })

  // Al regresar a la pestaña tras horas abierta, detectar si cambió el día y refrescar
  document.addEventListener('visibilitychange', () => {
    if (
      document.visibilityState === 'visible' &&
      appState.supervisor &&
      appState.fechaHoy &&
      appState.operacionesEscrituraPendientes === 0
    ) {
      const ahora = new Date()
      const hoyLocal = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`
      if (hoyLocal !== appState.fechaHoy) {
        recargarDatos({ silencioso: true }).catch(() => {})
      }
    }
  })

  const sesionGuardada = localStorage.getItem(STORAGE_KEY_USER)
  if (sesionGuardada) {
    try {
      appState.supervisor = JSON.parse(sesionGuardada)
      appState.esAdmin = !!(
        appState.supervisor.esAdmin ||
        (appState.supervisor.rol &&
          String(appState.supervisor.rol).toLowerCase().includes('admin'))
      )
      if (appState.esAdmin) {
        appState.tabActual = 'resumen'
      }
      mostrarSplashScreen('Cargando panel de asistencia...')
      mostrarDashboard()
      recargarDatos().finally(() => {
        cambiarTab(appState.tabActual)
        ocultarSplashScreen(350)
      })
    } catch (e) {
      localStorage.removeItem(STORAGE_KEY_USER)
      mostrarSplashScreen('Cargando lista de usuarios...')
      mostrarLogin()
      Promise.allSettled([
        promesaSupervisores,
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]).then(() => {
        ocultarSplashScreen(300)
      })
    }
  } else {
    mostrarSplashScreen('Cargando lista de usuarios...')
    mostrarLogin()
    // El splash screen del login dura al menos 2 segundos para dar tiempo a los usuarios de cargar
    Promise.allSettled([
      promesaSupervisores,
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]).then(() => {
      ocultarSplashScreen(300)
    })
  }

  // Listener para validación en tiempo real de coincidencia de contraseñas
  const inputConfirmar = document.getElementById('password-confirmar')
  const inputNueva = document.getElementById('password-nueva')
  const errMatch = document.getElementById('password-match-error')
  if (inputConfirmar && inputNueva && errMatch) {
    const verificarCoincidencia = () => {
      if (inputConfirmar.value && inputNueva.value !== inputConfirmar.value) {
        errMatch.classList.remove('hidden')
      } else {
        errMatch.classList.add('hidden')
      }
    }
    inputConfirmar.addEventListener('input', verificarCoincidencia)
    inputNueva.addEventListener('input', verificarCoincidencia)
  }
})

function iniciarReloj() {
  const elHora = document.getElementById('reloj-hora')
  const elFecha = document.getElementById('reloj-fecha')

  function actualizar() {
    const ahora = new Date()
    elHora.textContent = ahora.toLocaleTimeString('es-PE', {
      hour12: false,
    })
    elFecha.textContent = ahora.toLocaleDateString('es-PE', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
  }

  actualizar()
  setInterval(actualizar, 1000)
}

const STORAGE_KEY_SIDEBAR_COLLAPSED = 'IBEROTECA_SIDEBAR_COLLAPSED'

function restaurarEstadoSidebar() {
  try {
    if (
      window.innerWidth > 1024 &&
      localStorage.getItem(STORAGE_KEY_SIDEBAR_COLLAPSED) === '1'
    ) {
      document.body.classList.add('sidebar-collapsed')
    }
  } catch (e) {}
}

function toggleSidebar() {
  const sidebar = document.getElementById('app-sidebar')
  const backdrop = document.getElementById('sidebar-mobile-backdrop')
  if (window.innerWidth <= 1024) {
    if (!sidebar) return
    const abierto = sidebar.classList.toggle('mobile-open')
    if (backdrop) backdrop.classList.toggle('hidden', !abierto)
    return
  }
  const colapsado = document.body.classList.toggle('sidebar-collapsed')
  try {
    localStorage.setItem(STORAGE_KEY_SIDEBAR_COLLAPSED, colapsado ? '1' : '0')
  } catch (e) {}
}

function cerrarSidebarMovil() {
  const sidebar = document.getElementById('app-sidebar')
  const backdrop = document.getElementById('sidebar-mobile-backdrop')
  if (sidebar) sidebar.classList.remove('mobile-open')
  if (backdrop) backdrop.classList.add('hidden')
}

function actualizarBadgeSidebarHoy() {
  const badge = document.getElementById('sidebar-badge-hoy')
  if (!badge) return
  const presentes = (appState.practicantes || []).filter(
    (p) => p.entrada && !p.salida,
  ).length
  if (presentes > 0) {
    badge.textContent = presentes
    badge.classList.remove('hidden')
  } else {
    badge.classList.add('hidden')
  }
}

function cambiarTab(nombreTab) {
  appState.tabActual = nombreTab
  cerrarSidebarMovil()

  const btnResumen = document.getElementById('tab-btn-resumen')
  const btnCalendario = document.getElementById('tab-btn-calendario')
  const btnHoy = document.getElementById('tab-btn-hoy')
  const btnReporte = document.getElementById('tab-btn-reporte')
  const btnUsuarios = document.getElementById('tab-btn-usuarios')

  const panelResumen = document.getElementById('panel-resumen')
  const panelCalendario = document.getElementById('panel-calendario')
  const panelHoy = document.getElementById('panel-hoy')
  const panelReporte = document.getElementById('panel-reporte')
  const panelUsuarios = document.getElementById('panel-usuarios')
  const filterBar = document.getElementById('admin-filter-bar')

  // Desactivar todos los botones de tabs
  ;[btnResumen, btnCalendario, btnHoy, btnReporte, btnUsuarios].forEach((b) => {
    if (b) b.classList.remove('active')
  })
  // Ocultar todos los paneles
  ;[
    panelResumen,
    panelCalendario,
    panelHoy,
    panelReporte,
    panelUsuarios,
  ].forEach((p) => {
    if (p) p.classList.add('hidden')
  })

  // Fondo #F7F9FC y limpieza de barra global en Calendario
  document.body.classList.toggle(
    'cal-modern-active',
    nombreTab === 'calendario' && appState.esAdmin,
  )
  if (nombreTab !== 'calendario' && appState.calendar?.drawerAbierto) {
    cerrarDrawerCalendario()
  }

  // Ocultar barra global de filtros en "Resumen General", "Calendario" y "Usuarios"
  if (filterBar) {
    if (
      appState.esAdmin &&
      nombreTab !== 'resumen' &&
      nombreTab !== 'calendario' &&
      nombreTab !== 'usuarios'
    ) {
      filterBar.classList.remove('hidden')
    } else {
      filterBar.classList.add('hidden')
    }
  }

  if (nombreTab === 'resumen' && appState.esAdmin) {
    if (btnResumen) btnResumen.classList.add('active')
    if (panelResumen) panelResumen.classList.remove('hidden')
    renderizarPanelResumen()
  } else if (nombreTab === 'calendario' && appState.esAdmin) {
    if (btnCalendario) btnCalendario.classList.add('active')
    if (panelCalendario) panelCalendario.classList.remove('hidden')
    renderizarPanelCalendario()
  } else if (nombreTab === 'usuarios' && appState.esAdmin) {
    if (btnUsuarios) btnUsuarios.classList.add('active')
    if (panelUsuarios) panelUsuarios.classList.remove('hidden')
    cargarGestionUsuarios(false)
  } else if (nombreTab === 'reporte') {
    if (btnReporte) btnReporte.classList.add('active')
    if (panelReporte) panelReporte.classList.remove('hidden')
    renderizarPanelReporte()
  } else {
    // Default: 'hoy'
    if (btnHoy) btnHoy.classList.add('active')
    if (panelHoy) panelHoy.classList.remove('hidden')
    renderizarPanelHoy()
  }
}

const ACCIONES_ESCRITURA_GAS = new Set([
  'marcar',
  'anular',
  'reportar_incidencia',
  'editar_marcacion',
  'editar_jornada',
  'guardar_usuario_supervisor',
  'resetear_contrasena_usuario',
  'guardar_practicante',
  'cambiar_contrasena',
])

function formatearErrorLegible(err) {
  if (!err) return 'Error desconocido al comunicarse con el servidor.'
  const msgRaw = String(err.message || err || '').trim()
  const msgLower = msgRaw.toLowerCase()

  if (err.name === 'AbortError' || msgLower.includes('abort')) {
    return 'El servidor tardó demasiado en responder (tiempo de espera agotado tras varios intentos). Verifica tu conexión a internet.'
  }
  if (
    err.name === 'TypeError' ||
    msgLower.includes('failed to fetch') ||
    msgLower.includes('network') ||
    msgLower.includes('net::')
  ) {
    return 'Sin conexión a internet o no se pudo contactar al servidor de Google Sheets tras varios intentos.'
  }
  if (err.name === 'SyntaxError' || msgLower.includes('unexpected token')) {
    return 'El servidor de Google devolvió una respuesta temporalmente inválida. Por favor vuelve a intentarlo.'
  }
  if (err._httpStatus && err._httpStatus >= 500) {
    return `El servidor de Google presentó un error temporal (HTTP ${err._httpStatus}). Por favor vuelve a intentarlo.`
  }
  if (err._httpStatus === 429) {
    return 'Demasiadas solicitudes simultáneas en Google Sheets (HTTP 429). Espera unos segundos y vuelve a intentarlo.'
  }
  return msgRaw || 'No se pudo completar la operación en el servidor.'
}

async function llamarAppsScript(datos, conLoading = true, opciones = {}) {
  if (!SCRIPT_URL || SCRIPT_URL.includes('AKfycbz...')) {
    alert(
      'Por favor abre index.html y coloca tu URL /exec de Google Apps Script en la constante SCRIPT_URL (línea 448).',
    )
    throw new Error('URL de Apps Script no configurada.')
  }

  const maxIntentos =
    typeof opciones.maxIntentos === 'number' && opciones.maxIntentos >= 1
      ? opciones.maxIntentos
      : 4
  const timeoutMs =
    typeof opciones.timeoutMs === 'number' && opciones.timeoutMs >= 1000
      ? opciones.timeoutMs
      : 20000
  const backoffMs = Array.isArray(opciones.backoffMs)
    ? opciones.backoffMs
    : [1500, 3000, 6000]

  const esEscritura = !!(
    datos &&
    datos.accion &&
    ACCIONES_ESCRITURA_GAS.has(datos.accion)
  )

  if (conLoading) mostrarLoading('Sincronizando...')
  if (esEscritura) appState.operacionesEscrituraPendientes++

  const payloadBase =
    datos &&
    typeof datos === 'object' &&
    datos.accion &&
    datos.accion !== 'obtener_supervisores' &&
    datos.accion !== 'login'
      ? {
          ...datos,
          modoSuperAdmin: !!(appState.modoSuperAdmin && esElegibleSuperAdmin()),
        }
      : { ...(datos || {}) }

  const esErrorReintentable = (err) => {
    if (!err || err._errorNegocio) return false
    const msg = String(err.message || '').toLowerCase()
    const httpStatus = err._httpStatus || 0
    return (
      err.name === 'AbortError' ||
      err.name === 'TypeError' ||
      err.name === 'SyntaxError' ||
      msg.includes('failed to fetch') ||
      msg.includes('network') ||
      msg.includes('net::') ||
      msg.includes('está ocupado') ||
      httpStatus === 408 ||
      httpStatus === 429 ||
      httpStatus >= 500
    )
  }

  // Motor de reintentos automáticos con timeout y backoff exponencial
  const ejecutarConReintento = async (intento = 1) => {
    const payloadIntento =
      intento > 1 ? { ...payloadBase, esReintento: true } : payloadBase

    let controller = null
    let timerTimeout = null
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController()
      timerTimeout = setTimeout(() => controller.abort(), timeoutMs)
    }

    try {
      const fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payloadIntento),
      }
      if (controller) fetchOpts.signal = controller.signal

      const respuesta = await fetch(SCRIPT_URL, fetchOpts)
      if (timerTimeout) clearTimeout(timerTimeout)

      if (!respuesta.ok) {
        const httpErr = new Error(`Error HTTP: ${respuesta.status}`)
        httpErr._httpStatus = respuesta.status
        throw httpErr
      }

      const data = await respuesta.json()
      if (!data.success) {
        const bizErr = new Error(data.error || 'Error en la operación.')
        const errLower = String(data.error || '').toLowerCase()
        if (data.conflict) {
          bizErr._esConflicto = true
          bizErr._conflictType = data.conflictType || ''
          bizErr._estadoActualHoy = data.estadoActualHoy || null
          bizErr._errorNegocio = true
        } else if (!errLower.includes('está ocupado')) {
          bizErr._errorNegocio = true
        }
        throw bizErr
      }
      return data
    } catch (err) {
      if (timerTimeout) clearTimeout(timerTimeout)

      if (intento < maxIntentos && esErrorReintentable(err)) {
        const espera =
          backoffMs[Math.min(intento - 1, backoffMs.length - 1)] || 3000
        console.warn(
          `Reintento automático ${intento + 1}/${maxIntentos} tras fallo transitorio (${datos?.accion || 'GAS'}):`,
          err,
        )
        if (!conLoading && esEscritura) {
          setSyncStatus(
            'syncing',
            `Reintentando (${intento + 1}/${maxIntentos})...`,
          )
        }
        await new Promise((resolve) => setTimeout(resolve, espera))
        return ejecutarConReintento(intento + 1)
      }
      throw err
    }
  }

  try {
    const data = await ejecutarConReintento(1)
    if (conLoading) ocultarLoading()
    return data
  } catch (err) {
    if (conLoading) ocultarLoading()
    console.warn('Error en comunicación con Apps Script:', err)
    throw err
  } finally {
    if (esEscritura) {
      appState.operacionesEscrituraPendientes = Math.max(
        0,
        appState.operacionesEscrituraPendientes - 1,
      )
    }
  }
}

let syncTimer = null
function setSyncStatus(estado, texto) {
  const badge = document.getElementById('sync-status')
  const textEl = document.getElementById('sync-status-text')
  if (!badge || !textEl) return

  if (syncTimer) clearTimeout(syncTimer)

  badge.className = `sync-badge ${estado}`
  textEl.textContent = texto
  badge.classList.remove('hidden')

  if (estado === 'success') {
    syncTimer = setTimeout(() => badge.classList.add('hidden'), 2500)
  }
}

async function cargarListaSupervisores() {
  if (!SCRIPT_URL || SCRIPT_URL.includes('AKfycbz...')) return
  try {
    const res = await llamarAppsScript(
      { accion: 'obtener_supervisores' },
      false,
    )
    if (res && res.supervisores && res.supervisores.length > 0) {
      appState.supervisoresDisponibles = res.supervisores
      localStorage.setItem(
        STORAGE_KEY_SUPERVISORES,
        JSON.stringify(res.supervisores),
      )
      // Si el desplegable de login está abierto en pantalla, refrescarlo con la data real
      const dropdown = document.getElementById('sugerencias-usuarios')
      if (dropdown && dropdown.style.display === 'block') {
        const inputVal = document.getElementById('login-usuario')
          ? document.getElementById('login-usuario').value
          : ''
        filtrarSupervisores(inputVal)
      }
    }
  } catch (e) {
    console.warn('No se pudo precargar lista:', e)
  }
}

function mostrarDropdownSugerencias() {
  const val = document.getElementById('login-usuario').value.trim()
  if (val.length > 0) {
    filtrarSupervisores(val)
  }
}

function ocultarDropdownSugerencias() {
  const dropdown = document.getElementById('sugerencias-usuarios')
  if (dropdown) dropdown.style.display = 'none'
  indiceSugerenciaActiva = -1
}

function resaltarCoincidencia(texto, query) {
  if (!texto || !query) return texto || ''
  const regex = new RegExp(
    `(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`,
    'gi',
  )
  return texto.replace(regex, '<strong>$1</strong>')
}

let indiceSugerenciaActiva = -1

function filtrarSupervisores(texto) {
  appState.loginIdSupervisorSeleccionado = null
  const dropdown = document.getElementById('sugerencias-usuarios')
  const btnClear = document.getElementById('btn-clear-search')
  const query = (texto || '').trim().toLowerCase()

  if (btnClear) btnClear.style.display = query ? 'block' : 'none'

  // COMPORTAMIENTO NAVEGADOR: Si no hay texto, no mostrar lista desplegable
  if (!query) {
    dropdown.innerHTML = ''
    dropdown.style.display = 'none'
    indiceSugerenciaActiva = -1
    return
  }

  let lista = appState.supervisoresDisponibles || []
  if (lista.length === 0) {
    dropdown.innerHTML = `
      <div style="padding: 12px 14px; font-size: 0.82rem; color: var(--slate-500); text-align: center; display: flex; align-items: center; justify-content: center; gap: 8px;">
        <span class="sync-spinner"></span>
        <span>Cargando lista de supervisores...</span>
      </div>
    `
    dropdown.style.display = 'block'
    return
  }

  const resultados = lista.filter(
    (s) =>
      (s.usuario && s.usuario.toLowerCase().includes(query)) ||
      (s.nombre && s.nombre.toLowerCase().includes(query)) ||
      (s.idSupervisor && s.idSupervisor.toLowerCase().includes(query)),
  )

  dropdown.innerHTML = ''
  indiceSugerenciaActiva = -1

  if (resultados.length === 0) {
    dropdown.innerHTML = `
      <div style="padding: 12px 14px; font-size: 0.82rem; color: var(--slate-400); text-align: center;">
        No hay coincidencias para "<strong>${texto}</strong>"
      </div>
    `
    dropdown.style.display = 'block'
    return
  }

  resultados.forEach((sup, idx) => {
    const item = document.createElement('div')
    item.className = 'suggestion-item'
    item.dataset.index = idx

    const nombreResaltado = resaltarCoincidencia(
      sup.nombre || sup.usuario,
      query,
    )
    const usuarioResaltado = resaltarCoincidencia(sup.usuario, query)

    item.innerHTML = `
      <div class="suggestion-left">
        <div class="suggestion-icon">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
        </div>
        <div class="suggestion-text">
          <div class="suggestion-user-title">${nombreResaltado} <span class="suggestion-id">(${usuarioResaltado})</span></div>
          <div class="suggestion-sub">${sup.oficina || 'Innovación y Desarrollo'}</div>
        </div>
      </div>
      <span class="suggestion-tag">${sup.rol || 'Supervisor'}</span>
    `

    item.onmousedown = (e) => {
      e.preventDefault()
      seleccionarSupervisorSugerido(sup)
    }

    dropdown.appendChild(item)
  })

  dropdown.style.display = 'block'
}

function seleccionarSupervisorSugerido(sup) {
  const input = document.getElementById('login-usuario')
  appState.loginIdSupervisorSeleccionado = sup.idSupervisor || null
  input.value = sup.nombre ? sup.nombre : sup.usuario
  ocultarDropdownSugerencias()
  const btnClear = document.getElementById('btn-clear-search')
  if (btnClear) btnClear.style.display = 'block'
  const passInput = document.getElementById('login-password')
  if (passInput) passInput.focus()
}

function manejarKeydownSugerencias(e) {
  const dropdown = document.getElementById('sugerencias-usuarios')
  if (!dropdown || dropdown.style.display !== 'block') return

  const items = dropdown.querySelectorAll('.suggestion-item')
  if (items.length === 0) return

  if (e.key === 'ArrowDown') {
    e.preventDefault()
    indiceSugerenciaActiva = (indiceSugerenciaActiva + 1) % items.length
    actualizarSugerenciaActiva(items)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    indiceSugerenciaActiva =
      (indiceSugerenciaActiva - 1 + items.length) % items.length
    actualizarSugerenciaActiva(items)
  } else if (e.key === 'Enter') {
    if (indiceSugerenciaActiva >= 0 && indiceSugerenciaActiva < items.length) {
      e.preventDefault()
      items[indiceSugerenciaActiva].dispatchEvent(new MouseEvent('mousedown'))
    }
  } else if (e.key === 'Escape') {
    ocultarDropdownSugerencias()
  }
}

function actualizarSugerenciaActiva(items) {
  items.forEach((it, idx) => {
    if (idx === indiceSugerenciaActiva) {
      it.classList.add('active')
      it.scrollIntoView({ block: 'nearest' })
    } else {
      it.classList.remove('active')
    }
  })
}

function limpiarBuscador() {
  appState.loginIdSupervisorSeleccionado = null
  const input = document.getElementById('login-usuario')
  input.value = ''
  const btnClear = document.getElementById('btn-clear-search')
  if (btnClear) btnClear.style.display = 'none'
  ocultarDropdownSugerencias()
  input.focus()
}

async function iniciarSesion(e) {
  e.preventDefault()
  const usuario = document.getElementById('login-usuario').value.trim()
  const idSupervisor = (appState.loginIdSupervisorSeleccionado || '').trim()
  const contrasena = document.getElementById('login-password').value.trim()

  mostrarSplashScreen('Autenticando usuario y cargando registros...')

  try {
    const res = await llamarAppsScript(
      { accion: 'login', idSupervisor, usuario, contrasena },
      true,
    )
    appState.loginIdSupervisorSeleccionado = null
    appState.supervisor = res.supervisor
    appState.esAdmin = !!(
      res.esAdmin ||
      (res.supervisor &&
        String(res.supervisor.rol || '')
          .toLowerCase()
          .includes('admin'))
    )

    if (res.supervisores && Array.isArray(res.supervisores)) {
      appState.supervisoresGestion = res.supervisores
    } else {
      appState.supervisoresGestion = []
    }

    appState.practicantes = res.practicantes || []
    appState.feriado = res.feriado || { esFeriado: false }
    if (res.fechaHoy) {
      appState.fechaHoy = res.fechaHoy
    }
    if (res.semanasDisponibles && res.semanasDisponibles.length > 0) {
      appState.semanasDisponibles = res.semanasDisponibles
    } else {
      appState.semanasDisponibles = generarSemanasLocales()
    }
    const semActual =
      appState.semanasDisponibles.find((s) => s.esActual) ||
      appState.semanasDisponibles[0]
    appState.semanaSeleccionadaLunes = semActual.lunes
    appState.cacheReporteSemanal = {}
    appState.cacheReporteSemanal[semActual.lunes] = res.practicantes || []
    appState.practicantesReporteSemana = null
    appState.historicoCompletoCargado = false
    appState.historicoCompletoCargando = false
    appState.precargaEnCurso = false
    appState.promesaPrecarga = null
    appState.promesaHistorico = null
    appState.recargaVersion++
    appState.modoSuperAdmin = false
    appState.filtroSupervisor = 'TODOS'
    appState.filtroTextoPracticante = ''
    appState.registrosAuditoria = []
    appState.auditoriaCargada = false
    appState.gestionUsuarios.cargado = false
    appState.gestionUsuarios.cargando = false
    appState.borradoresMarcacion = {}
    appState.calendar = crearEstadoInicialCalendario(appState.fechaHoy)
    appState.tabActual = appState.esAdmin ? 'resumen' : 'hoy'

    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(res.supervisor))

    const saludoRol = appState.esAdmin ? 'Administrador/a' : 'Supervisor/a'
    mostrarToast(
      `¡Bienvenido/a (${saludoRol}), ${res.supervisor.nombre || res.supervisor.usuario}!`,
      'success',
    )
    mostrarDashboard()
    poblarSelectorSemanas()
    cambiarTab(appState.tabActual)

    ocultarSplashScreen(350)

    // Iniciar precarga silenciosa de las últimas 12 semanas en segundo plano
    iniciarPrecargaSemanasRecientes()
  } catch (err) {
    ocultarSplashScreen(100)
    mostrarToast(err.message || 'Error al iniciar sesión', 'error')
  }
}

function cerrarSesion() {
  mostrarSplashScreen('Cerrando sesión...')
  appState.supervisor = null
  appState.esAdmin = false
  appState.modoSuperAdmin = false
  appState.cambiandoModoSuperAdmin = false
  appState.supervisoresGestion = []
  appState.filtroSupervisor = 'TODOS'
  appState.filtroTextoPracticante = ''
  appState.practicantes = []
  appState.registrosAuditoria = []
  appState.auditoriaCargada = false
  appState.loginIdSupervisorSeleccionado = null
  appState.gestionUsuarios = {
    cargado: false,
    cargando: false,
    administradores: [],
    otrosUsuarios: [],
    practicantes: [],
    oficinasDisponibles: [],
    filtroGrupo: 'TODOS',
    filtroEstado: 'ACTIVO',
    filtroOficina: 'TODAS',
    filtroTexto: '',
  }
  appState.semanasDisponibles = []
  appState.semanaSeleccionadaLunes = null
  appState.practicantesReporteSemana = null
  appState.cacheReporteSemanal = {}
  appState.precargaEnCurso = false
  appState.historicoCompletoCargado = false
  appState.historicoCompletoCargando = false
  appState.promesaPrecarga = null
  appState.promesaHistorico = null
  appState.fechaHoy = null
  appState.recargaVersion++
  appState.borradoresMarcacion = {}
  appState.calendar = crearEstadoInicialCalendario()
  localStorage.removeItem(STORAGE_KEY_USER)
  configurarInterfazSegunRol()
  mostrarLogin()
  setTimeout(() => {
    ocultarSplashScreen(300)
  }, 1500)
  mostrarToast('Sesión cerrada.', 'warning')
}

async function recargarDatos(opciones = {}) {
  if (!appState.supervisor) return
  const silencioso = !!(opciones && opciones.silencioso)
  const sinLoading = !!(opciones && opciones.sinLoading)
  const versionActual = ++appState.recargaVersion

  try {
    // 1. Vaciar exhaustivamente la caché y estados en memoria para garantizar datos 100% frescos desde Sheets
    appState.cacheReporteSemanal = {}
    appState.practicantesReporteSemana = null
    appState.registrosAuditoria = []
    appState.auditoriaCargada = false
    appState.gestionUsuarios.cargado = false
    appState.historicoCompletoCargado = false
    appState.historicoCompletoCargando = false
    appState.precargaEnCurso = false
    appState.promesaPrecarga = null
    appState.promesaHistorico = null
    appState.pendienteAnular = null
    appState.pendienteIncidencia = null

    // 2. Consultar Sheets de forma limpia (siempre TODOS para renovar toda la información del usuario activo)
    const res = await llamarAppsScript(
      {
        accion: 'recargar',
        usuario: obtenerIdentificadorSupervisorActual(),
        filtroSupervisor: appState.esAdmin ? 'TODOS' : '',
      },
      !sinLoading,
    )
    if (versionActual !== appState.recargaVersion) return

    appState.practicantes = res.practicantes || []
    appState.feriado = res.feriado || { esFeriado: false }
    if (res.fechaHoy) {
      appState.fechaHoy = res.fechaHoy
      if (appState.calendar && appState.calendar.presetActivo === 'SEMANA') {
        const semHoySrv = obtenerRangoSemanaActualCalendario(appState.fechaHoy)
        appState.calendar.fechaInicio = semHoySrv.inicio
        appState.calendar.fechaFin = semHoySrv.fin
        appState.calendar.currentYear = semHoySrv.currentYear
        appState.calendar.currentMonth = semHoySrv.currentMonth
      }
    }
    if (res.supervisor) {
      appState.supervisor = res.supervisor
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(res.supervisor))
    }
    if (typeof res.modoSuperAdmin === 'boolean') {
      appState.modoSuperAdmin = res.modoSuperAdmin && esElegibleSuperAdmin()
    }
    if (res.supervisores && Array.isArray(res.supervisores)) {
      appState.supervisoresGestion = res.supervisores
    } else {
      appState.supervisoresGestion = []
    }
    actualizarUsuarioTopbar()
    if (res.semanasDisponibles && res.semanasDisponibles.length > 0) {
      appState.semanasDisponibles = res.semanasDisponibles
    }
    const semActual =
      appState.semanasDisponibles.find((s) => s.esActual) ||
      appState.semanasDisponibles[0]
    if (semActual) {
      appState.cacheReporteSemanal[semActual.lunes] = res.practicantes || []
    }
    configurarInterfazSegunRol()
    poblarSelectorSemanas()

    // 3. Re-renderizado reactivo según el tab activo
    const tabDestino =
      appState.tabActual || (appState.esAdmin ? 'resumen' : 'hoy')
    if (
      tabDestino === 'reporte' &&
      appState.semanaSeleccionadaLunes &&
      semActual &&
      appState.semanaSeleccionadaLunes !== semActual.lunes
    ) {
      // Si el usuario estaba visualizando una semana anterior específica, recargar esa semana desde Sheets
      await seleccionarSemana(appState.semanaSeleccionadaLunes)
    } else {
      if (tabDestino === 'reporte') {
        appState.practicantesReporteSemana = res.practicantes || []
      }
      cambiarTab(tabDestino)
    }

    if (!silencioso) {
      mostrarToast('Datos sincronizados con éxito.', 'success')
    }

    // 4. Disparar precarga silenciosa de las últimas 12 semanas en segundo plano
    iniciarPrecargaSemanasRecientes()
  } catch (err) {
    if (!silencioso) {
      mostrarErrorPantallaCompleta({
        titulo: 'Error al sincronizar con Google Sheets',
        mensaje: formatearErrorLegible(err),
        nota: 'No se pudieron actualizar los datos en pantalla. Cierra este aviso y vuelve a presionar Sincronizar.',
      })
    } else {
      throw err
    }
  }
}

/**
 * Devuelve el identificador único del supervisor logueado (priorizando siempre ID_Supervisor)
 */
function obtenerIdentificadorSupervisorActual() {
  if (!appState.supervisor) return ''
  return String(
    appState.supervisor.idSupervisor || appState.supervisor.usuario || '',
  ).trim()
}

/**
 * Normaliza el nombre de oficina para comparaciones consistentes (sin tildes ni diferencias de mayúsculas)
 */
function normalizarOficinaJS(oficina) {
  if (!oficina && oficina !== 0) return ''
  return String(oficina)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/**
 * Verifica si el usuario logueado es elegible para activar el Modo Super Administrador
 * (Rol Administrador + Oficina "Innovación y Desarrollo")
 */
function esElegibleSuperAdmin() {
  return !!(
    appState.esAdmin &&
    appState.supervisor &&
    normalizarOficinaJS(appState.supervisor.oficina) ===
      OFICINA_SUPER_ADMIN_NORM
  )
}

/**
 * Sincroniza visualmente el tag ADMIN / SUPER ADMIN y la etiqueta de oficina en la topbar
 */
function actualizarBadgeAdminYOficina() {
  const badgeAdmin = document.getElementById('badge-rol-admin')
  const elOficina = document.getElementById('label-oficina')
  const superActivo = !!(appState.modoSuperAdmin && esElegibleSuperAdmin())

  if (badgeAdmin) {
    badgeAdmin.textContent = superActivo ? 'SUPER ADMIN' : 'ADMIN'
    if (superActivo) {
      badgeAdmin.classList.add('super-admin-activo')
    } else {
      badgeAdmin.classList.remove('super-admin-activo')
    }
  }

  if (elOficina && appState.supervisor) {
    elOficina.textContent = superActivo
      ? 'Todas las Oficinas'
      : appState.supervisor.oficina || 'Innovación y Desarrollo'
  }
}

/**
 * Activa o desactiva el Modo Super Administrador (exclusivo para Admin de Innovación y Desarrollo).
 * Para cualquier otro usuario no ejecuta ninguna acción.
 */
async function toggleModoSuperAdmin() {
  if (!esElegibleSuperAdmin() || appState.cambiandoModoSuperAdmin) return

  const modoAnterior = !!appState.modoSuperAdmin
  const nuevoModo = !modoAnterior

  appState.cambiandoModoSuperAdmin = true
  appState.modoSuperAdmin = nuevoModo

  mostrarSplashScreen(
    nuevoModo
      ? 'Activando modo Super Administrador y cargando todas las oficinas...'
      : 'Volviendo a la vista de Innovación y Desarrollo...',
  )

  // Reiniciar filtros cruzados para evitar inconsistencias entre oficinas
  appState.filtroSupervisor = 'TODOS'
  appState.filtroTextoPracticante = ''
  const inputBusqueda = document.getElementById('input-busqueda-practicante')
  if (inputBusqueda) inputBusqueda.value = ''
  const btnLimpiarP = document.getElementById('btn-limpiar-busqueda-p')
  if (btnLimpiarP) btnLimpiarP.style.display = 'none'
  appState.calendar.filtroSede = 'TODAS'
  appState.calendar.drilldownPracticanteId = null
  appState.calendar.drilldownPracticanteNombre = ''

  try {
    await recargarDatos({ silencioso: true, sinLoading: true })
    actualizarBadgeAdminYOficina()
    mostrarToast(
      appState.modoSuperAdmin
        ? 'Modo Super Administrador activado: viendo todas las oficinas.'
        : 'Modo Super Administrador desactivado: mostrando Innovación y Desarrollo.',
      'success',
    )
  } catch (err) {
    appState.modoSuperAdmin = modoAnterior
    actualizarBadgeAdminYOficina()
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo cambiar el modo de visualización',
      mensaje: formatearErrorLegible(err),
      nota: 'Se mantuvo el modo anterior. Cierra este aviso y vuelve a intentarlo.',
    })
  } finally {
    appState.cambiandoModoSuperAdmin = false
    ocultarSplashScreen(350)
  }
}

/**
 * Devuelve los supervisores visibles según el rol/oficina (o todas las oficinas en Modo Super Admin)
 */
function obtenerSupervisoresDeMiOficina() {
  const fuente =
    Array.isArray(appState.supervisoresGestion) &&
    appState.supervisoresGestion.length > 0
      ? appState.supervisoresGestion
      : appState.supervisoresDisponibles || []

  if (!appState.supervisor) return []
  if (appState.modoSuperAdmin && esElegibleSuperAdmin()) {
    return fuente
  }
  const miOfiNorm = normalizarOficinaJS(appState.supervisor.oficina)
  if (!miOfiNorm) return []

  return fuente.filter((s) => normalizarOficinaJS(s.oficina) === miOfiNorm)
}

/**
 * Obtiene el Nombre real del supervisor o administrador actual
 */
function obtenerNombreSupervisorActual() {
  if (!appState.supervisor) return 'Supervisor'
  if (appState.supervisor.nombre && appState.supervisor.nombre.trim()) {
    return appState.supervisor.nombre.trim()
  }
  const listaBusqueda = [
    ...(appState.supervisoresGestion || []),
    ...(appState.supervisoresDisponibles || []),
  ]
  if (listaBusqueda.length > 0) {
    const sId = (appState.supervisor.idSupervisor || '').toLowerCase()
    const sUser = (appState.supervisor.usuario || '').toLowerCase()
    const match = listaBusqueda.find(
      (s) =>
        (s.idSupervisor && String(s.idSupervisor).toLowerCase() === sId) ||
        (s.usuario && String(s.usuario).toLowerCase() === sUser),
    )
    if (match && match.nombre && match.nombre.trim()) {
      appState.supervisor.nombre = match.nombre.trim()
      return match.nombre.trim()
    }
  }
  return appState.supervisor.usuario || 'Supervisor'
}

/**
 * Actualiza la información del usuario en la barra superior (Avatar, Nombre y Oficina)
 */
function actualizarUsuarioTopbar() {
  if (!appState.supervisor) return
  const nombreAMostrar = obtenerNombreSupervisorActual()
  const elNombre = document.getElementById('user-nombre')
  const elAvatar = document.getElementById('avatar-inicial')
  const elOficina = document.getElementById('label-oficina')
  const elRolText = document.getElementById('sidebar-user-role-text')

  if (elNombre) {
    elNombre.textContent = nombreAMostrar
    elNombre.title = `Usuario: ${appState.supervisor.usuario || ''} | Rol: ${appState.supervisor.rol || ''}`
  }
  if (elAvatar) {
    elAvatar.textContent = nombreAMostrar.charAt(0).toUpperCase()
  }
  if (elOficina) {
    elOficina.textContent =
      appState.modoSuperAdmin && esElegibleSuperAdmin()
        ? 'Todas las Oficinas'
        : appState.supervisor.oficina || 'Innovación y Desarrollo'
  }
  if (elRolText) {
    elRolText.textContent = appState.supervisor.rol || 'Supervisor'
    elRolText.classList.toggle('hidden', !!appState.esAdmin)
  }
  actualizarBadgeAdminYOficina()
}

function mostrarLogin() {
  document.getElementById('vista-login').classList.remove('hidden')
  document.getElementById('vista-dashboard').classList.add('hidden')
  document.getElementById('login-password').value = ''
  ocultarDropdownSugerencias()
  cargarListaSupervisores()
}

function mostrarDashboard() {
  document.getElementById('vista-login').classList.add('hidden')
  document.getElementById('vista-dashboard').classList.remove('hidden')

  if (appState.supervisor) {
    actualizarUsuarioTopbar()
  }

  configurarInterfazSegunRol()

  const bannerFeriado = document.getElementById('banner-feriado')
  if (appState.feriado && appState.feriado.esFeriado) {
    bannerFeriado.classList.remove('hidden')
    document.getElementById('motivo-feriado').textContent =
      appState.feriado.motivo
  } else {
    bannerFeriado.classList.add('hidden')
  }
}

function configurarInterfazSegunRol() {
  const esAdmin = !!appState.esAdmin

  const secAdmin = document.getElementById('sidebar-section-admin')
  const tabResumen = document.getElementById('tab-btn-resumen')
  const tabCalendario = document.getElementById('tab-btn-calendario')
  const tabUsuarios = document.getElementById('tab-btn-usuarios')
  const badgeAdmin = document.getElementById('badge-rol-admin')
  const thSupervisor = document.getElementById('th-col-supervisor')
  const adminControls = document.querySelectorAll('.admin-only-control')

  if (esAdmin) {
    if (secAdmin) secAdmin.classList.remove('hidden')
    if (tabResumen) tabResumen.classList.remove('hidden')
    if (tabCalendario) tabCalendario.classList.remove('hidden')
    if (tabUsuarios) tabUsuarios.classList.remove('hidden')
    if (badgeAdmin) badgeAdmin.classList.remove('hidden')
    adminControls.forEach((el) => el.classList.remove('hidden'))
    actualizarBadgeAdminYOficina()
    if (thSupervisor) thSupervisor.classList.remove('hidden')
    poblarSelectorFiltroSupervisores()
  } else {
    if (secAdmin) secAdmin.classList.add('hidden')
    if (tabResumen) tabResumen.classList.add('hidden')
    if (tabCalendario) tabCalendario.classList.add('hidden')
    if (tabUsuarios) tabUsuarios.classList.add('hidden')
    if (badgeAdmin) badgeAdmin.classList.add('hidden')
    adminControls.forEach((el) => el.classList.add('hidden'))
    if (thSupervisor) thSupervisor.classList.add('hidden')
  }
}

function contarPracticantesDeSupervisor(sup) {
  const lista = appState.practicantes || []
  if (!sup || lista.length === 0) return 0

  const sId = String(sup.idSupervisor || sup.usuario || '')
    .trim()
    .toLowerCase()
  const sUser = String(sup.usuario || '')
    .trim()
    .toLowerCase()
  const sNom = String(sup.nombre || sup.usuario || '')
    .trim()
    .toLowerCase()

  return lista.filter((p) => {
    const pSup = String(p.supervisor || '')
      .trim()
      .toLowerCase()
    const pNom = String(p.supervisorNombre || '')
      .trim()
      .toLowerCase()
    const pAsig = String(p.supervisorAsignado || '')
      .trim()
      .toLowerCase()
    return (
      (sId && (pSup === sId || pAsig === sId)) ||
      (sUser && (pSup === sUser || pAsig === sUser)) ||
      (sNom && (pNom === sNom || pAsig === sNom || pSup === sNom))
    )
  }).length
}

function toggleDropdownSupervisores(e) {
  if (e) e.stopPropagation()
  const container = document.getElementById('dropdown-filtro-supervisor')
  const menu = document.getElementById('menu-filtro-supervisor')
  const trigger = document.getElementById('btn-filtro-supervisor')
  if (!container || !menu) return

  const isOpen = container.classList.contains('open')
  if (isOpen) {
    cerrarDropdownSupervisores()
  } else {
    container.classList.add('open')
    menu.classList.remove('hidden')
    if (trigger) trigger.setAttribute('aria-expanded', 'true')
  }
}

function cerrarDropdownSupervisores() {
  const container = document.getElementById('dropdown-filtro-supervisor')
  const menu = document.getElementById('menu-filtro-supervisor')
  const trigger = document.getElementById('btn-filtro-supervisor')
  if (container) container.classList.remove('open')
  if (menu) menu.classList.add('hidden')
  if (trigger) trigger.setAttribute('aria-expanded', 'false')
}

document.addEventListener('click', (e) => {
  const container = document.getElementById('dropdown-filtro-supervisor')
  if (container && !container.contains(e.target)) {
    cerrarDropdownSupervisores()
  }
})

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    cerrarDropdownSupervisores()
  }
})

function poblarSelectorFiltroSupervisores() {
  const valorPrevio = appState.filtroSupervisor || 'TODOS'
  const supervisores = obtenerSupervisoresDeMiOficina()
  const totalPracticantes = (appState.practicantes || []).length

  // Sincronizar los selectores compactos de Supervisor en Hoy, Reporte y Calendario
  const selectIds = [
    'filtro-hoy-supervisor',
    'filtro-reporte-supervisor',
    'filtro-cal-supervisor',
  ]
  let htmlSelect = `<option value="TODOS">Todos los supervisores${totalPracticantes > 0 ? ` (${totalPracticantes})` : ''}</option>`
  supervisores.forEach((s) => {
    const val = s.idSupervisor || s.usuario
    const nombre = s.nombre || s.usuario
    const cantidad = contarPracticantesDeSupervisor(s)
    htmlSelect += `<option value="${escaparAttrJS(val)}">${nombre}${cantidad > 0 ? ` (${cantidad})` : ''}</option>`
  })
  const existeValor =
    valorPrevio === 'TODOS' ||
    supervisores.some((s) => (s.idSupervisor || s.usuario) === valorPrevio)
  selectIds.forEach((id) => {
    const sel = document.getElementById(id)
    if (sel) {
      sel.innerHTML = htmlSelect
      sel.value = existeValor ? valorPrevio : 'TODOS'
    }
  })

  const menu = document.getElementById('menu-filtro-supervisor')
  const label = document.getElementById('label-filtro-supervisor')
  if (!menu) return

  menu.innerHTML = ''

  // Opción "Todos los Supervisores"
  const itemTodos = document.createElement('div')
  const todosActivo = valorPrevio === 'TODOS'
  itemTodos.className = `custom-dropdown-item sup-has-practicantes ${todosActivo ? 'active' : ''}`
  itemTodos.setAttribute('role', 'option')
  itemTodos.setAttribute('aria-selected', todosActivo ? 'true' : 'false')
  itemTodos.innerHTML = `
    <div class="sup-dropdown-item-left">
      <span class="sup-dropdown-item-name">Todos los Supervisores</span>
    </div>
    <div class="sup-dropdown-item-right">
      ${totalPracticantes > 0 ? `<span class="sup-count-pill" title="${totalPracticantes} practicantes activos">${totalPracticantes}</span>` : ''}
      ${todosActivo ? '<span class="item-check-icon">✓</span>' : ''}
    </div>
  `
  itemTodos.onclick = (e) => {
    e.stopPropagation()
    cerrarDropdownSupervisores()
    cambiarFiltroSupervisor('TODOS')
  }
  menu.appendChild(itemTodos)

  let textoSeleccionado = 'Todos los Supervisores'

  supervisores.forEach((s) => {
    const val = s.idSupervisor || s.usuario
    const nombre = s.nombre || s.usuario
    const oficina = s.oficina || 'General'
    const cantidad = contarPracticantesDeSupervisor(s)
    const tienePracticantes = cantidad > 0
    const esActivo = val === valorPrevio

    if (esActivo) {
      textoSeleccionado = `${nombre} (${oficina})`
    }

    const item = document.createElement('div')
    item.className = `custom-dropdown-item ${tienePracticantes ? 'sup-has-practicantes' : 'sup-no-practicantes'} ${esActivo ? 'active' : ''}`
    item.setAttribute('role', 'option')
    item.setAttribute('aria-selected', esActivo ? 'true' : 'false')
    item.title = tienePracticantes
      ? `${nombre} (${oficina}) — ${cantidad} ${cantidad === 1 ? 'practicante' : 'practicantes'}`
      : `${nombre} (${oficina}) — Sin practicantes asignados`

    item.innerHTML = `
      <div class="sup-dropdown-item-left">
        <span class="sup-dropdown-item-name">${nombre}</span>
        <span class="sup-dropdown-item-office">(${oficina})</span>
      </div>
      <div class="sup-dropdown-item-right">
        ${tienePracticantes ? `<span class="sup-count-pill" title="${cantidad} ${cantidad === 1 ? 'practicante' : 'practicantes'}">${cantidad}</span>` : ''}
        ${esActivo ? '<span class="item-check-icon">✓</span>' : ''}
      </div>
    `
    item.onclick = (e) => {
      e.stopPropagation()
      cerrarDropdownSupervisores()
      cambiarFiltroSupervisor(val)
    }
    menu.appendChild(item)
  })

  if (label) {
    label.textContent = textoSeleccionado
  }
}

function cambiarFiltroSupervisor(nuevoFiltro) {
  appState.filtroSupervisor = nuevoFiltro || 'TODOS'
  cerrarDropdownSupervisores()
  poblarSelectorFiltroSupervisores()

  if (appState.filtroSupervisor === 'TODOS') {
    mostrarToast('Mostrando todos los supervisores', 'info')
  } else {
    const supObj = obtenerSupervisoresDeMiOficina().find(
      (s) =>
        s.idSupervisor === appState.filtroSupervisor ||
        s.usuario === appState.filtroSupervisor,
    )
    const nombre = supObj ? supObj.nombre : appState.filtroSupervisor
    mostrarToast(`Filtrando equipo de ${nombre}`, 'info')
  }

  renderizarTodo()
}

function filtrarPracticantesEnPantalla(texto) {
  appState.filtroTextoPracticante = (texto || '').trim().toLowerCase()
  const btnClear = document.getElementById('btn-limpiar-busqueda-p')
  if (btnClear) {
    btnClear.style.display = appState.filtroTextoPracticante ? 'block' : 'none'
  }
  renderizarTodo()
}

function limpiarBusquedaPracticantes() {
  const input = document.getElementById('input-busqueda-practicante')
  if (input) input.value = ''
  filtrarPracticantesEnPantalla('')
}

function actualizarContadorPracticantes(visibles, totales) {
  const el = document.getElementById('admin-contador-practicantes')
  if (!el || !appState.esAdmin) return

  if (visibles === totales) {
    el.textContent = `${totales} practicantes`
  } else {
    el.textContent = `Mostrando ${visibles} de ${totales}`
  }
}

function obtenerPracticantesFiltradosPorSupervisorYTexto(lista) {
  if (!lista || !Array.isArray(lista)) return []

  const filtroSup = (appState.filtroSupervisor || 'TODOS').trim().toLowerCase()
  const filtroTxt = (appState.filtroTextoPracticante || '').trim().toLowerCase()

  return lista.filter((p) => {
    // 1. Filtro por supervisor (si es admin y no es TODOS)
    if (appState.esAdmin && filtroSup !== 'todos') {
      const pSupId = String(p.supervisor || '')
        .trim()
        .toLowerCase()
      const pSupNom = String(p.supervisorNombre || '')
        .trim()
        .toLowerCase()
      const pSupAsig = String(p.supervisorAsignado || '')
        .trim()
        .toLowerCase()
      const coincideSup =
        pSupId === filtroSup ||
        pSupNom === filtroSup ||
        pSupAsig === filtroSup ||
        (p.supervisor && String(p.supervisor).toLowerCase().includes(filtroSup))
      if (!coincideSup) return false
    }

    // 2. Filtro por texto de búsqueda
    if (filtroTxt) {
      const nom = String(p.nombre || '').toLowerCase()
      const usr = String(p.usuario || '').toLowerCase()
      const id = String(p.idPracticante || '').toLowerCase()
      const sup = String(p.supervisorNombre || p.supervisor || '').toLowerCase()
      const ofi = String(p.oficina || '').toLowerCase()
      const coincideTxt =
        nom.includes(filtroTxt) ||
        usr.includes(filtroTxt) ||
        id.includes(filtroTxt) ||
        sup.includes(filtroTxt) ||
        ofi.includes(filtroTxt)
      if (!coincideTxt) return false
    }

    return true
  })
}

function toggleForzarFeriado() {
  appState.forzarFeriado = !appState.forzarFeriado
  const btn = document.getElementById('btn-toggle-feriado')
  if (appState.forzarFeriado) {
    btn.textContent = 'Deshabilitar modo extraordinario'
    btn.classList.add('btn-danger')
    btn.classList.remove('btn-outline')
  } else {
    btn.textContent = 'Habilitar marcación extraordinaria'
    btn.classList.remove('btn-danger')
    btn.classList.add('btn-outline')
  }
  renderizarTodo()
}

function formatearMinutos(mins) {
  if (mins === undefined || mins === null) return '0h 00m'
  const abs = Math.abs(mins)
  const h = Math.floor(abs / 60)
  const m = abs % 60
  return `${mins < 0 ? '-' : ''}${h}h ${m < 10 ? '0' : ''}${m}m`
}

function formatearMinutosHHMM(mins) {
  if (mins === undefined || mins === null || isNaN(mins)) return '00:00'
  const abs = Math.abs(Math.round(mins))
  const h = Math.floor(abs / 60)
  const m = abs % 60
  const strH = h < 10 ? '0' + h : '' + h
  const strM = m < 10 ? '0' + m : '' + m
  return `${mins < 0 ? '-' : ''}${strH}:${strM}`
}

// Cálculo blindado con regex para cualquier string o formato de hora
function calcularMinutosEntreHoras(horaFin, horaInicio) {
  if (!horaFin || !horaInicio) return 0

  const extraerMin = (val) => {
    const match = String(val).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/)
    if (!match) return 0
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10)
  }

  const diff = extraerMin(horaFin) - extraerMin(horaInicio)
  return diff > 0 ? diff : 0
}

function actualizarMinutosEnVivo() {
  let huboCambios = false
  const ahoraStr = new Date().toLocaleTimeString('es-PE', {
    hour12: false,
  })

  // Obtener fecha de hoy en ISO para localizar el día actual en desgloseSemanal
  const ahora = new Date()
  const y = ahora.getFullYear()
  const m = String(ahora.getMonth() + 1).padStart(2, '0')
  const d = String(ahora.getDate()).padStart(2, '0')
  const hoyISO = appState.fechaHoy || `${y}-${m}-${d}`
  const diaSemanaNum = ahora.getDay()
  const diaIndexFallback =
    diaSemanaNum >= 1 && diaSemanaNum <= 5 ? diaSemanaNum - 1 : 0

  const listasAActualizar = []
  if (appState.practicantes && Array.isArray(appState.practicantes)) {
    listasAActualizar.push(appState.practicantes)
  }
  const semActualInfo =
    appState.semanasDisponibles &&
    appState.semanasDisponibles.find((s) => s.esActual)
  const esSemanaActual =
    !appState.semanaSeleccionadaLunes ||
    (semActualInfo && appState.semanaSeleccionadaLunes === semActualInfo.lunes)
  if (
    esSemanaActual &&
    appState.practicantesReporteSemana &&
    Array.isArray(appState.practicantesReporteSemana) &&
    appState.practicantesReporteSemana !== appState.practicantes
  ) {
    listasAActualizar.push(appState.practicantesReporteSemana)
  }

  listasAActualizar.forEach((lista) => {
    lista.forEach((p) => {
      if (p.entrada && !p.salida) {
        const transcurridos = calcularMinutosEntreHoras(
          ahoraStr,
          p.entrada.hora,
        )
        if (p.minutosHoy !== transcurridos) {
          p.minutosHoy = transcurridos
          huboCambios = true
        }
        if (p.desgloseSemanal && Array.isArray(p.desgloseSemanal)) {
          let diaObj = p.desgloseSemanal.find((dia) => dia.fecha === hoyISO)
          if (!diaObj && p.desgloseSemanal[diaIndexFallback]) {
            diaObj = p.desgloseSemanal[diaIndexFallback]
          }
          if (diaObj && diaObj.estado === 'EN_CURSO') {
            if (diaObj.minutos !== transcurridos) {
              diaObj.minutos = transcurridos
              huboCambios = true
            }
          }
        }
      }
    })
  })

  if (huboCambios) {
    if (
      appState.tabActual === 'hoy' ||
      (appState.tabActual !== 'resumen' &&
        appState.tabActual !== 'calendario' &&
        appState.tabActual !== 'reporte')
    ) {
      actualizarContadoresEnVivoPanelHoy()
    } else {
      renderizarTodo()
    }
  }
}

function actualizarContadoresEnVivoPanelHoy() {
  if (!appState.practicantes || !Array.isArray(appState.practicantes)) return

  appState.practicantes.forEach((p, idx) => {
    if (!(p.entrada && !p.salida)) return

    const elTranscurridos = document.getElementById(`live-transcurridos-${idx}`)
    const elRestante = document.getElementById(`live-restante-${idx}`)
    const elBar = document.getElementById(`live-bar-${idx}`)
    if (!elTranscurridos && !elRestante && !elBar) return

    const metaDiariaMin = p.metaDiariaMinutos || 240
    const minutosActuales = p.minutosHoy || 0
    const faltaMin = Math.max(0, metaDiariaMin - minutosActuales)
    const cumplido = minutosActuales >= metaDiariaMin
    const pct = Math.min(
      100,
      Math.round((minutosActuales / metaDiariaMin) * 100),
    )

    if (elTranscurridos) {
      elTranscurridos.textContent = `Transcurrido: ${formatearMinutos(minutosActuales)}`
    }
    if (elRestante) {
      elRestante.textContent = cumplido
        ? 'Meta cumplida'
        : `Faltan ${formatearMinutos(faltaMin)}`
    }
    if (elBar) {
      elBar.style.width = `${pct}%`
    }
  })
}

function obtenerClaveBorradorMarcacion(p, tipo) {
  const base =
    (p && (p.idPracticante || p.usuario || p.nombre)) || 'desconocido'
  return `${String(base).trim().toLowerCase()}__${String(tipo || '').toUpperCase()}`
}

function obtenerBorradorMarcacion(p, tipo) {
  if (!appState.borradoresMarcacion) appState.borradoresMarcacion = {}
  const clave = obtenerClaveBorradorMarcacion(p, tipo)
  return appState.borradoresMarcacion[clave] || null
}

function guardarBorradorMarcacion(p, tipo, parcial) {
  if (!appState.borradoresMarcacion) appState.borradoresMarcacion = {}
  const clave = obtenerClaveBorradorMarcacion(p, tipo)
  const actual = appState.borradoresMarcacion[clave] || {
    observacion: '',
    usarHoraOficial: false,
  }
  const actualizado = {
    observacion:
      parcial.observacion !== undefined
        ? parcial.observacion
        : actual.observacion,
    usarHoraOficial:
      parcial.usarHoraOficial !== undefined
        ? !!parcial.usarHoraOficial
        : actual.usarHoraOficial,
  }

  if (!actualizado.observacion && !actualizado.usarHoraOficial) {
    delete appState.borradoresMarcacion[clave]
  } else {
    appState.borradoresMarcacion[clave] = actualizado
  }
}

function limpiarBorradorMarcacion(p, tipo) {
  if (!appState.borradoresMarcacion) return
  const clave = obtenerClaveBorradorMarcacion(p, tipo)
  delete appState.borradoresMarcacion[clave]
}

// ==========================================================
// SINCRONIZADOR INLIVE: DESGLOSE SEMANAL EN MEMORIA (0ms)
// ==========================================================
function actualizarDesgloseSemanalEnMemoria(
  usuarioPracticante,
  tipoAccion,
  datos = {},
) {
  if (!usuarioPracticante) return

  const ahora = new Date()
  const y = ahora.getFullYear()
  const m = String(ahora.getMonth() + 1).padStart(2, '0')
  const d = String(ahora.getDate()).padStart(2, '0')
  const hoyISO = appState.fechaHoy || `${y}-${m}-${d}`

  const diaSemanaNum = ahora.getDay() // 0=Dom, 1=Lun, ..., 5=Vie
  const diaIndexFallback =
    diaSemanaNum >= 1 && diaSemanaNum <= 5 ? diaSemanaNum - 1 : 0

  // Colecciones de practicantes que deben mantenerse sincronizadas
  const colecciones = []
  if (appState.practicantes && Array.isArray(appState.practicantes)) {
    colecciones.push(appState.practicantes)
  }
  if (
    appState.practicantesReporteSemana &&
    Array.isArray(appState.practicantesReporteSemana)
  ) {
    if (appState.practicantesReporteSemana !== appState.practicantes) {
      colecciones.push(appState.practicantesReporteSemana)
    }
  }

  // Sincronizar únicamente la lista en caché correspondiente a la semana actual
  if (appState.cacheReporteSemanal) {
    const semActual =
      appState.semanasDisponibles &&
      appState.semanasDisponibles.find((s) => s.esActual)
    const claveActual = semActual ? semActual.lunes : null
    if (claveActual && appState.cacheReporteSemanal[claveActual]) {
      const listaActual = appState.cacheReporteSemanal[claveActual]
      if (Array.isArray(listaActual) && !colecciones.includes(listaActual)) {
        colecciones.push(listaActual)
      }
    }
  }

  colecciones.forEach((lista) => {
    const p = lista.find(
      (item) =>
        (item.idPracticante &&
          String(item.idPracticante).trim().toLowerCase() ===
            usuarioPracticante.trim().toLowerCase()) ||
        String(item.usuario || '')
          .trim()
          .toLowerCase() === usuarioPracticante.trim().toLowerCase() ||
        String(item.nombre || '')
          .trim()
          .toLowerCase() === usuarioPracticante.trim().toLowerCase(),
    )
    if (!p) return

    if (!p.desgloseSemanal || p.desgloseSemanal.length === 0) {
      p.desgloseSemanal = [
        {
          diaNombre: 'Lun',
          fecha: '',
          estado: 'PENDIENTE',
          minutos: 0,
          horasFormateadas: '--',
        },
        {
          diaNombre: 'Mar',
          fecha: '',
          estado: 'PENDIENTE',
          minutos: 0,
          horasFormateadas: '--',
        },
        {
          diaNombre: 'Mié',
          fecha: '',
          estado: 'PENDIENTE',
          minutos: 0,
          horasFormateadas: '--',
        },
        {
          diaNombre: 'Jue',
          fecha: '',
          estado: 'PENDIENTE',
          minutos: 0,
          horasFormateadas: '--',
        },
        {
          diaNombre: 'Vie',
          fecha: '',
          estado: 'PENDIENTE',
          minutos: 0,
          horasFormateadas: '--',
        },
      ]
    }

    let diaObj = p.desgloseSemanal.find((dia) => dia.fecha === hoyISO)
    if (!diaObj && p.desgloseSemanal[diaIndexFallback]) {
      const tieneFechas = p.desgloseSemanal.some(
        (dia) => dia.fecha && dia.fecha.length >= 10,
      )
      if (!tieneFechas) {
        diaObj = p.desgloseSemanal[diaIndexFallback]
      }
    }
    if (!diaObj) return

    const metaDiariaMin = p.metaDiariaMinutos || 240
    const metaSemanalMin = p.metaSemanalMinutos || 1200

    if (tipoAccion === 'ENTRADA') {
      const horaMarcada =
        datos.hora || new Date().toLocaleTimeString('es-PE', { hour12: false })
      const ahoraStr = new Date().toLocaleTimeString('es-PE', { hour12: false })
      const transcurridos = calcularMinutosEntreHoras(ahoraStr, horaMarcada)
      diaObj.estado = 'EN_CURSO'
      diaObj.horaEntradaReal = horaMarcada
      diaObj.horaSalidaReal = null
      diaObj.minutos = transcurridos
      p.minutosHoy = transcurridos
      diaObj.horasFormateadas = '--'
      diaObj.puntualidad = obtenerPuntualidad(diaObj, p, 5)
    } else if (tipoAccion === 'SALIDA') {
      diaObj.estado = 'COMPLETADO'
      diaObj.horaSalidaReal =
        datos.hora || new Date().toLocaleTimeString('es-PE', { hour12: false })
      diaObj.minutos = datos.minutosSesion || 0
      diaObj.horasFormateadas = formatearMinutosHHMM(diaObj.minutos)
      diaObj.cumplioMeta = diaObj.minutos >= metaDiariaMin
    } else if (tipoAccion === 'ANULAR_SALIDA') {
      const horaEntrada =
        (p.entrada ? p.entrada.hora : null) || diaObj.horaEntradaReal || ''
      const ahoraStr = new Date().toLocaleTimeString('es-PE', { hour12: false })
      const transcurridos = horaEntrada
        ? calcularMinutosEntreHoras(ahoraStr, horaEntrada)
        : 0
      diaObj.estado = 'EN_CURSO'
      diaObj.horaSalidaReal = null
      diaObj.minutos = transcurridos
      p.minutosHoy = transcurridos
      diaObj.horasFormateadas = '--'
      diaObj.cumplioMeta = false
    } else if (tipoAccion === 'ANULAR_ENTRADA') {
      diaObj.estado = 'PENDIENTE'
      diaObj.horaEntradaReal = null
      diaObj.horaSalidaReal = null
      diaObj.minutos = 0
      diaObj.horasFormateadas = '--'
      diaObj.puntualidad = null
      diaObj.cumplioMeta = false
    } else if (tipoAccion === 'INCIDENCIA') {
      const esPermiso =
        datos.tipo === 'PERMISO_AUTORIZADO' ||
        datos.tipo === 'DESCANSO_MEDICO' ||
        datos.tipo === 'PERMISO'
      diaObj.estado = esPermiso ? 'PERMISO_COMPUTADO' : 'FALTA'
      diaObj.minutos = esPermiso ? metaDiariaMin : 0
      diaObj.horasFormateadas = formatearMinutosHHMM(diaObj.minutos)
      diaObj.horaEntradaReal = null
      diaObj.horaSalidaReal = null
      diaObj.puntualidad = null
      diaObj.cumplioMeta = esPermiso
    } else if (tipoAccion === 'ANULAR_INCIDENCIA') {
      diaObj.estado = 'PENDIENTE'
      diaObj.minutos = 0
      diaObj.horasFormateadas = '--'
      diaObj.cumplioMeta = false
    }

    // Recalcular minutos de la semana sumando días computados
    let totalSemana = 0
    p.desgloseSemanal.forEach((d) => {
      if (
        d.estado === 'COMPLETADO' ||
        d.estado === 'FERIADO' ||
        d.estado === 'PERMISO_COMPUTADO'
      ) {
        totalSemana += d.minutos || 0
      }
    })
    p.minutosSemanaTotal = totalSemana

    // Recalcular saldo semanal
    const diaHoyIdx = p.desgloseSemanal.findIndex((d) => d.fecha === hoyISO)
    if (diaHoyIdx >= 0) {
      p.saldoSemanalMinutos = totalSemana - metaDiariaMin * (diaHoyIdx + 1)
    } else {
      p.saldoSemanalMinutos = totalSemana - metaSemanalMin
    }
  })
}

function renderizarTodo() {
  actualizarBadgeSidebarHoy()
  if (appState.tabActual === 'resumen' && appState.esAdmin) {
    renderizarPanelResumen()
  } else if (appState.tabActual === 'calendario' && appState.esAdmin) {
    renderizarPanelCalendario()
  } else if (appState.tabActual === 'hoy') {
    renderizarPanelHoy()
  } else if (appState.tabActual === 'reporte') {
    renderizarPanelReporte()
  } else {
    renderizarPanelHoy()
  }
}

// ==========================================================
// RENDERIZADO: PANEL 1 - ASISTENCIA DE HOY (COMPACTO & NÍTIDO)
// ==========================================================
function formatearHoraSinSegundos(horaStr) {
  if (!horaStr || horaStr === '--') return '--'
  const m = String(horaStr).match(/(\d{1,2}):(\d{2})/)
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : horaStr
}

function cambiarFiltroEstadoHoy(estado) {
  appState.filtroEstadoHoy = estado || 'TODOS'
  renderizarPanelHoy()
}

function clasificarEstadoHoyPracticante(p) {
  if (p.incidencia) return 'INCIDENCIA'
  if (p.salida) return 'COMPLETADO'
  if (p.entrada) return 'EN_OFICINA'
  return 'EN_ESPERA'
}

function renderizarPanelHoy() {
  const contenedor = document.getElementById('grid-practicantes')
  if (!contenedor) return
  contenedor.innerHTML = ''

  actualizarBadgeSidebarHoy()

  const elSubFecha = document.getElementById('hoy-fecha-subtitulo')
  if (elSubFecha) {
    const hoyISO = obtenerFechaHoyISO()
    elSubFecha.textContent = `Control diario en vivo · ${formatearFechaLargaCalendario(hoyISO)}`
  }

  const listaBase = appState.practicantes || []
  const listaPreEstado =
    obtenerPracticantesFiltradosPorSupervisorYTexto(listaBase)

  // Actualizar conteos de las píldoras rápidas de estado
  let cntOficina = 0
  let cntEspera = 0
  let cntCompletados = 0
  let cntIncidencias = 0
  listaPreEstado.forEach((p) => {
    const est = clasificarEstadoHoyPracticante(p)
    if (est === 'EN_OFICINA') cntOficina++
    else if (est === 'EN_ESPERA') cntEspera++
    else if (est === 'COMPLETADO') cntCompletados++
    else cntIncidencias++
  })

  const setTxt = (id, v) => {
    const el = document.getElementById(id)
    if (el) el.textContent = v
  }
  setTxt('hoy-cnt-todos', listaPreEstado.length)
  setTxt('hoy-cnt-oficina', cntOficina)
  setTxt('hoy-cnt-espera', cntEspera)
  setTxt('hoy-cnt-completados', cntCompletados)
  setTxt('hoy-cnt-incidencias', cntIncidencias)

  const estadoActivo = appState.filtroEstadoHoy || 'TODOS'
  document
    .querySelectorAll('#hoy-status-pills .hoy-filter-pill')
    .forEach((btn) => {
      btn.classList.toggle(
        'active',
        btn.getAttribute('data-estado') === estadoActivo,
      )
    })

  const listaFiltrada =
    estadoActivo === 'TODOS'
      ? listaPreEstado
      : listaPreEstado.filter(
          (p) => clasificarEstadoHoyPracticante(p) === estadoActivo,
        )

  actualizarContadorPracticantes(listaFiltrada.length, listaBase.length)

  if (listaBase.length === 0) {
    contenedor.innerHTML = `
          <div style="grid-column: 1 / -1; text-align: center; padding: 48px 20px; background: white; border-radius: 16px; border: 1px dashed #cbd5e1;">
            <h3 style="color: #1e293b; margin-bottom: 4px; font-size: 0.98rem;">No hay practicantes asignados</h3>
            <p style="color: #64748b; font-size: 0.82rem;">Verifica la columna Supervisor_Asignado en tu Google Sheet.</p>
          </div>
        `
    return
  }

  if (listaFiltrada.length === 0) {
    contenedor.innerHTML = `
          <div style="grid-column: 1 / -1; text-align: center; padding: 48px 20px; background: white; border-radius: 16px; border: 1px dashed #cbd5e1;">
            <h3 style="color: #1e293b; margin-bottom: 4px; font-size: 0.98rem;">No hay practicantes en esta vista</h3>
            <p style="color: #64748b; font-size: 0.82rem;">Prueba limpiando el filtro de estado, supervisor o búsqueda.</p>
          </div>
        `
    return
  }

  const esFeriadoBloqueante =
    appState.feriado && appState.feriado.esFeriado && !appState.forzarFeriado

  listaFiltrada.forEach((p) => {
    const idxEncontrado = appState.practicantes.findIndex(
      (item) =>
        (item.idPracticante && item.idPracticante === p.idPracticante) ||
        item.usuario === p.usuario ||
        item.nombre === p.nombre,
    )
    const idx = idxEncontrado >= 0 ? idxEncontrado : 0

    const tieneEntrada = !!p.entrada
    const tieneSalida = !!p.salida
    const tieneIncidencia = !!p.incidencia
    const tieneConflictoDual = tieneIncidencia && (tieneEntrada || tieneSalida)
    const metaDiariaMin = p.metaDiariaMinutos || 240
    const esPermisoAutorizado =
      tieneIncidencia &&
      (p.incidencia.tipo === 'PERMISO_AUTORIZADO' ||
        p.incidencia.tipo === 'DESCANSO_MEDICO')
    const labelInc = tieneIncidencia
      ? String(p.incidencia.tipo || 'Incidencia')
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/^\w/, (c) => c.toUpperCase())
      : ''

    const supNombre = p.supervisorNombre || p.supervisor || 'General'
    const supBadgeHtml = appState.esAdmin
      ? renderizarPillPastel(supNombre, `Supervisor: ${supNombre}`)
      : ''

    // Badge de estado calmado (Permiso Autorizado = Violeta suave, Falta = Rosa suave, Conflicto dual = Ámbar suave)
    let badgeHtml = `
          <span class="badge badge-pending">
            <span class="badge-dot"></span>
            En espera
          </span>
        `
    if (tieneConflictoDual) {
      badgeHtml = `
            <span class="badge badge-conflict" title="Existen dos registros activos contradictorios hoy en Google Sheets">
              <span class="badge-dot"></span>
              Conflicto hoy
            </span>
          `
    } else if (tieneIncidencia) {
      badgeHtml = `
            <span class="badge ${esPermisoAutorizado ? 'badge-permiso' : 'badge-incident'}">
              <span class="badge-dot"></span>
              ${labelInc}
            </span>
          `
    } else if (tieneSalida) {
      badgeHtml = `
            <span class="badge badge-finished">
              <span class="badge-dot"></span>
              Completado
            </span>
          `
    } else if (tieneEntrada) {
      badgeHtml = `
            <span class="badge badge-present">
              <span class="badge-dot"></span>
              En oficina
            </span>
          `
    }

    // Bloque central de estado de la jornada
    let statusRowHtml = ''
    if (tieneConflictoDual) {
      const detalleMarcDual =
        tieneEntrada && tieneSalida
          ? `Entrada ${formatearHoraSinSegundos(p.entrada.hora)} – Salida ${formatearHoraSinSegundos(p.salida.hora)}`
          : tieneEntrada
            ? `Entrada ${formatearHoraSinSegundos(p.entrada.hora)}`
            : `Salida ${formatearHoraSinSegundos(p.salida.hora)}`
      const horaIncDual =
        p.incidencia && p.incidencia.hora
          ? ` (${formatearHoraSinSegundos(p.incidencia.hora)})`
          : ''
      statusRowHtml = `
            <div class="card-today-status conflict-box">
              <div class="status-primary-line">
                <span>Registros contradictorios en hoja</span>
              </div>
              <div class="status-sub-line">
                Conviven <strong>${labelInc}${horaIncDual}</strong> y <strong>${detalleMarcDual}</strong> activos hoy.
              </div>
            </div>
          `
    } else if (tieneSalida) {
      statusRowHtml = `
            <div class="card-today-status completed">
              <div class="status-primary-line">
                <span>Jornada completada · ${formatearMinutos(p.minutosHoy)}</span>
              </div>
              <div class="status-sub-line">
                Registro: ${formatearHoraSinSegundos(p.entrada.hora)} a ${formatearHoraSinSegundos(p.salida.hora)}
              </div>
            </div>
          `
    } else if (tieneEntrada) {
      const faltaMin = Math.max(0, metaDiariaMin - (p.minutosHoy || 0))
      const cumplido = (p.minutosHoy || 0) >= metaDiariaMin
      const pctLive = Math.min(
        100,
        Math.round(((p.minutosHoy || 0) / metaDiariaMin) * 100),
      )
      statusRowHtml = `
            <div class="card-today-status in-office">
              <div class="status-primary-line">
                <span id="live-transcurridos-${idx}">Transcurrido: ${formatearMinutos(p.minutosHoy)}</span>
                <span id="live-restante-${idx}" style="font-size: 0.74rem; font-weight: 700;">${cumplido ? 'Meta cumplida' : `Faltan ${formatearMinutos(faltaMin)}`}</span>
              </div>
              <div class="cal-progress-track" style="margin: 5px 0 4px 0; background: rgba(13, 148, 136, 0.14);">
                <div id="live-bar-${idx}" class="cal-progress-fill fill-teal" style="width: ${pctLive}%;"></div>
              </div>
              <div class="status-sub-line">
                Entrada: ${formatearHoraSinSegundos(p.entrada.hora)} · Meta: ${formatearMinutos(metaDiariaMin)}
              </div>
            </div>
          `
    } else if (tieneIncidencia) {
      statusRowHtml = `
            <div class="card-today-status ${esPermisoAutorizado ? 'permiso-box' : 'incident'}">
              <div class="status-primary-line">
                <span>${esPermisoAutorizado ? 'Permiso asentado (computa horas)' : 'Inasistencia registrada'}</span>
              </div>
              <div class="status-sub-line">
                ${p.incidencia.observacion || 'Registrado por supervisor'}
              </div>
            </div>
          `
    } else {
      statusRowHtml = `
            <div class="card-today-status">
              <div class="status-primary-line">
                <span>Jornada pendiente</span>
                <span style="font-size: 0.74rem; color: #64748b;">Meta: ${formatearMinutos(metaDiariaMin)}</span>
              </div>
              <div class="status-sub-line">
                Horario habitual: ${formatearHoraSinSegundos(p.horaEntradaOficial)} a ${formatearHoraSinSegundos(p.horaSalidaOficial)}
              </div>
            </div>
          `
    }

    // Acción principal (Teal para Entrada, Azul Océano para Salida, o resolución de conflicto dual)
    let actionBoxHtml = ''
    if (tieneConflictoDual) {
      const tipoMarcAnular = tieneSalida ? 'SALIDA' : 'ENTRADA'
      const regMarcAnular = tieneSalida ? p.salida : p.entrada
      const labelMarcAnular = tieneSalida ? 'Anular salida' : 'Anular entrada'
      const descMarcAnular = tieneSalida
        ? `Salida de las ${p.salida.hora}`
        : `Entrada de las ${p.entrada.hora}`
      const labelIncBtn = esPermisoAutorizado
        ? 'Anular permiso'
        : 'Anular incidencia'
      actionBoxHtml = `
            <div class="conflict-resolve-box">
              <p class="conflict-resolve-hint">Anula el registro que no corresponda para normalizar esta tarjeta:</p>
              <div class="conflict-resolve-actions">
                <button class="btn-conflict-resolve primary" onclick="solicitarAnulacion('${p.idPracticante || p.usuario}', '${p.incidencia.idRegistro || ''}', '${labelInc}', ${idx}, 'INCIDENCIA', '${p.nombre || p.usuario}')">
                  ${labelIncBtn}
                </button>
                <button class="btn-conflict-resolve secondary" onclick="solicitarAnulacion('${p.idPracticante || p.usuario}', '${(regMarcAnular && regMarcAnular.idRegistro) || ''}', '${descMarcAnular}', ${idx}, '${tipoMarcAnular}', '${p.nombre || p.usuario}')">
                  ${labelMarcAnular}
                </button>
              </div>
            </div>
          `
    } else if (tieneSalida) {
      actionBoxHtml = `
            <div class="finished-state-box">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" style="color: #0d9488;">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
              <span>Jornada de hoy completada</span>
            </div>
          `
    } else if (tieneEntrada) {
      const hSalidaCorta = formatearHoraSinSegundos(p.horaSalidaOficial)
      actionBoxHtml = `
            <div class="action-contextual-box">
              <div class="action-row-main">
                <button class="btn btn-ocean-exit btn-action-main" onclick="ejecutarMarcacion('${p.idPracticante || p.usuario}', 'SALIDA', ${idx})" ${esFeriadoBloqueante ? 'disabled' : ''}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                    <polyline points="16 17 21 12 16 7"></polyline>
                    <line x1="21" y1="12" x2="9" y2="12"></line>
                  </svg>
                  Marcar salida
                </button>
                <label class="checkbox-pill-subtle" title="Marcar a la hora programada (${hSalidaCorta})">
                  <input type="checkbox" id="chk-salida-${idx}">
                  <span>A horario (${hSalidaCorta})</span>
                </label>
              </div>
              <div class="obs-wrapper-always">
                <input type="text" id="obs-salida-${idx}" class="form-control form-control-sm" placeholder="Observación (opcional)...">
              </div>
            </div>
          `
    } else if (!tieneIncidencia) {
      const hEntradaCorta = formatearHoraSinSegundos(p.horaEntradaOficial)
      actionBoxHtml = `
            <div class="action-contextual-box">
              <div class="action-row-main">
                <button class="btn btn-success btn-action-main" onclick="ejecutarMarcacion('${p.idPracticante || p.usuario}', 'ENTRADA', ${idx})" ${esFeriadoBloqueante ? 'disabled' : ''}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path>
                    <polyline points="10 17 15 12 10 7"></polyline>
                    <line x1="15" y1="12" x2="3" y2="12"></line>
                  </svg>
                  Marcar entrada
                </button>
                <label class="checkbox-pill-subtle" title="Marcar a la hora programada (${hEntradaCorta})">
                  <input type="checkbox" id="chk-entrada-${idx}">
                  <span>A horario (${hEntradaCorta})</span>
                </label>
              </div>
              <div class="obs-wrapper-always">
                <input type="text" id="obs-entrada-${idx}" class="form-control form-control-sm" placeholder="Observación (opcional)...">
              </div>
            </div>
          `
    } else {
      actionBoxHtml = `
            <div class="finished-state-box">
              <span>${esPermisoAutorizado ? 'Permiso registrado para hoy' : 'Inasistencia registrada para hoy'}</span>
            </div>
          `
    }

    let footerHtml = ''
    if (tieneConflictoDual) {
      footerHtml = `
            <button class="btn-footer-action secondary" onclick="abrirEdicionJornadaHoy('${p.idPracticante || p.usuario}')" title="Ver o corregir el horario de hoy">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              <span>Corregir horario</span>
            </button>
          `
    } else if (tieneSalida) {
      footerHtml = `
            <button class="btn-footer-action secondary" onclick="abrirEdicionJornadaHoy('${p.idPracticante || p.usuario}')" title="Corregir horario de hoy">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              <span>Corregir horario</span>
            </button>
            <button class="btn-footer-action danger" onclick="solicitarAnulacion('${p.idPracticante || p.usuario}', '${p.salida.idRegistro || ''}', 'Salida de las ${p.salida.hora}', ${idx}, 'SALIDA', '${p.nombre || p.usuario}')" title="Revertir la salida de hoy">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <polyline points="1 4 1 10 7 10"></polyline>
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
              </svg>
              <span>Deshacer salida</span>
            </button>
          `
    } else if (tieneEntrada) {
      footerHtml = `
            <button class="btn-footer-action secondary" onclick="abrirEdicionJornadaHoy('${p.idPracticante || p.usuario}')" title="Corregir horario de entrada">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              <span>Corregir entrada</span>
            </button>
            <button class="btn-footer-action danger" onclick="solicitarAnulacion('${p.idPracticante || p.usuario}', '${p.entrada.idRegistro || ''}', 'Entrada de las ${p.entrada.hora}', ${idx}, 'ENTRADA', '${p.nombre || p.usuario}')" title="Revertir la entrada de hoy">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <polyline points="1 4 1 10 7 10"></polyline>
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
              </svg>
              <span>Deshacer entrada</span>
            </button>
          `
    } else if (tieneIncidencia) {
      footerHtml = `
            <button class="btn-footer-action secondary" onclick="abrirEdicionJornadaHoy('${p.idPracticante || p.usuario}')" title="Asentar o corregir horario real">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              <span>Asentar horario</span>
            </button>
            <button class="btn-footer-action danger" onclick="solicitarAnulacion('${p.idPracticante || p.usuario}', '${p.incidencia.idRegistro || ''}', 'Inasistencia', ${idx}, 'INCIDENCIA', '${p.nombre || p.usuario}')" title="Eliminar registro de inasistencia">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
              <span>Anular registro</span>
            </button>
          `
    } else {
      footerHtml = `
            <button class="btn-footer-action secondary" onclick="abrirModalIncidencia('${p.idPracticante || p.usuario}', ${idx}, '${p.nombre || p.usuario}')" title="Registrar permiso o inasistencia">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <span>Reportar ausencia o permiso</span>
            </button>
          `
    }

    const card = document.createElement('div')
    card.className = 'card-practicante'
    card.innerHTML = `
            <div class="card-header">
              <div class="card-header-top">
                <h3 class="card-name" title="${p.nombre || p.usuario}">${p.nombre || p.usuario}</h3>
                ${badgeHtml}
              </div>
              <div class="card-meta-row-v2">
                ${supBadgeHtml}
                <span class="card-meta-horario">
                  ${formatearHoraSinSegundos(p.horaEntradaOficial)} – ${formatearHoraSinSegundos(p.horaSalidaOficial)}
                </span>
              </div>
            </div>

            ${statusRowHtml}

            <div class="card-body">
              ${actionBoxHtml}
            </div>

            <div class="card-footer">
              ${footerHtml}
            </div>
          `

    contenedor.appendChild(card)

    // Restaurar y sincronizar borradores de observación y checkbox "A horario"
    if (!tieneSalida && !tieneIncidencia) {
      const tipoAccionCard = tieneEntrada ? 'SALIDA' : 'ENTRADA'
      const obsInput = card.querySelector(
        tipoAccionCard === 'SALIDA'
          ? `#obs-salida-${idx}`
          : `#obs-entrada-${idx}`,
      )
      const chkInput = card.querySelector(
        tipoAccionCard === 'SALIDA'
          ? `#chk-salida-${idx}`
          : `#chk-entrada-${idx}`,
      )
      const borrador = obtenerBorradorMarcacion(p, tipoAccionCard)

      if (obsInput) {
        if (borrador && borrador.observacion) {
          obsInput.value = borrador.observacion
        }
        obsInput.addEventListener('input', () => {
          guardarBorradorMarcacion(p, tipoAccionCard, {
            observacion: obsInput.value,
          })
        })
      }

      if (chkInput) {
        if (borrador && borrador.usarHoraOficial) {
          chkInput.checked = true
        }
        chkInput.addEventListener('change', () => {
          guardarBorradorMarcacion(p, tipoAccionCard, {
            usarHoraOficial: chkInput.checked,
          })
        })
      }
    }
  })
}

// ==========================================================
// RENDERIZADO: PANEL 2 - REPORTE Y BALANCE SEMANAL
// ==========================================================

function obtenerLunesActualISO() {
  const ahora = new Date()
  const diaSemana = ahora.getDay()
  const diffAlLunes = ahora.getDate() - diaSemana + (diaSemana === 0 ? -6 : 1)
  const lunes = new Date(ahora.setDate(diffAlLunes))
  const y = lunes.getFullYear()
  const m = String(lunes.getMonth() + 1).padStart(2, '0')
  const d = String(lunes.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function generarSemanasLocales() {
  const semanas = []
  const ahora = new Date()
  const diaSemana = ahora.getDay()
  const diffAlLunesActual =
    ahora.getDate() - diaSemana + (diaSemana === 0 ? -6 : 1)
  const lunesActual = new Date(new Date().setDate(diffAlLunesActual))
  lunesActual.setHours(12, 0, 0, 0)

  // Generar semanas desde el 1 de enero del año actual hasta la semana actual
  const inicioAno = new Date(lunesActual.getFullYear(), 0, 1, 12, 0, 0)
  const diaSemIni = inicioAno.getDay()
  const diffIni = inicioAno.getDate() - diaSemIni + (diaSemIni === 0 ? -6 : 1)
  const cursor = new Date(inicioAno.setDate(diffIni))
  cursor.setHours(12, 0, 0, 0)

  const mesesNombres = [
    'Ene',
    'Feb',
    'Mar',
    'Abr',
    'May',
    'Jun',
    'Jul',
    'Ago',
    'Set',
    'Oct',
    'Nov',
    'Dic',
  ]
  const pad = (n) => String(n).padStart(2, '0')

  while (cursor <= lunesActual) {
    const lStr = `${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}-${pad(cursor.getDate())}`
    const vDate = new Date(cursor)
    vDate.setDate(cursor.getDate() + 4)
    const vStr = `${vDate.getFullYear()}-${pad(vDate.getMonth() + 1)}-${pad(vDate.getDate())}`
    const esActual = cursor.getTime() === lunesActual.getTime()

    const etiqueta = `${cursor.getDate()} ${mesesNombres[cursor.getMonth()]} - ${vDate.getDate()} ${mesesNombres[vDate.getMonth()]} ${vDate.getFullYear()}${esActual ? ' (Esta semana)' : ''}`

    semanas.push({
      lunes: lStr,
      viernes: vStr,
      etiqueta: etiqueta,
      esActual: esActual,
    })

    cursor.setDate(cursor.getDate() + 7)
  }

  return semanas.reverse()
}

function toggleDropdownSemanas(e) {
  if (e) e.stopPropagation()
  if (appState.precargaEnCurso) return
  const container = document.getElementById('dropdown-semanas-container')
  const menu = document.getElementById('menu-semanas-dropdown')
  const trigger = document.getElementById('btn-dropdown-semanas')
  if (!container || !menu) return

  const isOpen = container.classList.contains('open')
  if (isOpen) {
    cerrarDropdownSemanas()
  } else {
    container.classList.add('open')
    menu.classList.remove('hidden')
    if (trigger) trigger.setAttribute('aria-expanded', 'true')
  }
}

function cerrarDropdownSemanas() {
  const container = document.getElementById('dropdown-semanas-container')
  const menu = document.getElementById('menu-semanas-dropdown')
  const trigger = document.getElementById('btn-dropdown-semanas')
  if (container) container.classList.remove('open')
  if (menu) menu.classList.add('hidden')
  if (trigger) trigger.setAttribute('aria-expanded', 'false')
}

// Cierre automático al hacer clic en cualquier lugar fuera del dropdown
document.addEventListener('click', (e) => {
  const container = document.getElementById('dropdown-semanas-container')
  if (container && !container.contains(e.target)) {
    cerrarDropdownSemanas()
  }
})

function poblarSelectorSemanas() {
  const menu = document.getElementById('menu-semanas-dropdown')
  const labelActiva = document.getElementById('label-semana-activa')

  if (
    !appState.semanasDisponibles ||
    appState.semanasDisponibles.length === 0
  ) {
    appState.semanasDisponibles = generarSemanasLocales()
  }

  if (!appState.semanaSeleccionadaLunes) {
    const semActual = appState.semanasDisponibles.find((s) => s.esActual)
    appState.semanaSeleccionadaLunes = semActual
      ? semActual.lunes
      : appState.semanasDisponibles[0].lunes
  }

  const semSeleccionada = appState.semanasDisponibles.find(
    (s) => s.lunes === appState.semanaSeleccionadaLunes,
  )
  if (labelActiva && semSeleccionada) {
    labelActiva.textContent = semSeleccionada.etiqueta
  }

  if (!menu) return
  menu.innerHTML = ''

  appState.semanasDisponibles.forEach((sem) => {
    const item = document.createElement('div')
    const esActivo = sem.lunes === appState.semanaSeleccionadaLunes
    item.className = `custom-dropdown-item ${esActivo ? 'active' : ''}`

    let badgeHtml = ''
    if (sem.esActual) {
      badgeHtml = `<span class="item-badge-actual">Esta semana</span>`
    }

    let checkHtml = esActivo ? `<span class="item-check-icon">✓</span>` : ''

    item.innerHTML = `
      <div style="display: flex; align-items: center; gap: 8px;">
        <span>${sem.etiqueta.replace(' (Esta semana)', '')}</span>
        ${badgeHtml}
      </div>
      ${checkHtml}
    `

    item.onclick = (e) => {
      e.stopPropagation()
      cerrarDropdownSemanas()
      seleccionarSemana(sem.lunes)
    }

    menu.appendChild(item)
  })

  actualizarEstadoBotonesNavegacion()
}

function actualizarEstadoBotonesNavegacion() {
  const btnAnt = document.getElementById('btn-semana-ant')
  const btnSig = document.getElementById('btn-semana-sig')
  const btnHoy = document.getElementById('btn-semana-hoy')
  const btnDropdown = document.getElementById('btn-dropdown-semanas')
  const spinnerDropdown = document.getElementById('spinner-dropdown-semanas')
  const caretDropdown = document.getElementById('caret-dropdown-semanas')

  if (!btnAnt || !btnSig || !appState.semanasDisponibles) return

  const idxActual = appState.semanasDisponibles.findIndex(
    (s) => s.lunes === appState.semanaSeleccionadaLunes,
  )

  if (appState.precargaEnCurso) {
    btnAnt.disabled = true
    btnSig.disabled = true
    if (btnDropdown) {
      btnDropdown.disabled = true
      btnDropdown.classList.add('dropdown-disabled-loading')
      btnDropdown.setAttribute(
        'title',
        'Sincronizando últimas 12 semanas en segundo plano...',
      )
    }
    if (spinnerDropdown) spinnerDropdown.classList.remove('hidden')
    if (caretDropdown) caretDropdown.classList.add('hidden')
  } else {
    btnSig.disabled = idxActual <= 0
    btnAnt.disabled = idxActual >= appState.semanasDisponibles.length - 1
    if (btnDropdown) {
      btnDropdown.disabled = false
      btnDropdown.classList.remove('dropdown-disabled-loading')
      btnDropdown.setAttribute('title', 'Seleccionar semana')
    }
    if (spinnerDropdown) spinnerDropdown.classList.add('hidden')
    if (caretDropdown) caretDropdown.classList.remove('hidden')
  }

  const semActual = appState.semanasDisponibles.find((s) => s.esActual)
  const esEstaSemana =
    semActual && semActual.lunes === appState.semanaSeleccionadaLunes
  if (btnHoy) {
    btnHoy.style.display = esEstaSemana ? 'none' : 'inline-flex'
  }
}

async function seleccionarSemana(fechaLunes) {
  if (!fechaLunes) return
  appState.semanaSeleccionadaLunes = fechaLunes

  // 1. Si está en caché local (RAM), actualizar de inmediato (0ms)
  if (appState.cacheReporteSemanal[fechaLunes]) {
    appState.practicantesReporteSemana =
      appState.cacheReporteSemanal[fechaLunes]
    renderizarPanelReporte()
    poblarSelectorSemanas()
    actualizarEstadoBotonesNavegacion()
    return
  }

  // 2. Si es la semana actual y ya tenemos los practicantes cargados
  const semActual = appState.semanasDisponibles.find((s) => s.esActual)
  if (
    semActual &&
    semActual.lunes === fechaLunes &&
    appState.practicantes &&
    appState.practicantes.length > 0
  ) {
    appState.practicantesReporteSemana = appState.practicantes
    appState.cacheReporteSemanal[fechaLunes] = appState.practicantes
    renderizarPanelReporte()
    poblarSelectorSemanas()
    actualizarEstadoBotonesNavegacion()
    return
  }

  // Si la precarga de las últimas 12 semanas está en curso, esperar a que termine antes de disparar histórico
  if (appState.precargaEnCurso && appState.promesaPrecarga) {
    await appState.promesaPrecarga
    if (appState.cacheReporteSemanal[fechaLunes]) {
      appState.practicantesReporteSemana =
        appState.cacheReporteSemanal[fechaLunes]
      renderizarPanelReporte()
      poblarSelectorSemanas()
      actualizarEstadoBotonesNavegacion()
      return
    }
  }

  // 3. Si no está en caché (semana histórica > 12 semanas), cargar todo el archivo histórico restante del supervisor de una sola vez
  const versionSeleccion = appState.recargaVersion
  mostrarLoading('Descargando archivo histórico completo...')
  try {
    const res = await llamarAppsScript(
      {
        accion: 'obtener_reporte_historico_completo',
        usuario: obtenerIdentificadorSupervisorActual(),
        filtroSupervisor: appState.esAdmin ? 'TODOS' : '',
        excluirFechasLunes: Object.keys(appState.cacheReporteSemanal),
      },
      false,
    )

    ocultarLoading()

    if (versionSeleccion !== appState.recargaVersion) return

    if (res && res.success) {
      if (res.semanas) {
        Object.assign(appState.cacheReporteSemanal, res.semanas)
      }
      if (res.semanasDisponibles && res.semanasDisponibles.length > 0) {
        appState.semanasDisponibles = res.semanasDisponibles
      }
      appState.historicoCompletoCargado = true

      if (appState.cacheReporteSemanal[fechaLunes]) {
        appState.practicantesReporteSemana =
          appState.cacheReporteSemanal[fechaLunes]
      } else {
        appState.practicantesReporteSemana = []
      }

      renderizarPanelReporte()
      poblarSelectorSemanas()
      actualizarEstadoBotonesNavegacion()
    }
  } catch (err) {
    ocultarLoading()
    console.warn('Fallo al obtener archivo histórico:', err)
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo cargar la semana seleccionada',
      mensaje: formatearErrorLegible(err),
      nota: 'Cierra este aviso y vuelve a seleccionar la semana para reintentar.',
    })
  }
}

async function iniciarPrecargaSemanasRecientes() {
  if (
    !appState.supervisor ||
    !appState.semanasDisponibles ||
    appState.semanasDisponibles.length <= 1
  ) {
    return
  }

  // Evitar precargas duplicadas en paralelo para la misma versión de sesión/recarga
  if (appState.precargaEnCurso && appState.promesaPrecarga) {
    return appState.promesaPrecarga
  }

  // Tomar hasta las últimas 12 semanas (~3 meses)
  const limiteSemanas = appState.semanasDisponibles.slice(0, 12)
  const fechasLunesAPedir = limiteSemanas
    .map((s) => s.lunes)
    .filter((lunes) => !appState.cacheReporteSemanal[lunes])

  if (fechasLunesAPedir.length === 0) {
    return
  }

  const versionPrecarga = appState.recargaVersion
  appState.precargaEnCurso = true
  actualizarEstadoBotonesNavegacion()

  const tarea = (async () => {
    try {
      const res = await llamarAppsScript(
        {
          accion: 'obtener_reporte_lote_semanas',
          usuario: obtenerIdentificadorSupervisorActual(),
          filtroSupervisor: appState.esAdmin ? 'TODOS' : '',
          fechasLunes: fechasLunesAPedir,
        },
        false,
      )

      if (
        versionPrecarga === appState.recargaVersion &&
        res &&
        res.success &&
        res.semanas
      ) {
        Object.assign(appState.cacheReporteSemanal, res.semanas)
        if (appState.tabActual === 'calendario' && appState.esAdmin) {
          renderizarPanelCalendario()
        }
      }
    } catch (err) {
      console.warn('Fallo silencioso al precargar lote de semanas:', err)
    } finally {
      if (versionPrecarga === appState.recargaVersion) {
        appState.precargaEnCurso = false
        appState.promesaPrecarga = null
        actualizarEstadoBotonesNavegacion()
      }
    }
  })()

  appState.promesaPrecarga = tarea
  return tarea
}

function navegarSemana(delta) {
  if (appState.precargaEnCurso) return
  if (!appState.semanasDisponibles || appState.semanasDisponibles.length === 0)
    return
  const idxActual = appState.semanasDisponibles.findIndex(
    (s) => s.lunes === appState.semanaSeleccionadaLunes,
  )
  const nuevoIdx = idxActual - delta
  if (nuevoIdx >= 0 && nuevoIdx < appState.semanasDisponibles.length) {
    seleccionarSemana(appState.semanasDisponibles[nuevoIdx].lunes)
  }
}

function irASemanaActual() {
  if (!appState.semanasDisponibles || appState.semanasDisponibles.length === 0)
    return
  const semActual =
    appState.semanasDisponibles.find((s) => s.esActual) ||
    appState.semanasDisponibles[0]
  if (semActual) {
    seleccionarSemana(semActual.lunes)
  }
}

function obtenerPuntualidad(d, p, toleranciaMin = 5) {
  if (d.puntualidad) return d.puntualidad
  const horaEntrada = d.horaEntradaReal || (d.entrada && d.entrada.hora)
  const horaOficial = p.horaEntradaOficial
  if (!horaEntrada || !horaOficial) return null

  const extraerMin = (val) => {
    const match = String(val).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/)
    if (!match) return 0
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10)
  }

  const realMin = extraerMin(horaEntrada)
  const oficialMin = extraerMin(horaOficial)
  const diff = realMin - oficialMin

  if (diff <= 0) {
    return {
      estado: 'TEMPRANO',
      texto: 'TEMPRANO',
      nivel: 'verde',
      minutosTarde: 0,
    }
  } else if (diff <= toleranciaMin) {
    return {
      estado: 'TOLERANCIA',
      texto: 'TEMPRANO',
      nivel: 'naranja',
      minutosTarde: diff,
    }
  } else {
    return {
      estado: 'TARDE',
      texto: 'TARDE',
      nivel: 'rojo',
      minutosTarde: diff,
    }
  }
}

function cambiarVistaReporte(nuevaVista) {
  if (nuevaVista !== 'puntualidad' && nuevaVista !== 'horarios') return
  appState.vistaReporte = nuevaVista

  const btnPunt = document.getElementById('btn-vista-puntualidad')
  const btnHorarios = document.getElementById('btn-vista-horarios')
  if (btnPunt && btnHorarios) {
    if (nuevaVista === 'horarios') {
      btnHorarios.classList.add('active')
      btnPunt.classList.remove('active')
    } else {
      btnPunt.classList.add('active')
      btnHorarios.classList.remove('active')
    }
  }

  renderizarPanelReporte()
}

function asegurarSegundos(horaStr) {
  if (!horaStr) return ''
  const partes = String(horaStr).trim().split(':')
  if (partes.length === 2) {
    return `${partes[0].padStart(2, '0')}:${partes[1]}:00`
  }
  if (partes.length >= 3) {
    return `${partes[0].padStart(2, '0')}:${partes[1]}:${partes[2].padStart(2, '0')}`
  }
  return horaStr
}

function renderizarPanelReporte() {
  const tbody = document.getElementById('tabla-semanal-body')
  tbody.innerHTML = ''

  poblarSelectorSemanas()

  // Sincronizar columna supervisor en tabla
  const thSupervisor = document.getElementById('th-col-supervisor')
  if (thSupervisor) {
    if (appState.esAdmin) {
      thSupervisor.classList.remove('hidden')
    } else {
      thSupervisor.classList.add('hidden')
    }
  }

  // Sincronizar estado visual de los botones del control segmentado
  const btnPunt = document.getElementById('btn-vista-puntualidad')
  const btnHorarios = document.getElementById('btn-vista-horarios')
  if (btnPunt && btnHorarios) {
    if (appState.vistaReporte === 'horarios') {
      btnHorarios.classList.add('active')
      btnPunt.classList.remove('active')
    } else {
      btnPunt.classList.add('active')
      btnHorarios.classList.remove('active')
    }
  }

  const esVistaHorarios = appState.vistaReporte === 'horarios'

  const listaPracticantesBase =
    appState.practicantesReporteSemana || appState.practicantes || []
  const listaPracticantes = obtenerPracticantesFiltradosPorSupervisorYTexto(
    listaPracticantesBase,
  )
  actualizarContadorPracticantes(
    listaPracticantes.length,
    listaPracticantesBase.length,
  )

  if (!listaPracticantes || listaPracticantes.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${appState.esAdmin ? 11 : 10}" style="text-align: center; padding: 36px; color: var(--slate-400);">
          No se encontraron practicantes para la semana y filtros seleccionados.
        </td>
      </tr>
    `
    const tfootSemEmpty = document.getElementById('tabla-semanal-foot')
    if (tfootSemEmpty) tfootSemEmpty.innerHTML = ''
    return
  }

  // Actualizar los encabezados de los días con sus fechas
  const thDiaIds = ['th-lun', 'th-mar', 'th-mie', 'th-jue', 'th-vie']
  const primerDesglose = listaPracticantes[0]?.desgloseSemanal
  if (primerDesglose && primerDesglose.length === 5) {
    const nombresDiasBase = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie']
    primerDesglose.forEach((dia, i) => {
      const thEl =
        document.getElementById(thDiaIds[i]) ||
        document.getElementById(`th-dia-${i}`)
      if (thEl) {
        let diaNum = ''
        if (dia.fecha) {
          const partes = dia.fecha.split('-')
          diaNum = partes[2] ? ` ${parseInt(partes[2], 10)}` : ''
        }
        thEl.textContent = `${nombresDiasBase[i]}${diaNum}`
      }
    })
  }

  let sumaMinutosEquipo = 0
  let sumaMetasEquipo = 0

  listaPracticantes.forEach((p) => {
    const totalSemanaMin = p.minutosSemanaTotal || 0
    const metaSemanalMin = p.metaSemanalMinutos || 1200
    const saldoMin = p.saldoSemanalMinutos || 0
    const metaDiariaMin = p.metaDiariaMinutos || 240

    sumaMinutosEquipo += totalSemanaMin
    sumaMetasEquipo += metaSemanalMin

    let celdasDiasHtml = ''
    const hoyISO = obtenerFechaHoyISO()
    const idEscapado = escaparAttrJS(p.idPracticante || p.usuario)
    if (p.desgloseSemanal && p.desgloseSemanal.length > 0) {
      celdasDiasHtml = p.desgloseSemanal
        .map((d) => {
          const fechaEscapada = escaparAttrJS(d.fecha)
          const punt = obtenerPuntualidad(d, p, 5)
          let tagPuntHtml = ''
          let claseDotPunt = 'dot-verde'

          if (punt) {
            const clasePunt =
              punt.nivel === 'verde'
                ? 'temprano-verde'
                : punt.nivel === 'naranja'
                  ? 'temprano-naranja'
                  : 'tarde-rojo'
            claseDotPunt =
              punt.nivel === 'verde'
                ? 'dot-verde'
                : punt.nivel === 'naranja'
                  ? 'dot-naranja'
                  : 'dot-rojo'
            const titlePunt =
              punt.nivel === 'naranja'
                ? `Ingresó dentro del margen de tolerancia (${punt.minutosTarde}m) — Clic para ver detalle o editar`
                : punt.nivel === 'rojo'
                  ? `Llegó tarde (${punt.minutosTarde}m) — Clic para ver detalle o editar`
                  : 'Llegó a tiempo — Clic para ver detalle o editar'
            tagPuntHtml = `<button type="button" class="tag-puntualidad tag-btn-interactivo ${clasePunt}" onclick="abrirModalDetalleJornada('${idEscapado}', '${fechaEscapada}')" title="${titlePunt}">${punt.texto}</button>`
          }

          // ========================================================
          // VISTA 2: HORARIOS E/S MINIMALISTA (PUNTOS Y SEGUNDOS)
          // ========================================================
          if (esVistaHorarios) {
            if (d.estado === 'COMPLETADO') {
              const hEntradaRaw =
                d.horaEntradaReal || (d.entrada && d.entrada.hora)
              const hSalidaRaw = d.horaSalidaReal || (d.salida && d.salida.hora)
              const hEntrada = asegurarSegundos(hEntradaRaw)
              const hSalida = asegurarSegundos(hSalidaRaw)
              const cumplioMeta = (d.minutos || 0) >= metaDiariaMin
              const claseDotSalida = cumplioMeta ? 'dot-verde' : 'dot-rojo'
              const titleSalida = hSalida
                ? `Salida: ${hSalida} (${cumplioMeta ? 'Meta cumplida' : 'Horas incompletas'})`
                : 'Sin salida registrada'

              return `
                <td>
                  <div class="celda-horario-minimal">
                    <div class="linea-horario" title="Entrada: ${hEntrada || '--'} (${punt ? punt.texto : 'A tiempo'})">
                      <span class="dot-horario ${claseDotPunt}"></span>
                      <span>${hEntrada || '--'}</span>
                    </div>
                    <div class="linea-horario" title="${titleSalida}">
                      <span class="dot-horario ${claseDotSalida}"></span>
                      ${hSalida ? `<span>${hSalida}</span>` : `<span class="hora-no-salida">Sin salida</span>`}
                    </div>
                  </div>
                </td>
              `
            } else if (d.estado === 'EN_CURSO') {
              const hEntradaRaw =
                d.horaEntradaReal || (p.entrada ? p.entrada.hora : null)
              const hEntrada = asegurarSegundos(hEntradaRaw)
              let minutosEnCurso = d.minutos || 0
              if (minutosEnCurso === 0 && hEntradaRaw) {
                const ahoraStr = new Date().toLocaleTimeString('es-PE', {
                  hour12: false,
                })
                minutosEnCurso = calcularMinutosEntreHoras(
                  ahoraStr,
                  hEntradaRaw,
                )
                d.minutos = minutosEnCurso
              }
              return `
                <td>
                  <div class="celda-horario-minimal">
                    <div class="linea-horario" title="Entrada: ${hEntrada || '--'}">
                      <span class="dot-horario ${claseDotPunt}"></span>
                      <span>${hEntrada || '--'}</span>
                    </div>
                    <div class="linea-horario" title="Jornada en curso (${formatearMinutos(minutosEnCurso)})">
                      <span class="dot-horario dot-azul pulse"></span>
                      <span class="hora-en-curso">En curso</span>
                    </div>
                  </div>
                </td>
              `
            } else if (d.estado === 'FERIADO') {
              return `
                <td>
                  <div class="celda-horario-minimal">
                    <span class="cell-pill cell-holiday">Feriado</span>
                  </div>
                </td>
              `
            } else if (d.estado === 'PERMISO_COMPUTADO') {
              return `
                <td>
                  <div class="celda-horario-minimal">
                    <span class="cell-pill cell-completed">Permiso</span>
                  </div>
                </td>
              `
            } else if (d.estado === 'FALTA') {
              return `
                <td>
                  <div class="celda-horario-minimal">
                    <span class="cell-pill cell-incident">Falta</span>
                  </div>
                </td>
              `
            } else if (d.estado === 'NO_REGISTRADO') {
              return `
                <td>
                  <div class="celda-horario-minimal">
                    <span class="cell-pill cell-pending">Sin registro</span>
                  </div>
                </td>
              `
            } else {
              return `
                <td>
                  <div class="celda-horario-minimal">
                    <span class="hora-texto-muted">--</span>
                  </div>
                </td>
              `
            }
          }

          // ========================================================
          // VISTA 1: RESUMEN Y PUNTUALIDAD (TAGS INTERACTIVOS)
          // ========================================================
          if (d.estado === 'COMPLETADO') {
            const cumplioMeta = (d.minutos || 0) >= metaDiariaMin
            const claseTiempo = cumplioMeta ? 'cumplido' : 'no-cumplido'
            const tagBotonCompletado =
              tagPuntHtml ||
              `<button type="button" class="cell-pill cell-completed tag-btn-interactivo" onclick="abrirModalDetalleJornada('${idEscapado}', '${fechaEscapada}')" title="Jornada registrada — Clic para ver detalle o editar">Registrado</button>`
            return `
              <td>
                <div class="celda-dia-stack">
                  ${tagBotonCompletado}
                  <span class="tiempo-dia ${claseTiempo}">${formatearMinutosHHMM(d.minutos || 0)}</span>
                </div>
              </td>
            `
          } else if (d.estado === 'EN_CURSO') {
            let minutosEnCurso = d.minutos || 0
            if (minutosEnCurso === 0) {
              const hEntrada =
                d.horaEntradaReal || (p.entrada ? p.entrada.hora : null)
              if (hEntrada) {
                const ahoraStr = new Date().toLocaleTimeString('es-PE', {
                  hour12: false,
                })
                minutosEnCurso = calcularMinutosEntreHoras(ahoraStr, hEntrada)
                d.minutos = minutosEnCurso
              }
            }
            const tagBotonEnCurso = tagPuntHtml
              ? `${tagPuntHtml}<span class="cell-pill cell-current">En curso (${formatearMinutosHHMM(minutosEnCurso)})</span>`
              : `<button type="button" class="cell-pill cell-current tag-btn-interactivo" onclick="abrirModalDetalleJornada('${idEscapado}', '${fechaEscapada}')" title="Jornada en curso — Clic para ver detalle o editar">En curso (${formatearMinutosHHMM(minutosEnCurso)})</button>`
            return `
              <td>
                <div class="celda-dia-stack">
                  ${tagBotonEnCurso}
                </div>
              </td>
            `
          } else if (d.estado === 'FERIADO') {
            return `
              <td>
                <div class="celda-dia-stack">
                  <button type="button" class="cell-pill cell-holiday tag-btn-interactivo" onclick="abrirModalDetalleJornada('${idEscapado}', '${fechaEscapada}')" title="Día feriado — Clic para ver detalle o editar">Feriado</button>
                  <span class="tiempo-dia cumplido">${formatearMinutosHHMM(d.minutos || 0)}</span>
                </div>
              </td>
            `
          } else if (d.estado === 'PERMISO_COMPUTADO') {
            return `
              <td>
                <div class="celda-dia-stack">
                  <button type="button" class="cell-pill cell-completed tag-btn-interactivo" onclick="abrirModalDetalleJornada('${idEscapado}', '${fechaEscapada}')" title="Permiso autorizado — Clic para ver detalle o editar">Permiso</button>
                  <span class="tiempo-dia cumplido">${formatearMinutosHHMM(d.minutos || 0)}</span>
                </div>
              </td>
            `
          } else if (d.estado === 'FALTA') {
            return `
              <td>
                <div class="celda-dia-stack">
                  <button type="button" class="cell-pill cell-incident tag-btn-interactivo" onclick="abrirModalDetalleJornada('${idEscapado}', '${fechaEscapada}')" title="Falta registrada — Clic para ver detalle o editar">Falta</button>
                  <span class="tiempo-dia no-cumplido">00:00</span>
                </div>
              </td>
            `
          } else if (
            d.estado === 'NO_REGISTRADO' ||
            (d.fecha && d.fecha < hoyISO)
          ) {
            return `
              <td>
                <div class="celda-dia-stack">
                  <button type="button" class="tag-puntualidad tag-sin-registro tag-btn-interactivo" onclick="abrirModalDetalleJornada('${idEscapado}', '${fechaEscapada}')" title="Sin registro — Clic para registrar entrada o salida">Sin registro</button>
                </div>
              </td>
            `
          } else {
            return `
              <td>
                <div class="celda-dia-stack">
                  <span class="cell-pill cell-pending">--</span>
                </div>
              </td>
            `
          }
        })
        .join('')
    } else {
      celdasDiasHtml = '<td>--</td><td>--</td><td>--</td><td>--</td><td>--</td>'
    }

    let saldoHtml = ''
    if (saldoMin > 0) {
      saldoHtml = `<span class="cell-balance-pos">+${formatearMinutos(saldoMin)}</span>`
    } else if (saldoMin < 0) {
      saldoHtml = `<span class="cell-balance-neg">${formatearMinutos(saldoMin)}</span>`
    } else {
      saldoHtml = `<span class="cell-balance-zero">Al día</span>`
    }

    const supNombreRep =
      p.supervisorNombre || p.supervisorAsignado || p.supervisor || 'General'
    const celdaSupervisorHtml = appState.esAdmin
      ? `<td>${renderizarPillPastel(supNombreRep, `Supervisor: ${supNombreRep}`)}</td>`
      : ''

    const tr = document.createElement('tr')
    tr.innerHTML = `
          <td><strong style="color:#0f172a;">${p.nombre || p.usuario}</strong></td>
          ${celdaSupervisorHtml}
          <td style="color: #64748b;">${formatearHoraSinSegundos(p.horaEntradaOficial)} – ${formatearHoraSinSegundos(p.horaSalidaOficial)}</td>
          ${celdasDiasHtml}
          <td><strong style="color:#0f172a;">${formatearMinutos(totalSemanaMin)}</strong></td>
          <td style="color: #64748b;">${formatearMinutos(metaSemanalMin)}</td>
          <td>${saldoHtml}</td>
        `

    tbody.appendChild(tr)
  })

  const elHrsEq = document.getElementById('kpi-horas-equipo')
  if (elHrsEq) elHrsEq.textContent = formatearMinutos(sumaMinutosEquipo)
  const elPracsAct = document.getElementById('kpi-practicantes-activos')
  if (elPracsAct) elPracsAct.textContent = listaPracticantes.length
  const pctGlobal =
    sumaMetasEquipo > 0
      ? Math.round((sumaMinutosEquipo / sumaMetasEquipo) * 100)
      : 0
  const elPct = document.getElementById('kpi-cumplimiento-pct')
  if (elPct) elPct.textContent = `${pctGlobal}%`

  const elCumplBar = document.getElementById('kpi-cumplimiento-bar')
  if (elCumplBar) {
    elCumplBar.style.width = `${Math.min(100, pctGlobal)}%`
    elCumplBar.className = `cal-progress-fill ${pctGlobal >= 100 ? 'fill-teal' : pctGlobal >= 80 ? 'fill-blue' : 'fill-rose'}`
  }

  // Fila de totales al pie de la tabla semanal
  const tfootSem = document.getElementById('tabla-semanal-foot')
  if (tfootSem) {
    const saldoGlobal = sumaMinutosEquipo - sumaMetasEquipo
    let saldoGlobalHtml = `<span class="cell-balance-zero">Al día</span>`
    if (saldoGlobal > 0) {
      saldoGlobalHtml = `<span class="cell-balance-pos">+${formatearMinutos(saldoGlobal)}</span>`
    } else if (saldoGlobal < 0) {
      saldoGlobalHtml = `<span class="cell-balance-neg">${formatearMinutos(saldoGlobal)}</span>`
    }
    const colSpanInicio = appState.esAdmin ? 8 : 7
    tfootSem.innerHTML = `
      <tr>
        <td colspan="${colSpanInicio}"><strong>Total (${listaPracticantes.length} ${listaPracticantes.length === 1 ? 'practicante' : 'practicantes'})</strong></td>
        <td><strong>${formatearMinutos(sumaMinutosEquipo)}</strong></td>
        <td style="color:#64748b;"><strong>${formatearMinutos(sumaMetasEquipo)}</strong></td>
        <td>${saldoGlobalHtml}</td>
      </tr>
    `
  }
}

// ==========================================================
// RENDERIZADO: PANEL 0 - RESUMEN GENERAL (ADMINISTRADOR)
// ==========================================================
function cambiarFiltroSupervisoresResumen(filtro) {
  appState.filtroSupervisoresResumen = filtro || 'CON_EQUIPO'
  renderizarPanelResumen()
}

function irAUsuariosDesdeResumen() {
  cambiarTab('usuarios')
  cambiarFiltroGrupoUsuarios('PRACTICANTES')
}

function irAHoyFiltradoDesdeResumen(estado) {
  appState.filtroEstadoHoy = estado || 'TODOS'
  cambiarTab('hoy')
}

function renderizarPanelResumen() {
  if (!appState.esAdmin) return

  const elResumenOficina = document.getElementById('resumen-subtitulo-oficina')
  if (elResumenOficina) {
    if (appState.modoSuperAdmin && esElegibleSuperAdmin()) {
      elResumenOficina.textContent =
        'Vista Global (Super Administrador) · Todas las oficinas activas.'
    } else if (appState.supervisor?.oficina) {
      elResumenOficina.textContent = `Métricas de asistencia y balance semanal · Oficina: ${appState.supervisor.oficina}.`
    }
  }

  const practicantesHoy = appState.practicantes || []
  const practicantesSemana =
    appState.practicantesReporteSemana &&
    appState.practicantesReporteSemana.length > 0
      ? appState.practicantesReporteSemana
      : practicantesHoy

  // 1. KPI Practicantes Activos Totales
  const elTotal = document.getElementById('admin-kpi-total-practicantes')
  if (elTotal) elTotal.textContent = practicantesHoy.length

  // 2. KPI Presentes Hoy en Oficina (con entrada registrada y sin salida)
  const presentesHoy = practicantesHoy.filter(
    (p) => p.entrada && !p.salida,
  ).length
  const elPresentes = document.getElementById('admin-kpi-presentes-hoy')
  if (elPresentes) elPresentes.textContent = presentesHoy
  const elPresentesSub = document.getElementById('resumen-kpi-presentes-sub')
  if (elPresentesSub) {
    elPresentesSub.textContent =
      presentesHoy > 0 ? 'En oficina ahora' : 'Sin ingresos activos'
  }

  // 3. KPI Horas Trabajadas Globales en la Semana
  let sumaMinutosGlobal = 0
  let sumaMetasGlobal = 0
  practicantesSemana.forEach((p) => {
    sumaMinutosGlobal += p.minutosSemanaTotal || 0
    sumaMetasGlobal += p.metaSemanalMinutos || 1200
  })

  const elHorasGlobal = document.getElementById('admin-kpi-horas-globales')
  if (elHorasGlobal) {
    elHorasGlobal.textContent = formatearMinutos(sumaMinutosGlobal)
  }

  // 4. KPI Cumplimiento Global de Metas
  const pctGlobal =
    sumaMetasGlobal > 0
      ? Math.round((sumaMinutosGlobal / sumaMetasGlobal) * 100)
      : 0
  const elPctGlobal = document.getElementById('admin-kpi-cumplimiento-global')
  if (elPctGlobal) {
    elPctGlobal.textContent = `${pctGlobal}%`
  }
  const elCumplBar = document.getElementById('resumen-kpi-cumpl-bar')
  if (elCumplBar) {
    elCumplBar.style.width = `${Math.min(100, pctGlobal)}%`
    elCumplBar.className = `cal-progress-fill ${pctGlobal >= 100 ? 'fill-teal' : pctGlobal >= 80 ? 'fill-blue' : 'fill-rose'}`
  }

  // 5. Cuadrícula de Tarjetas por Supervisor
  renderizarTarjetasSupervisores(practicantesHoy, practicantesSemana)
}

function renderizarTarjetasSupervisores(practicantesHoy, practicantesSemana) {
  const gridContainer = document.getElementById('grid-supervisores-cards')
  if (!gridContainer) return

  gridContainer.innerHTML = ''
  const supervisores = obtenerSupervisoresDeMiOficina()

  if (supervisores.length === 0) {
    gridContainer.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 36px; background: white; border-radius: 16px; border: 1px dashed #cbd5e1; color: #94a3b8;">
        No hay usuarios supervisores activos registrados en tu oficina.
      </div>
    `
    return
  }

  // Pre-calcular stats por supervisor
  const enriquecidos = supervisores.map((sup) => {
    const sId = String(sup.idSupervisor || sup.usuario || '')
      .trim()
      .toLowerCase()
    const sNom = String(sup.nombre || sup.usuario || '')
      .trim()
      .toLowerCase()

    const coincideSup = (p) => {
      const pSup = String(p.supervisor || '')
        .trim()
        .toLowerCase()
      const pNom = String(p.supervisorNombre || '')
        .trim()
        .toLowerCase()
      const pAsig = String(p.supervisorAsignado || '')
        .trim()
        .toLowerCase()
      return (
        pSup === sId ||
        pNom === sNom ||
        pAsig === sId ||
        pAsig === sNom ||
        pSup === sNom
      )
    }

    const misPracticantesHoy = practicantesHoy.filter(coincideSup)
    const misPracticantesSemana = practicantesSemana.filter(coincideSup)

    const totalPracticantes = misPracticantesHoy.length
    const presentes = misPracticantesHoy.filter(
      (p) => p.entrada && !p.salida,
    ).length

    let minSemana = 0
    let metaSemana = 0
    misPracticantesSemana.forEach((p) => {
      minSemana += p.minutosSemanaTotal || 0
      metaSemana += p.metaSemanalMinutos || 1200
    })

    const pctCumplimiento =
      metaSemana > 0 ? Math.round((minSemana / metaSemana) * 100) : 0

    return {
      sup,
      totalPracticantes,
      presentes,
      minSemana,
      metaSemana,
      pctCumplimiento,
    }
  })

  const conEquipo = enriquecidos.filter((x) => x.totalPracticantes > 0)
  const elEquiposPill = document.getElementById('resumen-kpi-equipos-pill')
  if (elEquiposPill) {
    elEquiposPill.textContent = `${conEquipo.length} ${conEquipo.length === 1 ? 'equipo' : 'equipos'}`
  }

  const filtroActivo = appState.filtroSupervisoresResumen || 'CON_EQUIPO'
  document
    .querySelectorAll('#resumen-sup-filter-seg .seg-mini-btn')
    .forEach((b) => {
      b.classList.toggle(
        'active',
        b.getAttribute('data-filter') === filtroActivo,
      )
    })

  const listaMostrar =
    filtroActivo === 'CON_EQUIPO' && conEquipo.length > 0
      ? conEquipo
      : enriquecidos

  listaMostrar.forEach(
    ({ sup, totalPracticantes, presentes, minSemana, pctCumplimiento }) => {
      const nombreSup = sup.nombre || sup.usuario || 'Supervisor'
      const inicial = nombreSup.charAt(0).toUpperCase()
      const supIdVal = sup.idSupervisor || sup.usuario
      const colorPastel = obtenerColorPastelDeterministico(nombreSup)
      const fillCls =
        pctCumplimiento >= 100
          ? 'fill-teal'
          : pctCumplimiento >= 80
            ? 'fill-blue'
            : 'fill-rose'

      const card = document.createElement('div')
      card.className = 'supervisor-card'
      card.innerHTML = `
        <div class="supervisor-card-header">
          <div class="supervisor-card-user-info">
            <div class="supervisor-avatar pastel-${colorPastel}">${inicial}</div>
            <div>
              <div class="supervisor-title-text">${nombreSup}</div>
              <div class="supervisor-sub-text">${sup.oficina || 'General'} · @${sup.usuario}</div>
            </div>
          </div>
          ${renderizarPillPastel(sup.esAdmin ? 'Admin' : sup.rol || 'Supervisor')}
        </div>

        <div class="supervisor-stats-grid">
          <div class="supervisor-stat-box">
            <div class="supervisor-stat-num">${totalPracticantes}</div>
            <div class="supervisor-stat-lbl">Practicantes</div>
          </div>
          <div class="supervisor-stat-box">
            <div class="supervisor-stat-num" style="color: #0d9488;">${presentes}</div>
            <div class="supervisor-stat-lbl">En oficina</div>
          </div>
          <div class="supervisor-stat-box">
            <div class="supervisor-stat-num" style="color: #1d4ed8;">${pctCumplimiento}%</div>
            <div class="supervisor-stat-lbl">Cumplimiento</div>
          </div>
        </div>

        <div class="cal-progress-track" style="margin: 10px 0 12px 0;">
          <div class="cal-progress-fill ${fillCls}" style="width: ${Math.min(100, pctCumplimiento)}%;"></div>
        </div>

        <div class="supervisor-card-footer">
          <div style="font-size: 0.78rem; color: #64748b; font-variant-numeric: tabular-nums;">
            Horas semana: <strong style="color:#0f172a;">${formatearMinutos(minSemana)}</strong>
          </div>
          <button
            type="button"
            class="btn btn-outline btn-sm btn-ver-equipo"
            onclick="enfocarEquipoSupervisor('${escaparAttrJS(supIdVal)}')"
            title="Ver practicantes de ${nombreSup}"
          >
            Ver equipo →
          </button>
        </div>
      `
      gridContainer.appendChild(card)
    },
  )
}

function enfocarEquipoSupervisor(idSupervisor) {
  if (!idSupervisor) return
  cambiarFiltroSupervisor(idSupervisor)
  cambiarTab('hoy')
}

// ==========================================================
// BITÁCORA DE AUDITORÍA EN TIEMPO REAL (ADMINISTRADOR)
// ==========================================================
async function cargarAuditoriaRegistros(forzar = false) {
  if (!appState.esAdmin) return
  if (appState.auditoriaCargada && !forzar) {
    renderizarTablaAuditoria()
    return
  }

  const tbody = document.getElementById('tabla-auditoria-body')
  if (tbody) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; color: var(--slate-400); padding: 36px;">
          <span class="sync-spinner" style="margin-right: 8px;"></span>
          Consultando bitácora de auditoría desde Google Sheets...
        </td>
      </tr>
    `
  }

  try {
    const usuarioId =
      appState.supervisor?.idSupervisor || appState.supervisor?.usuario || ''
    const res = await llamarAppsScript(
      {
        accion: 'obtener_auditoria_registros',
        usuario: usuarioId,
        limite: 150,
      },
      false,
    )

    if (res && res.success) {
      appState.registrosAuditoria = res.registros || []
      appState.auditoriaCargada = true

      const subInfo = document.getElementById('auditoria-sub-info')
      if (subInfo) {
        const ahora = new Date().toLocaleTimeString('es-PE', { hour12: false })
        subInfo.textContent = `Mostrando los últimos ${appState.registrosAuditoria.length} registros (Actualizado ${ahora})`
      }
      renderizarTablaAuditoria()
    } else {
      throw new Error(res.error || 'No se pudo obtener la auditoría.')
    }
  } catch (err) {
    console.error('Error al cargar auditoría:', err)
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align: center; color: var(--danger, #ef4444); padding: 32px;">
            Error al cargar auditoría: ${err.message || 'Error de conexión'}
          </td>
        </tr>
      `
    }
    mostrarToast('No se pudo cargar la bitácora de auditoría.', 'error')
  }
}

function filtrarTablaAuditoria() {
  renderizarTablaAuditoria()
}

function renderizarTablaAuditoria() {
  const tbody = document.getElementById('tabla-auditoria-body')
  if (!tbody) return

  const selectTipo = document.getElementById('filtro-auditoria-tipo')
  const inputBusqueda = document.getElementById('filtro-auditoria-busqueda')

  const filtroTipo = selectTipo ? selectTipo.value : 'TODOS'
  const filtroTexto = (inputBusqueda ? inputBusqueda.value : '')
    .trim()
    .toLowerCase()

  const registros = appState.registrosAuditoria || []

  if (registros.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; color: var(--slate-400); padding: 36px;">
          No hay registros de auditoría disponibles.
        </td>
      </tr>
    `
    return
  }

  const filtrados = registros.filter((r) => {
    // Filtro por tipo de evento
    if (filtroTipo !== 'TODOS') {
      const tipo = String(r.tipo || '').toUpperCase()
      const estado = String(r.estado || '').toUpperCase()
      if (filtroTipo === 'ANULADO') {
        if (estado !== 'ANULADO') return false
      } else if (filtroTipo === 'INCIDENCIA') {
        if (
          tipo !== 'INCIDENCIA' &&
          tipo !== 'PERMISO' &&
          tipo !== 'JUSTIFICACION'
        ) {
          return false
        }
      } else {
        if (tipo !== filtroTipo) return false
      }
    }

    // Filtro por texto
    if (filtroTexto) {
      const pNom = String(r.practicanteNombre || '').toLowerCase()
      const pId = String(r.practicanteId || '').toLowerCase()
      const sup = String(r.supervisorAsignado || '').toLowerCase()
      const regPor = String(
        r.registradoPorNombre || r.registradoPorId || '',
      ).toLowerCase()
      const obs = String(r.observaciones || '').toLowerCase()
      const fecha = String(r.fecha || '').toLowerCase()

      const coincide =
        pNom.includes(filtroTexto) ||
        pId.includes(filtroTexto) ||
        sup.includes(filtroTexto) ||
        regPor.includes(filtroTexto) ||
        obs.includes(filtroTexto) ||
        fecha.includes(filtroTexto)

      if (!coincide) return false
    }

    return true
  })

  if (filtrados.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; color: var(--slate-400); padding: 36px;">
          No se encontraron registros que coincidan con los filtros aplicados.
        </td>
      </tr>
    `
    return
  }

  tbody.innerHTML = filtrados
    .map((r) => {
      // Badge según tipo
      let badgeTipo = ''
      const tipoUpper = String(r.tipo || '').toUpperCase()
      const estadoUpper = String(r.estado || '').toUpperCase()

      if (estadoUpper === 'ANULADO') {
        badgeTipo = `<span class="badge-audit-evento badge-audit-anulado">Anulado</span>`
      } else if (tipoUpper === 'ENTRADA') {
        badgeTipo = `<span class="badge-audit-evento badge-audit-entrada">Entrada</span>`
      } else if (tipoUpper === 'SALIDA') {
        badgeTipo = `<span class="badge-audit-evento badge-audit-salida">Salida</span>`
      } else {
        badgeTipo = `<span class="badge-audit-evento badge-audit-incidencia">${r.tipo || 'Incidencia'}</span>`
      }

      // Estado badge
      let estadoBadge = ''
      if (estadoUpper === 'ANULADO') {
        estadoBadge = `<span style="color: #dc2626; font-weight: 600;">Anulado</span>`
      } else {
        estadoBadge = `<span style="color: #059669; font-weight: 600;">Activo</span>`
      }

      // Modo badge
      const modoStr = String(r.modo || 'REAL').toUpperCase()
      let modoBadge = `<span class="cell-pill cell-pending">${modoStr}</span>`
      if (modoStr === 'OFICIAL') {
        modoBadge = `<span class="cell-pill cell-current">Oficial</span>`
      } else if (modoStr === 'REAL') {
        modoBadge = `<span class="cell-pill cell-completed">Real</span>`
      }

      // Formateo de fecha y hora
      const fechaStr = r.fecha || '--'
      const horaStr = r.hora ? formatearHoraSinSegundos(r.hora) : '--'

      return `
        <tr ${estadoUpper === 'ANULADO' ? 'style="opacity: 0.7; background: #fffaf0;"' : ''}>
          <td>
            <div style="font-weight: 600; color: var(--slate-800);">${fechaStr}</div>
            <div style="font-size: 0.75rem; color: var(--slate-400);">${horaStr}</div>
          </td>
          <td>
            <div style="font-weight: 600; color: var(--slate-800);">${r.practicanteNombre || r.practicanteId}</div>
            <div style="font-size: 0.75rem; color: var(--slate-400);">${r.practicanteId || ''}</div>
          </td>
          <td>
            <span class="card-supervisor-badge" style="font-size: 0.72rem;">
              ${r.supervisorAsignado || 'General'}
            </span>
          </td>
          <td style="text-align: center;">${badgeTipo}</td>
          <td style="text-align: center;">${modoBadge}</td>
          <td>
            <div style="font-size: 0.82rem; font-weight: 600; color: var(--slate-700);">
              ${r.registradoPorNombre || r.registradoPorId || '--'}
            </div>
          </td>
          <td style="text-align: center; font-size: 0.82rem; color: var(--slate-600);">
            ${r.horasTrabajadas ? `${r.horasTrabajadas}` : '--'}
          </td>
          <td style="text-align: center; font-size: 0.82rem;">
            ${estadoBadge}
          </td>
          <td style="font-size: 0.8rem; color: var(--slate-600); max-width: 220px;">
            <div>${r.observaciones || '<span style="color: var(--slate-300);">--</span>'}</div>
            ${
              estadoUpper !== 'ANULADO' && r.practicanteId && r.fecha
                ? `<div style="margin-top: 5px;">
                    <button type="button" class="btn btn-outline btn-xs" style="padding: 2px 7px; font-size: 0.72rem; display: inline-flex; align-items: center; gap: 4px;" onclick="abrirModalDetalleJornada('${r.practicanteId}', '${r.fecha}')" title="Ver jornada o corregir horario">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                      </svg>
                      Ver / Editar
                    </button>
                   </div>`
                : ''
            }
          </td>
        </tr>
      `
    })
    .join('')
}

// ==========================================================
// EXPORTACIÓN A CSV (REPORTE SEMANAL)
// ==========================================================
function exportarReporteSemanalCSV() {
  const listaBase =
    appState.practicantesReporteSemana &&
    appState.practicantesReporteSemana.length > 0
      ? appState.practicantesReporteSemana
      : appState.practicantes || []

  const listaFiltrada =
    obtenerPracticantesFiltradosPorSupervisorYTexto(listaBase)

  if (!listaFiltrada || listaFiltrada.length === 0) {
    mostrarToast(
      'No hay datos disponibles para exportar con los filtros actuales.',
      'warning',
    )
    return
  }

  // Obtener nombres de días de la semana y fechas
  const nombresDias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes']
  const fechasDias = ['', '', '', '', '']
  const primerDesglose = listaFiltrada[0]?.desgloseSemanal
  if (primerDesglose && primerDesglose.length === 5) {
    primerDesglose.forEach((d, i) => {
      if (d.fecha) fechasDias[i] = ` (${d.fecha})`
    })
  }

  // Construir columnas del encabezado
  const columnas = [
    'Practicante',
    'ID / Usuario',
    'Supervisor Asignado',
    'Oficina',
    'Horario Oficial',
    `${nombresDias[0]}${fechasDias[0]}`,
    `${nombresDias[1]}${fechasDias[1]}`,
    `${nombresDias[2]}${fechasDias[2]}`,
    `${nombresDias[3]}${fechasDias[3]}`,
    `${nombresDias[4]}${fechasDias[4]}`,
    'Total Horas Trabajadas',
    'Meta Semanal',
    'Saldo Horas',
  ]

  const escaparCSV = (val) => {
    if (val === null || val === undefined) return '""'
    const str = String(val).replace(/"/g, '""')
    return `"${str}"`
  }

  const filas = []
  filas.push(columnas.map(escaparCSV).join(','))

  listaFiltrada.forEach((p) => {
    const horarioStr = `${formatearHoraSinSegundos(p.horaEntradaOficial)} - ${formatearHoraSinSegundos(p.horaSalidaOficial)}`
    const desglose = p.desgloseSemanal || []

    const celdasDias = [0, 1, 2, 3, 4].map((i) => {
      const d = desglose[i]
      if (!d) return '--'
      if (
        d.estado === 'COMPLETADO' ||
        d.estado === 'PERMISO_COMPUTADO' ||
        d.estado === 'FERIADO'
      ) {
        const hRealEntrada = d.horaEntradaReal
          ? ` (E: ${formatearHoraSinSegundos(d.horaEntradaReal)}`
          : ''
        const hRealSalida = d.horaSalidaReal
          ? ` S: ${formatearHoraSinSegundos(d.horaSalidaReal)})`
          : hRealEntrada
            ? ')'
            : ''
        return `${formatearMinutos(d.minutos || 0)}${hRealEntrada}${hRealSalida}`
      }
      if (d.estado === 'EN_CURSO')
        return `En curso (${formatearMinutos(d.minutos || 0)})`
      if (d.estado === 'FALTA') return 'Falta (0h 00m)'
      return '--'
    })

    const totalSemanaStr = formatearMinutos(p.minutosSemanaTotal || 0)
    const metaSemanaStr = formatearMinutos(p.metaSemanalMinutos || 1200)
    const saldoMin = p.saldoSemanalMinutos || 0
    const saldoStr =
      saldoMin > 0
        ? `+${formatearMinutos(saldoMin)}`
        : saldoMin < 0
          ? `-${formatearMinutos(Math.abs(saldoMin))}`
          : 'Al día'

    const fila = [
      p.nombre || p.usuario,
      p.idPracticante || p.usuario,
      p.supervisorNombre || p.supervisorAsignado || p.supervisor || 'General',
      p.oficina || 'General',
      horarioStr,
      celdasDias[0],
      celdasDias[1],
      celdasDias[2],
      celdasDias[3],
      celdasDias[4],
      totalSemanaStr,
      metaSemanaStr,
      saldoStr,
    ]

    filas.push(fila.map(escaparCSV).join(','))
  })

  // Generar Blob con BOM UTF-8 (\uFEFF) para compatibilidad con Microsoft Excel
  const contenidoCSV = '\uFEFF' + filas.join('\r\n')
  const blob = new Blob([contenidoCSV], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)

  const semObj = (appState.semanasDisponibles || []).find(
    (s) => s.lunes === appState.semanaSeleccionadaLunes,
  )
  const semanaNombre = (
    semObj?.label ||
    appState.semanaSeleccionadaLunes ||
    'Actual'
  ).replace(/[^a-zA-Z0-9_-]/g, '_')

  const link = document.createElement('a')
  link.setAttribute('href', url)
  link.setAttribute('download', `Reporte_Asistencia_${semanaNombre}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)

  mostrarToast('Reporte CSV descargado exitosamente.', 'success')
}

// ==========================================================
// CALENDARIO MENSUAL DE ASISTENCIA (ADMINISTRADOR)
// ==========================================================

const MESES_NOMBRES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

const MESES_CORTOS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
]

/**
 * Obtiene la fecha de hoy en formato ISO YYYY-MM-DD
 */
function obtenerFechaHoyISO() {
  const ahora = new Date()
  const y = ahora.getFullYear()
  const m = String(ahora.getMonth() + 1).padStart(2, '0')
  const d = String(ahora.getDate()).padStart(2, '0')
  return appState.fechaHoy || `${y}-${m}-${d}`
}

/**
 * Carga todo el archivo histórico restante del sistema en segundo plano
 * Se dispara una sola vez cuando el administrador consulta cualquier mes no precargado
 */
async function asegurarHistoricoCompleto() {
  if (appState.historicoCompletoCargado) return
  if (appState.historicoCompletoCargando && appState.promesaHistorico) {
    return appState.promesaHistorico
  }

  // Si todavía está corriendo la precarga de las 12 semanas recientes, esperarla primero
  if (appState.precargaEnCurso && appState.promesaPrecarga) {
    await appState.promesaPrecarga
    if (appState.historicoCompletoCargado) return
  }

  const versionHistorico = appState.recargaVersion
  appState.historicoCompletoCargando = true
  const spinnerCal = document.getElementById('cal-loading-spinner')
  if (spinnerCal) spinnerCal.classList.remove('hidden')
  mostrarLoading('Cargando archivo histórico completo de asistencias...')

  const tareaHistorico = (async () => {
    try {
      const usuarioSup =
        appState.supervisor?.idSupervisor || appState.supervisor?.usuario || ''
      const res = await llamarAppsScript(
        {
          accion: 'obtener_reporte_historico_completo',
          usuario: usuarioSup,
          filtroSupervisor: appState.esAdmin ? 'TODOS' : '',
          excluirFechasLunes: Object.keys(appState.cacheReporteSemanal || {}),
        },
        false,
      )

      if (versionHistorico !== appState.recargaVersion) return

      if (res && res.success) {
        if (res.semanas) {
          Object.assign(appState.cacheReporteSemanal, res.semanas)
        }
        if (res.semanasDisponibles && res.semanasDisponibles.length > 0) {
          appState.semanasDisponibles = res.semanasDisponibles
        }
        appState.historicoCompletoCargado = true
        mostrarToast('Archivo histórico completo cargado.', 'success')
      }
    } catch (err) {
      if (versionHistorico !== appState.recargaVersion) return
      console.error('Error al cargar archivo histórico:', err)
      mostrarErrorPantallaCompleta({
        titulo: 'No se pudo cargar el archivo histórico',
        mensaje: formatearErrorLegible(err),
        nota: 'Cierra este aviso y vuelve a seleccionar el periodo en el Calendario.',
      })
    } finally {
      ocultarLoading()
      if (spinnerCal) spinnerCal.classList.add('hidden')
      if (versionHistorico === appState.recargaVersion) {
        appState.historicoCompletoCargando = false
        appState.promesaHistorico = null
      }
    }
  })()

  appState.promesaHistorico = tareaHistorico
  return tareaHistorico
}

const DIAS_CORTOS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

function formatearFechaLocalISO(dateObj) {
  const y = dateObj.getFullYear()
  const m = String(dateObj.getMonth() + 1).padStart(2, '0')
  const d = String(dateObj.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function parsearFechaISOLocal(isoStr) {
  if (!isoStr || String(isoStr).length < 10) return null
  const partes = String(isoStr).substring(0, 10).split('-')
  if (partes.length !== 3) return null
  return new Date(
    parseInt(partes[0], 10),
    parseInt(partes[1], 10) - 1,
    parseInt(partes[2], 10),
    12,
    0,
    0,
  )
}

function formatearFechaCortaDisplay(isoStr) {
  if (!isoStr || String(isoStr).length < 10) return isoStr || '--'
  const partes = String(isoStr).substring(0, 10).split('-')
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : isoStr
}

function formatearNombreDiaFecha(isoStr) {
  const dt = parsearFechaISOLocal(isoStr)
  if (!dt) return isoStr || '--'
  const diaNom = DIAS_CORTOS_ES[dt.getDay()]
  const diaNum = String(dt.getDate()).padStart(2, '0')
  const mesNom = MESES_CORTOS[dt.getMonth()]
  return `${diaNom} ${diaNum} ${mesNom} ${dt.getFullYear()}`
}

function obtenerRangoMesISO(anio, mesIndex) {
  const ultimoDia = new Date(anio, mesIndex + 1, 0).getDate()
  const mesPad = String(mesIndex + 1).padStart(2, '0')
  return {
    inicio: `${anio}-${mesPad}-01`,
    fin: `${anio}-${mesPad}-${String(ultimoDia).padStart(2, '0')}`,
  }
}

function obtenerPeriodoActivoCalendario() {
  const { currentYear, currentMonth, rangoActivo, fechaInicio, fechaFin } =
    appState.calendar
  if (rangoActivo && fechaInicio && fechaFin) {
    const ini = fechaInicio <= fechaFin ? fechaInicio : fechaFin
    const fin = fechaInicio <= fechaFin ? fechaFin : fechaInicio
    const etiqueta =
      ini === fin
        ? formatearFechaCortaDisplay(ini)
        : `${formatearFechaCortaDisplay(ini)} – ${formatearFechaCortaDisplay(fin)}`
    return {
      inicio: ini,
      fin: fin,
      esRangoPersonalizado: true,
      etiqueta: etiqueta,
      etiquetaCorta: etiqueta,
    }
  }
  const rangoMes = obtenerRangoMesISO(currentYear, currentMonth)
  const etiquetaMes = `${MESES_NOMBRES[currentMonth]} ${currentYear}`
  return {
    inicio: rangoMes.inicio,
    fin: rangoMes.fin,
    esRangoPersonalizado: false,
    etiqueta: etiquetaMes,
    etiquetaCorta: etiquetaMes,
  }
}

/**
 * Cuenta los días hábiles (Lunes a Viernes) transcurridos dentro del rango [inicioISO, finISO].
 * No incluye días futuros ni fines de semana (coherente con Reporte Semanal).
 */
function contarDiasHabilesTranscurridos(inicioISO, finISO) {
  if (!inicioISO || !finISO) return 0
  const hoyISO = obtenerFechaHoyISO()
  const limiteFin = finISO < hoyISO ? finISO : hoyISO
  if (inicioISO > limiteFin) return 0

  const dIni = parsearFechaISOLocal(inicioISO)
  const dFin = parsearFechaISOLocal(limiteFin)
  if (!dIni || !dFin) return 0

  let conteo = 0
  const cursor = new Date(dIni)
  while (cursor <= dFin) {
    const dow = cursor.getDay()
    if (dow >= 1 && dow <= 5) conteo++
    cursor.setDate(cursor.getDate() + 1)
  }
  return conteo
}

/**
 * Verifica si todas las semanas comprendidas en [inicioISO, finISO] están en caché.
 * Si falta alguna, descarga el histórico completo una sola vez.
 */
async function verificarYCargarHistoricoParaRango(inicioISO, finISO) {
  if (appState.historicoCompletoCargado) return
  // Esperar primero si la precarga de las últimas 12 semanas está terminando
  if (appState.precargaEnCurso && appState.promesaPrecarga) {
    await appState.promesaPrecarga
    if (appState.historicoCompletoCargado) return
  }
  const dIni = parsearFechaISOLocal(inicioISO)
  const dFin = parsearFechaISOLocal(finISO)
  if (!dIni || !dFin) return

  const lunesDeFecha = (dt) => {
    const copia = new Date(dt)
    const diaSem = copia.getDay()
    const diffLunes = copia.getDate() - diaSem + (diaSem === 0 ? -6 : 1)
    copia.setDate(diffLunes)
    return formatearFechaLocalISO(copia)
  }

  let faltaSemana = false
  const cursor = new Date(dIni)
  while (cursor <= dFin) {
    const lunesStr = lunesDeFecha(cursor)
    if (!appState.cacheReporteSemanal[lunesStr]) {
      faltaSemana = true
      break
    }
    cursor.setDate(cursor.getDate() + 7)
  }

  if (!faltaSemana && !appState.cacheReporteSemanal[lunesDeFecha(dFin)]) {
    faltaSemana = true
  }

  if (faltaSemana) {
    await asegurarHistoricoCompleto()
  }
}

/**
 * Verifica si las semanas de un mes están en caché.
 * Si falta alguna, descarga el histórico completo de una sola vez.
 */
async function verificarYCargarHistoricoParaMes(anio, mesIndex) {
  const { inicio, fin } = obtenerRangoMesISO(anio, mesIndex)
  await verificarYCargarHistoricoParaRango(inicio, fin)
}

function sincronizarControlesRangoCalendario() {
  const periodo = obtenerPeriodoActivoCalendario()
  const inpIni = document.getElementById('filtro-cal-fecha-inicio')
  const inpFin = document.getElementById('filtro-cal-fecha-fin')
  if (inpIni && inpIni.value !== periodo.inicio) inpIni.value = periodo.inicio
  if (inpFin && inpFin.value !== periodo.fin) inpFin.value = periodo.fin

  const presetActivo = appState.calendar.presetActivo || 'MES'
  const btns = document.querySelectorAll('#cal-presets-group .cal-preset-btn')
  btns.forEach((btn) => {
    if (btn.getAttribute('data-preset') === presetActivo) {
      btn.classList.add('active')
    } else {
      btn.classList.remove('active')
    }
  })
}

async function aplicarRangoFechasCalendario() {
  const inpIni = document.getElementById('filtro-cal-fecha-inicio')
  const inpFin = document.getElementById('filtro-cal-fecha-fin')
  if (!inpIni || !inpFin) return

  let ini = (inpIni.value || '').trim()
  let fin = (inpFin.value || '').trim()

  if (!ini && !fin) {
    appState.calendar.rangoActivo = false
    appState.calendar.fechaInicio = null
    appState.calendar.fechaFin = null
    appState.calendar.presetActivo = 'MES'
    renderizarPanelCalendario()
    return
  }

  if (!ini) ini = fin
  if (!fin) fin = ini
  if (ini > fin) {
    const tmp = ini
    ini = fin
    fin = tmp
    inpIni.value = ini
    inpFin.value = fin
  }

  appState.calendar.rangoActivo = true
  appState.calendar.fechaInicio = ini
  appState.calendar.fechaFin = fin
  appState.calendar.presetActivo = 'CUSTOM'
  appState.calendar.selectedDateStr = null

  // Enfocar el mes visible si el mes actual queda fuera del rango
  const rangoMesActual = obtenerRangoMesISO(
    appState.calendar.currentYear,
    appState.calendar.currentMonth,
  )
  const hayTraslape = fin >= rangoMesActual.inicio && ini <= rangoMesActual.fin
  if (!hayTraslape) {
    const dtFin = parsearFechaISOLocal(fin)
    if (dtFin) {
      appState.calendar.currentYear = dtFin.getFullYear()
      appState.calendar.currentMonth = dtFin.getMonth()
    }
  }

  await verificarYCargarHistoricoParaRango(ini, fin)
  renderizarPanelCalendario()
}

async function aplicarPresetRangoCalendario(preset) {
  const hoyISO = obtenerFechaHoyISO()
  const hoyDt = parsearFechaISOLocal(hoyISO) || new Date()

  if (preset === 'MES') {
    appState.calendar.currentYear = hoyDt.getFullYear()
    appState.calendar.currentMonth = hoyDt.getMonth()
    appState.calendar.rangoActivo = false
    appState.calendar.fechaInicio = null
    appState.calendar.fechaFin = null
    appState.calendar.presetActivo = 'MES'
    appState.calendar.selectedDateStr = null
    await verificarYCargarHistoricoParaMes(
      appState.calendar.currentYear,
      appState.calendar.currentMonth,
    )
    renderizarPanelCalendario()
    return
  }

  if (preset === 'MES_PASADO') {
    const mesPasadoDt = new Date(
      hoyDt.getFullYear(),
      hoyDt.getMonth() - 1,
      1,
      12,
      0,
      0,
    )
    appState.calendar.currentYear = mesPasadoDt.getFullYear()
    appState.calendar.currentMonth = mesPasadoDt.getMonth()
    appState.calendar.rangoActivo = false
    appState.calendar.fechaInicio = null
    appState.calendar.fechaFin = null
    appState.calendar.presetActivo = 'MES_PASADO'
    appState.calendar.selectedDateStr = null
    await verificarYCargarHistoricoParaMes(
      appState.calendar.currentYear,
      appState.calendar.currentMonth,
    )
    renderizarPanelCalendario()
    return
  }

  let iniDt = new Date(hoyDt)
  let finDt = new Date(hoyDt)

  if (preset === 'HOY') {
    // iniDt y finDt ya apuntan a hoyDt
  } else if (preset === 'SEMANA') {
    const dow = hoyDt.getDay()
    const diffLunes = hoyDt.getDate() - dow + (dow === 0 ? -6 : 1)
    iniDt = new Date(hoyDt.getFullYear(), hoyDt.getMonth(), diffLunes, 12, 0, 0)
    finDt = new Date(iniDt)
    finDt.setDate(iniDt.getDate() + 4)
  } else if (preset === 'ULT7') {
    iniDt.setDate(hoyDt.getDate() - 6)
  } else if (preset === 'QUINCENA') {
    if (hoyDt.getDate() <= 15) {
      iniDt = new Date(hoyDt.getFullYear(), hoyDt.getMonth(), 1, 12, 0, 0)
      finDt = new Date(hoyDt.getFullYear(), hoyDt.getMonth(), 15, 12, 0, 0)
    } else {
      iniDt = new Date(hoyDt.getFullYear(), hoyDt.getMonth(), 16, 12, 0, 0)
      finDt = new Date(hoyDt.getFullYear(), hoyDt.getMonth() + 1, 0, 12, 0, 0)
    }
  } else if (preset === 'ULT30') {
    iniDt.setDate(hoyDt.getDate() - 29)
  }

  const iniISO = formatearFechaLocalISO(iniDt)
  const finISO = formatearFechaLocalISO(finDt)

  appState.calendar.rangoActivo = true
  appState.calendar.fechaInicio = iniISO
  appState.calendar.fechaFin = finISO
  appState.calendar.presetActivo = preset
  appState.calendar.selectedDateStr = null
  appState.calendar.currentYear = finDt.getFullYear()
  appState.calendar.currentMonth = finDt.getMonth()

  await verificarYCargarHistoricoParaRango(iniISO, finISO)
  renderizarPanelCalendario()
}

/**
 * Navega adelante o atrás en los meses del calendario
 */
async function cambiarMesCalendario(delta) {
  let nuevoMes = appState.calendar.currentMonth + delta
  let nuevoAnio = appState.calendar.currentYear

  if (nuevoMes < 0) {
    nuevoMes = 11
    nuevoAnio -= 1
  } else if (nuevoMes > 11) {
    nuevoMes = 0
    nuevoAnio += 1
  }

  appState.calendar.currentYear = nuevoAnio
  appState.calendar.currentMonth = nuevoMes
  appState.calendar.selectedDateStr = null

  // Si había rango personalizado pero el nuevo mes queda fuera del rango, volver a modo Mes
  if (
    appState.calendar.rangoActivo &&
    appState.calendar.fechaInicio &&
    appState.calendar.fechaFin
  ) {
    const rangoNuevoMes = obtenerRangoMesISO(nuevoAnio, nuevoMes)
    const traslapa =
      appState.calendar.fechaFin >= rangoNuevoMes.inicio &&
      appState.calendar.fechaInicio <= rangoNuevoMes.fin
    if (!traslapa) {
      appState.calendar.rangoActivo = false
      appState.calendar.fechaInicio = null
      appState.calendar.fechaFin = null
      appState.calendar.presetActivo = detectarPresetMesCalendario(
        nuevoAnio,
        nuevoMes,
      )
    }
  } else {
    appState.calendar.presetActivo = detectarPresetMesCalendario(
      nuevoAnio,
      nuevoMes,
    )
  }

  await verificarYCargarHistoricoParaMes(nuevoAnio, nuevoMes)
  renderizarPanelCalendario()
}

function detectarPresetMesCalendario(anio, mesIndex) {
  const hoyISO = obtenerFechaHoyISO()
  const hoyDt = parsearFechaISOLocal(hoyISO) || new Date()
  if (anio === hoyDt.getFullYear() && mesIndex === hoyDt.getMonth()) {
    return 'MES'
  }
  const mesPasadoDt = new Date(
    hoyDt.getFullYear(),
    hoyDt.getMonth() - 1,
    1,
    12,
    0,
    0,
  )
  if (
    anio === mesPasadoDt.getFullYear() &&
    mesIndex === mesPasadoDt.getMonth()
  ) {
    return 'MES_PASADO'
  }
  return 'MES_OTRO'
}

/**
 * Selecciona un mes específico desde la tira interactiva de 12 meses
 */
async function seleccionarMesCalendario(mesIndex) {
  appState.calendar.currentMonth = mesIndex
  appState.calendar.selectedDateStr = null
  appState.calendar.rangoActivo = false
  appState.calendar.fechaInicio = null
  appState.calendar.fechaFin = null
  appState.calendar.presetActivo = detectarPresetMesCalendario(
    appState.calendar.currentYear,
    mesIndex,
  )

  await verificarYCargarHistoricoParaMes(
    appState.calendar.currentYear,
    mesIndex,
  )
  renderizarPanelCalendario()
}

/**
 * Vuelve al mes actual y abre/enfoca la jornada de hoy
 */
function irAMesActualCalendario() {
  const hoyISO = obtenerFechaHoyISO()
  const hoyDt = parsearFechaISOLocal(hoyISO) || new Date()
  appState.calendar.currentYear = hoyDt.getFullYear()
  appState.calendar.currentMonth = hoyDt.getMonth()
  appState.calendar.rangoActivo = false
  appState.calendar.fechaInicio = null
  appState.calendar.fechaFin = null
  appState.calendar.presetActivo = 'MES'
  appState.calendar.selectedDateStr = hoyISO
  renderizarPanelCalendario()
  abrirDrawerCalendario({ modo: 'dia', fecha: hoyISO, tab: 'TODOS' })
}

/**
 * Selecciona un día del calendario y abre el Slide-Over Drawer con su detalle
 */
function seleccionarDiaCalendario(fechaStr) {
  appState.calendar.selectedDateStr = fechaStr
  abrirDrawerCalendario({ modo: 'dia', fecha: fechaStr, tab: 'TODOS' })
  renderizarPanelCalendario()
}

function limpiarDiaSeleccionadoCalendario() {
  appState.calendar.selectedDateStr = null
  appState.calendar.drawerModo = 'periodo'
  renderizarPanelCalendario()
}

/**
 * Determina si un día de desgloseSemanal corresponde a un registro real
 * (excluye los días de relleno que completan la semana: FUTURO, EN_ESPERA, PENDIENTE, NO_REGISTRADO).
 */
function esJornadaConRegistroReal(d) {
  if (!d) return false

  const estado = String(d.estado || '')
    .trim()
    .toUpperCase()

  const tieneEvidenciaReal = !!(
    d.entrada ||
    d.salida ||
    d.incidencia ||
    (d.horaEntradaReal &&
      String(d.horaEntradaReal).trim() !== '' &&
      d.horaEntradaReal !== '--') ||
    (d.horaSalidaReal &&
      String(d.horaSalidaReal).trim() !== '' &&
      d.horaSalidaReal !== '--')
  )

  if (
    estado === 'FUTURO' ||
    estado === 'EN_ESPERA' ||
    estado === 'PENDIENTE' ||
    estado === 'NO_REGISTRADO' ||
    estado === ''
  ) {
    return tieneEvidenciaReal
  }

  if (estado === 'FERIADO') {
    const hoyISO = obtenerFechaHoyISO()
    if (d.fecha && hoyISO && d.fecha > hoyISO) {
      return tieneEvidenciaReal
    }
    return true
  }

  if (
    estado === 'COMPLETADO' ||
    estado === 'EN_CURSO' ||
    estado === 'FALTA' ||
    estado === 'PERMISO_COMPUTADO'
  ) {
    return true
  }

  return tieneEvidenciaReal
}

/**
 * Recopila todas las jornadas dentro de un rango de fechas [inicioISO, finISO]
 * desde el caché de semanas y la memoria en vivo.
 */
function recopilarJornadasPorRango(inicioISO, finISO) {
  const mapaDias = {}
  if (!inicioISO || !finISO) return mapaDias

  const ini = inicioISO <= finISO ? inicioISO : finISO
  const fin = inicioISO <= finISO ? finISO : inicioISO

  // 1. Recorrer semanas en caché (solo registros reales, sin días de relleno)
  const semanasCache = Object.values(appState.cacheReporteSemanal || {})

  semanasCache.forEach((listaPracticantes) => {
    if (!Array.isArray(listaPracticantes)) return

    listaPracticantes.forEach((p) => {
      if (!p.desgloseSemanal || !Array.isArray(p.desgloseSemanal)) return

      p.desgloseSemanal.forEach((d) => {
        if (!d.fecha || d.fecha < ini || d.fecha > fin) return
        if (!esJornadaConRegistroReal(d)) return

        if (!mapaDias[d.fecha]) {
          mapaDias[d.fecha] = []
        }

        const claveP = p.idPracticante || p.usuario
        const yaExiste = mapaDias[d.fecha].some(
          (item) =>
            (item.practicante.idPracticante || item.practicante.usuario) ===
            claveP,
        )

        if (!yaExiste) {
          mapaDias[d.fecha].push({
            practicante: p,
            dia: d,
          })
        }
      })
    })
  })

  // 2. Sincronizar jornada de hoy en vivo si cae dentro del rango
  const hoyISO = obtenerFechaHoyISO()
  if (hoyISO >= ini && hoyISO <= fin) {
    if (appState.practicantes && appState.practicantes.length > 0) {
      if (!mapaDias[hoyISO]) mapaDias[hoyISO] = []

      appState.practicantes.forEach((p) => {
        const claveP = p.idPracticante || p.usuario
        const idx = mapaDias[hoyISO].findIndex(
          (item) =>
            (item.practicante.idPracticante || item.practicante.usuario) ===
            claveP,
        )

        const tieneRegistroEnVivo = !!(p.entrada || p.salida || p.incidencia)
        const diaEnDesglose = (p.desgloseSemanal || []).find(
          (d) => d.fecha === hoyISO,
        )

        if (tieneRegistroEnVivo) {
          let estadoHoy = 'EN_CURSO'
          if (p.incidencia) {
            estadoHoy =
              p.incidencia.tipo === 'PERMISO_AUTORIZADO' ||
              p.incidencia.tipo === 'DESCANSO_MEDICO'
                ? 'PERMISO_COMPUTADO'
                : 'FALTA'
          } else if (p.entrada && p.salida) {
            estadoHoy = 'COMPLETADO'
          }

          const diaHoyObj = diaEnDesglose
            ? {
                ...diaEnDesglose,
                minutos:
                  p.minutosHoy !== undefined
                    ? p.minutosHoy
                    : diaEnDesglose.minutos || 0,
                estado: estadoHoy,
                horaEntradaReal: p.entrada
                  ? p.entrada.hora
                  : diaEnDesglose.horaEntradaReal || null,
                horaSalidaReal: p.salida
                  ? p.salida.hora
                  : diaEnDesglose.horaSalidaReal || null,
                entrada: p.entrada || diaEnDesglose.entrada || null,
                salida: p.salida || diaEnDesglose.salida || null,
                incidencia: p.incidencia || diaEnDesglose.incidencia || null,
              }
            : {
                fecha: hoyISO,
                diaNombre: 'Hoy',
                minutos: p.minutosHoy || 0,
                estado: estadoHoy,
                horaEntradaReal: p.entrada ? p.entrada.hora : null,
                horaSalidaReal: p.salida ? p.salida.hora : null,
                entrada: p.entrada || null,
                salida: p.salida || null,
                incidencia: p.incidencia || null,
              }

          if (idx >= 0) {
            mapaDias[hoyISO][idx] = { practicante: p, dia: diaHoyObj }
          } else {
            mapaDias[hoyISO].push({ practicante: p, dia: diaHoyObj })
          }
        } else if (diaEnDesglose && esJornadaConRegistroReal(diaEnDesglose)) {
          if (idx >= 0) {
            mapaDias[hoyISO][idx] = { practicante: p, dia: diaEnDesglose }
          } else {
            mapaDias[hoyISO].push({ practicante: p, dia: diaEnDesglose })
          }
        } else if (idx >= 0) {
          // Si se anuló la marcación de hoy en vivo, remover del calendario
          mapaDias[hoyISO].splice(idx, 1)
        }
      })

      if (mapaDias[hoyISO].length === 0) {
        delete mapaDias[hoyISO]
      }
    }
  }

  return mapaDias
}

/**
 * Recopila todas las jornadas de un mes desde el caché de semanas y la memoria en vivo
 */
function recopilarJornadasMes(anio, mesIndex) {
  const { inicio, fin } = obtenerRangoMesISO(anio, mesIndex)
  return recopilarJornadasPorRango(inicio, fin)
}

/**
 * Obtiene la lista ordenada de Sedes / Oficinas disponibles en todo el sistema
 */
function obtenerSedesDisponibles() {
  const setSedes = new Set()
  if (Array.isArray(appState.practicantes)) {
    appState.practicantes.forEach((p) => {
      if (p.oficina && String(p.oficina).trim()) {
        setSedes.add(String(p.oficina).trim())
      }
    })
  }
  const supervisoresOficina = obtenerSupervisoresDeMiOficina()
  if (Array.isArray(supervisoresOficina)) {
    supervisoresOficina.forEach((s) => {
      if (s.oficina && String(s.oficina).trim()) {
        setSedes.add(String(s.oficina).trim())
      }
    })
  }
  const semanas = Object.values(appState.cacheReporteSemanal || {})
  semanas.forEach((lista) => {
    if (Array.isArray(lista)) {
      lista.forEach((p) => {
        if (p.oficina && String(p.oficina).trim()) {
          setSedes.add(String(p.oficina).trim())
        }
      })
    }
  })
  return Array.from(setSedes).sort((a, b) =>
    a.localeCompare(b, 'es', { sensitivity: 'base' }),
  )
}

/**
 * Clasificador unificado de Estado para filtros del Calendario
 */
function determinarEstadoFiltro(dia, practicante) {
  if (!dia) return 'OTRO'
  const estado = String(dia.estado || '').toUpperCase()

  if (estado === 'FERIADO') return 'FERIADO'
  if (
    estado === 'PERMISO_COMPUTADO' ||
    (dia.incidencia && dia.incidencia.tipo !== 'FALTA')
  ) {
    return 'PERMISO'
  }
  if (
    estado === 'FALTA' ||
    (dia.incidencia && dia.incidencia.tipo === 'FALTA')
  ) {
    return 'FALTA'
  }
  if (estado === 'EN_CURSO') return 'EN_CURSO'

  const punt = dia.puntualidad || obtenerPuntualidad(dia, practicante, 5)
  if (punt && punt.nivel === 'rojo') return 'TARDE'
  if (punt && punt.nivel === 'naranja') return 'TOLERANCIA'
  if (punt && punt.nivel === 'verde') return 'A_TIEMPO'
  if (estado === 'COMPLETADO') return 'A_TIEMPO'

  return 'OTRO'
}

/**
 * Configuración de etiquetas y opciones de Estados para el Calendario
 */
const CONFIG_ESTADOS_CALENDARIO = [
  {
    key: 'TODOS',
    label: 'Todos',
    selectLabel: 'Todos los Estados',
    siempreEnChips: true,
  },
  {
    key: 'A_TIEMPO',
    label: 'A tiempo',
    selectLabel: 'A Tiempo (Temprano)',
    siempreEnChips: true,
  },
  {
    key: 'TOLERANCIA',
    label: 'Tolerancia',
    selectLabel: 'Con Tolerancia',
    siempreEnChips: false,
  },
  {
    key: 'TARDE',
    label: 'Tardanzas',
    selectLabel: 'Tardanzas',
    siempreEnChips: true,
  },
  {
    key: 'FALTA',
    label: 'Faltas',
    selectLabel: 'Faltas / Inasistencias',
    siempreEnChips: true,
  },
  {
    key: 'PERMISO',
    label: 'Permisos',
    selectLabel: 'Permisos / Descansos',
    siempreEnChips: true,
  },
  {
    key: 'FERIADO',
    label: 'Feriados',
    selectLabel: 'Feriados',
    siempreEnChips: false,
  },
  {
    key: 'EN_CURSO',
    label: 'En curso',
    selectLabel: 'Jornadas En Curso',
    siempreEnChips: false,
  },
]

/**
 * Puebla dinámicamente las opciones del selector de Sede / Oficina
 */
function poblarSelectorSedesCalendario(mapaJornadasMes = {}) {
  const selSede = document.getElementById('filtro-cal-sede')
  if (!selSede) return

  const valorActual = (appState.calendar.filtroSede || 'TODAS').toUpperCase()
  const sedes = obtenerSedesDisponibles()

  // Contar registros por sede en el mes actual (respetando filtro de supervisor si está activo)
  const filtroSup = (appState.filtroSupervisor || 'TODOS').trim().toLowerCase()
  const conteoSedes = {}
  let totalMesSedes = 0

  Object.values(mapaJornadasMes).forEach((jornadasDia) => {
    if (!Array.isArray(jornadasDia)) return
    jornadasDia.forEach(({ practicante: p }) => {
      if (filtroSup !== 'todos') {
        const pSupId = String(p.supervisor || '')
          .trim()
          .toLowerCase()
        const pSupNom = String(p.supervisorNombre || '')
          .trim()
          .toLowerCase()
        const pSupAsig = String(p.supervisorAsignado || '')
          .trim()
          .toLowerCase()
        const coincide =
          pSupId === filtroSup ||
          pSupNom === filtroSup ||
          pSupAsig === filtroSup ||
          (p.supervisor &&
            String(p.supervisor).toLowerCase().includes(filtroSup))
        if (!coincide) return
      }
      totalMesSedes++
      const ofiNorm = (p.oficina || 'General').trim().toUpperCase()
      conteoSedes[ofiNorm] = (conteoSedes[ofiNorm] || 0) + 1
    })
  })

  let html = `<option value="TODAS">Todas las Sedes (${totalMesSedes})</option>`
  sedes.forEach((sede) => {
    const key = sede.toUpperCase()
    const cnt = conteoSedes[key] || 0
    html += `<option value="${key}">${sede} (${cnt})</option>`
  })

  selSede.innerHTML = html

  if (
    valorActual === 'TODAS' ||
    sedes.some((s) => s.toUpperCase() === valorActual)
  ) {
    selSede.value = valorActual
  } else {
    selSede.value = 'TODAS'
    appState.calendar.filtroSede = 'TODAS'
  }

  // Ocultar selector de Sede si solo hay 1 sede y no hay filtro activo (reduce ruido visual)
  const sedeWrap = document.getElementById('cal-sede-filter-wrap')
  if (sedeWrap) {
    if (sedes.length > 1 || appState.calendar.filtroSede !== 'TODAS') {
      sedeWrap.classList.remove('hidden')
    } else {
      sedeWrap.classList.add('hidden')
    }
  }
}

/**
 * Puebla dinámicamente el selector de Estado y sus Tags (Chips) con conteos en tiempo real
 */
function actualizarFiltrosYChipsEstadoCalendario(mapaJornadasMes = {}) {
  const selEstado = document.getElementById('filtro-cal-estado')
  const contenedorChips = document.getElementById('cal-chips-estado')
  if (!selEstado && !contenedorChips) return

  const filtroSup = (appState.filtroSupervisor || 'TODOS').trim().toLowerCase()
  const filtroSede = (appState.calendar.filtroSede || 'TODAS')
    .trim()
    .toUpperCase()
  const valorActual = appState.calendar.filtroEstado || 'TODOS'

  // Contar estados en las jornadas del mes que coinciden con Sede y Supervisor
  const conteoEstados = {}
  let totalJornadasMes = 0

  Object.values(mapaJornadasMes).forEach((jornadasDia) => {
    if (!Array.isArray(jornadasDia)) return
    jornadasDia.forEach(({ practicante: p, dia: d }) => {
      // Filtro supervisor
      if (filtroSup !== 'todos') {
        const pSupId = String(p.supervisor || '')
          .trim()
          .toLowerCase()
        const pSupNom = String(p.supervisorNombre || '')
          .trim()
          .toLowerCase()
        const pSupAsig = String(p.supervisorAsignado || '')
          .trim()
          .toLowerCase()
        const coincide =
          pSupId === filtroSup ||
          pSupNom === filtroSup ||
          pSupAsig === filtroSup ||
          (p.supervisor &&
            String(p.supervisor).toLowerCase().includes(filtroSup))
        if (!coincide) return
      }

      // Filtro sede
      if (filtroSede !== 'TODAS') {
        const ofi = String(p.oficina || '').toUpperCase()
        if (ofi !== filtroSede && !ofi.includes(filtroSede)) return
      }

      totalJornadasMes++
      const est = determinarEstadoFiltro(d, p)
      conteoEstados[est] = (conteoEstados[est] || 0) + 1
    })
  })

  // 1. Poblar Select de Estados dinámicamente
  if (selEstado) {
    let htmlSelect = `<option value="TODOS">Todos los Estados (${totalJornadasMes})</option>`
    CONFIG_ESTADOS_CALENDARIO.forEach(({ key, selectLabel }) => {
      if (key === 'TODOS') return
      const cnt = conteoEstados[key] || 0
      htmlSelect += `<option value="${key}">${selectLabel} (${cnt})</option>`
    })
    selEstado.innerHTML = htmlSelect
    selEstado.value = valorActual
  }

  // 2. Poblar Tags / Chips interactivos dinámicamente
  if (contenedorChips) {
    let htmlChips = ''
    CONFIG_ESTADOS_CALENDARIO.forEach(({ key, label, siempreEnChips }) => {
      const cnt = key === 'TODOS' ? totalJornadasMes : conteoEstados[key] || 0
      if (siempreEnChips || cnt > 0 || valorActual === key) {
        const isActive = valorActual === key
        htmlChips += `
          <button
            type="button"
            class="chip-btn ${isActive ? 'active' : ''}"
            data-estado="${key}"
            onclick="seleccionarChipEstadoCalendario('${key}')"
            title="${label}: ${cnt} registros"
          >
            ${label} <span class="chip-count">(${cnt})</span>
          </button>
        `
      }
    })
    contenedorChips.innerHTML = htmlChips
  }
}

/**
 * Helper para obtener la clave normalizada única de un practicante
 */
function obtenerClavePracticante(p) {
  if (!p) return ''
  return String(p.idPracticante || p.usuario || p.nombre || '')
    .trim()
    .toLowerCase()
}

/**
 * Filtra las jornadas según los filtros de supervisor, sede, estado, texto y drill-down
 */
function filtrarJornadas(jornadas, opciones = {}) {
  if (!Array.isArray(jornadas)) return []

  const ignorarEstado = !!opciones.ignorarEstado
  const ignorarDrilldown = !!opciones.ignorarDrilldown

  const filtroSup = (appState.filtroSupervisor || 'TODOS').trim().toLowerCase()
  const filtroSede = (appState.calendar.filtroSede || 'TODAS')
    .trim()
    .toUpperCase()
  const filtroEst = (appState.calendar.filtroEstado || 'TODOS')
    .trim()
    .toUpperCase()
  const filtroTxt = (appState.filtroTextoPracticante || '').trim().toLowerCase()
  const drilldownId = (appState.calendar.drilldownPracticanteId || '')
    .trim()
    .toLowerCase()

  return jornadas.filter(({ practicante: p, dia: d }) => {
    // 0. Filtro Drill-down (practicante seleccionado desde tabla resumen)
    if (!ignorarDrilldown && drilldownId) {
      const claveP = obtenerClavePracticante(p)
      const pId = String(p.idPracticante || '')
        .trim()
        .toLowerCase()
      const pUsr = String(p.usuario || '')
        .trim()
        .toLowerCase()
      const coincideDrill =
        claveP === drilldownId || pId === drilldownId || pUsr === drilldownId
      if (!coincideDrill) return false
    }

    // 1. Filtro Supervisor
    if (appState.esAdmin && filtroSup !== 'todos') {
      const pSupId = String(p.supervisor || '')
        .trim()
        .toLowerCase()
      const pSupNom = String(p.supervisorNombre || '')
        .trim()
        .toLowerCase()
      const pSupAsig = String(p.supervisorAsignado || '')
        .trim()
        .toLowerCase()
      const coincide =
        pSupId === filtroSup ||
        pSupNom === filtroSup ||
        pSupAsig === filtroSup ||
        (p.supervisor && String(p.supervisor).toLowerCase().includes(filtroSup))
      if (!coincide) return false
    }

    // 2. Filtro Sede / Oficina
    if (filtroSede !== 'TODAS') {
      const ofi = String(p.oficina || '').toUpperCase()
      if (ofi !== filtroSede && !ofi.includes(filtroSede)) return false
    }

    // 3. Filtro Estado / Incidencia (Unificado y dinámico)
    if (!ignorarEstado && filtroEst !== 'TODOS') {
      const estItem = determinarEstadoFiltro(d, p)
      if (filtroEst !== estItem) return false
    }

    // 4. Filtro Texto de Búsqueda
    if (filtroTxt) {
      const nom = String(p.nombre || '').toLowerCase()
      const usr = String(p.usuario || '').toLowerCase()
      const id = String(p.idPracticante || '').toLowerCase()
      const sup = String(p.supervisorNombre || p.supervisor || '').toLowerCase()
      const ofi = String(p.oficina || '').toLowerCase()
      const coincide =
        nom.includes(filtroTxt) ||
        usr.includes(filtroTxt) ||
        id.includes(filtroTxt) ||
        sup.includes(filtroTxt) ||
        ofi.includes(filtroTxt)
      if (!coincide) return false
    }

    return true
  })
}

function actualizarIndicadorDrilldownCalendario() {
  const pill = document.getElementById('cal-drilldown-pill')
  const nombreEl = document.getElementById('cal-drilldown-nombre')
  const btnTableClear = document.getElementById('btn-cal-clear-drilldown-table')

  const activo = !!appState.calendar.drilldownPracticanteId
  if (pill) {
    if (activo) {
      pill.classList.remove('hidden')
      if (nombreEl) {
        nombreEl.textContent =
          appState.calendar.drilldownPracticanteNombre ||
          appState.calendar.drilldownPracticanteId
      }
    } else {
      pill.classList.add('hidden')
    }
  }
  if (btnTableClear) {
    if (activo) btnTableClear.classList.remove('hidden')
    else btnTableClear.classList.add('hidden')
  }
}

const PALETA_PASTEL_8 = [
  'sky',
  'teal',
  'indigo',
  'violet',
  'emerald',
  'cyan',
  'blue',
  'purple',
]

function obtenerColorPastelDeterministico(clave) {
  const txt = String(clave || 'general')
    .trim()
    .toLowerCase()
  let hash = 0
  for (let i = 0; i < txt.length; i++) {
    hash = (hash * 31 + txt.charCodeAt(i)) >>> 0
  }
  return PALETA_PASTEL_8[hash % PALETA_PASTEL_8.length]
}

function renderizarPillPastel(texto, titulo = '') {
  const label = String(texto || 'General').trim()
  const color = obtenerColorPastelDeterministico(label)
  const safeTitle = escaparAttrJS(titulo || label)
  return `<span class="pastel-pill pastel-${color}" title="${safeTitle}"><span class="pastel-dot"></span><span class="pastel-pill-text">${label}</span></span>`
}

function formatearFechaLargaCalendario(isoStr) {
  const dt = parsearFechaISOLocal(isoStr)
  if (!dt) return isoStr || '--'
  const diasLargos = [
    'Domingo',
    'Lunes',
    'Martes',
    'Miércoles',
    'Jueves',
    'Viernes',
    'Sábado',
  ]
  const diaNom = diasLargos[dt.getDay()]
  const mesNom = MESES_NOMBRES[dt.getMonth()].toLowerCase()
  return `${diaNom}, ${dt.getDate()} de ${mesNom} de ${dt.getFullYear()}`
}

function poblarSelectorSupervisorCalendario() {
  const sel = document.getElementById('filtro-cal-supervisor')
  if (!sel) return
  const supervisores = obtenerSupervisoresDeMiOficina()
  const valorActual = appState.filtroSupervisor || 'TODOS'

  let html = '<option value="TODOS">Todos los supervisores</option>'
  supervisores.forEach((s) => {
    const val = s.idSupervisor || s.usuario
    const nombre = s.nombre || s.usuario
    const cant = contarPracticantesDeSupervisor(s)
    html += `<option value="${escaparAttrJS(val)}">${nombre}${cant > 0 ? ` (${cant})` : ''}</option>`
  })
  sel.innerHTML = html
  const existe =
    valorActual === 'TODOS' ||
    supervisores.some((s) => (s.idSupervisor || s.usuario) === valorActual)
  sel.value = existe ? valorActual : 'TODOS'
}

function cambiarSupervisorDesdeCalendario(nuevoVal) {
  cambiarFiltroSupervisor(nuevoVal || 'TODOS')
}

function renderizarBarraContextoCalendario(periodo, totalFiltradas) {
  const cont = document.getElementById('cal-context-pills')
  if (!cont) return

  const pills = []
  pills.push(
    `<span class="cal-ctx-pill ctx-blue">${periodo.etiqueta} · ${totalFiltradas} ${totalFiltradas === 1 ? 'registro' : 'registros'}</span>`,
  )

  if (appState.filtroSupervisor && appState.filtroSupervisor !== 'TODOS') {
    const supObj = obtenerSupervisoresDeMiOficina().find(
      (s) =>
        s.idSupervisor === appState.filtroSupervisor ||
        s.usuario === appState.filtroSupervisor,
    )
    const nomSup = supObj ? supObj.nombre : appState.filtroSupervisor
    pills.push(
      `<span class="cal-ctx-pill ctx-teal">Supervisor: ${nomSup}<button type="button" class="cal-ctx-pill-clear" onclick="cambiarSupervisorDesdeCalendario('TODOS')" title="Quitar filtro de supervisor">✕</button></span>`,
    )
  }

  if (
    appState.calendar.filtroSede &&
    appState.calendar.filtroSede !== 'TODAS'
  ) {
    pills.push(
      `<span class="cal-ctx-pill">Sede: ${appState.calendar.filtroSede}<button type="button" class="cal-ctx-pill-clear" onclick="appState.calendar.filtroSede='TODAS';renderizarPanelCalendario()" title="Quitar filtro de sede">✕</button></span>`,
    )
  }

  if (
    appState.calendar.filtroEstado &&
    appState.calendar.filtroEstado !== 'TODOS'
  ) {
    const cfg = CONFIG_ESTADOS_CALENDARIO.find(
      (c) => c.key === appState.calendar.filtroEstado,
    )
    const etiq = cfg ? cfg.label : appState.calendar.filtroEstado
    const cls =
      appState.calendar.filtroEstado === 'TARDE' ||
      appState.calendar.filtroEstado === 'FALTA'
        ? 'ctx-rose'
        : 'ctx-blue'
    pills.push(
      `<span class="cal-ctx-pill ${cls}">Estado: ${etiq}<button type="button" class="cal-ctx-pill-clear" onclick="seleccionarChipEstadoCalendario('TODOS')" title="Quitar filtro de estado">✕</button></span>`,
    )
  }

  if (appState.calendar.drilldownPracticanteId) {
    const nom =
      appState.calendar.drilldownPracticanteNombre ||
      appState.calendar.drilldownPracticanteId
    pills.push(
      `<span class="cal-ctx-pill ctx-blue">Enfocando: ${nom}<button type="button" class="cal-ctx-pill-clear" onclick="limpiarDrilldownCalendario()" title="Ver todos los practicantes">✕</button></span>`,
    )
  }

  cont.innerHTML = pills.join('')
}

function renderizarKPIsCalendario(
  mapaJornadasPeriodo,
  mapaJornadasFiltradas,
  periodo,
) {
  const diasHabiles = contarDiasHabilesTranscurridos(
    periodo.inicio,
    periodo.fin,
  )

  let totalJornadas = 0
  let aTiempoPuro = 0
  let tolerancia = 0
  let tardanzas = 0
  let faltas = 0
  let permisos = 0
  let feriados = 0
  let enCurso = 0
  let subtotalMinutos = 0

  Object.values(mapaJornadasFiltradas || {}).forEach((lista) => {
    if (!Array.isArray(lista)) return
    lista.forEach(({ practicante: p, dia: d }) => {
      totalJornadas++
      const est = String(d.estado || '').toUpperCase()
      if (est === 'FERIADO') {
        feriados++
        subtotalMinutos += Number(d.minutos || 0)
      } else if (
        est === 'PERMISO_COMPUTADO' ||
        (d.incidencia && d.incidencia.tipo !== 'FALTA')
      ) {
        permisos++
        subtotalMinutos += Number(d.minutos || 0)
      } else if (est === 'FALTA') {
        faltas++
      } else if (est === 'EN_CURSO') {
        enCurso++
        const punt = d.puntualidad || obtenerPuntualidad(d, p, 5)
        if (punt && punt.nivel === 'rojo') tardanzas++
        else if (punt && punt.nivel === 'naranja') tolerancia++
        else if (d.horaEntradaReal || d.entrada) aTiempoPuro++
      } else if (est === 'COMPLETADO' || d.horaEntradaReal || d.entrada) {
        const punt = d.puntualidad || obtenerPuntualidad(d, p, 5)
        if (punt && punt.nivel === 'rojo') tardanzas++
        else if (punt && punt.nivel === 'naranja') tolerancia++
        else aTiempoPuro++
        if (est === 'COMPLETADO') {
          subtotalMinutos += Number(d.minutos || 0)
        }
      }
    })
  })

  // Calcular meta acumulada para los practicantes visibles según filtros activos
  const practicantesBase = new Map()
  const drillId = (appState.calendar.drilldownPracticanteId || '')
    .trim()
    .toLowerCase()
  const registrarMetaP = (p) => {
    if (!p || !cumpleFiltrosBasePracticanteCalendario(p)) return
    const clave = obtenerClavePracticante(p)
    if (!clave) return
    if (drillId && clave !== drillId) return
    if (!practicantesBase.has(clave)) {
      practicantesBase.set(clave, Number(p.metaDiariaMinutos) || 240)
    }
  }
  ;(appState.practicantes || []).forEach(registrarMetaP)
  Object.values(mapaJornadasPeriodo || {}).forEach((lista) => {
    ;(lista || []).forEach(({ practicante: p }) => registrarMetaP(p))
  })
  let metaTotalMin = 0
  practicantesBase.forEach((metaDiaria) => {
    metaTotalMin += diasHabiles * metaDiaria
  })

  const aTiempoTotal = aTiempoPuro + tolerancia
  const evaluablesPuntualidad = aTiempoTotal + tardanzas
  const pctPuntualidad =
    evaluablesPuntualidad > 0
      ? Math.round((aTiempoTotal / evaluablesPuntualidad) * 100)
      : 0
  const totalAlertas = tardanzas + faltas
  const balanceMin = subtotalMinutos - metaTotalMin

  // KPI 1: Jornadas registradas
  const elTotVal = document.getElementById('cal-kpi-total-val')
  const elTotSub = document.getElementById('cal-kpi-total-sub')
  const elTotFoot = document.getElementById('cal-kpi-total-foot')
  const elTipTot = document.getElementById('cal-kpi-tip-total')
  if (elTotVal) elTotVal.textContent = totalJornadas
  if (elTotSub) {
    elTotSub.textContent =
      enCurso > 0
        ? `${enCurso} en curso`
        : `${diasHabiles} ${diasHabiles === 1 ? 'día hábil' : 'días hábiles'}`
  }
  if (elTotFoot) {
    const extraPerm =
      permisos + feriados > 0
        ? `${permisos} permisos · ${feriados} feriados`
        : `${practicantesBase.size} ${practicantesBase.size === 1 ? 'practicante en alcance' : 'practicantes en alcance'}`
    elTotFoot.textContent = extraPerm
  }
  if (elTipTot) {
    elTipTot.innerHTML = `<strong>¿Qué mide este número?</strong><p>Suma todas las jornadas con actividad real en el período (${totalJornadas} en ${diasHabiles} ${diasHabiles === 1 ? 'día hábil transcurrido' : 'días hábiles transcurridos'}). Haz clic para abrir el listado completo.</p>`
  }

  // KPI 2: Puntualidad (A Tiempo)
  const elPuntVal = document.getElementById('cal-kpi-puntualidad-val')
  const elPuntSub = document.getElementById('cal-kpi-puntualidad-sub')
  const elPuntFoot = document.getElementById('cal-kpi-puntualidad-foot')
  const elTipPunt = document.getElementById('cal-kpi-tip-puntualidad')
  if (elPuntVal) {
    elPuntVal.textContent =
      evaluablesPuntualidad > 0 ? `${pctPuntualidad}%` : '—'
  }
  if (elPuntSub) {
    elPuntSub.textContent = `${aTiempoTotal} a tiempo`
  }
  if (elPuntFoot) {
    elPuntFoot.textContent =
      tolerancia > 0
        ? `${aTiempoPuro} exactas · ${tolerancia} en tolerancia`
        : `${aTiempoPuro} entradas exactas`
  }
  if (elTipPunt) {
    elTipPunt.innerHTML = `<strong>¿Cómo se calcula?</strong><p>${aTiempoTotal} de ${evaluablesPuntualidad} entradas marcadas llegaron puntualmente (${aTiempoPuro} exactas y ${tolerancia} dentro de los 5 min de tolerancia). Haz clic para verlas en el panel lateral.</p>`
  }

  // KPI 3: Tardanzas y Faltas
  const elAlertVal = document.getElementById('cal-kpi-alertas-val')
  const elAlertSub = document.getElementById('cal-kpi-alertas-sub')
  const elAlertFoot = document.getElementById('cal-kpi-alertas-foot')
  const elTipAlert = document.getElementById('cal-kpi-tip-alertas')
  if (elAlertVal) elAlertVal.textContent = totalAlertas
  if (elAlertSub) {
    elAlertSub.textContent = `${tardanzas} tarde · ${faltas} faltas`
    elAlertSub.className = `cal-kpi-delta ${totalAlertas > 0 ? 'delta-rose' : 'delta-teal'}`
  }
  if (elAlertFoot) {
    elAlertFoot.textContent =
      totalAlertas > 0
        ? 'Clic para revisar cada incidencia'
        : 'Sin tardanzas ni faltas en el período'
  }
  if (elTipAlert) {
    elTipAlert.innerHTML = `<strong>¿Qué incluye?</strong><p>Agrupa ${tardanzas} ${tardanzas === 1 ? 'llegada tarde' : 'llegadas tarde'} (más de 5 min) y ${faltas} ${faltas === 1 ? 'falta' : 'faltas'} sin permiso autorizado. Haz clic para revisarlas al instante.</p>`
  }

  // KPI 4: Horas Computadas vs Meta
  const elHrsVal = document.getElementById('cal-kpi-horas-val')
  const elHrsSub = document.getElementById('cal-kpi-horas-sub')
  const elHrsFoot = document.getElementById('cal-kpi-horas-foot')
  const elTipHrs = document.getElementById('cal-kpi-tip-horas')
  if (elHrsVal) elHrsVal.textContent = formatearMinutos(subtotalMinutos)
  if (elHrsSub) {
    if (balanceMin > 0) {
      elHrsSub.textContent = `+${formatearMinutos(balanceMin)}`
      elHrsSub.className = 'cal-kpi-delta delta-teal'
    } else if (balanceMin < 0) {
      elHrsSub.textContent = formatearMinutos(balanceMin)
      elHrsSub.className = 'cal-kpi-delta delta-rose'
    } else {
      elHrsSub.textContent = 'Al día'
      elHrsSub.className = 'cal-kpi-delta delta-slate'
    }
  }
  if (elHrsFoot) {
    const pctMeta =
      metaTotalMin > 0 ? Math.round((subtotalMinutos / metaTotalMin) * 100) : 0
    elHrsFoot.textContent = `Meta: ${formatearMinutos(metaTotalMin)}${metaTotalMin > 0 ? ` (${pctMeta}%)` : ''}`
  }
  if (elTipHrs) {
    elTipHrs.innerHTML = `<strong>¿Cómo se calcula?</strong><p>Suma las horas completadas más permisos autorizados y feriados (${formatearMinutos(subtotalMinutos)}) frente a la meta de ${diasHabiles} días hábiles (${formatearMinutos(metaTotalMin)}). Haz clic para ir al resumen por practicante.</p>`
  }
}

function enfocarTablaResumenCalendario() {
  const sec = document.getElementById('cal-summary-section')
  if (!sec) return
  sec.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/**
 * Renderiza la vista completa del panel del calendario
 */
function renderizarPanelCalendario() {
  if (!appState.esAdmin) return

  const { currentYear, currentMonth, selectedDateStr } = appState.calendar
  const periodo = obtenerPeriodoActivoCalendario()

  // 1. Controles de rango, supervisor y encabezados del calendario
  sincronizarControlesRangoCalendario()
  poblarSelectorSupervisorCalendario()
  actualizarIndicadorDrilldownCalendario()

  const elMonthName = document.getElementById('cal-month-name')
  const elYearText = document.getElementById('cal-year-text')
  const elBadgeCount = document.getElementById('cal-month-count-badge')

  if (elMonthName) elMonthName.textContent = MESES_NOMBRES[currentMonth]
  if (elYearText) elYearText.textContent = currentYear

  // 2. Recopilar jornadas del periodo activo (rango personalizado o mes completo)
  const mapaJornadasPeriodo = recopilarJornadasPorRango(
    periodo.inicio,
    periodo.fin,
  )

  // 3. Poblar y sincronizar dinámicamente Sede (oculta si hay <= 1)
  poblarSelectorSedesCalendario(mapaJornadasPeriodo)
  actualizarFiltrosYChipsEstadoCalendario(mapaJornadasPeriodo)

  // 4. Mostrar u ocultar botón de restablecer filtros
  const hayFiltrosActivos =
    appState.calendar.presetActivo !== 'SEMANA' ||
    !!appState.calendar.selectedDateStr ||
    !!appState.calendar.drilldownPracticanteId ||
    appState.calendar.filtroSede !== 'TODAS' ||
    appState.calendar.filtroEstado !== 'TODOS' ||
    (appState.filtroTextoPracticante &&
      appState.filtroTextoPracticante !== '') ||
    (appState.filtroSupervisor && appState.filtroSupervisor !== 'TODOS')

  const btnReset = document.getElementById('btn-reset-cal-filtros')
  if (btnReset) {
    btnReset.classList.toggle('hidden', !hayFiltrosActivos)
  }

  // 5. Aplicar filtros a las jornadas del periodo activo
  let totalJornadasPeriodoFiltradas = 0
  const mapaJornadasFiltradas = {}

  Object.keys(mapaJornadasPeriodo).forEach((fecha) => {
    const listaFiltrada = filtrarJornadas(mapaJornadasPeriodo[fecha])
    mapaJornadasFiltradas[fecha] = listaFiltrada
    totalJornadasPeriodoFiltradas += listaFiltrada.length
  })

  if (elBadgeCount) {
    elBadgeCount.textContent = `${totalJornadasPeriodoFiltradas} ${totalJornadasPeriodoFiltradas === 1 ? 'jornada' : 'jornadas'}`
  }
  const elDrawerBtnCnt = document.getElementById('cal-open-drawer-count')
  if (elDrawerBtnCnt) {
    elDrawerBtnCnt.textContent = totalJornadasPeriodoFiltradas
  }

  // 6. Barra de contexto activo y 4 Tarjetas KPI clicables
  renderizarBarraContextoCalendario(periodo, totalJornadasPeriodoFiltradas)
  renderizarKPIsCalendario(mapaJornadasPeriodo, mapaJornadasFiltradas, periodo)

  // 7. Tira interactiva de 12 meses
  renderizarTiraMeses(currentYear, currentMonth)

  // 8. Grilla mensual de días a ancho completo
  renderizarGrillaDiasCalendario(
    currentYear,
    currentMonth,
    mapaJornadasFiltradas,
    selectedDateStr,
    periodo,
  )

  // 9. Actualizar Slide-Over Drawer si está abierto (o sincronizar encabezados)
  if (appState.calendar.drawerAbierto) {
    renderizarListaCostadoCalendario(mapaJornadasFiltradas, periodo)
  }

  // 10. Tabla resumen consolidada por practicante (con sub-tabla inline)
  renderizarTablaResumenCalendario(mapaJornadasPeriodo, periodo)

  // 11. Si el modal de Reporte de Descuentos está abierto, actualizarlo en vivo
  if (appState.reporteDescuentos && appState.reporteDescuentos.abierto) {
    renderizarModalReporteDescuentos()
  }
}

/**
 * Renderiza la tira interactiva de 12 meses
 */
function renderizarTiraMeses(currentYear, currentMonth) {
  const stripEl = document.getElementById('cal-months-strip')
  if (!stripEl) return

  const seenByMonth = Array.from({ length: 12 }, () => new Set())
  const semanasCache = Object.values(appState.cacheReporteSemanal || {})

  semanasCache.forEach((listaPracticantes) => {
    if (!Array.isArray(listaPracticantes)) return
    listaPracticantes.forEach((p) => {
      if (!p.desgloseSemanal) return
      const claveP = p.idPracticante || p.usuario
      p.desgloseSemanal.forEach((d) => {
        if (!d.fecha || !esJornadaConRegistroReal(d)) return
        const partes = d.fecha.split('-')
        const y = parseInt(partes[0], 10)
        const m = parseInt(partes[1], 10) - 1
        if (y === currentYear && m >= 0 && m < 12) {
          seenByMonth[m].add(`${d.fecha}|${claveP}`)
        }
      })
    })
  })

  // Sincronizar registros reales de hoy en vivo
  const hoy = new Date()
  if (
    hoy.getFullYear() === currentYear &&
    Array.isArray(appState.practicantes)
  ) {
    const hoyMes = hoy.getMonth()
    const hoyISO = obtenerFechaHoyISO()
    appState.practicantes.forEach((p) => {
      const claveP = p.idPracticante || p.usuario
      const keyHoy = `${hoyISO}|${claveP}`
      const tieneRegistroEnVivo = !!(p.entrada || p.salida || p.incidencia)
      const diaEnDesglose = (p.desgloseSemanal || []).find(
        (d) => d.fecha === hoyISO,
      )
      if (
        tieneRegistroEnVivo ||
        (diaEnDesglose && esJornadaConRegistroReal(diaEnDesglose))
      ) {
        seenByMonth[hoyMes].add(keyHoy)
      } else {
        seenByMonth[hoyMes].delete(keyHoy)
      }
    })
  }

  const countsByMonth = seenByMonth.map((setMes) => setMes.size)

  stripEl.innerHTML = MESES_CORTOS.map((mesCorto, idx) => {
    const isActive = idx === currentMonth
    const count = countsByMonth[idx]
    const hasData = count > 0

    return `
      <button
        type="button"
        class="cal-month-pill ${isActive ? 'active' : ''} ${hasData ? 'has-data' : ''}"
        onclick="seleccionarMesCalendario(${idx})"
        title="${MESES_NOMBRES[idx]} ${currentYear}: ${count > 0 ? `${count} jornadas registradas` : 'Sin registros en caché'}"
      >
        ${hasData ? '<span class="pill-dot"></span>' : ''}
        ${mesCorto}${count > 0 ? ` (${count})` : ''}
      </button>
    `
  }).join('')
}

/**
 * Renderiza la grilla mensual de días con sus dots de estado y tooltip nube
 */
function renderizarGrillaDiasCalendario(
  currentYear,
  currentMonth,
  mapaJornadasFiltradas,
  selectedDateStr,
  periodo,
) {
  const daysGridEl = document.getElementById('calendar-days-grid')
  if (!daysGridEl) return

  const hoyISO = obtenerFechaHoyISO()

  // Alineación semanal (Lunes = 0 .. Domingo = 6)
  const primerDiaSemana = new Date(currentYear, currentMonth, 1).getDay()
  const offsetLunes = (primerDiaSemana + 6) % 7
  const totalDiasEnMes = new Date(currentYear, currentMonth + 1, 0).getDate()
  const diasMesAnterior = new Date(currentYear, currentMonth, 0).getDate()

  let htmlDays = ''

  // Celdas de relleno del mes anterior
  for (let i = offsetLunes - 1; i >= 0; i--) {
    const dNum = diasMesAnterior - i
    htmlDays += `
      <div class="cal-day-cell other-month">
        <div class="day-header">
          <span class="day-number">${dNum}</span>
        </div>
      </div>
    `
  }

  // Días del mes actual
  for (let dia = 1; dia <= totalDiasEnMes; dia++) {
    const diaPad = String(dia).padStart(2, '0')
    const mesPad = String(currentMonth + 1).padStart(2, '0')
    const fechaCompletaStr = `${currentYear}-${mesPad}-${diaPad}`

    const jornadasDia = mapaJornadasFiltradas[fechaCompletaStr] || []
    const hasData = jornadasDia.length > 0
    const isSelected = selectedDateStr === fechaCompletaStr
    const isToday = fechaCompletaStr === hoyISO

    const esRango = !!(periodo && periodo.esRangoPersonalizado)
    const isInRange =
      esRango &&
      fechaCompletaStr >= periodo.inicio &&
      fechaCompletaStr <= periodo.fin
    const isRangeStart = esRango && fechaCompletaStr === periodo.inicio
    const isRangeEnd = esRango && fechaCompletaStr === periodo.fin
    const isOutOfRange = esRango && !isInRange

    let aTiempoCount = 0
    let toleranciaCount = 0
    let tardeCount = 0
    let faltaCount = 0
    let permisoCount = 0
    let feriadoCount = 0
    let enCursoCount = 0
    const conteoSedesDia = {}

    jornadasDia.forEach(({ practicante: p, dia: d }) => {
      const estado = String(d.estado || '').toUpperCase()
      const puntObj = d.puntualidad || obtenerPuntualidad(d, p, 5)
      const puntNivel = puntObj?.nivel || ''
      const ofi = (p.oficina || 'General').trim()
      conteoSedesDia[ofi] = (conteoSedesDia[ofi] || 0) + 1

      if (estado === 'FERIADO') {
        feriadoCount++
      } else if (
        estado === 'PERMISO_COMPUTADO' ||
        (d.incidencia && d.incidencia.tipo !== 'FALTA')
      ) {
        permisoCount++
      } else if (estado === 'FALTA') {
        faltaCount++
      } else if (estado === 'EN_CURSO') {
        enCursoCount++
      } else if (estado === 'COMPLETADO' || d.horaEntradaReal || d.entrada) {
        if (puntNivel === 'rojo') {
          tardeCount++
        } else if (puntNivel === 'naranja') {
          toleranciaCount++
        } else {
          aTiempoCount++
        }
      }
    })

    // Posicionamiento inteligente del tooltip nube (evitar desbordes de pantalla)
    const colIndex = (offsetLunes + dia - 1) % 7
    let alignClass = 'align-center'
    if (colIndex <= 1) alignClass = 'align-left'
    else if (colIndex >= 5) alignClass = 'align-right'

    const posVerticalClass = dia > 14 ? 'pos-top' : 'pos-bottom'
    const okDayCount = aTiempoCount + toleranciaCount
    const alertDayCount = tardeCount + faltaCount
    const permDayCount = permisoCount + feriadoCount

    let microResumenHtml = ''
    if (hasData) {
      const tags = []
      if (okDayCount > 0) {
        tags.push(`<span class="day-mini-tag tag-ok">${okDayCount} OK</span>`)
      }
      if (alertDayCount > 0) {
        tags.push(
          `<span class="day-mini-tag tag-alert">${alertDayCount} ${alertDayCount === 1 ? 'alerta' : 'alertas'}</span>`,
        )
      } else if (enCursoCount > 0) {
        tags.push(
          `<span class="day-mini-tag tag-live">${enCursoCount} en curso</span>`,
        )
      } else if (permDayCount > 0 && okDayCount === 0) {
        tags.push(
          `<span class="day-mini-tag">${permDayCount} ${permDayCount === 1 ? 'perm.' : 'perms.'}</span>`,
        )
      }
      microResumenHtml = tags.join('')
    }

    htmlDays += `
      <div
        class="cal-day-cell ${hasData ? 'has-data' : ''} ${isSelected ? 'selected-day' : ''} ${isToday ? 'day-today' : ''} ${isInRange ? 'in-range' : ''} ${isRangeStart ? 'range-start' : ''} ${isRangeEnd ? 'range-end' : ''} ${isOutOfRange ? 'out-of-range' : ''}"
        ${hasData ? `onclick="seleccionarDiaCalendario('${fechaCompletaStr}')"` : ''}
        data-date="${fechaCompletaStr}"
      >
        <div class="day-header">
          <span class="day-number">${dia}</span>
          ${hasData ? `<span class="day-count-pill">${jornadasDia.length}</span>` : ''}
        </div>

        ${
          hasData
            ? `
          <div class="day-metrics-stack">
            <div class="day-prop-bar" aria-hidden="true">
              ${aTiempoCount > 0 ? `<span class="day-prop-seg seg-teal" style="flex: ${aTiempoCount};"></span>` : ''}
              ${toleranciaCount > 0 ? `<span class="day-prop-seg seg-amber" style="flex: ${toleranciaCount};"></span>` : ''}
              ${alertDayCount > 0 ? `<span class="day-prop-seg seg-rose" style="flex: ${alertDayCount};"></span>` : ''}
              ${permDayCount > 0 ? `<span class="day-prop-seg seg-violet" style="flex: ${permDayCount};"></span>` : ''}
              ${enCursoCount > 0 ? `<span class="day-prop-seg seg-blue" style="flex: ${enCursoCount};"></span>` : ''}
            </div>
            <div class="day-mini-summary">
              ${microResumenHtml}
            </div>
          </div>

          <!-- Tooltip Blanco Minimalista al hover -->
          <div class="cal-cloud-tooltip ${posVerticalClass} ${alignClass}" onclick="event.stopPropagation()">
            <div class="cloud-tip-head">
              <span class="cloud-tip-title">${dia} ${MESES_NOMBRES[currentMonth]} ${currentYear}</span>
              <span class="cloud-tip-badge">${jornadasDia.length} ${jornadasDia.length === 1 ? 'practicante' : 'practicantes'}</span>
            </div>

            <div class="cloud-tip-breakdown">
              ${
                aTiempoCount > 0
                  ? `
                <div class="cloud-tip-row">
                  <div class="cloud-tip-row-left">
                    <span class="cloud-tip-dot" style="background: #10b981;"></span>
                    <span>A tiempo</span>
                  </div>
                  <strong class="cloud-tip-num">${aTiempoCount}</strong>
                </div>
              `
                  : ''
              }
              ${
                toleranciaCount > 0
                  ? `
                <div class="cloud-tip-row">
                  <div class="cloud-tip-row-left">
                    <span class="cloud-tip-dot" style="background: #f59e0b;"></span>
                    <span>Tolerancia</span>
                  </div>
                  <strong class="cloud-tip-num">${toleranciaCount}</strong>
                </div>
              `
                  : ''
              }
              ${
                tardeCount > 0
                  ? `
                <div class="cloud-tip-row">
                  <div class="cloud-tip-row-left">
                    <span class="cloud-tip-dot" style="background: #fb7185;"></span>
                    <span>Tardanzas</span>
                  </div>
                  <strong class="cloud-tip-num">${tardeCount}</strong>
                </div>
              `
                  : ''
              }
              ${
                faltaCount > 0
                  ? `
                <div class="cloud-tip-row">
                  <div class="cloud-tip-row-left">
                    <span class="cloud-tip-dot" style="background: #e11d48;"></span>
                    <span>Faltas</span>
                  </div>
                  <strong class="cloud-tip-num">${faltaCount}</strong>
                </div>
              `
                  : ''
              }
              ${
                permisoCount > 0
                  ? `
                <div class="cloud-tip-row">
                  <div class="cloud-tip-row-left">
                    <span class="cloud-tip-dot" style="background: #8b5cf6;"></span>
                    <span>Permisos</span>
                  </div>
                  <strong class="cloud-tip-num">${permisoCount}</strong>
                </div>
              `
                  : ''
              }
              ${
                feriadoCount > 0
                  ? `
                <div class="cloud-tip-row">
                  <div class="cloud-tip-row-left">
                    <span class="cloud-tip-dot" style="background: #8b5cf6;"></span>
                    <span>Feriado</span>
                  </div>
                  <strong class="cloud-tip-num">${feriadoCount}</strong>
                </div>
              `
                  : ''
              }
              ${
                enCursoCount > 0
                  ? `
                <div class="cloud-tip-row">
                  <div class="cloud-tip-row-left">
                    <span class="cloud-tip-dot" style="background: #2563eb;"></span>
                    <span>En curso</span>
                  </div>
                  <strong class="cloud-tip-num">${enCursoCount}</strong>
                </div>
              `
                  : ''
              }
            </div>

            <div class="cloud-tip-status">
              ${Object.entries(conteoSedesDia)
                .map(([ofi, cnt]) => renderizarPillPastel(`${cnt} ${ofi}`, ofi))
                .join('')}
            </div>
          </div>
        `
            : ''
        }
      </div>
    `
  }

  // Padding de cierre de semana
  const totalCeldasActuales = offsetLunes + totalDiasEnMes
  const celdasRestantes = (7 - (totalCeldasActuales % 7)) % 7
  for (let diaSig = 1; diaSig <= celdasRestantes; diaSig++) {
    htmlDays += `
      <div class="cal-day-cell other-month">
        <div class="day-header">
          <span class="day-number">${diaSig}</span>
        </div>
      </div>
    `
  }

  daysGridEl.innerHTML = htmlDays
}

/**
 * Traduce los modos técnicos de marcación a lenguaje natural amigable
 */
function humanizarModoRegistro(modo) {
  if (!modo || modo === '--') return 'Sin registro'
  const m = String(modo).toUpperCase().trim()
  if (m === 'HORA_OFICIAL') return 'Hora Oficial Asignada'
  if (m === 'REAL') return 'Tiempo Real (En vivo)'
  if (m === 'INCIDENCIA') return 'Justificación por Incidencia'
  if (m === 'PERMISO') return 'Permiso Autorizado'
  if (m === 'FERIADO') return 'Feriado Oficial'
  if (m === 'AUTOMATICO') return 'Automático del Sistema'
  if (m === 'MANUAL') return 'Registro Manual'
  return modo
}

/**
 * Resuelve códigos de supervisores (ej. "SUP-001") al nombre real de la persona
 */
function resolverNombreSupervisor(idOrUsuario, practicante) {
  if (!idOrUsuario || idOrUsuario === '--') return 'No especificado'
  const val = String(idOrUsuario).trim()
  const valUpper = val.toUpperCase()

  if (valUpper === 'ADMIN') return 'Administrador'
  if (valUpper === 'SISTEMA') return 'Sistema Automático'

  const supervisores = [
    ...(appState.supervisoresGestion || []),
    ...(appState.supervisoresDisponibles || []),
  ]
  const supObj = supervisores.find(
    (s) =>
      (s.idSupervisor && s.idSupervisor.toUpperCase() === valUpper) ||
      (s.usuario && s.usuario.toUpperCase() === valUpper) ||
      (s.nombre && s.nombre.toUpperCase() === valUpper),
  )
  if (supObj && supObj.nombre) return supObj.nombre

  if (practicante) {
    if (
      practicante.idSupervisor &&
      practicante.idSupervisor.toUpperCase() === valUpper
    ) {
      return practicante.supervisorNombre || practicante.supervisor || val
    }
    if (practicante.supervisorNombre) return practicante.supervisorNombre
    if (
      practicante.supervisor &&
      !practicante.supervisor.toUpperCase().startsWith('SUP-')
    ) {
      return practicante.supervisor
    }
  }

  if (
    appState.supervisor &&
    (appState.supervisor.idSupervisor === val ||
      appState.supervisor.usuario === val)
  ) {
    return appState.supervisor.nombre || appState.supervisor.usuario
  }

  return val
}

function escaparAttrJS(texto) {
  return String(texto || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '&quot;')
}

function obtenerPrioridadAlertaJornada(dia, practicante) {
  const est = determinarEstadoFiltro(dia, practicante)
  const mapaPrio = {
    FALTA: 0,
    TARDE: 1,
    EN_CURSO: 2,
    TOLERANCIA: 3,
    PERMISO: 4,
    FERIADO: 5,
    A_TIEMPO: 6,
    OTRO: 7,
  }
  return mapaPrio[est] !== undefined ? mapaPrio[est] : 7
}

function obtenerMinutosTardanzaJornada(dia, practicante) {
  const punt = dia.puntualidad || obtenerPuntualidad(dia, practicante, 5)
  return punt && punt.minutosTarde ? Number(punt.minutosTarde) : 0
}

function ordenarListaJornadasCostado(lista, criterio) {
  const copia = [...lista]
  copia.sort((a, b) => {
    const pA = a.practicante || {}
    const pB = b.practicante || {}
    const dA = a.dia || {}
    const dB = b.dia || {}
    const nomA = String(pA.nombre || pA.usuario || '')
    const nomB = String(pB.nombre || pB.usuario || '')
    const fechaA = String(dA.fecha || '')
    const fechaB = String(dB.fecha || '')

    switch (criterio) {
      case 'FECHA_ASC':
        return (
          fechaA.localeCompare(fechaB) ||
          nomA.localeCompare(nomB, 'es', { sensitivity: 'base' })
        )
      case 'NOMBRE_ASC':
        return (
          nomA.localeCompare(nomB, 'es', { sensitivity: 'base' }) ||
          fechaB.localeCompare(fechaA)
        )
      case 'NOMBRE_DESC':
        return (
          nomB.localeCompare(nomA, 'es', { sensitivity: 'base' }) ||
          fechaB.localeCompare(fechaA)
        )
      case 'HORAS_ASC': {
        const minA = Number(dA.minutos || 0)
        const minB = Number(dB.minutos || 0)
        return (
          minA - minB ||
          fechaB.localeCompare(fechaA) ||
          nomA.localeCompare(nomB, 'es', { sensitivity: 'base' })
        )
      }
      case 'TARDANZA_DESC': {
        const tA = obtenerMinutosTardanzaJornada(dA, pA)
        const tB = obtenerMinutosTardanzaJornada(dB, pB)
        return (
          tB - tA ||
          fechaB.localeCompare(fechaA) ||
          nomA.localeCompare(nomB, 'es', { sensitivity: 'base' })
        )
      }
      case 'ALERTAS': {
        const prA = obtenerPrioridadAlertaJornada(dA, pA)
        const prB = obtenerPrioridadAlertaJornada(dB, pB)
        return (
          prA - prB ||
          fechaB.localeCompare(fechaA) ||
          nomA.localeCompare(nomB, 'es', { sensitivity: 'base' })
        )
      }
      case 'FECHA_DESC':
      default:
        return (
          fechaB.localeCompare(fechaA) ||
          nomA.localeCompare(nomB, 'es', { sensitivity: 'base' })
        )
    }
  })
  return copia
}

function obtenerEstadoPillMinimalista(p, d) {
  const punt = d.puntualidad || obtenerPuntualidad(d, p, 5)
  const est = String(d.estado || '').toUpperCase()
  if (est === 'FALTA') {
    return '<span class="cal-status-pill st-rose">Falta</span>'
  }
  if (est === 'PERMISO_COMPUTADO') {
    return '<span class="cal-status-pill st-violet">Permiso autorizado</span>'
  }
  if (est === 'FERIADO') {
    return '<span class="cal-status-pill st-violet">Feriado</span>'
  }
  if (est === 'EN_CURSO') {
    if (punt && punt.nivel === 'rojo') {
      return `<span class="cal-status-pill st-blue">En curso · Tarde +${punt.minutosTarde}m</span>`
    }
    return '<span class="cal-status-pill st-blue">En curso</span>'
  }
  if (est === 'COMPLETADO' || d.horaEntradaReal || d.entrada) {
    if (punt && punt.nivel === 'rojo') {
      return `<span class="cal-status-pill st-rose">Tarde (+${punt.minutosTarde}m)</span>`
    }
    if (punt && punt.nivel === 'naranja') {
      return `<span class="cal-status-pill st-amber">Tolerancia (+${punt.minutosTarde}m)</span>`
    }
    return '<span class="cal-status-pill st-teal">A tiempo</span>'
  }
  return '<span class="cal-status-pill st-slate">Sin registro</span>'
}

function clasificarTabDrawerJornada(p, d) {
  const estFiltro = determinarEstadoFiltro(d, p)
  if (estFiltro === 'A_TIEMPO' || estFiltro === 'TOLERANCIA') return 'A_TIEMPO'
  if (estFiltro === 'TARDE' || estFiltro === 'FALTA') return 'ALERTAS'
  return 'OTROS'
}

function abrirDrawerCalendario(opciones = {}) {
  const overlay = document.getElementById('cal-drawer-overlay')
  if (!overlay) return

  if (opciones.modo === 'dia' && opciones.fecha) {
    appState.calendar.drawerModo = 'dia'
    appState.calendar.selectedDateStr = opciones.fecha
  } else if (opciones.modo === 'periodo') {
    appState.calendar.drawerModo = 'periodo'
    appState.calendar.selectedDateStr = null
  }

  if (opciones.tab) {
    appState.calendar.drawerTab = opciones.tab
  }

  // Acordeones siempre colapsados por defecto al abrir el panel
  appState.calendar.drawerExpandedGroups = {}
  appState.calendar.drawerAbierto = true
  document.body.style.overflow = 'hidden'

  overlay.classList.remove('hidden')
  overlay.setAttribute('aria-hidden', 'false')
  requestAnimationFrame(() => {
    overlay.classList.add('is-open')
  })

  renderizarListaCostadoCalendario()
}

function abrirDrawerDesdeKPI(tab) {
  abrirDrawerCalendario({ modo: 'periodo', tab: tab || 'TODOS' })
}

function cerrarDrawerCalendario() {
  const overlay = document.getElementById('cal-drawer-overlay')
  appState.calendar.drawerAbierto = false
  document.body.style.overflow = ''
  if (appState.calendar.selectedDateStr) {
    appState.calendar.selectedDateStr = null
    document
      .querySelectorAll('#calendar-days-grid .cal-day-cell.selected-day')
      .forEach((el) => el.classList.remove('selected-day'))
    const hayFiltrosActivos =
      appState.calendar.presetActivo !== 'SEMANA' ||
      !!appState.calendar.drilldownPracticanteId ||
      appState.calendar.filtroSede !== 'TODAS' ||
      appState.calendar.filtroEstado !== 'TODOS' ||
      (appState.filtroTextoPracticante &&
        appState.filtroTextoPracticante !== '') ||
      (appState.filtroSupervisor && appState.filtroSupervisor !== 'TODOS')
    const btnReset = document.getElementById('btn-reset-cal-filtros')
    if (btnReset) btnReset.classList.toggle('hidden', !hayFiltrosActivos)
  }
  if (!overlay) return
  overlay.classList.remove('is-open')
  overlay.setAttribute('aria-hidden', 'true')
  setTimeout(() => {
    if (!appState.calendar.drawerAbierto) {
      overlay.classList.add('hidden')
    }
  }, 210)
}

function cambiarTabDrawerCalendario(tab) {
  appState.calendar.drawerTab = tab || 'TODOS'
  appState.calendar.drawerExpandedGroups = {}
  renderizarListaCostadoCalendario()
}

function cambiarDrawerAModoPeriodo() {
  appState.calendar.drawerModo = 'periodo'
  appState.calendar.selectedDateStr = null
  appState.calendar.drawerExpandedGroups = {}
  renderizarPanelCalendario()
}

function navegarDiaEnDrawer(delta) {
  const periodo = obtenerPeriodoActivoCalendario()
  const mapaRaw = recopilarJornadasPorRango(periodo.inicio, periodo.fin)
  const fechasConDatos = Object.keys(mapaRaw)
    .filter((f) => filtrarJornadas(mapaRaw[f]).length > 0)
    .sort()

  if (fechasConDatos.length === 0) return

  const actual = appState.calendar.selectedDateStr
  let idx = fechasConDatos.indexOf(actual)
  if (idx === -1) {
    idx = delta > 0 ? 0 : fechasConDatos.length - 1
  } else {
    idx += delta
  }

  if (idx < 0 || idx >= fechasConDatos.length) return

  appState.calendar.selectedDateStr = fechasConDatos[idx]
  appState.calendar.drawerModo = 'dia'
  renderizarPanelCalendario()
}

function renderizarTarjetaJornadaCostado(p, d) {
  const punt = d.puntualidad || obtenerPuntualidad(d, p, 5)
  const puntHtml = obtenerEstadoPillMinimalista(p, d)

  const hEnt = d.horaEntradaReal
    ? formatearHoraSinSegundos(d.horaEntradaReal)
    : '--'
  const hSal = d.horaSalidaReal
    ? formatearHoraSinSegundos(d.horaSalidaReal)
    : '--'
  const minutosTotal = d.minutos || 0
  const metaDiaria = p.metaDiariaMinutos || 240
  const cumplioMeta = minutosTotal >= metaDiaria

  // Color calmado para Entrada (E:)
  let colorE = 'slate'
  if (d.estado === 'FALTA') {
    colorE = 'rose'
  } else if (hEnt !== '--') {
    if (punt && punt.nivel === 'rojo') colorE = 'rose'
    else if (punt && punt.nivel === 'naranja') colorE = 'amber'
    else colorE = 'teal'
  } else if (d.estado === 'PERMISO_COMPUTADO') {
    colorE = 'teal'
  }

  // Color calmado para Salida (S:)
  let colorS = 'slate'
  if (d.estado === 'FALTA') {
    colorS = 'rose'
  } else if (hSal !== '--') {
    const extraerMin = (val) => {
      const match = String(val).match(/(\d{1,2}):(\d{2})/)
      if (!match) return 0
      return parseInt(match[1], 10) * 60 + parseInt(match[2], 10)
    }
    const minSalReal = extraerMin(hSal)
    const minSalOficial = extraerMin(p.horaSalidaOficial)
    if (minSalReal >= minSalOficial) {
      colorS = 'teal'
    } else {
      const diffSal = minSalOficial - minSalReal
      colorS = diffSal <= 10 ? 'amber' : 'rose'
    }
  } else if (d.estado === 'EN_CURSO') {
    colorS = 'blue'
  }

  const idEscapado = escaparAttrJS(p.idPracticante || p.usuario)
  const fechaEscapada = escaparAttrJS(d.fecha)
  const supNombre = p.supervisorNombre || p.supervisor || 'General'

  return `
    <div class="cal-drawer-card">
      <div class="cal-drawer-card-top">
        <div style="min-width: 0; flex: 1;">
          <div
            class="cal-drawer-card-name"
            onclick="abrirModalDetalleJornada('${idEscapado}', '${fechaEscapada}')"
            title="Ver detalle y editar jornada"
          >
            ${p.nombre || p.usuario}
          </div>
          <div class="cal-drawer-card-meta">
            Horario: ${formatearHoraSinSegundos(p.horaEntradaOficial)} – ${formatearHoraSinSegundos(p.horaSalidaOficial)}${d.fecha ? ` · ${formatearFechaCortaDisplay(d.fecha)}` : ''}
          </div>
        </div>
        ${renderizarPillPastel(supNombre, `Supervisor: ${supNombre}`)}
      </div>

      <div class="cal-drawer-card-mid">
        <span class="cal-drawer-time-pill tp-${colorE}">E: <strong>${hEnt}</strong></span>
        <span class="cal-drawer-time-pill tp-${colorS}">S: <strong>${hSal}</strong></span>
        <span class="cal-drawer-hours ${cumplioMeta ? 'meta-ok' : 'meta-short'}">
          ${formatearMinutos(minutosTotal)}
        </span>
      </div>

      <div class="cal-drawer-card-foot">
        ${puntHtml}
        <button
          type="button"
          class="cal-drawer-detail-btn"
          onclick="abrirModalDetalleJornada('${idEscapado}', '${fechaEscapada}')"
        >
          Ver detalle ›
        </button>
      </div>
    </div>
  `
}

function cambiarAgrupacionCostadoCalendario(nuevoGrupo) {
  appState.calendar.sideGroupBy = nuevoGrupo || 'DIA'
  appState.calendar.drawerExpandedGroups = {}
  renderizarListaCostadoCalendario()
}

function cambiarOrdenCostadoCalendario(nuevoOrden) {
  appState.calendar.sideSortBy = nuevoOrden || 'FECHA_DESC'
  renderizarListaCostadoCalendario()
}

function toggleGrupoCostadoCalendario(groupKey) {
  if (!appState.calendar.drawerExpandedGroups) {
    appState.calendar.drawerExpandedGroups = {}
  }
  const bodyEl = document.getElementById('cal-side-practicantes-list')
  const prevScrollTop = bodyEl ? bodyEl.scrollTop : 0
  appState.calendar.drawerExpandedGroups[groupKey] =
    !appState.calendar.drawerExpandedGroups[groupKey]
  renderizarListaCostadoCalendario()
  if (bodyEl) {
    bodyEl.scrollTop = prevScrollTop
  }
}

/**
 * Renderiza el contenido del Slide-Over Drawer con pestañas segmentadas y acordeones colapsados por defecto
 */
function renderizarListaCostadoCalendario(mapaJornadasFiltradas, periodoParam) {
  const container = document.getElementById('cal-side-practicantes-list')
  const eyebrowEl = document.getElementById('cal-drawer-eyebrow')
  const titleEl = document.getElementById('cal-drawer-title')
  const subtitleEl = document.getElementById('cal-drawer-subtitle')
  const dayNavEl = document.getElementById('cal-drawer-day-nav')
  const btnPrevDay = document.getElementById('btn-drawer-prev-day')
  const btnNextDay = document.getElementById('btn-drawer-next-day')
  const selGroup = document.getElementById('cal-side-group-by')
  const selSort = document.getElementById('cal-side-sort-by')

  if (!container) return

  const {
    selectedDateStr,
    sideFilterSearch,
    sideGroupBy,
    sideSortBy,
    drawerExpandedGroups,
    drawerTab,
    drawerModo,
  } = appState.calendar

  if (selGroup) selGroup.value = sideGroupBy || 'DIA'
  if (selSort) selSort.value = sideSortBy || 'FECHA_DESC'

  const periodo = periodoParam || obtenerPeriodoActivoCalendario()

  if (!mapaJornadasFiltradas) {
    const mapaRaw = recopilarJornadasPorRango(periodo.inicio, periodo.fin)
    mapaJornadasFiltradas = {}
    Object.keys(mapaRaw).forEach((fecha) => {
      mapaJornadasFiltradas[fecha] = filtrarJornadas(mapaRaw[fecha])
    })
  }

  const fechasDisponibles = Object.keys(mapaJornadasFiltradas)
    .filter((f) => (mapaJornadasFiltradas[f] || []).length > 0)
    .sort()

  let jornadasBase = []
  let modoVista = 'periodo'

  if (
    drawerModo === 'dia' &&
    selectedDateStr &&
    mapaJornadasFiltradas[selectedDateStr]
  ) {
    jornadasBase = [...mapaJornadasFiltradas[selectedDateStr]]
    modoVista = 'dia'
  } else if (drawerModo === 'dia' && selectedDateStr) {
    jornadasBase = []
    modoVista = 'dia'
  } else {
    modoVista = 'periodo'
    Object.keys(mapaJornadasFiltradas).forEach((fecha) => {
      jornadasBase.push(...mapaJornadasFiltradas[fecha])
    })
  }

  // Navegación ‹ Día anterior / Día siguiente ›
  if (dayNavEl) {
    if (modoVista === 'dia' && selectedDateStr) {
      dayNavEl.classList.remove('hidden')
      const idxDia = fechasDisponibles.indexOf(selectedDateStr)
      if (btnPrevDay) btnPrevDay.disabled = idxDia <= 0
      if (btnNextDay) {
        btnNextDay.disabled =
          idxDia === -1 || idxDia >= fechasDisponibles.length - 1
      }
    } else {
      dayNavEl.classList.add('hidden')
    }
  }

  // Filtro de búsqueda rápida dentro del Drawer
  if (sideFilterSearch) {
    const q = sideFilterSearch.toLowerCase()
    jornadasBase = jornadasBase.filter(({ practicante: p, dia: d }) => {
      return (
        String(p.nombre || '')
          .toLowerCase()
          .includes(q) ||
        String(p.usuario || '')
          .toLowerCase()
          .includes(q) ||
        String(p.idPracticante || '')
          .toLowerCase()
          .includes(q) ||
        String(p.supervisorNombre || p.supervisor || '')
          .toLowerCase()
          .includes(q) ||
        String(d.fecha || '')
          .toLowerCase()
          .includes(q)
      )
    })
  }

  // Conteos por pestaña segmentada
  let cntATiempo = 0
  let cntAlertas = 0
  let cntOtros = 0
  jornadasBase.forEach(({ practicante: p, dia: d }) => {
    const cat = clasificarTabDrawerJornada(p, d)
    if (cat === 'A_TIEMPO') cntATiempo++
    else if (cat === 'ALERTAS') cntAlertas++
    else cntOtros++
  })

  const setTxt = (id, v) => {
    const el = document.getElementById(id)
    if (el) el.textContent = v
  }
  setTxt('seg-cnt-todos', jornadasBase.length)
  setTxt('seg-cnt-atiempo', cntATiempo)
  setTxt('seg-cnt-alertas', cntAlertas)
  setTxt('seg-cnt-otros', cntOtros)

  const activeTab = drawerTab || 'TODOS'
  document
    .querySelectorAll('#cal-drawer-segmented .cal-seg-btn')
    .forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === activeTab)
    })

  // Aplicar filtro de pestaña segmentada
  let jornadasAMostrar =
    activeTab === 'TODOS'
      ? jornadasBase
      : jornadasBase.filter(
          ({ practicante: p, dia: d }) =>
            clasificarTabDrawerJornada(p, d) === activeTab,
        )

  // Encabezado limpio del Drawer
  if (eyebrowEl) {
    eyebrowEl.textContent =
      modoVista === 'dia' ? 'Detalle del día' : 'Registros del período'
  }
  if (titleEl) {
    titleEl.textContent =
      modoVista === 'dia' && selectedDateStr
        ? formatearFechaLargaCalendario(selectedDateStr)
        : periodo.etiqueta
  }
  if (subtitleEl) {
    const partes = [
      `${jornadasAMostrar.length} ${jornadasAMostrar.length === 1 ? 'registro' : 'registros'}`,
    ]
    if (cntAlertas > 0) {
      partes.push(`${cntAlertas} ${cntAlertas === 1 ? 'alerta' : 'alertas'}`)
    }
    if (cntOtros > 0) {
      partes.push(`${cntOtros} permisos/en curso`)
    }
    subtitleEl.textContent = partes.join(' · ')
  }

  if (jornadasAMostrar.length === 0) {
    container.innerHTML = `
      <div class="cal-drawer-empty">
        <strong>Sin registros para mostrar</strong>
        <p>
          ${
            sideFilterSearch
              ? 'No se encontraron coincidencias con tu búsqueda.'
              : 'No existen asistencias en esta categoría para el período seleccionado.'
          }
        </p>
      </div>
    `
    return
  }

  const sortCriterio = sideSortBy || 'FECHA_DESC'
  const groupCriterio = sideGroupBy || 'DIA'

  // En vista sin agrupar o al inspeccionar un único día agrupado por día, renderizar tarjetas limpias directas
  if (
    groupCriterio === 'NINGUNO' ||
    (modoVista === 'dia' && groupCriterio === 'DIA')
  ) {
    const ordenadas = ordenarListaJornadasCostado(
      jornadasAMostrar,
      sortCriterio,
    )
    container.innerHTML = ordenadas
      .map(({ practicante: p, dia: d }) =>
        renderizarTarjetaJornadaCostado(p, d),
      )
      .join('')
    return
  }

  // Agrupación en Acordeones (COLAPSADOS por defecto)
  const mapaGrupos = new Map()
  const etiquetasEstado = {
    FALTA: { label: 'Faltas / Inasistencias', prio: 0 },
    TARDE: { label: 'Tardanzas', prio: 1 },
    EN_CURSO: { label: 'Jornadas en curso', prio: 2 },
    TOLERANCIA: { label: 'Con tolerancia', prio: 3 },
    PERMISO: { label: 'Permisos autorizados', prio: 4 },
    FERIADO: { label: 'Feriados', prio: 5 },
    A_TIEMPO: { label: 'A tiempo', prio: 6 },
    OTRO: { label: 'Otros', prio: 7 },
  }

  jornadasAMostrar.forEach((item) => {
    const { practicante: p, dia: d } = item
    let key = ''
    let title = ''
    let metaOrden = ''

    if (groupCriterio === 'DIA') {
      key = `DIA::${d.fecha || 'sin-fecha'}`
      title = formatearNombreDiaFecha(d.fecha)
      metaOrden = d.fecha || ''
    } else if (groupCriterio === 'PRACTICANTE') {
      const claveP = obtenerClavePracticante(p)
      key = `PRAC::${claveP}`
      title = p.nombre || p.usuario || 'Practicante'
      metaOrden = title.toLowerCase()
    } else if (groupCriterio === 'SUPERVISOR') {
      const supNom = p.supervisorNombre || p.supervisor || 'Sin supervisor'
      key = `SUP::${supNom.toLowerCase()}`
      title = supNom
      metaOrden = supNom.toLowerCase()
    } else if (groupCriterio === 'ESTADO') {
      const estKey = determinarEstadoFiltro(d, p)
      const cfg = etiquetasEstado[estKey] || etiquetasEstado.OTRO
      key = `EST::${estKey}`
      title = cfg.label
      metaOrden = String(cfg.prio).padStart(2, '0')
    }

    if (!mapaGrupos.has(key)) {
      mapaGrupos.set(key, {
        key,
        title,
        metaOrden,
        items: [],
        minutosTotal: 0,
        alertasCount: 0,
      })
    }
    const g = mapaGrupos.get(key)
    g.items.push(item)
    const estF = determinarEstadoFiltro(d, p)
    if (estF === 'TARDE' || estF === 'FALTA') g.alertasCount++
    if (
      d.estado === 'COMPLETADO' ||
      d.estado === 'PERMISO_COMPUTADO' ||
      d.estado === 'FERIADO'
    ) {
      g.minutosTotal += Number(d.minutos || 0)
    }
  })

  const grupos = Array.from(mapaGrupos.values())
  grupos.sort((a, b) => {
    if (groupCriterio === 'DIA') {
      return sortCriterio === 'FECHA_ASC'
        ? a.metaOrden.localeCompare(b.metaOrden)
        : b.metaOrden.localeCompare(a.metaOrden)
    }
    if (groupCriterio === 'PRACTICANTE') {
      if (sortCriterio === 'HORAS_ASC') {
        return (
          a.minutosTotal - b.minutosTotal ||
          a.title.localeCompare(b.title, 'es', { sensitivity: 'base' })
        )
      }
      return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' })
    }
    if (groupCriterio === 'SUPERVISOR') {
      return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' })
    }
    if (groupCriterio === 'ESTADO') {
      return a.metaOrden.localeCompare(b.metaOrden)
    }
    return 0
  })

  container.innerHTML = grupos
    .map((grupo) => {
      const estaExpandido = !!(
        drawerExpandedGroups && drawerExpandedGroups[grupo.key]
      )
      const itemsOrdenados = ordenarListaJornadasCostado(
        grupo.items,
        sortCriterio,
      )
      const keyEsc = escaparAttrJS(grupo.key)

      return `
        <div class="cal-acc-block ${estaExpandido ? 'is-expanded' : ''}">
          <button
            type="button"
            class="cal-acc-header"
            onclick="toggleGrupoCostadoCalendario('${keyEsc}')"
            aria-expanded="${estaExpandido}"
          >
            <div class="cal-acc-left">
              <span class="cal-acc-chevron">▸</span>
              <span class="cal-acc-title">${grupo.title}</span>
            </div>
            <div class="cal-acc-right">
              ${grupo.alertasCount > 0 ? `<span class="cal-acc-alert-pill">${grupo.alertasCount} ${grupo.alertasCount === 1 ? 'alerta' : 'alertas'}</span>` : ''}
              ${groupCriterio === 'PRACTICANTE' ? `<span class="cal-acc-hours-pill">${formatearMinutos(grupo.minutosTotal)}</span>` : ''}
              <span class="cal-acc-count">${grupo.items.length}</span>
            </div>
          </button>
          <div class="cal-acc-body ${estaExpandido ? '' : 'hidden'}">
            ${itemsOrdenados
              .map(({ practicante: p, dia: d }) =>
                renderizarTarjetaJornadaCostado(p, d),
              )
              .join('')}
          </div>
        </div>
      `
    })
    .join('')
}

/**
 * ==========================================================
 * TABLA RESUMEN CONSOLIDADA POR PRACTICANTE (DEBAJO DEL CALENDARIO)
 * ==========================================================
 */
function toggleDrilldownPracticanteCalendario(claveP, nombreP) {
  const claveNorm = String(claveP || '')
    .trim()
    .toLowerCase()
  if (!claveNorm) return

  if (appState.calendar.drilldownPracticanteId === claveNorm) {
    appState.calendar.drilldownPracticanteId = null
    appState.calendar.drilldownPracticanteNombre = ''
    mostrarToast('Mostrando todos los practicantes en el calendario.', 'info')
  } else {
    appState.calendar.drilldownPracticanteId = claveNorm
    appState.calendar.drilldownPracticanteNombre = nombreP || claveP
    mostrarToast(`Enfocando registros de ${nombreP || claveP}`, 'info')
  }
  renderizarPanelCalendario()
}

function limpiarDrilldownCalendario() {
  if (!appState.calendar.drilldownPracticanteId) return
  appState.calendar.drilldownPracticanteId = null
  appState.calendar.drilldownPracticanteNombre = ''
  renderizarPanelCalendario()
}

function ordenarTablaResumenCalendario(columna) {
  if (!columna) return
  if (appState.calendar.resumenSortCol === columna) {
    appState.calendar.resumenSortDir =
      appState.calendar.resumenSortDir === 'asc' ? 'desc' : 'asc'
  } else {
    appState.calendar.resumenSortCol = columna
    // Dirección inicial más útil por tipo de columna
    if (
      columna === 'tardanzas' ||
      columna === 'faltas' ||
      columna === 'permisos' ||
      columna === 'aTiempo' ||
      columna === 'subtotal' ||
      columna === 'meta'
    ) {
      appState.calendar.resumenSortDir = 'desc'
    } else {
      // nombre, supervisor, balance (peores déficits arriba primero)
      appState.calendar.resumenSortDir = 'asc'
    }
  }
  renderizarPanelCalendario()
}

function cumpleFiltrosBasePracticanteCalendario(p) {
  const filtroSup = (appState.filtroSupervisor || 'TODOS').trim().toLowerCase()
  const filtroSede = (appState.calendar.filtroSede || 'TODAS')
    .trim()
    .toUpperCase()
  const filtroTxt = (appState.filtroTextoPracticante || '').trim().toLowerCase()

  if (appState.esAdmin && filtroSup !== 'todos') {
    const pSupId = String(p.supervisor || '')
      .trim()
      .toLowerCase()
    const pSupNom = String(p.supervisorNombre || '')
      .trim()
      .toLowerCase()
    const pSupAsig = String(p.supervisorAsignado || '')
      .trim()
      .toLowerCase()
    const coincide =
      pSupId === filtroSup ||
      pSupNom === filtroSup ||
      pSupAsig === filtroSup ||
      (p.supervisor && String(p.supervisor).toLowerCase().includes(filtroSup))
    if (!coincide) return false
  }

  if (filtroSede !== 'TODAS') {
    const ofi = String(p.oficina || '').toUpperCase()
    if (ofi !== filtroSede && !ofi.includes(filtroSede)) return false
  }

  if (filtroTxt) {
    const nom = String(p.nombre || '').toLowerCase()
    const usr = String(p.usuario || '').toLowerCase()
    const id = String(p.idPracticante || '').toLowerCase()
    const sup = String(p.supervisorNombre || p.supervisor || '').toLowerCase()
    const ofi = String(p.oficina || '').toLowerCase()
    const coincide =
      nom.includes(filtroTxt) ||
      usr.includes(filtroTxt) ||
      id.includes(filtroTxt) ||
      sup.includes(filtroTxt) ||
      ofi.includes(filtroTxt)
    if (!coincide) return false
  }

  return true
}

function toggleSubtablaResumenPracticante(claveP) {
  const claveNorm = String(claveP || '')
    .trim()
    .toLowerCase()
  if (!claveNorm) return
  if (!appState.calendar.expandedSummaryRows) {
    appState.calendar.expandedSummaryRows = {}
  }
  appState.calendar.expandedSummaryRows[claveNorm] =
    !appState.calendar.expandedSummaryRows[claveNorm]
  renderizarPanelCalendario()
}

function renderizarTablaResumenCalendario(mapaJornadasPeriodo, periodo) {
  const tbody = document.getElementById('tabla-calendario-resumen-body')
  const tfoot = document.getElementById('tabla-calendario-resumen-foot')
  const badgePeriodo = document.getElementById('cal-summary-period-badge')
  const pillDias = document.getElementById('cal-summary-days-pill')

  if (!tbody) return

  const diasHabiles = contarDiasHabilesTranscurridos(
    periodo.inicio,
    periodo.fin,
  )
  if (badgePeriodo) {
    badgePeriodo.textContent = periodo.etiqueta
  }
  if (pillDias) {
    pillDias.textContent = `${diasHabiles} ${diasHabiles === 1 ? 'día hábil transcurrido' : 'días hábiles transcurridos'}`
  }

  // 1. Construir catálogo único de practicantes que cumplen filtros base
  const statsMap = new Map()
  const registrarPracticanteBase = (p) => {
    if (!p || !cumpleFiltrosBasePracticanteCalendario(p)) return null
    const clave = obtenerClavePracticante(p)
    if (!clave) return null
    if (!statsMap.has(clave)) {
      statsMap.set(clave, {
        clave,
        idPracticante: p.idPracticante || p.usuario || clave,
        nombre: p.nombre || p.usuario || clave,
        supervisor:
          p.supervisorNombre ||
          p.supervisorAsignado ||
          p.supervisor ||
          'General',
        oficina: p.oficina || 'General',
        metaDiariaMinutos: Number(p.metaDiariaMinutos) || 240,
        aTiempoPuro: 0,
        tolerancia: 0,
        aTiempo: 0,
        tardanzas: 0,
        faltas: 0,
        permisos: 0,
        feriados: 0,
        enCurso: 0,
        subtotalMinutos: 0,
        metaMinutos: 0,
        balanceMinutos: 0,
        estadosEncontrados: new Set(),
        jornadas: [],
      })
    }
    return statsMap.get(clave)
  }

  ;(appState.practicantes || []).forEach((p) => registrarPracticanteBase(p))

  // 2. Acumular métricas y jornadas diarias por practicante
  Object.keys(mapaJornadasPeriodo || {}).forEach((fecha) => {
    const lista = mapaJornadasPeriodo[fecha] || []
    lista.forEach(({ practicante: p, dia: d }) => {
      const stat = registrarPracticanteBase(p)
      if (!stat) return

      const estFiltro = determinarEstadoFiltro(d, p)
      stat.estadosEncontrados.add(estFiltro)

      const estadoRaw = String(d.estado || '').toUpperCase()
      let minutosComputadosDia = 0

      if (estadoRaw === 'FERIADO') {
        stat.feriados++
        minutosComputadosDia = Number(d.minutos || 0)
        stat.subtotalMinutos += minutosComputadosDia
      } else if (estadoRaw === 'PERMISO_COMPUTADO') {
        stat.permisos++
        minutosComputadosDia = Number(d.minutos || 0)
        stat.subtotalMinutos += minutosComputadosDia
      } else if (estadoRaw === 'FALTA') {
        stat.faltas++
      } else if (estadoRaw === 'EN_CURSO') {
        stat.enCurso++
        const punt = d.puntualidad || obtenerPuntualidad(d, p, 5)
        if (punt && punt.nivel === 'rojo') {
          stat.tardanzas++
        } else if (punt && punt.nivel === 'naranja') {
          stat.tolerancia++
          stat.aTiempo++
        } else if (d.horaEntradaReal || d.entrada) {
          stat.aTiempoPuro++
          stat.aTiempo++
        }
      } else if (estadoRaw === 'COMPLETADO' || d.horaEntradaReal || d.entrada) {
        const punt = d.puntualidad || obtenerPuntualidad(d, p, 5)
        if (punt && punt.nivel === 'rojo') {
          stat.tardanzas++
        } else if (punt && punt.nivel === 'naranja') {
          stat.tolerancia++
          stat.aTiempo++
        } else {
          stat.aTiempoPuro++
          stat.aTiempo++
        }
        if (estadoRaw === 'COMPLETADO') {
          minutosComputadosDia = Number(d.minutos || 0)
          stat.subtotalMinutos += minutosComputadosDia
        }
      }

      stat.jornadas.push({
        practicante: p,
        dia: d,
        minutosComputados: minutosComputadosDia,
      })
    })
  })

  // 3. Calcular Meta y Balance
  const filtroEst = (appState.calendar.filtroEstado || 'TODOS')
    .trim()
    .toUpperCase()

  let filas = Array.from(statsMap.values()).map((s) => {
    s.metaMinutos = diasHabiles * s.metaDiariaMinutos
    s.balanceMinutos = s.subtotalMinutos - s.metaMinutos
    s.jornadas.sort((a, b) =>
      String(b.dia.fecha || '').localeCompare(String(a.dia.fecha || '')),
    )
    return s
  })

  if (filtroEst !== 'TODOS') {
    filas = filas.filter((s) => s.estadosEncontrados.has(filtroEst))
  }

  // 4. Ordenar según columna y dirección activas
  const sortCol = appState.calendar.resumenSortCol || 'nombre'
  const sortDir = appState.calendar.resumenSortDir === 'desc' ? -1 : 1

  filas.sort((a, b) => {
    let cmp = 0
    if (sortCol === 'nombre') {
      cmp = a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
    } else if (sortCol === 'supervisor') {
      cmp =
        a.supervisor.localeCompare(b.supervisor, 'es', {
          sensitivity: 'base',
        }) || a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
    } else if (sortCol === 'aTiempo') {
      cmp = a.aTiempo - b.aTiempo
    } else if (sortCol === 'tardanzas') {
      cmp = a.tardanzas - b.tardanzas
    } else if (sortCol === 'faltas') {
      cmp = a.faltas - b.faltas
    } else if (sortCol === 'permisos') {
      cmp = a.permisos - b.permisos
    } else if (sortCol === 'subtotal') {
      cmp = a.subtotalMinutos - b.subtotalMinutos
    } else if (sortCol === 'meta') {
      cmp = a.metaMinutos - b.metaMinutos
    } else if (sortCol === 'balance') {
      cmp = a.balanceMinutos - b.balanceMinutos
    }
    if (cmp === 0) {
      return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
    }
    return cmp * sortDir
  })

  // Actualizar indicadores visuales de orden
  const ths = document.querySelectorAll(
    '.cal-summary-table thead th.sortable-th',
  )
  ths.forEach((th) => {
    const col = th.getAttribute('data-sort')
    const ind = th.querySelector('.sort-indicator')
    if (col === sortCol) {
      th.classList.add('sort-active')
      if (ind) ind.textContent = sortDir === 1 ? '▲' : '▼'
    } else {
      th.classList.remove('sort-active')
      if (ind) ind.textContent = '⇅'
    }
  })

  if (filas.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" style="text-align: center; padding: 36px; color: #94a3b8;">
          No hay practicantes que coincidan con el rango y filtros seleccionados.
        </td>
      </tr>
    `
    if (tfoot) tfoot.innerHTML = ''
    return
  }

  const drilldownId = appState.calendar.drilldownPracticanteId
  const expandedMap = appState.calendar.expandedSummaryRows || {}

  let totATiempo = 0
  let totTol = 0
  let totTardanzas = 0
  let totFaltas = 0
  let totPermisos = 0
  let totSubtotal = 0
  let totMeta = 0
  let totCalifican100 = 0

  tbody.innerHTML = filas
    .map((s) => {
      totATiempo += s.aTiempo
      totTol += s.tolerancia
      totTardanzas += s.tardanzas
      totFaltas += s.faltas
      totPermisos += s.permisos
      totSubtotal += s.subtotalMinutos
      totMeta += s.metaMinutos

      const califica100 = s.metaMinutos > 0 && s.balanceMinutos >= 0
      if (califica100) totCalifican100++

      const descuentoHtml =
        s.metaMinutos <= 0
          ? `<span class="desc-verdict-pill verdict-neutral">Sin meta</span>`
          : califica100
            ? `<span class="desc-verdict-pill verdict-ok">100% · Cumplió</span>`
            : `<span class="desc-verdict-pill verdict-fail">No cumplió</span><span class="desc-verdict-sub">Debe ${formatearMinutos(Math.abs(s.balanceMinutos))}</span>`

      const esSeleccionado = drilldownId && drilldownId === s.clave
      const estaAtenuado = drilldownId && !esSeleccionado
      const estaExpandido = !!expandedMap[s.clave]

      let saldoHtml = `<span class="cell-balance-zero">Al día</span>`
      if (s.balanceMinutos > 0) {
        saldoHtml = `<span class="cell-balance-pos">+${formatearMinutos(s.balanceMinutos)}</span>`
      } else if (s.balanceMinutos < 0) {
        saldoHtml = `<span class="cell-balance-neg">${formatearMinutos(s.balanceMinutos)}</span>`
      }

      const pctCumpl =
        s.metaMinutos > 0
          ? Math.min(100, Math.round((s.subtotalMinutos / s.metaMinutos) * 100))
          : s.subtotalMinutos > 0
            ? 100
            : 0
      const pctReal =
        s.metaMinutos > 0
          ? Math.round((s.subtotalMinutos / s.metaMinutos) * 100)
          : 0
      const fillClass =
        pctReal >= 100 ? 'fill-teal' : pctReal >= 80 ? 'fill-blue' : 'fill-rose'

      const tolTitle =
        s.tolerancia > 0
          ? `${s.aTiempoPuro} exactas + ${s.tolerancia} en tolerancia (5 min)`
          : `${s.aTiempoPuro} llegadas puntuales`

      const feriadoSub =
        s.feriados > 0
          ? `<span class="cal-sum-sub-tag" style="color: #6d28d9;" title="${s.feriados} feriado(s) computado(s)">+${s.feriados} fer.</span>`
          : ''

      const claveEsc = escaparAttrJS(s.clave)
      const nombreEsc = escaparAttrJS(s.nombre)

      let subRowHtml = ''
      if (estaExpandido) {
        const subFilasHtml =
          s.jornadas.length === 0
            ? `<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 14px;">Sin jornadas registradas en este período.</td></tr>`
            : s.jornadas
                .map(({ practicante: p, dia: d, minutosComputados }) => {
                  const idEsc = escaparAttrJS(p.idPracticante || p.usuario)
                  const fEsc = escaparAttrJS(d.fecha)
                  const hEnt = d.horaEntradaReal
                    ? formatearHoraSinSegundos(d.horaEntradaReal)
                    : '--'
                  const hSal = d.horaSalidaReal
                    ? formatearHoraSinSegundos(d.horaSalidaReal)
                    : '--'
                  const estPill = obtenerEstadoPillMinimalista(p, d)
                  const hrsTxt =
                    d.estado === 'EN_CURSO'
                      ? `<span style="color:#2563eb;font-weight:600;">${formatearMinutos(d.minutos || 0)} (en curso)</span>`
                      : `<strong>${formatearMinutos(minutosComputados)}</strong>`

                  return `
                    <tr>
                      <td style="font-weight: 600; color: #0f172a;">${formatearNombreDiaFecha(d.fecha)}</td>
                      <td style="color: #64748b;">${formatearHoraSinSegundos(p.horaEntradaOficial)} – ${formatearHoraSinSegundos(p.horaSalidaOficial)}</td>
                      <td>${hEnt} → ${hSal}</td>
                      <td>${estPill}</td>
                      <td>${hrsTxt}</td>
                      <td style="text-align: right;">
                        <button
                          type="button"
                          class="cal-subtable-edit-btn"
                          onclick="abrirModalDetalleJornada('${idEsc}', '${fEsc}')"
                        >
                          Ver / Editar ›
                        </button>
                      </td>
                    </tr>
                  `
                })
                .join('')

        subRowHtml = `
          <tr class="cal-subrow">
            <td colspan="11">
              <div class="cal-subtable-box">
                <div class="cal-subtable-head">
                  <span>Desglose diario de ${s.nombre} (${s.jornadas.length} ${s.jornadas.length === 1 ? 'registro' : 'registros'})</span>
                  <span class="sub-sum-note">Total computado: ${formatearMinutos(s.subtotalMinutos)}</span>
                </div>
                <table class="cal-subtable">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Horario oficial</th>
                      <th>Entrada → Salida</th>
                      <th>Estado</th>
                      <th>Horas computadas</th>
                      <th style="text-align: right;">Acción</th>
                    </tr>
                  </thead>
                  <tbody>${subFilasHtml}</tbody>
                </table>
              </div>
            </td>
          </tr>
        `
      }

      return `
        <tr
          class="cal-summary-row ${esSeleccionado ? 'row-drilldown-active' : ''} ${estaAtenuado ? 'row-drilldown-dimmed' : ''}"
        >
          <td>
            <button
              type="button"
              class="cal-expand-btn ${estaExpandido ? 'expanded' : ''}"
              onclick="toggleSubtablaResumenPracticante('${claveEsc}')"
              aria-expanded="${estaExpandido}"
              title="${estaExpandido ? 'Ocultar desglose diario' : 'Desplegar desglose diario'}"
            >
              ▸
            </button>
          </td>
          <td>
            <div class="cal-sum-prac-name">
              <strong
                style="cursor: pointer; color: #0f172a;"
                onclick="toggleSubtablaResumenPracticante('${claveEsc}')"
              >${s.nombre}</strong>
              ${esSeleccionado ? '<span class="cal-sum-focus-tag">Enfocado</span>' : ''}
            </div>
            <div class="cal-sum-prac-sub">${s.oficina}</div>
          </td>
          <td>
            ${renderizarPillPastel(s.supervisor, `Supervisor: ${s.supervisor}`)}
          </td>
          <td class="text-center" title="${tolTitle}">
            <span class="cal-count-pill ${s.aTiempo > 0 ? 'pill-count-verde' : 'pill-count-cero'}">${s.aTiempo}</span>
            ${s.tolerancia > 0 ? `<div class="cal-count-hint">${s.tolerancia} tol.</div>` : ''}
          </td>
          <td class="text-center">
            <span class="cal-count-pill ${s.tardanzas > 0 ? 'pill-count-rojo' : 'pill-count-cero'}">${s.tardanzas}</span>
          </td>
          <td class="text-center">
            <span class="cal-count-pill ${s.faltas > 0 ? 'pill-count-rojo-fuerte' : 'pill-count-cero'}">${s.faltas}</span>
          </td>
          <td class="text-center">
            <span class="cal-count-pill ${s.permisos > 0 ? 'pill-count-morado' : 'pill-count-cero'}">${s.permisos}</span>
            ${feriadoSub}
          </td>
          <td class="cal-progress-cell">
            <div class="cal-progress-top">
              <strong>${formatearMinutos(s.subtotalMinutos)}</strong>
              <span class="cal-progress-meta">/ ${formatearMinutos(s.metaMinutos)}</span>
            </div>
            <div class="cal-progress-track">
              <div class="cal-progress-fill ${fillClass}" style="width: ${pctCumpl}%;"></div>
            </div>
          </td>
          <td class="text-center">
            ${saldoHtml}
          </td>
          <td class="text-center">
            ${descuentoHtml}
          </td>
          <td class="text-right">
            <button
              type="button"
              class="cal-focus-row-btn ${esSeleccionado ? 'active' : ''}"
              onclick="toggleDrilldownPracticanteCalendario('${claveEsc}', '${nombreEsc}')"
              title="${esSeleccionado ? 'Quitar enfoque del calendario' : `Ver solo los días de ${s.nombre} en el calendario`}"
            >
              ${esSeleccionado ? '✕ Quitar' : 'Enfocar'}
            </button>
          </td>
        </tr>
        ${subRowHtml}
      `
    })
    .join('')

  if (tfoot) {
    const totBalance = totSubtotal - totMeta
    let totBalanceHtml = `<span class="cell-balance-zero">Al día</span>`
    if (totBalance > 0) {
      totBalanceHtml = `<span class="cell-balance-pos">+${formatearMinutos(totBalance)}</span>`
    } else if (totBalance < 0) {
      totBalanceHtml = `<span class="cell-balance-neg">${formatearMinutos(totBalance)}</span>`
    }
    const totPct =
      totMeta > 0 ? Math.min(100, Math.round((totSubtotal / totMeta) * 100)) : 0

    tfoot.innerHTML = `
      <tr class="cal-summary-total-row">
        <td colspan="3"><strong>Total (${filas.length} ${filas.length === 1 ? 'practicante' : 'practicantes'})</strong></td>
        <td class="text-center"><strong>${totATiempo}</strong>${totTol > 0 ? ` <span class="cal-count-hint">(${totTol} tol.)</span>` : ''}</td>
        <td class="text-center"><strong>${totTardanzas}</strong></td>
        <td class="text-center"><strong>${totFaltas}</strong></td>
        <td class="text-center"><strong>${totPermisos}</strong></td>
        <td class="cal-progress-cell">
          <div class="cal-progress-top">
            <strong>${formatearMinutos(totSubtotal)}</strong>
            <span class="cal-progress-meta">/ ${formatearMinutos(totMeta)} (${totPct}%)</span>
          </div>
          <div class="cal-progress-track">
            <div class="cal-progress-fill fill-blue" style="width: ${totPct}%;"></div>
          </div>
        </td>
        <td class="text-center"><strong>${totBalanceHtml}</strong></td>
        <td class="text-center">
          <span class="desc-verdict-pill ${totCalifican100 === filas.length && filas.length > 0 ? 'verdict-ok' : 'verdict-neutral'}">
            ${totCalifican100}/${filas.length} · 100%
          </span>
        </td>
        <td></td>
      </tr>
    `
  }
}

/**
 * Filtros del Calendario
 */
function aplicarFiltrosCalendario() {
  const selSede = document.getElementById('filtro-cal-sede')
  const selEstado = document.getElementById('filtro-cal-estado')

  if (selSede) appState.calendar.filtroSede = selSede.value
  if (selEstado) appState.calendar.filtroEstado = selEstado.value

  renderizarPanelCalendario()
}

function seleccionarChipEstadoCalendario(estado) {
  appState.calendar.filtroEstado = estado
  const selEstado = document.getElementById('filtro-cal-estado')
  if (selEstado) selEstado.value = estado
  renderizarPanelCalendario()
}

function sincronizarChipsEstado(estadoActivo) {
  const chips = document.querySelectorAll('.cal-chips-group .chip-btn')
  chips.forEach((btn) => {
    if (btn.getAttribute('data-estado') === estadoActivo) {
      btn.classList.add('active')
    } else {
      btn.classList.remove('active')
    }
  })
}

function restablecerFiltrosCalendario() {
  const semanaDefault = obtenerRangoSemanaActualCalendario(appState.fechaHoy)
  appState.calendar.currentYear = semanaDefault.currentYear
  appState.calendar.currentMonth = semanaDefault.currentMonth
  appState.calendar.rangoActivo = true
  appState.calendar.fechaInicio = semanaDefault.inicio
  appState.calendar.fechaFin = semanaDefault.fin
  appState.calendar.presetActivo = 'SEMANA'
  appState.calendar.selectedDateStr = null
  appState.calendar.drilldownPracticanteId = null
  appState.calendar.drilldownPracticanteNombre = ''
  appState.calendar.filtroSede = 'TODAS'
  appState.calendar.filtroEstado = 'TODOS'
  appState.calendar.drawerTab = 'TODOS'
  appState.calendar.drawerExpandedGroups = {}
  appState.calendar.expandedSummaryRows = {}
  appState.filtroTextoPracticante = ''
  appState.filtroSupervisor = 'TODOS'

  const selSede = document.getElementById('filtro-cal-sede')
  const selEstado = document.getElementById('filtro-cal-estado')
  const inputSearch = document.getElementById('input-busqueda-practicante')

  if (selSede) selSede.value = 'TODAS'
  if (selEstado) selEstado.value = 'TODOS'
  if (inputSearch) inputSearch.value = ''
  poblarSelectorFiltroSupervisores()

  const btnLimpiar = document.getElementById('btn-limpiar-busqueda-p')
  if (btnLimpiar) btnLimpiar.style.display = 'none'

  if (appState.calendar.drawerAbierto) {
    cerrarDrawerCalendario()
  }

  sincronizarChipsEstado('TODOS')
  renderizarPanelCalendario()
  mostrarToast('Filtros del calendario restablecidos.', 'info')
}

function filtrarListaCostadoCalendario(texto) {
  appState.calendar.sideFilterSearch = (texto || '').trim().toLowerCase()
  const btnClear = document.getElementById('cal-side-clear-search')
  if (btnClear) {
    btnClear.style.display = appState.calendar.sideFilterSearch
      ? 'block'
      : 'none'
  }
  renderizarListaCostadoCalendario()
}

function limpiarBusquedaCostadoCalendario() {
  const input = document.getElementById('cal-side-search-input')
  if (input) input.value = ''
  filtrarListaCostadoCalendario('')
}

/**
 * Modal Detalle Exhaustivo de la Jornada del Practicante
 */
function abrirModalDetalleJornada(practicanteId, fechaStr) {
  const modal = document.getElementById('modal-detalle-jornada')
  if (!modal) return

  let practicante = null
  let dia = null

  const buscarEnListaSemanas = (lista) => {
    if (!Array.isArray(lista)) return false
    const pFound = lista.find(
      (p) =>
        (p.idPracticante &&
          p.idPracticante.toLowerCase() ===
            String(practicanteId).toLowerCase()) ||
        (p.usuario &&
          p.usuario.toLowerCase() === String(practicanteId).toLowerCase()),
    )
    if (pFound && pFound.desgloseSemanal) {
      const dFound = pFound.desgloseSemanal.find((d) => d.fecha === fechaStr)
      if (dFound) {
        practicante = pFound
        dia = dFound
        return true
      }
    }
    return false
  }

  // 1. Buscar primero en la semana actualmente visible en Reporte Semanal
  if (appState.practicantesReporteSemana) {
    buscarEnListaSemanas(appState.practicantesReporteSemana)
  }

  // 2. Buscar en caché de semanas
  if (!practicante) {
    const semanas = Object.values(appState.cacheReporteSemanal || {})
    for (const lista of semanas) {
      if (buscarEnListaSemanas(lista)) break
    }
  }

  // 3. Si no se encontró en semanas, buscar en appState.practicantes (hoy)
  if (!practicante && appState.practicantes) {
    const pFound = appState.practicantes.find(
      (p) =>
        (p.idPracticante &&
          p.idPracticante.toLowerCase() ===
            String(practicanteId).toLowerCase()) ||
        (p.usuario &&
          p.usuario.toLowerCase() === String(practicanteId).toLowerCase()),
    )
    if (pFound) {
      practicante = pFound
      dia = (pFound.desgloseSemanal || []).find(
        (d) => d.fecha === fechaStr,
      ) || {
        fecha: fechaStr,
        minutos: pFound.minutosHoy || 0,
        estado:
          pFound.entrada && !pFound.salida
            ? 'EN_CURSO'
            : pFound.entrada && pFound.salida
              ? 'COMPLETADO'
              : 'PENDIENTE',
        horaEntradaReal: pFound.entrada ? pFound.entrada.hora : null,
        horaSalidaReal: pFound.salida ? pFound.salida.hora : null,
        entrada: pFound.entrada,
        salida: pFound.salida,
        incidencia: pFound.incidencia,
      }
    }
  }

  if (!practicante || !dia) {
    mostrarToast('No se encontró el registro detallado.', 'warning')
    return
  }

  appState.jornadaActualDetalle = { practicante, dia }

  const elNombre = document.getElementById('modal-jornada-nombre')
  const elSubinfo = document.getElementById('modal-jornada-subinfo')
  const elTags = document.getElementById('modal-jornada-tags')
  const elBody = document.getElementById('modal-jornada-body')

  if (elNombre) {
    elNombre.textContent =
      practicante.nombre || practicante.usuario || 'Practicante'
  }

  const sede = practicante.oficina || 'General'
  const sup =
    practicante.supervisorNombre ||
    practicante.supervisorAsignado ||
    practicante.supervisor ||
    'General'
  const hProg = `${formatearHoraSinSegundos(practicante.horaEntradaOficial)} - ${formatearHoraSinSegundos(practicante.horaSalidaOficial)}`

  const partesFecha = (dia.fecha || '').split('-')
  const fechaFormateada =
    partesFecha.length === 3
      ? `${partesFecha[2]}/${partesFecha[1]}/${partesFecha[0]}`
      : dia.fecha

  if (elSubinfo) {
    elSubinfo.innerHTML = `
      <span class="modal-sub-badge">${sede}</span>
      <span class="modal-sub-dot">•</span>
      <span>${dia.diaNombre ? dia.diaNombre + ', ' : ''}${fechaFormateada}</span>
      <span class="modal-sub-dot">•</span>
      <span>Horario: ${hProg}</span>
      <span class="modal-sub-dot">•</span>
      <span>Sup: ${sup}</span>
    `
  }

  if (elTags) {
    elTags.innerHTML = ''
    elTags.style.display = 'none'
  }

  // Bloques en el cuerpo del modal (Minimalista)
  if (elBody) {
    const ent =
      dia.entrada ||
      (practicante.entrada && dia.fecha === obtenerFechaHoyISO()
        ? practicante.entrada
        : null)
    const sal =
      dia.salida ||
      (practicante.salida && dia.fecha === obtenerFechaHoyISO()
        ? practicante.salida
        : null)
    const inc =
      dia.incidencia ||
      (practicante.incidencia && dia.fecha === obtenerFechaHoyISO()
        ? practicante.incidencia
        : null)

    const hEntradaReal = dia.horaEntradaReal || (ent ? ent.hora : '--')
    const hSalidaReal = dia.horaSalidaReal || (sal ? sal.hora : '--')
    const modoEnt = ent?.modo || (hEntradaReal !== '--' ? 'REAL' : '--')
    const modoSal = sal?.modo || (hSalidaReal !== '--' ? 'REAL' : '--')
    const regPorEnt = ent?.registradoPor || '--'
    const regPorSal = sal?.registradoPor || '--'
    const obsEnt = ent?.observacion || '--'
    const obsSal = sal?.observacion || '--'

    const punt = dia.puntualidad || obtenerPuntualidad(dia, practicante, 5)
    let puntBadge = '<span class="cell-pill cell-completed">A tiempo</span>'
    if (hEntradaReal === '--') {
      puntBadge = '<span class="cell-pill cell-pending">Sin registro</span>'
    } else if (punt) {
      if (punt.nivel === 'naranja') {
        puntBadge = `<span class="cell-pill cell-pending">Tolerancia (+${punt.minutosTarde}m)</span>`
      } else if (punt.nivel === 'rojo') {
        puntBadge = `<span class="cell-pill cell-incident">Tarde (+${punt.minutosTarde}m)</span>`
      }
    }

    const salBadge =
      hSalidaReal !== '--'
        ? '<span class="cell-pill cell-completed">Registrada</span>'
        : '<span class="cell-pill cell-pending">Sin salida</span>'

    const metaMin = practicante.metaDiariaMinutos || 240
    const minutosComp = dia.minutos || 0
    const cumplioMeta = minutosComp >= metaMin
    const sinRegistroDia =
      hEntradaReal === '--' &&
      hSalidaReal === '--' &&
      !inc &&
      dia.estado !== 'FERIADO' &&
      dia.estado !== 'PERMISO_COMPUTADO'
    const metaBadge = sinRegistroDia
      ? '<span class="cell-pill cell-pending">Sin registro</span>'
      : cumplioMeta
        ? '<span class="cell-pill cell-completed">Meta Cumplida</span>'
        : '<span class="cell-pill cell-incident">Horas Incompletas</span>'

    // Formatear modo y supervisor de registro de forma unificada si coinciden
    const nomSupEnt = resolverNombreSupervisor(regPorEnt, practicante)
    const nomSupSal = resolverNombreSupervisor(regPorSal, practicante)
    const humanModoEnt = humanizarModoRegistro(modoEnt)
    const humanModoSal = humanizarModoRegistro(modoSal)

    let infoRegistro = ''
    if (hEntradaReal !== '--' || hSalidaReal !== '--') {
      const modoTexto =
        humanModoEnt === humanModoSal || hSalidaReal === '--'
          ? humanModoEnt
          : `Entrada: ${humanModoEnt} • Salida: ${humanModoSal}`

      const supTexto =
        nomSupEnt === nomSupSal || hSalidaReal === '--'
          ? nomSupEnt
          : `Entrada: ${nomSupEnt} • Salida: ${nomSupSal}`

      infoRegistro = `
        <div class="modal-meta-row">
          <div class="modal-meta-item">
            <span class="modal-meta-lbl">Modalidad:</span>
            <span class="modal-meta-val">${modoTexto}</span>
          </div>
          <div class="modal-meta-item">
            <span class="modal-meta-lbl">Registrado por:</span>
            <span class="modal-meta-val">${supTexto}</span>
          </div>
        </div>
      `
    }

    // Incidencias o notas
    let bloqueNotas = ''
    const tieneObsEnt =
      obsEnt && obsEnt !== '--' && obsEnt !== 'Marcación en tiempo real'
    const tieneObsSal =
      obsSal &&
      obsSal !== '--' &&
      !obsSal.startsWith('Marcación en tiempo real | Duración')

    if (tieneObsEnt || tieneObsSal) {
      bloqueNotas = `
        <div class="modal-notes-clean">
          ${tieneObsEnt ? `<div><span class="modal-note-tag">Nota Entrada:</span> ${obsEnt}</div>` : ''}
          ${tieneObsSal ? `<div><span class="modal-note-tag">Nota Salida:</span> ${obsSal}</div>` : ''}
        </div>
      `
    }

    let bloqueIncidencia = ''
    if (
      inc ||
      dia.estado === 'FALTA' ||
      dia.estado === 'PERMISO_COMPUTADO' ||
      dia.estado === 'FERIADO'
    ) {
      const tipoInc = inc?.tipo || dia.estado
      const obsInc =
        inc?.observacion ||
        (dia.estado === 'FERIADO'
          ? 'Día feriado oficial'
          : 'Sin observación registrada')
      bloqueIncidencia = `
        <div class="modal-alert-clean">
          <div class="modal-alert-icon">ℹ️</div>
          <div class="modal-alert-content">
            <strong>${tipoInc}:</strong> ${obsInc}
          </div>
        </div>
      `
    }

    elBody.innerHTML = `
      <div class="modal-journey-strip">
        <!-- Entrada -->
        <div class="modal-journey-col">
          <span class="modal-col-lbl">ENTRADA</span>
          <div class="modal-col-time ${hEntradaReal !== '--' ? 'time-emerald' : 'time-muted'}">${hEntradaReal}</div>
          <div class="modal-col-badge">${puntBadge}</div>
        </div>

        <div class="modal-journey-divider"></div>

        <!-- Salida -->
        <div class="modal-journey-col">
          <span class="modal-col-lbl">SALIDA</span>
          <div class="modal-col-time ${hSalidaReal !== '--' ? 'time-blue' : 'time-muted'}">${hSalidaReal}</div>
          <div class="modal-col-badge">${salBadge}</div>
        </div>

        <div class="modal-journey-divider"></div>

        <!-- Total Jornada -->
        <div class="modal-journey-col">
          <span class="modal-col-lbl">TOTAL JORNADA</span>
          <div class="modal-col-time time-dark">${formatearMinutos(minutosComp)}</div>
          <div class="modal-col-meta">
            ${metaBadge}
            <span class="modal-meta-target">Meta: ${formatearMinutos(metaMin)}</span>
          </div>
        </div>
      </div>

      ${infoRegistro}
      ${bloqueNotas}
      ${bloqueIncidencia}
    `
  }

  // Sincronizar y poblar inmediatamente los campos de ajuste con los datos de esta jornada
  const entModal =
    dia.entrada ||
    (practicante.entrada && dia.fecha === obtenerFechaHoyISO()
      ? practicante.entrada
      : null)
  const salModal =
    dia.salida ||
    (practicante.salida && dia.fecha === obtenerFechaHoyISO()
      ? practicante.salida
      : null)
  const hEntModal = dia.horaEntradaReal || (entModal ? entModal.hora : '')
  const hSalModal = dia.horaSalidaReal || (salModal ? salModal.hora : '')
  const incModal =
    dia.incidencia ||
    (practicante.incidencia && dia.fecha === obtenerFechaHoyISO()
      ? practicante.incidencia
      : null)

  // Ajustar texto del botón de edición según si el día ya tiene registros o está vacío
  const btnAbrirEdicion = document.getElementById('btn-abrir-edicion-jornada')
  if (btnAbrirEdicion) {
    const esDiaSinRegistro = !hEntModal && !hSalModal && !incModal
    btnAbrirEdicion.innerHTML = `
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        style="margin-right: 2px; vertical-align: middle"
      >
        <path
          d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"
        ></path>
        <path
          d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"
        ></path>
      </svg>
      ${esDiaSinRegistro ? 'Registrar Jornada' : 'Editar Jornada'}
    `
  }

  const inputFecha = document.getElementById('edit-jornada-fecha')
  const inputEntrada = document.getElementById('edit-jornada-entrada')
  const inputSalida = document.getElementById('edit-jornada-salida')
  const inputMotivo = document.getElementById('edit-jornada-motivo')

  if (inputFecha) inputFecha.value = dia.fecha || obtenerFechaHoyISO()
  if (inputEntrada) inputEntrada.value = formatearHoraParaInputTime(hEntModal)
  if (inputSalida) inputSalida.value = formatearHoraParaInputTime(hSalModal)
  if (inputMotivo) inputMotivo.value = ''

  // Horarios oficiales para botones de marcación rápida
  const hOficialEnt = formatearHoraParaInputTime(
    practicante.horaEntradaOficial || '',
  )
  const hOficialSal = formatearHoraParaInputTime(
    practicante.horaSalidaOficial || '',
  )
  const txtEnt = document.getElementById('txt-oficial-entrada')
  const txtSal = document.getElementById('txt-oficial-salida')
  if (txtEnt)
    txtEnt.textContent = hOficialEnt ? `Oficial: ${hOficialEnt}` : 'Oficial'
  if (txtSal)
    txtSal.textContent = hOficialSal ? `Oficial: ${hOficialSal}` : 'Oficial'

  actualizarCalculoHorasEnVivoEdicion()

  // Iniciar siempre en Modo Consulta Limpio (Opción 1: Sin redundancia)
  const bodyDetalle = document.getElementById('modal-jornada-body')
  const formEdicion = document.getElementById('modal-jornada-edit-form')
  const actionsDetalle = document.getElementById(
    'modal-jornada-actions-detalle',
  )
  const actionsEdicion = document.getElementById(
    'modal-jornada-actions-edicion',
  )

  if (bodyDetalle) bodyDetalle.classList.remove('hidden')
  if (formEdicion) formEdicion.classList.add('hidden')
  if (actionsDetalle) actionsDetalle.classList.remove('hidden')
  if (actionsEdicion) actionsEdicion.classList.add('hidden')

  modal.classList.remove('hidden')
}

function cerrarModalDetalleJornada() {
  const modal = document.getElementById('modal-detalle-jornada')
  if (modal) modal.classList.add('hidden')
  appState.jornadaActualDetalle = null
}

/**
 * ==========================================================
 * EDICIÓN DE JORNADA DIARIA (ENTRADA, SALIDA, FECHA Y HORAS)
 * ==========================================================
 */
function formatearHoraParaInputTime(valor) {
  if (!valor || valor === '--') return ''
  const m = String(valor).match(/(\d{1,2}):(\d{2})/)
  if (!m) return ''
  return `${m[1].padStart(2, '0')}:${m[2]}`
}

function activarModoEdicionJornada() {
  if (!appState.jornadaActualDetalle) {
    mostrarToast('No hay una jornada seleccionada para editar.', 'warning')
    return
  }

  // Alternar a vista de formulario de edición (Opción 1: Transición Limpia)
  const bodyDetalle = document.getElementById('modal-jornada-body')
  const formEdicion = document.getElementById('modal-jornada-edit-form')
  const actionsDetalle = document.getElementById(
    'modal-jornada-actions-detalle',
  )
  const actionsEdicion = document.getElementById(
    'modal-jornada-actions-edicion',
  )

  if (bodyDetalle) bodyDetalle.classList.add('hidden')
  if (formEdicion) formEdicion.classList.remove('hidden')
  if (actionsDetalle) actionsDetalle.classList.add('hidden')
  if (actionsEdicion) actionsEdicion.classList.remove('hidden')

  actualizarCalculoHorasEnVivoEdicion()

  const inputMotivo = document.getElementById('edit-jornada-motivo')
  if (inputMotivo) {
    inputMotivo.value = ''
    inputMotivo.focus()
  }
}

function cancelarModoEdicionJornada() {
  // Revertir valores a los originales
  if (appState.jornadaActualDetalle) {
    const { practicante, dia } = appState.jornadaActualDetalle
    const ent =
      dia.entrada ||
      (practicante.entrada && dia.fecha === obtenerFechaHoyISO()
        ? practicante.entrada
        : null)
    const sal =
      dia.salida ||
      (practicante.salida && dia.fecha === obtenerFechaHoyISO()
        ? practicante.salida
        : null)

    const hEnt = dia.horaEntradaReal || (ent ? ent.hora : '')
    const hSal = dia.horaSalidaReal || (sal ? sal.hora : '')

    const inputFecha = document.getElementById('edit-jornada-fecha')
    const inputEntrada = document.getElementById('edit-jornada-entrada')
    const inputSalida = document.getElementById('edit-jornada-salida')
    const inputMotivo = document.getElementById('edit-jornada-motivo')

    if (inputFecha) inputFecha.value = dia.fecha || obtenerFechaHoyISO()
    if (inputEntrada) inputEntrada.value = formatearHoraParaInputTime(hEnt)
    if (inputSalida) inputSalida.value = formatearHoraParaInputTime(hSal)
    if (inputMotivo) inputMotivo.value = ''
  }

  // Regresar a la vista de Consulta limpia
  const bodyDetalle = document.getElementById('modal-jornada-body')
  const formEdicion = document.getElementById('modal-jornada-edit-form')
  const actionsDetalle = document.getElementById(
    'modal-jornada-actions-detalle',
  )
  const actionsEdicion = document.getElementById(
    'modal-jornada-actions-edicion',
  )

  if (bodyDetalle) bodyDetalle.classList.remove('hidden')
  if (formEdicion) formEdicion.classList.add('hidden')
  if (actionsDetalle) actionsDetalle.classList.remove('hidden')
  if (actionsEdicion) actionsEdicion.classList.add('hidden')
}

function aplicarHoraOficialEntrada() {
  if (!appState.jornadaActualDetalle?.practicante) return
  const hOficial = formatearHoraParaInputTime(
    appState.jornadaActualDetalle.practicante.horaEntradaOficial || '',
  )
  if (!hOficial) {
    mostrarToast(
      'Este practicante no tiene hora oficial de entrada configurada.',
      'warning',
    )
    return
  }
  const inputEnt = document.getElementById('edit-jornada-entrada')
  if (inputEnt) {
    inputEnt.value = hOficial
    actualizarCalculoHorasEnVivoEdicion()
  }
}

function aplicarHoraOficialSalida() {
  if (!appState.jornadaActualDetalle?.practicante) return
  const hOficial = formatearHoraParaInputTime(
    appState.jornadaActualDetalle.practicante.horaSalidaOficial || '',
  )
  if (!hOficial) {
    mostrarToast(
      'Este practicante no tiene hora oficial de salida configurada.',
      'warning',
    )
    return
  }
  const inputSal = document.getElementById('edit-jornada-salida')
  if (inputSal) {
    inputSal.value = hOficial
    actualizarCalculoHorasEnVivoEdicion()
  }
}

function actualizarCalculoHorasEnVivoEdicion() {
  const inputEntrada = document.getElementById('edit-jornada-entrada')
  const inputSalida = document.getElementById('edit-jornada-salida')
  const elHoras = document.getElementById('edit-preview-horas')
  const elStatus = document.getElementById('edit-preview-status')
  const boxBanner = document.getElementById('edit-jornada-preview-box')
  const btnGuardar = document.getElementById('btn-guardar-edicion')

  const entVal = inputEntrada ? inputEntrada.value.trim() : ''
  const salVal = inputSalida ? inputSalida.value.trim() : ''

  let metaMin = 240
  if (
    appState.jornadaActualDetalle &&
    appState.jornadaActualDetalle.practicante
  ) {
    metaMin = appState.jornadaActualDetalle.practicante.metaDiariaMinutos || 240
  }

  if (boxBanner) {
    boxBanner.classList.remove('preview-valid', 'preview-invalid')
  }

  if (entVal && salVal) {
    const minCalculados = calcularMinutosEntreHoras(salVal, entVal)
    if (minCalculados <= 0) {
      if (elHoras) elHoras.textContent = 'Horario Inválido'
      if (elStatus) {
        elStatus.innerHTML =
          '<span class="cell-pill cell-incident">Salida debe ser posterior</span>'
      }
      if (boxBanner) boxBanner.classList.add('preview-invalid')
      if (btnGuardar) btnGuardar.disabled = true
    } else {
      const horasStr = formatearMinutos(minCalculados)
      if (elHoras) elHoras.textContent = horasStr
      const cumplio = minCalculados >= metaMin
      const badgeHtml = cumplio
        ? `<span class="cell-pill cell-completed">Meta Cumplida (${formatearMinutos(metaMin)})</span>`
        : `<span class="cell-pill cell-pending">Incompleta (Meta: ${formatearMinutos(metaMin)})</span>`
      if (elStatus) elStatus.innerHTML = badgeHtml
      if (boxBanner) boxBanner.classList.add('preview-valid')
      if (btnGuardar) btnGuardar.disabled = false
    }
  } else if (entVal && !salVal) {
    if (elHoras) elHoras.textContent = 'En curso'
    if (elStatus) {
      elStatus.innerHTML =
        '<span class="cell-pill cell-pending">Solo Entrada registrada</span>'
    }
    if (btnGuardar) btnGuardar.disabled = false
  } else {
    if (elHoras) elHoras.textContent = '--:--'
    if (elStatus) {
      elStatus.innerHTML =
        '<span class="cell-pill cell-pending">Ingrese horario</span>'
    }
    if (btnGuardar) btnGuardar.disabled = false
  }
}

async function guardarEdicionJornada() {
  if (!appState.jornadaActualDetalle) return
  const { practicante, dia } = appState.jornadaActualDetalle

  const inputFecha = document.getElementById('edit-jornada-fecha')
  const inputEntrada = document.getElementById('edit-jornada-entrada')
  const inputSalida = document.getElementById('edit-jornada-salida')
  const inputMotivo = document.getElementById('edit-jornada-motivo')
  const btnGuardar = document.getElementById('btn-guardar-edicion')

  const fechaNueva = inputFecha ? inputFecha.value.trim() : dia.fecha
  const horaEntrada = inputEntrada ? inputEntrada.value.trim() : ''
  const horaSalida = inputSalida ? inputSalida.value.trim() : ''
  const motivo = inputMotivo ? inputMotivo.value.trim() : ''

  if (!fechaNueva) {
    mostrarToast('Debes seleccionar una fecha válida.', 'warning')
    return
  }

  const esDiaSinRegistro =
    !dia.entrada &&
    !dia.salida &&
    !dia.incidencia &&
    !dia.horaEntradaReal &&
    !dia.horaSalidaReal
  if (esDiaSinRegistro && !horaEntrada && !horaSalida) {
    mostrarToast(
      'Debes ingresar al menos una hora de entrada o salida para registrar la jornada.',
      'warning',
    )
    if (inputEntrada) inputEntrada.focus()
    return
  }

  if (horaEntrada && horaSalida) {
    const diff = calcularMinutosEntreHoras(horaSalida, horaEntrada)
    if (diff <= 0) {
      mostrarToast(
        'La hora de salida debe ser posterior a la hora de entrada.',
        'error',
      )
      return
    }
  }

  if (!motivo) {
    mostrarToast(
      'Por favor ingresa una justificación o motivo para la corrección.',
      'warning',
    )
    if (inputMotivo) inputMotivo.focus()
    return
  }

  const supervisorId =
    appState.supervisor?.idSupervisor ||
    appState.supervisor?.usuario ||
    'Supervisor'
  const supervisorNombre =
    appState.supervisor?.nombre || appState.supervisor?.usuario || supervisorId

  const payload = {
    accion: 'editar_marcacion',
    idPracticante: practicante.idPracticante || practicante.usuario,
    fechaOriginal: dia.fecha,
    fechaNueva: fechaNueva,
    horaEntrada: horaEntrada,
    horaSalida: horaSalida,
    motivo: motivo,
    registradoPor: supervisorId,
    nombreSupervisor: supervisorNombre,
  }

  const textoBtnOriginal = btnGuardar ? btnGuardar.innerHTML : ''
  if (btnGuardar) {
    btnGuardar.disabled = true
    btnGuardar.innerHTML = 'Guardando...'
  }
  setSyncStatus('syncing', 'Guardando corrección...')

  try {
    const data = await llamarAppsScript(payload, true)

    if (!data.success) {
      throw new Error(data.error || 'Error al guardar la corrección.')
    }

    setSyncStatus('success', 'Jornada actualizada ✔')
    mostrarToast(
      data.mensaje || 'Jornada actualizada correctamente.',
      'success',
    )

    // Actualizar estado en memoria
    const j = data.jornada || {}
    const pIdTarget = (
      practicante.idPracticante ||
      practicante.usuario ||
      ''
    ).toLowerCase()
    const hoyISO = obtenerFechaHoyISO()

    // Si el usuario cambió la fecha del registro a un día distinto, sincronizar limpio desde Sheets
    if (j.fecha && dia.fecha && j.fecha !== dia.fecha) {
      cerrarModalDetalleJornada()
      await recargarDatos()
      return
    }

    const actualizarPracticanteEnLista = (pItem) => {
      if (!pItem) return

      // 1. Si corresponde a hoy, actualizar propiedades directas de hoy
      if (j.fecha === hoyISO || dia.fecha === hoyISO) {
        if (j.horaEntrada) {
          pItem.entrada = {
            idRegistro: pItem.entrada?.idRegistro || 'EDITADO',
            hora: j.horaEntrada,
            modo: 'EDITADO',
            registradoPor: supervisorId,
            observacion: j.observacionesEntrada || motivo,
          }
        }
        if (j.horaSalida) {
          pItem.salida = {
            idRegistro: pItem.salida?.idRegistro || 'EDITADO',
            hora: j.horaSalida,
            modo: 'EDITADO',
            registradoPor: supervisorId,
            observacion: j.observacionesSalida || motivo,
          }
          pItem.minutosHoy = j.minutosTrabajados || 0
        }
        if (pItem.incidencia && (j.horaEntrada || j.horaSalida)) {
          pItem.incidencia = null
        }
      }

      // 2. Actualizar entrada del desglose semanal
      if (Array.isArray(pItem.desgloseSemanal)) {
        const diaFound = pItem.desgloseSemanal.find(
          (d) => d.fecha === (j.fecha || dia.fecha),
        )
        if (diaFound) {
          const metaDiaria = pItem.metaDiariaMinutos || 240
          const fechaDia = j.fecha || diaFound.fecha
          diaFound.fecha = fechaDia
          diaFound.horaEntradaReal = j.horaEntrada || null
          diaFound.horaSalidaReal = j.horaSalida || null

          if (j.horaEntrada || j.horaSalida) {
            diaFound.incidencia = null
          }

          if (j.horaEntrada && j.horaSalida) {
            diaFound.minutos = j.minutosTrabajados || 0
            diaFound.estado = 'COMPLETADO'
            diaFound.horasFormateadas =
              j.horasTrabajadas || formatearMinutosHHMM(diaFound.minutos)
          } else if (j.horaEntrada && !j.horaSalida) {
            if (fechaDia === hoyISO) {
              const ahoraStr = new Date().toLocaleTimeString('es-PE', {
                hour12: false,
              })
              diaFound.minutos = calcularMinutosEntreHoras(
                ahoraStr,
                j.horaEntrada,
              )
              diaFound.estado = 'EN_CURSO'
              diaFound.horasFormateadas = `En curso (${formatearMinutosHHMM(diaFound.minutos)})`
            } else if (fechaDia < hoyISO) {
              diaFound.minutos = metaDiaria
              diaFound.estado = 'COMPLETADO'
              diaFound.horasFormateadas = formatearMinutosHHMM(metaDiaria)
            } else {
              diaFound.minutos = 0
              diaFound.estado = 'EN_CURSO'
              diaFound.horasFormateadas = 'En curso'
            }
          } else if (!j.horaEntrada && j.horaSalida) {
            diaFound.minutos = j.minutosTrabajados || 0
            diaFound.estado = 'COMPLETADO'
            diaFound.horasFormateadas =
              j.horasTrabajadas || formatearMinutosHHMM(diaFound.minutos)
          } else {
            diaFound.minutos = 0
            diaFound.estado = fechaDia < hoyISO ? 'NO_REGISTRADO' : 'EN_ESPERA'
            diaFound.horasFormateadas = '--'
          }

          diaFound.cumplioMeta = (diaFound.minutos || 0) >= metaDiaria
          diaFound.entrada = j.horaEntrada
            ? {
                idRegistro: diaFound.entrada?.idRegistro || 'EDITADO',
                hora: j.horaEntrada,
                modo: 'EDITADO',
                registradoPor: supervisorId,
                observacion: j.observacionesEntrada || motivo,
              }
            : null
          diaFound.salida = j.horaSalida
            ? {
                idRegistro: diaFound.salida?.idRegistro || 'EDITADO',
                hora: j.horaSalida,
                modo: 'EDITADO',
                registradoPor: supervisorId,
                observacion: j.observacionesSalida || motivo,
              }
            : null

          // Recalcular puntualidad desde cero con la nueva hora de entrada
          diaFound.puntualidad = null
          diaFound.puntualidad = obtenerPuntualidad(diaFound, pItem, 5)

          // Recalcular total y balance semanal con las mismas reglas del backend
          const totalMin = pItem.desgloseSemanal.reduce((acc, d) => {
            if (d.estado === 'EN_CURSO') return acc
            return acc + (d.minutos || 0)
          }, 0)
          pItem.minutosSemanaTotal = totalMin

          const metaSemanal = pItem.metaSemanalMinutos || metaDiaria * 5
          const diaHoyIdx = pItem.desgloseSemanal.findIndex(
            (d) => d.fecha === hoyISO,
          )
          const ultimoDia =
            pItem.desgloseSemanal[pItem.desgloseSemanal.length - 1]
          if (diaHoyIdx >= 0) {
            pItem.saldoSemanalMinutos = totalMin - metaDiaria * (diaHoyIdx + 1)
          } else if (ultimoDia && ultimoDia.fecha < hoyISO) {
            pItem.saldoSemanalMinutos = totalMin - metaSemanal
          } else {
            pItem.saldoSemanalMinutos = 0
          }
          pItem.porcentajeSemana = Math.min(
            100,
            Math.round((totalMin / metaSemanal) * 100),
          )
        }
      }
    }

    const objetosActualizados = new Set()
    const listasCandidatas = [
      appState.practicantes,
      appState.practicantesReporteSemana,
      ...Object.values(appState.cacheReporteSemanal || {}),
    ]
    listasCandidatas.forEach((lista) => {
      if (!Array.isArray(lista)) return
      const pFound = lista.find(
        (item) =>
          (item.idPracticante &&
            item.idPracticante.toLowerCase() === pIdTarget) ||
          (item.usuario && item.usuario.toLowerCase() === pIdTarget),
      )
      if (pFound && !objetosActualizados.has(pFound)) {
        objetosActualizados.add(pFound)
        actualizarPracticanteEnLista(pFound)
      }
    })

    // 3. Si la auditoría está cargada, refrescarla en segundo plano
    if (appState.registrosAuditoria && appState.registrosAuditoria.length > 0) {
      cargarAuditoriaRegistros(true).catch(() => {})
    }

    cerrarModalDetalleJornada()
    renderizarTodo()
  } catch (err) {
    setSyncStatus('error', 'Error al corregir')
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo guardar la corrección de jornada',
      contexto: `${practicante.nombre || practicante.usuario} • Fecha: ${fechaNueva}`,
      mensaje: formatearErrorLegible(err),
      nota: 'Los cambios no se guardaron en Google Sheets. Cierra este aviso y vuelve a intentarlo.',
    })
  } finally {
    if (btnGuardar) {
      btnGuardar.disabled = false
      btnGuardar.innerHTML = textoBtnOriginal || 'Guardar Cambios'
    }
  }
}

function abrirEdicionJornadaHoy(idPracticante) {
  const hoyISO = obtenerFechaHoyISO()
  abrirModalDetalleJornada(idPracticante, hoyISO)
  activarModoEdicionJornada()
}

// ==========================================================
// RECONCILIACIÓN AUTOMÁTICA ANTE CONFLICTOS DE CONCURRENCIA
// ==========================================================
function sincronizarDesgloseHoyDesdeEstado(idPracticante, practicanteObj) {
  if (!practicanteObj) return
  if (practicanteObj.entrada && practicanteObj.salida) {
    const mins =
      typeof practicanteObj.minutosHoy === 'number' &&
      practicanteObj.minutosHoy > 0
        ? practicanteObj.minutosHoy
        : calcularMinutosEntreHoras(
            practicanteObj.salida.hora,
            practicanteObj.entrada.hora,
          )
    actualizarDesgloseSemanalEnMemoria(idPracticante, 'ENTRADA', {
      hora: practicanteObj.entrada.hora,
    })
    actualizarDesgloseSemanalEnMemoria(idPracticante, 'SALIDA', {
      hora: practicanteObj.salida.hora,
      minutosSesion: mins,
    })
  } else if (practicanteObj.entrada) {
    actualizarDesgloseSemanalEnMemoria(idPracticante, 'ENTRADA', {
      hora: practicanteObj.entrada.hora,
    })
  } else if (practicanteObj.incidencia) {
    actualizarDesgloseSemanalEnMemoria(idPracticante, 'INCIDENCIA', {
      tipo: practicanteObj.incidencia.tipo,
    })
  } else {
    actualizarDesgloseSemanalEnMemoria(idPracticante, 'ANULAR_ENTRADA')
  }
}

function reconciliarPracticanteDesdeConflicto(
  idx,
  idPracticante,
  estadoActualHoy,
  mensajeConflicto,
) {
  if (!estadoActualHoy) return
  const p = appState.practicantes && appState.practicantes[idx]
  if (p) {
    p.entrada = estadoActualHoy.entrada || null
    p.salida = estadoActualHoy.salida || null
    p.incidencia = estadoActualHoy.incidencia || null
    p.minutosHoy =
      typeof estadoActualHoy.minutosHoy === 'number'
        ? estadoActualHoy.minutosHoy
        : 0
    sincronizarDesgloseHoyDesdeEstado(idPracticante, p)
  }

  // Mantener consistencia también en cachés de la semana actual si existen referencias separadas
  const coleccionesExtra = []
  if (
    Array.isArray(appState.practicantesReporteSemana) &&
    appState.practicantesReporteSemana !== appState.practicantes
  ) {
    coleccionesExtra.push(appState.practicantesReporteSemana)
  }
  if (appState.cacheReporteSemanal && appState.semanasDisponibles) {
    const semActual = appState.semanasDisponibles.find((s) => s.esActual)
    const claveActual = semActual ? semActual.lunes : null
    if (
      claveActual &&
      Array.isArray(appState.cacheReporteSemanal[claveActual])
    ) {
      const listaSem = appState.cacheReporteSemanal[claveActual]
      if (
        listaSem !== appState.practicantes &&
        !coleccionesExtra.includes(listaSem)
      ) {
        coleccionesExtra.push(listaSem)
      }
    }
  }
  const claveMatch = String(idPracticante || '')
    .trim()
    .toLowerCase()
  coleccionesExtra.forEach((lista) => {
    const item = lista.find(
      (it) =>
        (it.idPracticante &&
          String(it.idPracticante).trim().toLowerCase() === claveMatch) ||
        String(it.usuario || '')
          .trim()
          .toLowerCase() === claveMatch ||
        String(it.nombre || '')
          .trim()
          .toLowerCase() === claveMatch,
    )
    if (item) {
      item.entrada = estadoActualHoy.entrada || null
      item.salida = estadoActualHoy.salida || null
      item.incidencia = estadoActualHoy.incidencia || null
      item.minutosHoy =
        typeof estadoActualHoy.minutosHoy === 'number'
          ? estadoActualHoy.minutosHoy
          : 0
    }
  })

  renderizarTodo()
  setSyncStatus('success', 'Pantalla actualizada')
  mostrarToast(
    mensajeConflicto ||
      'Este practicante ya fue actualizado por otro usuario. Tu pantalla fue sincronizada.',
    'warning',
    7500,
  )
}

// ==========================================================
// EJECUTAR MARCACIÓN INLIVE (0ms DE ESPERA CON ROLLBACK)
// ==========================================================
async function ejecutarMarcacion(idPracticante, tipo, idx) {
  const chkId = tipo === 'ENTRADA' ? `chk-entrada-${idx}` : `chk-salida-${idx}`
  const obsId = tipo === 'ENTRADA' ? `obs-entrada-${idx}` : `obs-salida-${idx}`

  const checkbox = document.getElementById(chkId)
  const obsInput = document.getElementById(obsId)

  const practicante = appState.practicantes[idx]
  if (!practicante) return

  const borradorPrevio = obtenerBorradorMarcacion(practicante, tipo)
  const usarHoraOficial = checkbox
    ? checkbox.checked
    : !!(borradorPrevio && borradorPrevio.usarHoraOficial)
  const observacionCruda = obsInput
    ? obsInput.value
    : borradorPrevio
      ? borradorPrevio.observacion
      : ''
  const observacion = String(observacionCruda || '').trim()

  const estadoAnterior = JSON.parse(JSON.stringify(practicante))

  let horaVisual = new Date().toLocaleTimeString('es-PE', {
    hour12: false,
  })
  if (usarHoraOficial) {
    horaVisual =
      tipo === 'ENTRADA'
        ? practicante.horaEntradaOficial
        : practicante.horaSalidaOficial
  }

  const supervisorId =
    appState.supervisor && appState.supervisor.idSupervisor
      ? appState.supervisor.idSupervisor
      : appState.supervisor
        ? appState.supervisor.usuario
        : 'Supervisor'
  const supervisorNombre =
    appState.supervisor && appState.supervisor.nombre
      ? appState.supervisor.nombre
      : appState.supervisor
        ? appState.supervisor.usuario
        : supervisorId

  const detalle = {
    idRegistro: 'TEMP-' + Date.now(),
    hora: horaVisual,
    modo: usarHoraOficial ? 'HORA_OFICIAL' : 'REAL',
    registradoPor: supervisorId,
    observacion: observacion,
  }

  // 1. ACTUALIZACIÓN VISUAL INMEDIATA EN MEMORIA (0 ms)
  if (tipo === 'ENTRADA') {
    practicante.entrada = detalle
    practicante.minutosHoy = 0
    actualizarDesgloseSemanalEnMemoria(idPracticante, 'ENTRADA', {
      hora: horaVisual,
    })
  } else {
    practicante.salida = detalle
    if (practicante.entrada) {
      const minutosSesion = calcularMinutosEntreHoras(
        horaVisual,
        practicante.entrada.hora,
      )
      practicante.minutosHoy = minutosSesion
      practicante.minutosSemanaTotal =
        (practicante.minutosSemanaTotal || 0) + minutosSesion
      actualizarDesgloseSemanalEnMemoria(idPracticante, 'SALIDA', {
        hora: horaVisual,
        minutosSesion: minutosSesion,
      })
    }
  }

  limpiarBorradorMarcacion(practicante, tipo)
  renderizarTodo()
  setSyncStatus('syncing', 'Guardando...')

  // 2. Envío en segundo plano
  try {
    const res = await llamarAppsScript(
      {
        accion: 'marcar',
        idPracticante: idPracticante,
        usuarioPracticante: idPracticante,
        tipo: tipo,
        usarHoraOficial: usarHoraOficial,
        observacion: observacion,
        registradoPor: supervisorId,
        nombreSupervisor: supervisorNombre,
      },
      false,
    )

    if (res.registro && res.registro.idRegistro) {
      if (tipo === 'ENTRADA' && practicante.entrada) {
        practicante.entrada.idRegistro = res.registro.idRegistro
      } else if (tipo === 'SALIDA' && practicante.salida) {
        practicante.salida.idRegistro = res.registro.idRegistro
        if (res.registro.minutosTrabajados) {
          practicante.minutosHoy = res.registro.minutosTrabajados
        }
      }
    }

    setSyncStatus('success', 'Guardado ✔')
  } catch (err) {
    // Si fue un conflicto de concurrencia con otro usuario, reconciliar sin error crítico
    if (err && err._esConflicto && err._estadoActualHoy) {
      appState.practicantes[idx] = estadoAnterior
      reconciliarPracticanteDesdeConflicto(
        idx,
        idPracticante,
        err._estadoActualHoy,
        err.message,
      )
      return
    }

    // ROLLBACK (error de red o servidor)
    appState.practicantes[idx] = estadoAnterior
    guardarBorradorMarcacion(estadoAnterior, tipo, {
      observacion: observacionCruda,
      usarHoraOficial: usarHoraOficial,
    })
    sincronizarDesgloseHoyDesdeEstado(idPracticante, estadoAnterior)
    renderizarTodo()
    setSyncStatus('error', 'Error al guardar')
    mostrarErrorPantallaCompleta({
      titulo: `No se pudo guardar la ${tipo}`,
      contexto: `${estadoAnterior.nombre || estadoAnterior.usuario} • Hora intentada: ${horaVisual}`,
      mensaje: formatearErrorLegible(err),
      nota: 'La marcación fue revertida en pantalla y NO se registró en Google Sheets. Cierra este aviso y vuelve a marcar.',
    })
  }
}

// ==========================================================
// ANULACIÓN / DESHACER (CON ROLLBACK)
// ==========================================================
function solicitarAnulacion(
  idPracticante,
  idRegistro,
  detalle,
  idx,
  tipoAnulacion,
  nombrePracticante,
) {
  // Si idRegistro aún es provisional TEMP-, verificar si ya se actualizó en memoria con el ID definitivo
  const p = appState.practicantes && appState.practicantes[idx]
  if (p) {
    if (
      tipoAnulacion === 'ENTRADA' &&
      p.entrada &&
      p.entrada.idRegistro &&
      !p.entrada.idRegistro.startsWith('TEMP-')
    ) {
      idRegistro = p.entrada.idRegistro
    } else if (
      tipoAnulacion === 'SALIDA' &&
      p.salida &&
      p.salida.idRegistro &&
      !p.salida.idRegistro.startsWith('TEMP-')
    ) {
      idRegistro = p.salida.idRegistro
    } else if (
      tipoAnulacion === 'INCIDENCIA' &&
      p.incidencia &&
      p.incidencia.idRegistro &&
      !p.incidencia.idRegistro.startsWith('TEMP-')
    ) {
      idRegistro = p.incidencia.idRegistro
    }
  }

  appState.pendienteAnular = {
    idPracticante,
    idRegistro,
    idx,
    tipoAnulacion,
    nombrePracticante: nombrePracticante || idPracticante,
  }
  document.getElementById('anular-desc').innerHTML =
    `¿Deseas revertir la <strong>${detalle}</strong> de <strong>${nombrePracticante || idPracticante}</strong>?`
  document.getElementById('anular-motivo').value = ''
  document.getElementById('modal-anular').classList.remove('hidden')
}

function cerrarModalAnular() {
  appState.pendienteAnular = null
  document.getElementById('modal-anular').classList.add('hidden')
}

async function confirmarAnulacion() {
  if (!appState.pendienteAnular) return

  let { idPracticante, idRegistro, idx, tipoAnulacion } =
    appState.pendienteAnular
  const motivo = document.getElementById('anular-motivo').value.trim()
  cerrarModalAnular()

  const practicante = appState.practicantes[idx]
  if (!practicante) return

  // Re-validar si mientras el modal estuvo abierto ya llegó el ID definitivo de Sheets
  if (
    tipoAnulacion === 'ENTRADA' &&
    practicante.entrada &&
    practicante.entrada.idRegistro &&
    !practicante.entrada.idRegistro.startsWith('TEMP-')
  ) {
    idRegistro = practicante.entrada.idRegistro
  } else if (
    tipoAnulacion === 'SALIDA' &&
    practicante.salida &&
    practicante.salida.idRegistro &&
    !practicante.salida.idRegistro.startsWith('TEMP-')
  ) {
    idRegistro = practicante.salida.idRegistro
  } else if (
    tipoAnulacion === 'INCIDENCIA' &&
    practicante.incidencia &&
    practicante.incidencia.idRegistro &&
    !practicante.incidencia.idRegistro.startsWith('TEMP-')
  ) {
    idRegistro = practicante.incidencia.idRegistro
  }

  // Si aún tiene TEMP-, significa que el guardado anterior sigue viajando en red (menos de 1 seg).
  // Esperar brevemente (hasta 1.5 seg) a que termine de llegar el ID real de Sheets para evitar fallos
  if (String(idRegistro).startsWith('TEMP-')) {
    setSyncStatus('syncing', 'Esperando guardado previo...')
    let intentos = 0
    while (intentos < 10) {
      await new Promise((r) => setTimeout(r, 150))
      intentos++
      const pActual = appState.practicantes[idx]
      if (!pActual) break
      let idActual = ''
      if (tipoAnulacion === 'ENTRADA' && pActual.entrada)
        idActual = pActual.entrada.idRegistro
      else if (tipoAnulacion === 'SALIDA' && pActual.salida)
        idActual = pActual.salida.idRegistro
      else if (tipoAnulacion === 'INCIDENCIA' && pActual.incidencia)
        idActual = pActual.incidencia.idRegistro

      if (idActual && !idActual.startsWith('TEMP-')) {
        idRegistro = idActual
        break
      }
    }
  }

  const estadoAnterior = JSON.parse(JSON.stringify(practicante))

  if (tipoAnulacion === 'SALIDA') {
    if (practicante.salida && practicante.entrada) {
      const minutosSesion = calcularMinutosEntreHoras(
        practicante.salida.hora,
        practicante.entrada.hora,
      )
      practicante.minutosSemanaTotal = Math.max(
        0,
        (practicante.minutosSemanaTotal || 0) - minutosSesion,
      )
    }
    practicante.salida = null
    const ahoraStr = new Date().toLocaleTimeString('es-PE', { hour12: false })
    if (practicante.entrada) {
      practicante.minutosHoy = calcularMinutosEntreHoras(
        ahoraStr,
        practicante.entrada.hora,
      )
    }
    sincronizarDesgloseHoyDesdeEstado(idPracticante, practicante)
  } else if (tipoAnulacion === 'ENTRADA') {
    practicante.entrada = null
    practicante.salida = null
    practicante.minutosHoy = 0
    sincronizarDesgloseHoyDesdeEstado(idPracticante, practicante)
  } else if (tipoAnulacion === 'INCIDENCIA') {
    practicante.incidencia = null
    sincronizarDesgloseHoyDesdeEstado(idPracticante, practicante)
  }

  renderizarTodo()
  setSyncStatus('syncing', 'Anulando...')

  const supervisorId =
    appState.supervisor && appState.supervisor.idSupervisor
      ? appState.supervisor.idSupervisor
      : appState.supervisor
        ? appState.supervisor.usuario
        : 'Supervisor'
  const supervisorNombre =
    appState.supervisor && appState.supervisor.nombre
      ? appState.supervisor.nombre
      : appState.supervisor
        ? appState.supervisor.usuario
        : supervisorId

  try {
    const resAnul = await llamarAppsScript(
      {
        accion: 'anular',
        idRegistro: idRegistro,
        motivo: motivo || 'Anulado por supervisor',
        registradoPor: supervisorId,
        nombreSupervisor: supervisorNombre,
      },
      false,
    )

    if (resAnul && resAnul.yaAnulado) {
      setSyncStatus('success', 'Pantalla actualizada')
      mostrarToast(
        'Este registro ya había sido anulado previamente por otro usuario. Tu pantalla está al día.',
        'info',
        5000,
      )
    } else {
      setSyncStatus('success', 'Marcación anulada ✔')
    }
  } catch (err) {
    if (err && err._esConflicto && err._estadoActualHoy) {
      appState.practicantes[idx] = estadoAnterior
      reconciliarPracticanteDesdeConflicto(
        idx,
        idPracticante,
        err._estadoActualHoy,
        err.message,
      )
      return
    }

    appState.practicantes[idx] = estadoAnterior
    sincronizarDesgloseHoyDesdeEstado(idPracticante, estadoAnterior)
    renderizarTodo()
    setSyncStatus('error', 'Error al anular')
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo anular la marcación',
      contexto: `${estadoAnterior.nombre || estadoAnterior.usuario} • ${tipoAnulacion}`,
      mensaje: formatearErrorLegible(err),
      nota: 'La anulación fue revertida en pantalla y el registro sigue activo en Google Sheets. Cierra este aviso y vuelve a intentarlo.',
    })
  }
}

// ==========================================================
// INCIDENCIAS / AUSENCIAS
// ==========================================
function abrirModalIncidencia(idPracticante, idx, nombrePracticante) {
  appState.pendienteIncidencia = {
    idPracticante,
    idx,
    nombrePracticante: nombrePracticante || idPracticante,
  }
  document.getElementById('incidencia-desc').textContent =
    `Registrar falta o inasistencia para: ${nombrePracticante || idPracticante}.`
  document.getElementById('incidencia-obs').value = ''
  actualizarInfoTipoIncidencia()
  document.getElementById('modal-incidencia').classList.remove('hidden')
}

function cerrarModalIncidencia() {
  appState.pendienteIncidencia = null
  document.getElementById('modal-incidencia').classList.add('hidden')
}

function actualizarInfoTipoIncidencia() {
  const select = document.getElementById('incidencia-tipo')
  const box = document.getElementById('incidencia-tipo-desc-box')
  if (!select || !box) return

  const valor = select.value
  const descripciones = {
    PERMISO_AUTORIZADO: {
      clase: 'computa',
      icono: '✔',
      titulo: 'Computa horas completas',
      texto:
        'Cubre el 100% de la meta diaria (ej. 4h 30m). No perjudica el saldo semanal ni genera déficit.',
    },
    DESCANSO_MEDICO: {
      clase: 'computa',
      icono: '✔',
      titulo: 'Justificación médica (Computa horas)',
      texto:
        'Constancia formal de salud. Las horas de la jornada se computan como cumplidas en el reporte semanal.',
    },
    FALTA_INJUSTIFICADA: {
      clase: 'falta',
      icono: '⚠',
      titulo: 'No computa horas (0h)',
      texto:
        'Ausencia sin justificar. Genera balance negativo en el balance semanal correspondiente a la meta del día.',
    },
    PERMISO_ESTUDIOS: {
      clase: 'neutro',
      icono: 'ℹ',
      titulo: 'Constancia académica (0h)',
      texto:
        'Queda asentado el motivo académico en la auditoría, pero no suma horas al balance semanal.',
    },
  }

  const info = descripciones[valor] || descripciones.PERMISO_AUTORIZADO
  box.className = `incidencia-helper-box ${info.clase}`
  box.innerHTML = `
    <span class="helper-icon">${info.icono}</span>
    <div>
      <strong>${info.titulo}:</strong> ${info.texto}
    </div>
  `
}

async function confirmarIncidencia() {
  if (!appState.pendienteIncidencia) return

  const { idPracticante, idx } = appState.pendienteIncidencia
  const tipo = document.getElementById('incidencia-tipo').value
  const obs = document.getElementById('incidencia-obs').value.trim()
  cerrarModalIncidencia()

  const practicante = appState.practicantes[idx]
  if (!practicante) return

  const estadoAnterior = JSON.parse(JSON.stringify(practicante))

  practicante.incidencia = {
    idRegistro: 'TEMP-' + Date.now(),
    tipo: tipo,
    hora: new Date().toLocaleTimeString('es-PE', { hour12: false }),
    observacion: obs,
  }

  actualizarDesgloseSemanalEnMemoria(idPracticante, 'INCIDENCIA', {
    tipo: tipo,
  })

  renderizarTodo()
  setSyncStatus('syncing', 'Guardando...')

  const supervisorId =
    appState.supervisor && appState.supervisor.idSupervisor
      ? appState.supervisor.idSupervisor
      : appState.supervisor
        ? appState.supervisor.usuario
        : 'Supervisor'
  const supervisorNombre =
    appState.supervisor && appState.supervisor.nombre
      ? appState.supervisor.nombre
      : appState.supervisor
        ? appState.supervisor.usuario
        : supervisorId

  try {
    const res = await llamarAppsScript(
      {
        accion: 'reportar_incidencia',
        idPracticante: idPracticante,
        usuarioPracticante: idPracticante,
        tipoIncidencia: tipo,
        observacion: obs || 'Reportado por supervisor',
        registradoPor: supervisorId,
        nombreSupervisor: supervisorNombre,
      },
      false,
    )

    if (
      res &&
      res.registro &&
      res.registro.idRegistro &&
      practicante.incidencia
    ) {
      practicante.incidencia.idRegistro = res.registro.idRegistro
    }

    setSyncStatus('success', 'Incidencia guardada ✔')
  } catch (err) {
    if (err && err._esConflicto && err._estadoActualHoy) {
      appState.practicantes[idx] = estadoAnterior
      reconciliarPracticanteDesdeConflicto(
        idx,
        idPracticante,
        err._estadoActualHoy,
        err.message,
      )
      return
    }

    appState.practicantes[idx] = estadoAnterior
    sincronizarDesgloseHoyDesdeEstado(idPracticante, estadoAnterior)
    renderizarTodo()
    setSyncStatus('error', 'Error al registrar')
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo registrar la incidencia',
      contexto: `${estadoAnterior.nombre || estadoAnterior.usuario} • ${tipo}`,
      mensaje: formatearErrorLegible(err),
      nota: 'La incidencia fue revertida en pantalla y NO se guardó en Google Sheets. Cierra este aviso y vuelve a intentarlo.',
    })
  }
}

function toggleObservacion(tipo, idx) {
  const chk = document.getElementById(`chk-${tipo}-${idx}`)
  const obsContainer = document.getElementById(`obs-container-${tipo}-${idx}`)
  if (chk && obsContainer) {
    if (chk.checked) {
      obsContainer.classList.remove('hidden')
      const input = document.getElementById(`obs-${tipo}-${idx}`)
      if (input) input.focus()
    } else {
      obsContainer.classList.add('hidden')
    }
  }
}

function mostrarLoading(texto = 'Cargando...') {
  document.getElementById('loading-text').textContent = texto
  document.getElementById('loading-overlay').classList.remove('hidden')
}

function ocultarLoading() {
  document.getElementById('loading-overlay').classList.add('hidden')
}

function mostrarToast(mensaje, tipo = 'info', duracionMs = 4000) {
  const container = document.getElementById('toast-container')
  if (!container) return
  const toast = document.createElement('div')
  toast.className = `toast ${tipo}`
  toast.textContent = mensaje

  container.appendChild(toast)
  setTimeout(() => {
    toast.style.opacity = '0'
    toast.style.transform = 'translateX(100%)'
    toast.style.transition = 'all 0.3s ease'
    setTimeout(() => toast.remove(), 300)
  }, duracionMs)
}

// ==========================================================
// ALERTA DE ERROR A PANTALLA COMPLETA (SOLO ERRORES DE GUARDADO / SERVIDOR)
// ==========================================================
function mostrarErrorPantallaCompleta({
  titulo = 'No se pudo completar la operación',
  contexto = '',
  mensaje = '',
  nota = 'El cambio no se guardó en Google Sheets. Cierra este aviso y vuelve a intentarlo.',
} = {}) {
  appState.colaErroresCriticos.push({
    titulo,
    contexto,
    mensaje: mensaje || 'Error inesperado de comunicación con el servidor.',
    nota,
  })
  renderizarErrorPantallaCompletaActual()
}

function renderizarErrorPantallaCompletaActual() {
  const overlay = document.getElementById('overlay-error-critico')
  if (!overlay) return

  const cola = appState.colaErroresCriticos || []
  if (cola.length === 0) {
    overlay.classList.add('hidden')
    return
  }

  const actual = cola[0]
  const elTitulo = document.getElementById('error-critico-titulo')
  const elContexto = document.getElementById('error-critico-contexto')
  const elMensaje = document.getElementById('error-critico-mensaje')
  const elNota = document.getElementById('error-critico-nota')
  const elCola = document.getElementById('error-critico-cola-badge')
  const btnCerrar = document.getElementById('btn-cerrar-error-critico')

  if (elTitulo) elTitulo.textContent = actual.titulo
  if (elMensaje) elMensaje.textContent = actual.mensaje
  if (elNota) elNota.textContent = actual.nota

  if (elContexto) {
    if (actual.contexto) {
      elContexto.textContent = actual.contexto
      elContexto.classList.remove('hidden')
    } else {
      elContexto.textContent = ''
      elContexto.classList.add('hidden')
    }
  }

  if (elCola) {
    if (cola.length > 1) {
      elCola.textContent = `Aviso 1 de ${cola.length} errores pendientes`
      elCola.classList.remove('hidden')
    } else {
      elCola.classList.add('hidden')
    }
  }

  if (btnCerrar) {
    btnCerrar.textContent =
      cola.length > 1 ? 'Siguiente aviso de error' : 'Entendido, cerrar'
  }

  overlay.classList.remove('hidden')
  if (btnCerrar) btnCerrar.focus()
}

function cerrarErrorPantallaCompleta() {
  if (appState.colaErroresCriticos && appState.colaErroresCriticos.length > 0) {
    appState.colaErroresCriticos.shift()
  }
  renderizarErrorPantallaCompletaActual()
}

// ==========================================
// GESTIÓN DE CAMBIO DE CONTRASEÑA
// ==========================================

function abrirModalCambiarPassword() {
  const modal = document.getElementById('modal-cambiar-password')
  if (!modal) return
  document.getElementById('password-actual').value = ''
  document.getElementById('password-nueva').value = ''
  document.getElementById('password-confirmar').value = ''
  const errMatch = document.getElementById('password-match-error')
  if (errMatch) errMatch.classList.add('hidden')
  modal.classList.remove('hidden')
  setTimeout(() => {
    const inputActual = document.getElementById('password-actual')
    if (inputActual) inputActual.focus()
  }, 100)
}

function cerrarModalCambiarPassword() {
  const modal = document.getElementById('modal-cambiar-password')
  if (modal) modal.classList.add('hidden')
}

async function ejecutarCambioPassword(e) {
  if (e) e.preventDefault()
  if (!appState.supervisor) {
    mostrarToast('No hay sesión activa.', 'error')
    return
  }

  const pActual = document.getElementById('password-actual').value.trim()
  const pNueva = document.getElementById('password-nueva').value.trim()
  const pConfirmar = document.getElementById('password-confirmar').value.trim()
  const errMatch = document.getElementById('password-match-error')
  const btnGuardar = document.getElementById('btn-guardar-password')

  if (pNueva !== pConfirmar) {
    if (errMatch) errMatch.classList.remove('hidden')
    mostrarToast('La confirmación de la contraseña no coincide.', 'error')
    return
  }
  if (errMatch) errMatch.classList.add('hidden')

  if (pNueva.length < 6) {
    mostrarToast(
      'La nueva contraseña debe tener al menos 6 caracteres.',
      'warning',
    )
    return
  }

  if (pActual === pNueva) {
    mostrarToast(
      'La nueva contraseña no puede ser igual a la actual.',
      'warning',
    )
    return
  }

  if (btnGuardar) {
    btnGuardar.disabled = true
    btnGuardar.textContent = 'Actualizando...'
  }

  mostrarLoading('Actualizando contraseña de forma segura...')

  try {
    const res = await llamarAppsScript(
      {
        accion: 'cambiar_contrasena',
        usuario:
          appState.supervisor.idSupervisor || appState.supervisor.usuario,
        contrasenaActual: pActual,
        nuevaContrasena: pNueva,
      },
      false,
    )

    ocultarLoading()
    if (btnGuardar) {
      btnGuardar.disabled = false
      btnGuardar.textContent = 'Guardar Contraseña'
    }

    cerrarModalCambiarPassword()
    mostrarToast(
      res.message || '¡Contraseña actualizada y hasheada correctamente!',
      'success',
    )
  } catch (err) {
    ocultarLoading()
    if (btnGuardar) {
      btnGuardar.disabled = false
      btnGuardar.textContent = 'Guardar Contraseña'
    }
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo cambiar la contraseña',
      mensaje: formatearErrorLegible(err),
      nota: 'Tu contraseña actual no fue modificada. Cierra este aviso y vuelve a intentarlo.',
    })
  }
}

// ==========================================================
// GESTIÓN DE USUARIOS Y PRACTICANTES (ADMINISTRADOR)
// ==========================================================

function escaparHTMLUsuarios(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

async function cargarGestionUsuarios(forzar = false) {
  if (!appState.esAdmin || !appState.supervisor) return

  if (appState.gestionUsuarios.cargado && !forzar) {
    renderizarPanelUsuarios()
    return
  }

  if (appState.gestionUsuarios.cargando && !forzar) return

  const loadingBox = document.getElementById('usuarios-loading-box')
  if (loadingBox) loadingBox.classList.remove('hidden')

  const versionReq = appState.recargaVersion
  appState.gestionUsuarios.cargando = true

  try {
    const res = await llamarAppsScript(
      {
        accion: 'obtener_gestion_usuarios',
        usuario: obtenerIdentificadorSupervisorActual(),
      },
      false,
    )

    if (versionReq !== appState.recargaVersion) return

    if (res && res.success) {
      appState.gestionUsuarios.administradores = res.administradores || []
      appState.gestionUsuarios.otrosUsuarios = res.otrosUsuarios || []
      appState.gestionUsuarios.practicantes = res.practicantes || []
      appState.gestionUsuarios.oficinasDisponibles =
        res.oficinasDisponibles || []
      appState.gestionUsuarios.cargado = true

      poblarOficinasGestionUsuarios()
      renderizarPanelUsuarios()
    }
  } catch (err) {
    if (versionReq !== appState.recargaVersion) return
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo cargar el listado de usuarios',
      mensaje: formatearErrorLegible(err),
      nota: 'Cierra este aviso y vuelve a presionar Sincronizar en la pestaña Usuarios.',
    })
  } finally {
    if (loadingBox) loadingBox.classList.add('hidden')
    if (versionReq === appState.recargaVersion) {
      appState.gestionUsuarios.cargando = false
    }
  }
}

function poblarOficinasGestionUsuarios() {
  const selOfi = document.getElementById('usuarios-filtro-oficina')
  const datalist = document.getElementById('datalist-oficinas-gestion')
  const oficinas = appState.gestionUsuarios.oficinasDisponibles || []

  if (selOfi) {
    const prev = appState.gestionUsuarios.filtroOficina || 'TODAS'
    let html = '<option value="TODAS">Todas las Oficinas</option>'
    oficinas.forEach((ofi) => {
      const esc = escaparHTMLUsuarios(ofi)
      html += `<option value="${esc}">${esc}</option>`
    })
    selOfi.innerHTML = html
    if (prev === 'TODAS' || oficinas.includes(prev)) {
      selOfi.value = prev
    } else {
      selOfi.value = 'TODAS'
      appState.gestionUsuarios.filtroOficina = 'TODAS'
    }
  }

  if (datalist) {
    datalist.innerHTML = oficinas
      .map((ofi) => `<option value="${escaparHTMLUsuarios(ofi)}"></option>`)
      .join('')
  }
}

function cambiarFiltroGrupoUsuarios(grupo) {
  appState.gestionUsuarios.filtroGrupo = grupo || 'TODOS'
  const btns = document.querySelectorAll(
    '#usuarios-group-pills .cal-preset-btn',
  )
  btns.forEach((b) => {
    if (b.getAttribute('data-grupo') === appState.gestionUsuarios.filtroGrupo) {
      b.classList.add('active')
    } else {
      b.classList.remove('active')
    }
  })
  renderizarPanelUsuarios()
}

function filtrarGestionUsuarios() {
  const inp = document.getElementById('usuarios-busqueda-input')
  const selEstado = document.getElementById('usuarios-filtro-estado')
  const selOfi = document.getElementById('usuarios-filtro-oficina')
  const btnClear = document.getElementById('btn-limpiar-busqueda-usuarios')

  appState.gestionUsuarios.filtroTexto = inp
    ? inp.value.trim().toLowerCase()
    : ''
  appState.gestionUsuarios.filtroEstado = selEstado ? selEstado.value : 'ACTIVO'
  appState.gestionUsuarios.filtroOficina = selOfi ? selOfi.value : 'TODAS'

  if (btnClear) {
    btnClear.style.display = appState.gestionUsuarios.filtroTexto
      ? 'block'
      : 'none'
  }

  renderizarPanelUsuarios()
}

function limpiarBusquedaGestionUsuarios() {
  const inp = document.getElementById('usuarios-busqueda-input')
  if (inp) inp.value = ''
  filtrarGestionUsuarios()
}

function renderizarPanelUsuarios() {
  if (!appState.esAdmin) return

  const superActivo = !!(appState.modoSuperAdmin && esElegibleSuperAdmin())
  const subEl = document.getElementById('usuarios-subtitulo-oficina')
  if (subEl) {
    subEl.textContent = superActivo
      ? 'Modo Super Administrador — Gestión de administradores, supervisores y practicantes de todas las oficinas.'
      : `Control de administradores, personal supervisor y practicantes — Oficina: ${appState.supervisor?.oficina || 'General'}.`
  }

  // Mostrar/ocultar filtro y columna de Oficina según Modo Super Admin
  const wrapFiltroOfi = document.getElementById('usuarios-filtro-oficina-wrap')
  if (wrapFiltroOfi) {
    if (superActivo) wrapFiltroOfi.classList.remove('hidden')
    else wrapFiltroOfi.classList.add('hidden')
  }
  document.querySelectorAll('.col-usuarios-oficina').forEach((th) => {
    if (superActivo) th.classList.remove('hidden')
    else th.classList.add('hidden')
  })

  const adminsAll = appState.gestionUsuarios.administradores || []
  const otrosAll = appState.gestionUsuarios.otrosUsuarios || []
  const pracsAll = appState.gestionUsuarios.practicantes || []

  // Actualizar KPIs globales (activos / total)
  const adminsAct = adminsAll.filter((u) => u.estado === 'Activo').length
  const otrosAct = otrosAll.filter((u) => u.estado === 'Activo').length
  const pracsAct = pracsAll.filter((p) => p.estado === 'Activo').length

  const elKpiA = document.getElementById('usuarios-kpi-admins')
  const elKpiASub = document.getElementById('usuarios-kpi-admins-sub')
  const elKpiO = document.getElementById('usuarios-kpi-otros')
  const elKpiOSub = document.getElementById('usuarios-kpi-otros-sub')
  const elKpiP = document.getElementById('usuarios-kpi-practicantes')
  const elKpiPSub = document.getElementById('usuarios-kpi-practicantes-sub')

  if (elKpiA) elKpiA.textContent = adminsAct
  if (elKpiASub)
    elKpiASub.textContent = `Administradores activos (${adminsAll.length} total)`
  if (elKpiO) elKpiO.textContent = otrosAct
  if (elKpiOSub)
    elKpiOSub.textContent = `Supervisores / Aux. / Eje. activos (${otrosAll.length} total)`
  if (elKpiP) elKpiP.textContent = pracsAct
  if (elKpiPSub)
    elKpiPSub.textContent = `Practicantes activos (${pracsAll.length} total)`

  const filtroGrupo = appState.gestionUsuarios.filtroGrupo || 'TODOS'
  const filtroEstado = (
    appState.gestionUsuarios.filtroEstado || 'ACTIVO'
  ).toUpperCase()
  const filtroOfi = superActivo
    ? appState.gestionUsuarios.filtroOficina || 'TODAS'
    : 'TODAS'
  const q = (appState.gestionUsuarios.filtroTexto || '').trim().toLowerCase()

  const pasaEstadoYOficina = (item) => {
    const est = String(item.estado || 'Activo').toUpperCase()
    if (filtroEstado === 'ACTIVO' && est !== 'ACTIVO') return false
    if (filtroEstado === 'INACTIVO' && est !== 'INACTIVO') return false
    if (
      filtroOfi !== 'TODAS' &&
      normalizarOficinaJS(item.oficina) !== normalizarOficinaJS(filtroOfi)
    ) {
      return false
    }
    return true
  }

  const pasaBusquedaUsuario = (u) => {
    if (!q) return true
    const blob =
      `${u.idSupervisor || ''} ${u.nombre || ''} ${u.usuario || ''} ${u.rol || ''} ${u.oficina || ''}`.toLowerCase()
    return blob.includes(q)
  }

  const pasaBusquedaPracticante = (p) => {
    if (!q) return true
    const blob =
      `${p.idPracticante || ''} ${p.nombre || ''} ${p.usuario || ''} ${p.supervisorNombre || ''} ${p.supervisorId || ''} ${p.oficina || ''}`.toLowerCase()
    return blob.includes(q)
  }

  const adminsFilt = adminsAll.filter(
    (u) => pasaEstadoYOficina(u) && pasaBusquedaUsuario(u),
  )
  const otrosFilt = otrosAll.filter(
    (u) => pasaEstadoYOficina(u) && pasaBusquedaUsuario(u),
  )
  const pracsFilt = pracsAll.filter(
    (p) => pasaEstadoYOficina(p) && pasaBusquedaPracticante(p),
  )

  // Mostrar/ocultar los 3 bloques según selector de grupo
  const bloqueA = document.getElementById('bloque-grupo-admins')
  const bloqueO = document.getElementById('bloque-grupo-otros')
  const bloqueP = document.getElementById('bloque-grupo-practicantes')

  if (bloqueA) {
    bloqueA.classList.toggle(
      'hidden',
      filtroGrupo !== 'TODOS' && filtroGrupo !== 'ADMINS',
    )
  }
  if (bloqueO) {
    bloqueO.classList.toggle(
      'hidden',
      filtroGrupo !== 'TODOS' && filtroGrupo !== 'OTROS',
    )
  }
  if (bloqueP) {
    bloqueP.classList.toggle(
      'hidden',
      filtroGrupo !== 'TODOS' && filtroGrupo !== 'PRACTICANTES',
    )
  }

  const badgeA = document.getElementById('badge-count-admins')
  const badgeO = document.getElementById('badge-count-otros')
  const badgeP = document.getElementById('badge-count-practicantes')
  if (badgeA) badgeA.textContent = adminsFilt.length
  if (badgeO) badgeO.textContent = otrosFilt.length
  if (badgeP) badgeP.textContent = pracsFilt.length

  const colSpanAdmins = superActivo ? 7 : 6
  const colSpanOtros = superActivo ? 8 : 7
  const colSpanPracs = superActivo ? 8 : 7

  // Render Grupo 1: Administradores
  const tbodyAdmins = document.getElementById('tabla-usuarios-admins-body')
  if (tbodyAdmins) {
    if (adminsFilt.length === 0) {
      tbodyAdmins.innerHTML = `<tr><td colspan="${colSpanAdmins}" style="text-align:center; padding:24px; color:var(--slate-400);">No se encontraron administradores con los filtros actuales.</td></tr>`
    } else {
      tbodyAdmins.innerHTML = adminsFilt
        .map((u) => {
          const idEsc = escaparAttrJS(u.idSupervisor)
          const esActivo = u.estado === 'Activo'
          const ofiTd = superActivo
            ? `<td>${escaparHTMLUsuarios(u.oficina || '--')}</td>`
            : ''
          const btnToggle = u.esUsuarioActual
            ? `<button type="button" class="btn-usr-action" disabled title="No puedes desactivar tu propia cuenta">Tu cuenta</button>`
            : `<button type="button" class="btn-usr-action ${esActivo ? 'btn-usr-danger' : 'btn-usr-success'}" onclick="alternarEstadoUsuarioSupervisor('${idEsc}')">${esActivo ? 'Desactivar' : 'Reactivar'}</button>`
          return `
            <tr class="${esActivo ? '' : 'usuarios-row-inactivo'}">
              <td><span class="usuarios-id-code">${escaparHTMLUsuarios(u.idSupervisor || '--')}</span></td>
              <td>
                <strong>${escaparHTMLUsuarios(u.nombre)}</strong>
                ${u.esUsuarioActual ? '<span class="usuarios-self-tag">Tú</span>' : ''}
              </td>
              <td>${escaparHTMLUsuarios(u.usuario)}</td>
              ${ofiTd}
              <td class="text-center"><strong>${u.practicantesActivos || 0}</strong></td>
              <td class="text-center">
                <span class="usuarios-status-pill ${esActivo ? 'activo' : 'inactivo'}">${escaparHTMLUsuarios(u.estado)}</span>
              </td>
              <td class="text-right">
                <div class="usuarios-actions-cell">
                  <button type="button" class="btn-usr-action" onclick="abrirModalGestionUsuario('editar', '', '${idEsc}')">Editar</button>
                  <button type="button" class="btn-usr-action" onclick="abrirModalResetPassword('${idEsc}')">Clave</button>
                  ${btnToggle}
                </div>
              </td>
            </tr>
          `
        })
        .join('')
    }
  }

  // Render Grupo 2: Otros Usuarios (Auxiliar, Ejecutivo, Supervisor)
  const tbodyOtros = document.getElementById('tabla-usuarios-otros-body')
  if (tbodyOtros) {
    if (otrosFilt.length === 0) {
      tbodyOtros.innerHTML = `<tr><td colspan="${colSpanOtros}" style="text-align:center; padding:24px; color:var(--slate-400);">No se encontraron supervisores u otros usuarios con los filtros actuales.</td></tr>`
    } else {
      tbodyOtros.innerHTML = otrosFilt
        .map((u) => {
          const idEsc = escaparAttrJS(u.idSupervisor)
          const esActivo = u.estado === 'Activo'
          const rolLower = String(u.rol || 'Supervisor').toLowerCase()
          const claseRol = rolLower.includes('auxiliar')
            ? 'rol-auxiliar'
            : rolLower.includes('ejecutivo')
              ? 'rol-ejecutivo'
              : 'rol-supervisor'
          const ofiTd = superActivo
            ? `<td>${escaparHTMLUsuarios(u.oficina || '--')}</td>`
            : ''
          return `
            <tr class="${esActivo ? '' : 'usuarios-row-inactivo'}">
              <td><span class="usuarios-id-code">${escaparHTMLUsuarios(u.idSupervisor || '--')}</span></td>
              <td><strong>${escaparHTMLUsuarios(u.nombre)}</strong></td>
              <td>${escaparHTMLUsuarios(u.usuario)}</td>
              <td class="text-center">
                ${renderizarPillPastel(escaparHTMLUsuarios(u.rol || 'Supervisor'))}
              </td>
              ${ofiTd}
              <td class="text-center"><strong>${u.practicantesActivos || 0}</strong></td>
              <td class="text-center">
                <span class="usuarios-status-pill ${esActivo ? 'activo' : 'inactivo'}">${escaparHTMLUsuarios(u.estado)}</span>
              </td>
              <td class="text-right">
                <div class="usuarios-actions-cell">
                  <button type="button" class="btn-usr-action" onclick="abrirModalGestionUsuario('editar', '', '${idEsc}')">Editar</button>
                  <button type="button" class="btn-usr-action" onclick="abrirModalResetPassword('${idEsc}')">Clave</button>
                  <button type="button" class="btn-usr-action ${esActivo ? 'btn-usr-danger' : 'btn-usr-success'}" onclick="alternarEstadoUsuarioSupervisor('${idEsc}')">${esActivo ? 'Desactivar' : 'Reactivar'}</button>
                </div>
              </td>
            </tr>
          `
        })
        .join('')
    }
  }

  // Render Grupo 3: Practicantes
  const tbodyPracs = document.getElementById('tabla-usuarios-practicantes-body')
  if (tbodyPracs) {
    if (pracsFilt.length === 0) {
      tbodyPracs.innerHTML = `<tr><td colspan="${colSpanPracs}" style="text-align:center; padding:24px; color:var(--slate-400);">No se encontraron practicantes con los filtros actuales.</td></tr>`
    } else {
      tbodyPracs.innerHTML = pracsFilt
        .map((p) => {
          const idEsc = escaparAttrJS(p.idPracticante)
          const esActivo = p.estado === 'Activo'
          const horario = `${p.horaEntrada || '--:--'} - ${p.horaSalida || '--:--'}`
          const metaMin = Math.round((Number(p.horasObjetivoDiarias) || 4) * 60)
          const ofiTd = superActivo
            ? `<td>${escaparHTMLUsuarios(p.oficina || '--')}</td>`
            : ''
          return `
            <tr class="${esActivo ? '' : 'usuarios-row-inactivo'}">
              <td><span class="usuarios-id-code">${escaparHTMLUsuarios(p.idPracticante || '--')}</span></td>
              <td><strong>${escaparHTMLUsuarios(p.nombre || p.usuario)}</strong></td>
              <td>${renderizarPillPastel(escaparHTMLUsuarios(p.supervisorNombre || 'Sin asignar'))}</td>
              <td class="text-center" style="color:var(--slate-600); font-weight:600;">${escaparHTMLUsuarios(horario)}</td>
              <td class="text-center"><strong>${formatearMinutos(metaMin)}</strong></td>
              ${ofiTd}
              <td class="text-center">
                <span class="usuarios-status-pill ${esActivo ? 'activo' : 'inactivo'}">${escaparHTMLUsuarios(p.estado)}</span>
              </td>
              <td class="text-right">
                <div class="usuarios-actions-cell">
                  <button type="button" class="btn-usr-action" onclick="abrirModalGestionPracticante('editar', '${idEsc}')">Editar</button>
                  <button type="button" class="btn-usr-action ${esActivo ? 'btn-usr-danger' : 'btn-usr-success'}" onclick="alternarEstadoPracticanteGestion('${idEsc}')">${esActivo ? 'Desactivar' : 'Reactivar'}</button>
                </div>
              </td>
            </tr>
          `
        })
        .join('')
    }
  }
}

function buscarUsuarioGestionPorId(idSupervisor) {
  const todos = [
    ...(appState.gestionUsuarios.administradores || []),
    ...(appState.gestionUsuarios.otrosUsuarios || []),
  ]
  const target = String(idSupervisor || '')
    .trim()
    .toLowerCase()
  return todos.find(
    (u) =>
      String(u.idSupervisor || '')
        .trim()
        .toLowerCase() === target,
  )
}

function abrirModalGestionUsuario(
  modo = 'crear',
  rolPreseleccionado = 'Auxiliar',
  idSupervisor = '',
) {
  const modal = document.getElementById('modal-gestion-usuario')
  if (!modal) return

  const superActivo = !!(appState.modoSuperAdmin && esElegibleSuperAdmin())
  const inpModo = document.getElementById('usr-form-modo')
  const inpId = document.getElementById('usr-form-id')
  const inpNombre = document.getElementById('usr-form-nombre')
  const inpUsuario = document.getElementById('usr-form-usuario')
  const selRol = document.getElementById('usr-form-rol')
  const selEstado = document.getElementById('usr-form-estado')
  const inpOfi = document.getElementById('usr-form-oficina')
  const passGroup = document.getElementById('usr-form-password-group')
  const inpPass = document.getElementById('usr-form-password')
  const warnBox = document.getElementById('usr-form-warning-equipo')
  const titulo = document.getElementById('modal-usuario-titulo')
  const subtitulo = document.getElementById('modal-usuario-subtitulo')

  if (warnBox) {
    warnBox.classList.add('hidden')
    warnBox.textContent = ''
  }

  if (modo === 'editar') {
    const usr = buscarUsuarioGestionPorId(idSupervisor)
    if (!usr) {
      mostrarToast('No se encontró el usuario seleccionado.', 'warning')
      return
    }
    if (titulo) titulo.textContent = `Editar Usuario (${usr.idSupervisor})`
    if (subtitulo)
      subtitulo.textContent = 'Actualiza los datos, rol o estado del usuario.'
    if (inpModo) inpModo.value = 'editar'
    if (inpId) inpId.value = usr.idSupervisor
    if (inpNombre) inpNombre.value = usr.nombre || ''
    if (inpUsuario) inpUsuario.value = usr.usuario || ''
    if (selRol) {
      selRol.value = usr.rol || 'Supervisor'
      selRol.disabled = !!usr.esUsuarioActual
    }
    if (selEstado) {
      selEstado.value = usr.estado || 'Activo'
      selEstado.disabled = !!usr.esUsuarioActual
    }
    if (inpOfi) {
      inpOfi.value = usr.oficina || appState.supervisor?.oficina || ''
      inpOfi.readOnly = !superActivo
    }
    if (passGroup) passGroup.classList.add('hidden')
    if (inpPass) {
      inpPass.value = ''
      inpPass.required = false
    }

    if (usr.practicantesActivos > 0 && warnBox) {
      warnBox.textContent = `Nota: este usuario tiene actualmente ${usr.practicantesActivos} ${usr.practicantesActivos === 1 ? 'practicante activo asignado' : 'practicantes activos asignados'}. Si lo desactivas, recuerda reasignar a su equipo.`
      warnBox.classList.remove('hidden')
    }
  } else {
    if (titulo) titulo.textContent = 'Nuevo Usuario'
    if (subtitulo)
      subtitulo.textContent =
        'Crea un usuario con contraseña cifrada en SHA-256.'
    if (inpModo) inpModo.value = 'crear'
    if (inpId) inpId.value = ''
    if (inpNombre) inpNombre.value = ''
    if (inpUsuario) inpUsuario.value = ''
    if (selRol) {
      selRol.value = rolPreseleccionado || 'Auxiliar'
      selRol.disabled = false
    }
    if (selEstado) {
      selEstado.value = 'Activo'
      selEstado.disabled = false
    }
    if (inpOfi) {
      const ofiFiltro =
        superActivo &&
        appState.gestionUsuarios.filtroOficina &&
        appState.gestionUsuarios.filtroOficina !== 'TODAS'
          ? appState.gestionUsuarios.filtroOficina
          : appState.supervisor?.oficina || ''
      inpOfi.value = ofiFiltro
      inpOfi.readOnly = !superActivo
    }
    if (passGroup) passGroup.classList.remove('hidden')
    if (inpPass) {
      inpPass.value = ''
      inpPass.required = true
    }
  }

  modal.classList.remove('hidden')
  if (inpNombre) inpNombre.focus()
}

function cerrarModalGestionUsuario() {
  const modal = document.getElementById('modal-gestion-usuario')
  if (modal) modal.classList.add('hidden')
}

async function guardarUsuarioSupervisor(e) {
  e.preventDefault()

  const modo = document.getElementById('usr-form-modo').value
  const idSupervisor = document.getElementById('usr-form-id').value.trim()
  const nombre = document.getElementById('usr-form-nombre').value.trim()
  const usuarioCampo = document.getElementById('usr-form-usuario').value.trim()
  const rol = document.getElementById('usr-form-rol').value
  const estado = document.getElementById('usr-form-estado').value
  const oficina = document.getElementById('usr-form-oficina').value.trim()
  const contrasena = document.getElementById('usr-form-password').value.trim()
  const btn = document.getElementById('btn-guardar-usuario')

  if (!nombre || !usuarioCampo) {
    mostrarToast('Nombre completo y usuario/cargo son obligatorios.', 'warning')
    return
  }
  if (modo === 'crear' && contrasena.length < 6) {
    mostrarToast(
      'La contraseña inicial debe tener al menos 6 caracteres.',
      'warning',
    )
    return
  }

  if (btn) {
    btn.disabled = true
    btn.textContent = 'Guardando...'
  }

  try {
    const res = await llamarAppsScript(
      {
        accion: 'guardar_usuario_supervisor',
        modo: modo,
        idSupervisor: idSupervisor,
        nombre: nombre,
        usuarioCampo: usuarioCampo,
        rol: rol,
        estado: estado,
        oficina: oficina,
        contrasena: contrasena,
        registradoPor: obtenerIdentificadorSupervisorActual(),
      },
      true,
    )

    mostrarToast(res.mensaje || 'Usuario guardado correctamente.', 'success')
    cerrarModalGestionUsuario()
    await cargarGestionUsuarios(true)
    recargarDatos({ silencioso: true, sinLoading: true }).catch(() => {})
    cargarListaSupervisores().catch(() => {})
  } catch (err) {
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo guardar el usuario',
      contexto: `${nombre} (${usuarioCampo})`,
      mensaje: formatearErrorLegible(err),
      nota: 'El cambio no se registró en Google Sheets. Cierra este aviso y vuelve a intentarlo.',
    })
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = 'Guardar Usuario'
    }
  }
}

async function alternarEstadoUsuarioSupervisor(idSupervisor) {
  const usr = buscarUsuarioGestionPorId(idSupervisor)
  if (!usr) return
  if (usr.esUsuarioActual) {
    mostrarToast('No puedes desactivar tu propia cuenta.', 'warning')
    return
  }

  const nuevoEstado = usr.estado === 'Activo' ? 'Inactivo' : 'Activo'
  let msgConfirm =
    nuevoEstado === 'Inactivo'
      ? `¿Desactivar a "${usr.nombre}" (${usr.idSupervisor})? No podrá iniciar sesión hasta que lo reactives.`
      : `¿Reactivar la cuenta de "${usr.nombre}" (${usr.idSupervisor})?`

  if (nuevoEstado === 'Inactivo' && usr.practicantesActivos > 0) {
    msgConfirm += `\n\nAtención: tiene ${usr.practicantesActivos} practicante(s) activo(s) asignado(s). Recuerda reasignarlos después.`
  }

  if (!confirm(msgConfirm)) return

  try {
    const res = await llamarAppsScript(
      {
        accion: 'guardar_usuario_supervisor',
        modo: 'editar',
        idSupervisor: usr.idSupervisor,
        nombre: usr.nombre,
        usuarioCampo: usr.usuario,
        rol: usr.rol,
        estado: nuevoEstado,
        oficina: usr.oficina,
        registradoPor: obtenerIdentificadorSupervisorActual(),
      },
      true,
    )
    mostrarToast(
      res.mensaje || `Estado actualizado a ${nuevoEstado}.`,
      'success',
    )
    await cargarGestionUsuarios(true)
    recargarDatos({ silencioso: true, sinLoading: true }).catch(() => {})
    cargarListaSupervisores().catch(() => {})
  } catch (err) {
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo cambiar el estado del usuario',
      contexto: `${usr.nombre} (${usr.idSupervisor})`,
      mensaje: formatearErrorLegible(err),
      nota: 'El estado no fue modificado en Google Sheets. Cierra este aviso y vuelve a intentarlo.',
    })
  }
}

function abrirModalResetPassword(idSupervisor) {
  const usr = buscarUsuarioGestionPorId(idSupervisor)
  if (!usr) {
    mostrarToast('Usuario no encontrado.', 'warning')
    return
  }

  const modal = document.getElementById('modal-reset-password')
  if (!modal) return

  document.getElementById('reset-pass-id').value = usr.idSupervisor
  document.getElementById('reset-pass-desc').textContent =
    `Nueva contraseña para ${usr.nombre} (${usr.usuario} • ${usr.idSupervisor}). Se guardará hasheada con SHA-256.`
  document.getElementById('reset-pass-nueva').value = ''
  document.getElementById('reset-pass-confirmar').value = ''
  const errEl = document.getElementById('reset-pass-error')
  if (errEl) errEl.classList.add('hidden')

  modal.classList.remove('hidden')
  document.getElementById('reset-pass-nueva').focus()
}

function cerrarModalResetPassword() {
  const modal = document.getElementById('modal-reset-password')
  if (modal) modal.classList.add('hidden')
}

async function ejecutarResetPasswordUsuario(e) {
  e.preventDefault()

  const idObjetivo = document.getElementById('reset-pass-id').value.trim()
  const nueva = document.getElementById('reset-pass-nueva').value.trim()
  const confirmar = document.getElementById('reset-pass-confirmar').value.trim()
  const errEl = document.getElementById('reset-pass-error')
  const btn = document.getElementById('btn-confirmar-reset-pass')

  if (nueva.length < 6) {
    mostrarToast('La contraseña debe tener al menos 6 caracteres.', 'warning')
    return
  }
  if (nueva !== confirmar) {
    if (errEl) errEl.classList.remove('hidden')
    return
  }
  if (errEl) errEl.classList.add('hidden')

  if (btn) {
    btn.disabled = true
    btn.textContent = 'Guardando...'
  }

  try {
    const res = await llamarAppsScript(
      {
        accion: 'resetear_contrasena_usuario',
        idSupervisorObjetivo: idObjetivo,
        nuevaContrasena: nueva,
        registradoPor: obtenerIdentificadorSupervisorActual(),
      },
      true,
    )
    mostrarToast(res.mensaje || 'Contraseña restablecida.', 'success')
    cerrarModalResetPassword()
  } catch (err) {
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo restablecer la contraseña',
      mensaje: formatearErrorLegible(err),
      nota: 'La contraseña del usuario no fue modificada. Cierra este aviso y vuelve a intentarlo.',
    })
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = 'Restablecer Clave'
    }
  }
}

function poblarSelectSupervisorModalPracticante(valorSeleccionado = '') {
  const selSup = document.getElementById('prac-form-supervisor')
  const inpOfi = document.getElementById('prac-form-oficina')
  if (!selSup) return

  const ofiNorm = normalizarOficinaJS(
    inpOfi ? inpOfi.value : appState.supervisor?.oficina || '',
  )
  const todosSups = [
    ...(appState.gestionUsuarios.administradores || []),
    ...(appState.gestionUsuarios.otrosUsuarios || []),
  ]

  const candidatos = todosSups.filter((u) => {
    const activoOMismo =
      u.estado === 'Activo' ||
      (valorSeleccionado &&
        String(u.idSupervisor || '').toLowerCase() ===
          String(valorSeleccionado).toLowerCase())
    if (!activoOMismo) return false
    if (ofiNorm && normalizarOficinaJS(u.oficina) !== ofiNorm) return false
    return true
  })

  let html = '<option value="">Seleccionar supervisor...</option>'
  candidatos.forEach((u) => {
    const val = escaparHTMLUsuarios(u.idSupervisor)
    const lbl = escaparHTMLUsuarios(
      `${u.nombre} (${u.usuario} • ${u.rol})${u.estado !== 'Activo' ? ' [Inactivo]' : ''}`,
    )
    html += `<option value="${val}">${lbl}</option>`
  })
  selSup.innerHTML = html

  const valorObjetivo = valorSeleccionado || selSup.value
  if (
    valorObjetivo &&
    candidatos.some(
      (u) =>
        String(u.idSupervisor || '').toLowerCase() ===
        String(valorObjetivo).toLowerCase(),
    )
  ) {
    const exact = candidatos.find(
      (u) =>
        String(u.idSupervisor || '').toLowerCase() ===
        String(valorObjetivo).toLowerCase(),
    )
    selSup.value = exact.idSupervisor
  }
}

function autoCalcularMetaPracticante() {
  const ent = document.getElementById('prac-form-entrada')?.value || ''
  const sal = document.getElementById('prac-form-salida')?.value || ''
  const metaInp = document.getElementById('prac-form-meta')
  if (!ent || !sal || !metaInp) return
  const diffMin = calcularMinutosEntreHoras(sal, ent)
  if (diffMin > 0) {
    metaInp.value = Math.round((diffMin / 60) * 100) / 100
  }
}

function abrirModalGestionPracticante(modo = 'crear', idPracticante = '') {
  const modal = document.getElementById('modal-gestion-practicante')
  if (!modal) return

  const superActivo = !!(appState.modoSuperAdmin && esElegibleSuperAdmin())
  const inpModo = document.getElementById('prac-form-modo')
  const inpId = document.getElementById('prac-form-id')
  const inpNombre = document.getElementById('prac-form-nombre')
  const inpOfi = document.getElementById('prac-form-oficina')
  const inpEnt = document.getElementById('prac-form-entrada')
  const inpSal = document.getElementById('prac-form-salida')
  const inpMeta = document.getElementById('prac-form-meta')
  const selEstado = document.getElementById('prac-form-estado')
  const titulo = document.getElementById('modal-practicante-titulo')
  const subtitulo = document.getElementById('modal-practicante-subtitulo')

  if (modo === 'editar') {
    const prac = (appState.gestionUsuarios.practicantes || []).find(
      (p) =>
        String(p.idPracticante || '')
          .trim()
          .toLowerCase() ===
        String(idPracticante || '')
          .trim()
          .toLowerCase(),
    )
    if (!prac) {
      mostrarToast('Practicante no encontrado.', 'warning')
      return
    }
    if (titulo)
      titulo.textContent = `Editar Practicante (${prac.idPracticante})`
    if (subtitulo)
      subtitulo.textContent =
        'Reasigna supervisor, actualiza horario oficial o cambia el estado.'
    if (inpModo) inpModo.value = 'editar'
    if (inpId) inpId.value = prac.idPracticante
    if (inpNombre) inpNombre.value = prac.nombre || prac.usuario || ''
    if (inpOfi) {
      inpOfi.value = prac.oficina || appState.supervisor?.oficina || ''
      inpOfi.readOnly = !superActivo
    }
    if (inpEnt) inpEnt.value = prac.horaEntrada || '08:00'
    if (inpSal) inpSal.value = prac.horaSalida || '12:30'
    if (inpMeta) inpMeta.value = prac.horasObjetivoDiarias || 4.5
    if (selEstado) selEstado.value = prac.estado || 'Activo'
    poblarSelectSupervisorModalPracticante(
      prac.supervisorId || prac.supervisorAsignado || '',
    )
  } else {
    if (titulo) titulo.textContent = 'Nuevo Practicante'
    if (subtitulo)
      subtitulo.textContent =
        'Registra un nuevo practicante con su supervisor y horario oficial.'
    if (inpModo) inpModo.value = 'crear'
    if (inpId) inpId.value = ''
    if (inpNombre) inpNombre.value = ''
    if (inpOfi) {
      const ofiFiltro =
        superActivo &&
        appState.gestionUsuarios.filtroOficina &&
        appState.gestionUsuarios.filtroOficina !== 'TODAS'
          ? appState.gestionUsuarios.filtroOficina
          : appState.supervisor?.oficina || ''
      inpOfi.value = ofiFiltro
      inpOfi.readOnly = !superActivo
    }
    if (inpEnt) inpEnt.value = '08:00'
    if (inpSal) inpSal.value = '12:30'
    if (inpMeta) inpMeta.value = '4.5'
    if (selEstado) selEstado.value = 'Activo'
    poblarSelectSupervisorModalPracticante('')
  }

  modal.classList.remove('hidden')
  if (inpNombre) inpNombre.focus()
}

function cerrarModalGestionPracticante() {
  const modal = document.getElementById('modal-gestion-practicante')
  if (modal) modal.classList.add('hidden')
}

async function guardarPracticanteGestion(e) {
  e.preventDefault()

  const modo = document.getElementById('prac-form-modo').value
  const idPracticante = document.getElementById('prac-form-id').value.trim()
  const nombre = document.getElementById('prac-form-nombre').value.trim()
  const oficina = document.getElementById('prac-form-oficina').value.trim()
  const supervisorAsignado = document
    .getElementById('prac-form-supervisor')
    .value.trim()
  const horaEntrada = document.getElementById('prac-form-entrada').value.trim()
  const horaSalida = document.getElementById('prac-form-salida').value.trim()
  const horasObjetivoDiarias = parseFloat(
    document.getElementById('prac-form-meta').value,
  )
  const estado = document.getElementById('prac-form-estado').value
  const btn = document.getElementById('btn-guardar-practicante')

  if (!nombre || !supervisorAsignado || !horaEntrada || !horaSalida) {
    mostrarToast('Completa todos los campos obligatorios.', 'warning')
    return
  }

  if (calcularMinutosEntreHoras(horaSalida, horaEntrada) <= 0) {
    mostrarToast(
      'La hora de salida debe ser posterior a la hora de entrada.',
      'error',
    )
    return
  }

  if (btn) {
    btn.disabled = true
    btn.textContent = 'Guardando...'
  }

  try {
    const res = await llamarAppsScript(
      {
        accion: 'guardar_practicante',
        modo: modo,
        idPracticante: idPracticante,
        nombre: nombre,
        oficina: oficina,
        supervisorAsignado: supervisorAsignado,
        horaEntrada: horaEntrada,
        horaSalida: horaSalida,
        horasObjetivoDiarias: horasObjetivoDiarias,
        estado: estado,
        registradoPor: obtenerIdentificadorSupervisorActual(),
      },
      true,
    )

    mostrarToast(
      res.mensaje || 'Practicante guardado correctamente.',
      'success',
    )
    cerrarModalGestionPracticante()
    await cargarGestionUsuarios(true)
    recargarDatos({ silencioso: true, sinLoading: true }).catch(() => {})
  } catch (err) {
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo guardar el practicante',
      contexto: nombre,
      mensaje: formatearErrorLegible(err),
      nota: 'El cambio no se registró en Google Sheets. Cierra este aviso y vuelve a intentarlo.',
    })
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = 'Guardar Practicante'
    }
  }
}

async function alternarEstadoPracticanteGestion(idPracticante) {
  const prac = (appState.gestionUsuarios.practicantes || []).find(
    (p) =>
      String(p.idPracticante || '')
        .trim()
        .toLowerCase() ===
      String(idPracticante || '')
        .trim()
        .toLowerCase(),
  )
  if (!prac) return

  const nuevoEstado = prac.estado === 'Activo' ? 'Inactivo' : 'Activo'
  const msgConfirm =
    nuevoEstado === 'Inactivo'
      ? `¿Desactivar a "${prac.nombre}" (${prac.idPracticante})? Su historial de asistencias se conservará intacto.`
      : `¿Reactivar a "${prac.nombre}" (${prac.idPracticante})?`

  if (!confirm(msgConfirm)) return

  try {
    const res = await llamarAppsScript(
      {
        accion: 'guardar_practicante',
        modo: 'editar',
        idPracticante: prac.idPracticante,
        nombre: prac.nombre || prac.usuario,
        oficina: prac.oficina,
        supervisorAsignado: prac.supervisorId || prac.supervisorAsignado,
        horaEntrada: prac.horaEntrada || '08:00',
        horaSalida: prac.horaSalida || '12:30',
        horasObjetivoDiarias: prac.horasObjetivoDiarias || 4.5,
        estado: nuevoEstado,
        registradoPor: obtenerIdentificadorSupervisorActual(),
      },
      true,
    )
    mostrarToast(
      res.mensaje || `Estado actualizado a ${nuevoEstado}.`,
      'success',
    )
    await cargarGestionUsuarios(true)
    recargarDatos({ silencioso: true, sinLoading: true }).catch(() => {})
  } catch (err) {
    mostrarErrorPantallaCompleta({
      titulo: 'No se pudo cambiar el estado del practicante',
      contexto: `${prac.nombre || prac.usuario} (${prac.idPracticante})`,
      mensaje: formatearErrorLegible(err),
      nota: 'El estado no fue modificado en Google Sheets. Cierra este aviso y vuelve a intentarlo.',
    })
  }
}

// ==========================================================
// REPORTE DE CUMPLIMIENTO Y CÁLCULO DE DESCUENTO (CALENDARIO)
// ==========================================================

function listarDiasHabilesEvaluados(inicioISO, finISO, excluirHoy = false) {
  if (!inicioISO || !finISO) return []
  const hoyISO = obtenerFechaHoyISO()
  let limiteFin = finISO < hoyISO ? finISO : hoyISO

  if (excluirHoy && limiteFin === hoyISO) {
    const dtAyer = parsearFechaISOLocal(hoyISO)
    if (dtAyer) {
      dtAyer.setDate(dtAyer.getDate() - 1)
      limiteFin = formatearFechaLocalISO(dtAyer)
    }
  }

  if (inicioISO > limiteFin) return []

  const dIni = parsearFechaISOLocal(inicioISO)
  const dFin = parsearFechaISOLocal(limiteFin)
  if (!dIni || !dFin) return []

  const fechas = []
  const cursor = new Date(dIni)
  while (cursor <= dFin) {
    const dow = cursor.getDay()
    if (dow >= 1 && dow <= 5) {
      fechas.push(formatearFechaLocalISO(cursor))
    }
    cursor.setDate(cursor.getDate() + 1)
  }
  return fechas
}

async function abrirModalReporteDescuentos() {
  const modal = document.getElementById('modal-reporte-descuentos')
  if (!modal) return

  const periodo = obtenerPeriodoActivoCalendario()
  await verificarYCargarHistoricoParaRango(periodo.inicio, periodo.fin)

  appState.reporteDescuentos.abierto = true
  appState.reporteDescuentos.filasExpandidas = {}
  document.body.style.overflow = 'hidden'
  modal.classList.remove('hidden')
  modal.setAttribute('aria-hidden', 'false')

  renderizarModalReporteDescuentos()
}

function cerrarModalReporteDescuentos() {
  const modal = document.getElementById('modal-reporte-descuentos')
  appState.reporteDescuentos.abierto = false
  if (modal) {
    modal.classList.add('hidden')
    modal.setAttribute('aria-hidden', 'true')
  }
  if (!appState.calendar?.drawerAbierto) {
    document.body.style.overflow = ''
  }
}

async function aplicarRangoFechasDesdeDescuentos() {
  const inpIni = document.getElementById('desc-fecha-inicio')
  const inpFin = document.getElementById('desc-fecha-fin')
  if (!inpIni || !inpFin) return

  const calIni = document.getElementById('filtro-cal-fecha-inicio')
  const calFin = document.getElementById('filtro-cal-fecha-fin')
  if (calIni) calIni.value = inpIni.value
  if (calFin) calFin.value = inpFin.value

  // Al cambiar de rango, limpiar ajustes manuales de días para evitar desfasajes
  appState.reporteDescuentos.diasPersonalizados = {}
  await aplicarRangoFechasCalendario()
}

async function aplicarPresetDesdeDescuentos(preset) {
  appState.reporteDescuentos.diasPersonalizados = {}
  await aplicarPresetRangoCalendario(preset)
}

function cambiarFiltroVeredictoDescuentos(filtro) {
  appState.reporteDescuentos.filtroVeredicto = filtro || 'TODOS'
  renderizarModalReporteDescuentos()
}

function filtrarTextoDescuentos(texto) {
  appState.reporteDescuentos.filtroTexto = (texto || '').trim().toLowerCase()
  renderizarModalReporteDescuentos()
}

function toggleExcluirHoyDescuentos(checked) {
  appState.reporteDescuentos.excluirHoy = !!checked
  renderizarModalReporteDescuentos()
}

function cambiarToleranciaDescuentos(valor) {
  appState.reporteDescuentos.toleranciaMinutos = Math.max(
    0,
    parseInt(valor, 10) || 0,
  )
  renderizarModalReporteDescuentos()
}

function actualizarDiasPersonalizadosDescuento(claveP, valorStr) {
  const clave = String(claveP || '')
    .trim()
    .toLowerCase()
  if (!clave) return

  const parsed = parseInt(valorStr, 10)
  if (isNaN(parsed) || parsed < 0) {
    delete appState.reporteDescuentos.diasPersonalizados[clave]
  } else {
    appState.reporteDescuentos.diasPersonalizados[clave] = Math.min(365, parsed)
  }

  const bodyEl = document.getElementById('desc-modal-body')
  const prevScroll = bodyEl ? bodyEl.scrollTop : 0
  renderizarModalReporteDescuentos()
  if (bodyEl) bodyEl.scrollTop = prevScroll
}

function resetearDiasPersonalizadosDescuento(claveP) {
  const clave = String(claveP || '')
    .trim()
    .toLowerCase()
  if (!clave) return
  delete appState.reporteDescuentos.diasPersonalizados[clave]

  const bodyEl = document.getElementById('desc-modal-body')
  const prevScroll = bodyEl ? bodyEl.scrollTop : 0
  renderizarModalReporteDescuentos()
  if (bodyEl) bodyEl.scrollTop = prevScroll
}

function toggleDetalleDiasDescuento(claveP) {
  const clave = String(claveP || '')
    .trim()
    .toLowerCase()
  if (!clave) return
  const bodyEl = document.getElementById('desc-modal-body')
  const prevScroll = bodyEl ? bodyEl.scrollTop : 0
  appState.reporteDescuentos.filasExpandidas[clave] =
    !appState.reporteDescuentos.filasExpandidas[clave]
  renderizarModalReporteDescuentos()
  if (bodyEl) bodyEl.scrollTop = prevScroll
}

/**
 * Fuente única de verdad para calcular cumplimiento y veredicto binario de descuentos
 */
function calcularFilasReporteDescuentos() {
  const cfg = appState.reporteDescuentos
  const periodo = obtenerPeriodoActivoCalendario()
  const hoyISO = obtenerFechaHoyISO()
  const rangoIncluyeHoy = hoyISO >= periodo.inicio && hoyISO <= periodo.fin
  const excluirHoyEfectivo = !!(rangoIncluyeHoy && cfg.excluirHoy)

  const fechasHabiles = listarDiasHabilesEvaluados(
    periodo.inicio,
    periodo.fin,
    excluirHoyEfectivo,
  )
  const diasHabilesBase = fechasHabiles.length
  const fechaFinCalculo =
    fechasHabiles.length > 0
      ? fechasHabiles[fechasHabiles.length - 1]
      : periodo.fin

  const mapaJornadas = recopilarJornadasPorRango(
    periodo.inicio,
    excluirHoyEfectivo && rangoIncluyeHoy ? fechaFinCalculo : periodo.fin,
  )

  // Detectar si hay jornadas en curso hoy dentro del rango original
  let jornadasEnCursoHoy = 0
  if (rangoIncluyeHoy) {
    const mapaHoy = recopilarJornadasPorRango(hoyISO, hoyISO)
    ;(mapaHoy[hoyISO] || []).forEach(({ practicante: p, dia: d }) => {
      if (
        cumpleFiltrosBasePracticanteCalendario(p) &&
        String(d.estado || '').toUpperCase() === 'EN_CURSO'
      ) {
        jornadasEnCursoHoy++
      }
    })
  }

  const statsMap = new Map()
  const registrarBase = (p) => {
    if (!p || !cumpleFiltrosBasePracticanteCalendario(p)) return null
    const clave = obtenerClavePracticante(p)
    if (!clave) return null
    if (!statsMap.has(clave)) {
      statsMap.set(clave, {
        clave,
        idPracticante: p.idPracticante || p.usuario || clave,
        nombre: p.nombre || p.usuario || clave,
        supervisor:
          p.supervisorNombre ||
          p.supervisorAsignado ||
          p.supervisor ||
          'General',
        oficina: p.oficina || 'General',
        horaEntradaOficial: p.horaEntradaOficial || '08:00',
        horaSalidaOficial: p.horaSalidaOficial || '12:30',
        metaDiariaMinutos: Number(p.metaDiariaMinutos) || 240,
        practicanteObj: p,
        asistencias: 0,
        permisos: 0,
        feriados: 0,
        faltas: 0,
        enCurso: 0,
        tardanzas: 0,
        subtotalMinutos: 0,
        porFecha: {},
      })
    }
    return statsMap.get(clave)
  }

  ;(appState.practicantes || []).forEach(registrarBase)

  Object.keys(mapaJornadas).forEach((fecha) => {
    if (excluirHoyEfectivo && fecha === hoyISO) return
    ;(mapaJornadas[fecha] || []).forEach(({ practicante: p, dia: d }) => {
      const st = registrarBase(p)
      if (!st) return

      const est = String(d.estado || '').toUpperCase()
      let minComp = 0

      if (est === 'FERIADO') {
        st.feriados++
        minComp = Number(d.minutos || 0)
        st.subtotalMinutos += minComp
      } else if (est === 'PERMISO_COMPUTADO') {
        st.permisos++
        minComp = Number(d.minutos || 0)
        st.subtotalMinutos += minComp
      } else if (est === 'FALTA') {
        st.faltas++
      } else if (est === 'EN_CURSO') {
        st.enCurso++
        const punt = d.puntualidad || obtenerPuntualidad(d, p, 5)
        if (punt && punt.nivel === 'rojo') st.tardanzas++
      } else if (est === 'COMPLETADO' || d.horaEntradaReal || d.entrada) {
        st.asistencias++
        const punt = d.puntualidad || obtenerPuntualidad(d, p, 5)
        if (punt && punt.nivel === 'rojo') st.tardanzas++
        if (est === 'COMPLETADO') {
          minComp = Number(d.minutos || 0)
          st.subtotalMinutos += minComp
        }
      }

      st.porFecha[fecha] = {
        practicante: p,
        dia: d,
        minutosComputados: minComp,
      }
    })
  })

  const tolerancia = Number(cfg.toleranciaMinutos) || 0

  const filas = Array.from(statsMap.values()).map((st) => {
    const tieneDiasCustom = Object.prototype.hasOwnProperty.call(
      cfg.diasPersonalizados || {},
      st.clave,
    )
    const diasEvaluados = tieneDiasCustom
      ? Number(cfg.diasPersonalizados[st.clave])
      : diasHabilesBase

    const metaMinutos = diasEvaluados * st.metaDiariaMinutos
    const balanceMinutos = st.subtotalMinutos - metaMinutos
    const pctCumplimiento =
      metaMinutos > 0
        ? Math.round((st.subtotalMinutos / metaMinutos) * 100)
        : st.subtotalMinutos > 0
          ? 100
          : 0

    // Contar días hábiles evaluados que no tienen registro real (si no hay ajuste custom)
    const detalleDias = fechasHabiles
      .slice()
      .reverse()
      .map((fechaISO) => {
        const reg = st.porFecha[fechaISO]
        if (reg) {
          return {
            fecha: fechaISO,
            tieneRegistro: true,
            practicante: reg.practicante,
            dia: reg.dia,
            minutosComputados: reg.minutosComputados,
          }
        }
        return {
          fecha: fechaISO,
          tieneRegistro: false,
          practicante: st.practicanteObj,
          dia: null,
          minutosComputados: 0,
        }
      })

    const diasSinRegistro = detalleDias.filter((x) => !x.tieneRegistro).length

    // Veredicto binario estricto (Opción A)
    let estadoVeredicto = 'SIN_META' // 'CALIFICA' | 'NO_CUMPLE' | 'SIN_META'
    if (metaMinutos > 0) {
      estadoVeredicto = balanceMinutos >= -tolerancia ? 'CALIFICA' : 'NO_CUMPLE'
    }

    return {
      ...st,
      diasHabilesBase,
      diasEvaluados,
      tieneDiasCustom,
      metaMinutos,
      balanceMinutos,
      pctCumplimiento,
      diasSinRegistro,
      detalleDias,
      estadoVeredicto,
      minutosAdeudados: balanceMinutos < 0 ? Math.abs(balanceMinutos) : 0,
    }
  })

  // Ordenar: primero No Cumplieron (mayor deuda arriba), luego Califican A-Z
  filas.sort((a, b) => {
    const prio = (x) =>
      x.estadoVeredicto === 'NO_CUMPLE'
        ? 0
        : x.estadoVeredicto === 'CALIFICA'
          ? 1
          : 2
    const pDiff = prio(a) - prio(b)
    if (pDiff !== 0) return pDiff
    if (a.estadoVeredicto === 'NO_CUMPLE') {
      return (
        b.minutosAdeudados - a.minutosAdeudados ||
        a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
      )
    }
    return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
  })

  return {
    periodo,
    fechasHabiles,
    diasHabilesBase,
    rangoIncluyeHoy,
    excluirHoyEfectivo,
    jornadasEnCursoHoy,
    tolerancia,
    filas,
  }
}

function renderizarModalReporteDescuentos() {
  const modal = document.getElementById('modal-reporte-descuentos')
  if (!modal || modal.classList.contains('hidden')) return

  const data = calcularFilasReporteDescuentos()
  const cfg = appState.reporteDescuentos

  // Sincronizar inputs de fecha y presets del encabezado
  const inpIni = document.getElementById('desc-fecha-inicio')
  const inpFin = document.getElementById('desc-fecha-fin')
  if (inpIni && inpIni.value !== data.periodo.inicio) {
    inpIni.value = data.periodo.inicio
  }
  if (inpFin && inpFin.value !== data.periodo.fin) {
    inpFin.value = data.periodo.fin
  }

  document
    .querySelectorAll('#desc-presets-group .desc-preset-btn')
    .forEach((btn) => {
      btn.classList.toggle(
        'active',
        btn.getAttribute('data-preset') === appState.calendar.presetActivo,
      )
    })

  // Subtítulo claro
  const elSub = document.getElementById('desc-modal-subtitle')
  if (elSub) {
    elSub.textContent = `${data.periodo.etiqueta} · ${data.diasHabilesBase} ${data.diasHabilesBase === 1 ? 'día hábil evaluado' : 'días hábiles evaluados'}${data.excluirHoyEfectivo ? ' (excluyendo hoy)' : ''}`
  }

  // Aviso y checkbox "Excluir hoy"
  const warnBox = document.getElementById('desc-live-warning')
  const warnMsg = document.getElementById('desc-live-warning-msg')
  const chkBanner = document.getElementById('desc-chk-excluir-hoy-banner')
  const chkBar = document.getElementById('desc-chk-excluir-hoy')
  const wrapChkBar = document.getElementById('desc-excluir-hoy-wrap')

  if (wrapChkBar) {
    wrapChkBar.classList.toggle('hidden', !data.rangoIncluyeHoy)
  }
  if (chkBar) chkBar.checked = !!cfg.excluirHoy
  if (chkBanner) chkBanner.checked = !!cfg.excluirHoy

  if (warnBox && warnMsg) {
    if (
      data.rangoIncluyeHoy &&
      data.jornadasEnCursoHoy > 0 &&
      !cfg.excluirHoy
    ) {
      warnMsg.textContent = `Hay ${data.jornadasEnCursoHoy} ${data.jornadasEnCursoHoy === 1 ? 'practicante en oficina sin salida marcada' : 'practicantes en oficina sin salida marcada'}; sus horas de hoy aún no se suman al cierre.`
      warnBox.classList.remove('hidden')
    } else {
      warnBox.classList.add('hidden')
    }
  }

  // Tolerancia y nota del footer
  const selTol = document.getElementById('desc-tolerancia-select')
  if (selTol) selTol.value = String(data.tolerancia)
  const elFootNote = document.getElementById('desc-footer-note')
  if (elFootNote) {
    elFootNote.textContent =
      data.tolerancia === 0
        ? 'Regla: Estricto (0 min) · Permisos autorizados y feriados computan horas.'
        : `Regla: Margen de tolerancia de ${data.tolerancia} min sobre la meta total · Permisos y feriados computan horas.`
  }

  // KPIs globales del cierre (sobre todas las filas antes de filtrar por veredicto/texto)
  const totalPracs = data.filas.length
  const calificanList = data.filas.filter(
    (f) => f.estadoVeredicto === 'CALIFICA',
  )
  const noCumplenList = data.filas.filter(
    (f) => f.estadoVeredicto === 'NO_CUMPLE',
  )
  const deudaTotalMin = noCumplenList.reduce(
    (acc, f) => acc + f.minutosAdeudados,
    0,
  )
  const sumaHrs = data.filas.reduce((acc, f) => acc + f.subtotalMinutos, 0)
  const sumaMeta = data.filas.reduce((acc, f) => acc + f.metaMinutos, 0)
  const pctCalifican =
    totalPracs > 0 ? Math.round((calificanList.length / totalPracs) * 100) : 0
  const pctGlobal = sumaMeta > 0 ? Math.round((sumaHrs / sumaMeta) * 100) : 0

  const setTxt = (id, v) => {
    const el = document.getElementById(id)
    if (el) el.textContent = v
  }
  setTxt('desc-kpi-califican', `${calificanList.length} / ${totalPracs}`)
  setTxt('desc-kpi-califican-pct', `${pctCalifican}%`)
  setTxt('desc-kpi-nocumplen', noCumplenList.length)
  setTxt(
    'desc-kpi-deuda-total',
    deudaTotalMin > 0
      ? `${formatearMinutos(deudaTotalMin)} adeudadas`
      : 'Sin horas adeudadas',
  )
  setTxt('desc-kpi-horas', formatearMinutos(sumaHrs))
  setTxt('desc-kpi-pct-global', `${pctGlobal}%`)
  setTxt('desc-kpi-meta-foot', `Meta global: ${formatearMinutos(sumaMeta)}`)
  const elBar = document.getElementById('desc-kpi-bar')
  if (elBar) {
    elBar.style.width = `${Math.min(100, pctGlobal)}%`
    elBar.className = `cal-progress-fill ${pctGlobal >= 100 ? 'fill-teal' : pctGlobal >= 80 ? 'fill-blue' : 'fill-rose'}`
  }

  // Contadores de pestañas segmentadas
  setTxt('desc-cnt-todos', totalPracs)
  setTxt('desc-cnt-califica', calificanList.length)
  setTxt('desc-cnt-nocumple', noCumplenList.length)

  document.querySelectorAll('#desc-filter-seg .desc-seg-btn').forEach((btn) => {
    btn.classList.toggle(
      'active',
      btn.getAttribute('data-filter') === cfg.filtroVeredicto,
    )
  })

  // Filtrar filas visibles en tabla
  let visibles = data.filas
  if (cfg.filtroVeredicto === 'CALIFICA') {
    visibles = visibles.filter((f) => f.estadoVeredicto === 'CALIFICA')
  } else if (cfg.filtroVeredicto === 'NO_CUMPLE') {
    visibles = visibles.filter((f) => f.estadoVeredicto === 'NO_CUMPLE')
  }
  if (cfg.filtroTexto) {
    const q = cfg.filtroTexto
    visibles = visibles.filter(
      (f) =>
        f.nombre.toLowerCase().includes(q) ||
        f.supervisor.toLowerCase().includes(q) ||
        f.oficina.toLowerCase().includes(q),
    )
  }

  const tbody = document.getElementById('desc-tabla-body')
  if (!tbody) return

  if (visibles.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align: center; padding: 36px; color: #94a3b8;">
          No hay practicantes que coincidan con este filtro en el período seleccionado.
        </td>
      </tr>
    `
    return
  }

  tbody.innerHTML = visibles
    .map((f) => {
      const claveEsc = escaparAttrJS(f.clave)
      const estaExpandido = !!(
        cfg.filasExpandidas && cfg.filasExpandidas[f.clave]
      )
      const pctBar = Math.min(100, f.pctCumplimiento)
      const fillCls =
        f.estadoVeredicto === 'CALIFICA'
          ? 'fill-teal'
          : f.pctCumplimiento >= 80
            ? 'fill-blue'
            : 'fill-rose'

      let saldoHtml = `<span class="cell-balance-zero">Al día</span>`
      if (f.balanceMinutos > 0) {
        saldoHtml = `<span class="cell-balance-pos">+${formatearMinutos(f.balanceMinutos)}</span>`
      } else if (f.balanceMinutos < 0) {
        saldoHtml = `<span class="cell-balance-neg">${formatearMinutos(f.balanceMinutos)}</span>`
      }

      const veredictoHtml =
        f.estadoVeredicto === 'SIN_META'
          ? `<span class="desc-verdict-pill verdict-neutral">Sin meta</span>`
          : f.estadoVeredicto === 'CALIFICA'
            ? `<span class="desc-verdict-pill verdict-ok">100% Descuento</span><span class="desc-verdict-sub sub-ok">Cumplió meta (${f.pctCumplimiento}%)</span>`
            : `<span class="desc-verdict-pill verdict-fail">No cumplió</span><span class="desc-verdict-sub">Debe ${formatearMinutos(f.minutosAdeudados)} (${f.pctCumplimiento}%)</span>`

      const chipsActividad = []
      if (f.asistencias > 0) {
        chipsActividad.push(
          `<span class="desc-mini-chip mc-ok" title="Jornadas completadas">${f.asistencias} asist.</span>`,
        )
      }
      if (f.permisos + f.feriados > 0) {
        chipsActividad.push(
          `<span class="desc-mini-chip mc-perm" title="Permisos autorizados y feriados computados">${f.permisos + f.feriados} perm.</span>`,
        )
      }
      if (f.faltas > 0) {
        chipsActividad.push(
          `<span class="desc-mini-chip mc-falta" title="Faltas registradas">${f.faltas} falta${f.faltas === 1 ? '' : 's'}</span>`,
        )
      }
      if (f.diasSinRegistro > 0 && !f.tieneDiasCustom) {
        chipsActividad.push(
          `<span class="desc-mini-chip mc-sinreg" title="Días hábiles del corte sin registro ni incidencia">${f.diasSinRegistro} sin reg.</span>`,
        )
      }
      if (chipsActividad.length === 0) {
        chipsActividad.push(`<span style="color:#94a3b8;">—</span>`)
      }

      let subRowHtml = ''
      if (estaExpandido) {
        const subFilas =
          f.detalleDias.length === 0
            ? `<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:12px;">Sin días hábiles en este rango.</td></tr>`
            : f.detalleDias
                .map((item) => {
                  const idEsc = escaparAttrJS(f.idPracticante)
                  const fEsc = escaparAttrJS(item.fecha)
                  if (!item.tieneRegistro) {
                    return `
                      <tr>
                        <td style="font-weight:600;color:#0f172a;">${formatearNombreDiaFecha(item.fecha)}</td>
                        <td style="color:#94a3b8;">-- → --</td>
                        <td><span class="cal-status-pill st-amber">Sin registro</span></td>
                        <td style="color:#e11d48;font-weight:600;">0h 00m</td>
                        <td style="text-align:right;">
                          <button type="button" class="cal-subtable-edit-btn" onclick="abrirModalDetalleJornada('${idEsc}', '${fEsc}')">
                            Regularizar ›
                          </button>
                        </td>
                      </tr>
                    `
                  }
                  const d = item.dia
                  const hEnt = d.horaEntradaReal
                    ? formatearHoraSinSegundos(d.horaEntradaReal)
                    : '--'
                  const hSal = d.horaSalidaReal
                    ? formatearHoraSinSegundos(d.horaSalidaReal)
                    : '--'
                  const estPill = obtenerEstadoPillMinimalista(
                    item.practicante,
                    d,
                  )
                  const hrsTxt =
                    d.estado === 'EN_CURSO'
                      ? `<span style="color:#2563eb;font-weight:600;">${formatearMinutos(d.minutos || 0)} (en curso)</span>`
                      : `<strong>${formatearMinutos(item.minutosComputados)}</strong>`
                  return `
                    <tr>
                      <td style="font-weight:600;color:#0f172a;">${formatearNombreDiaFecha(item.fecha)}</td>
                      <td>${hEnt} → ${hSal}</td>
                      <td>${estPill}</td>
                      <td>${hrsTxt}</td>
                      <td style="text-align:right;">
                        <button type="button" class="cal-subtable-edit-btn" onclick="abrirModalDetalleJornada('${idEsc}', '${fEsc}')">
                          Ver / Editar ›
                        </button>
                      </td>
                    </tr>
                  `
                })
                .join('')

        subRowHtml = `
          <tr class="cal-subrow">
            <td colspan="8">
              <div class="cal-subtable-box">
                <div class="cal-subtable-head">
                  <span>Auditoría día por día · ${f.nombre} (${f.diasEvaluados} ${f.diasEvaluados === 1 ? 'día meta' : 'días meta'})</span>
                  <span class="sub-sum-note">Computado: ${formatearMinutos(f.subtotalMinutos)} / Meta: ${formatearMinutos(f.metaMinutos)}</span>
                </div>
                <table class="cal-subtable">
                  <thead>
                    <tr>
                      <th>Fecha hábil</th>
                      <th>Entrada → Salida</th>
                      <th>Estado</th>
                      <th>Computado</th>
                      <th style="text-align:right;">Acción</th>
                    </tr>
                  </thead>
                  <tbody>${subFilas}</tbody>
                </table>
              </div>
            </td>
          </tr>
        `
      }

      return `
        <tr class="desc-row">
          <td>
            <button
              type="button"
              class="cal-expand-btn ${estaExpandido ? 'expanded' : ''}"
              onclick="toggleDetalleDiasDescuento('${claveEsc}')"
              title="${estaExpandido ? 'Ocultar auditoría diaria' : 'Ver detalle día por día (incluye días sin registro)'}"
            >
              ▸
            </button>
          </td>
          <td>
            <strong style="color:#0f172a;cursor:pointer;" onclick="toggleDetalleDiasDescuento('${claveEsc}')">${f.nombre}</strong>
            <div class="cal-sum-prac-sub">${f.oficina} · Meta diaria ${formatearMinutos(f.metaDiariaMinutos)}</div>
          </td>
          <td>${renderizarPillPastel(f.supervisor)}</td>
          <td class="text-center">
            <div class="desc-days-editor">
              <input
                type="number"
                min="0"
                max="365"
                class="desc-days-input ${f.tieneDiasCustom ? 'is-custom' : ''}"
                value="${f.diasEvaluados}"
                onchange="actualizarDiasPersonalizadosDescuento('${claveEsc}', this.value)"
                title="${f.tieneDiasCustom ? `Ajustado manualmente (período base: ${f.diasHabilesBase} días)` : 'Editable si ingresó a mitad del período'}"
              />
              ${
                f.tieneDiasCustom
                  ? `<button type="button" class="desc-days-reset-btn" onclick="resetearDiasPersonalizadosDescuento('${claveEsc}')" title="Restaurar a ${f.diasHabilesBase} días del período">↺</button>`
                  : ''
              }
            </div>
          </td>
          <td class="text-center">
            <div class="desc-activity-summary">${chipsActividad.join('')}</div>
          </td>
          <td class="cal-progress-cell">
            <div class="cal-progress-top">
              <strong>${formatearMinutos(f.subtotalMinutos)}</strong>
              <span class="cal-progress-meta">/ ${formatearMinutos(f.metaMinutos)}</span>
            </div>
            <div class="cal-progress-track">
              <div class="cal-progress-fill ${fillCls}" style="width: ${pctBar}%;"></div>
            </div>
          </td>
          <td class="text-center">${saldoHtml}</td>
          <td class="text-center">${veredictoHtml}</td>
        </tr>
        ${subRowHtml}
      `
    })
    .join('')
}

function exportarReporteDescuentosCSV() {
  const data = calcularFilasReporteDescuentos()
  if (!data.filas || data.filas.length === 0) {
    mostrarToast(
      'No hay practicantes para exportar en este período.',
      'warning',
    )
    return
  }

  const escCSV = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`
  const headers = [
    'Período',
    'Oficina',
    'Practicante',
    'Supervisor',
    'Días Hábiles Evaluados',
    'Ajuste Manual Días',
    'Asistencias',
    'Permisos y Feriados',
    'Faltas',
    'Días Sin Registro',
    'Horas Computadas',
    'Meta del Período',
    'Balance',
    '% Cumplimiento',
    'Descuento Asignado',
    'Detalle',
  ]

  const rows = data.filas.map((f) => {
    const descTxt =
      f.estadoVeredicto === 'CALIFICA'
        ? '100% Descuento'
        : f.estadoVeredicto === 'NO_CUMPLE'
          ? 'No cumplió (0%)'
          : 'Sin meta'
    const detalleTxt =
      f.estadoVeredicto === 'CALIFICA'
        ? 'Cumplió con la meta de horas asignadas'
        : f.estadoVeredicto === 'NO_CUMPLE'
          ? `No cumplió: debe ${formatearMinutos(f.minutosAdeudados)}`
          : 'Sin días hábiles evaluados'
    const balTxt =
      f.balanceMinutos > 0
        ? `+${formatearMinutos(f.balanceMinutos)}`
        : f.balanceMinutos < 0
          ? formatearMinutos(f.balanceMinutos)
          : 'Al día'

    return [
      data.periodo.etiqueta,
      f.oficina,
      f.nombre,
      f.supervisor,
      f.diasEvaluados,
      f.tieneDiasCustom ? 'Sí' : 'No',
      f.asistencias,
      f.permisos + f.feriados,
      f.faltas,
      f.tieneDiasCustom ? 0 : f.diasSinRegistro,
      formatearMinutos(f.subtotalMinutos),
      formatearMinutos(f.metaMinutos),
      balTxt,
      `${f.pctCumplimiento}%`,
      descTxt,
      detalleTxt,
    ]
      .map(escCSV)
      .join(',')
  })

  const csvContent =
    '\uFEFF' + [headers.map(escCSV).join(','), ...rows].join('\r\n')
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Reporte_Descuentos_${data.periodo.inicio}_a_${data.periodo.fin}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  mostrarToast('Reporte de descuentos exportado en CSV.', 'success')
}

async function copiarResumenDescuentos() {
  const data = calcularFilasReporteDescuentos()
  if (!data.filas || data.filas.length === 0) {
    mostrarToast('No hay datos para copiar.', 'warning')
    return
  }

  const califican = data.filas.filter((f) => f.estadoVeredicto === 'CALIFICA')
  const noCumplen = data.filas.filter((f) => f.estadoVeredicto === 'NO_CUMPLE')
  const oficina =
    appState.modoSuperAdmin && esElegibleSuperAdmin()
      ? 'Todas las Oficinas'
      : appState.supervisor?.oficina || 'Innovación y Desarrollo'

  const lineas = [
    `REPORTE DE CUMPLIMIENTO Y DESCUENTOS`,
    `Oficina: ${oficina}`,
    `Período: ${data.periodo.etiqueta} (${data.diasHabilesBase} días hábiles${data.excluirHoyEfectivo ? ', excluyendo hoy' : ''})`,
    `Regla: ${data.tolerancia === 0 ? 'Estricto (0 min)' : `Tolerancia ${data.tolerancia} min`}`,
    ``,
    `CALIFICAN AL 100% DE DESCUENTO (${califican.length}/${data.filas.length}):`,
  ]

  if (califican.length === 0) {
    lineas.push(`- Ninguno en este período`)
  } else {
    califican.forEach((f) => {
      const extraCustom = f.tieneDiasCustom
        ? ` [${f.diasEvaluados}d eval.]`
        : ''
      lineas.push(
        `- ${f.nombre} (${f.supervisor}): ${formatearMinutos(f.subtotalMinutos)} / ${formatearMinutos(f.metaMinutos)} -> 100% Descuento${extraCustom}`,
      )
    })
  }

  lineas.push(``)
  lineas.push(
    `NO CUMPLIERON LA META (${noCumplen.length}/${data.filas.length}):`,
  )

  if (noCumplen.length === 0) {
    lineas.push(`- Todos cumplieron con las horas asignadas`)
  } else {
    noCumplen.forEach((f) => {
      const extraCustom = f.tieneDiasCustom
        ? ` [${f.diasEvaluados}d eval.]`
        : ''
      lineas.push(
        `- ${f.nombre} (${f.supervisor}): ${formatearMinutos(f.subtotalMinutos)} / ${formatearMinutos(f.metaMinutos)} -> Debe ${formatearMinutos(f.minutosAdeudados)} (${f.pctCumplimiento}%)${extraCustom}`,
      )
    })
  }

  const textoFinal = lineas.join('\n')
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(textoFinal)
    } else {
      const ta = document.createElement('textarea')
      ta.value = textoFinal
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    mostrarToast('Resumen copiado al portapapeles.', 'success')
  } catch (e) {
    mostrarToast('No se pudo copiar automáticamente.', 'error')
  }
}

function imprimirReporteDescuentos() {
  const data = calcularFilasReporteDescuentos()
  if (!data.filas || data.filas.length === 0) {
    mostrarToast('No hay datos para imprimir.', 'warning')
    return
  }

  const califican = data.filas.filter((f) => f.estadoVeredicto === 'CALIFICA')
  const noCumplen = data.filas.filter((f) => f.estadoVeredicto === 'NO_CUMPLE')
  const oficina =
    appState.modoSuperAdmin && esElegibleSuperAdmin()
      ? 'Todas las Oficinas'
      : appState.supervisor?.oficina || 'Innovación y Desarrollo'
  const fechaEmision = new Date().toLocaleString('es-PE')

  const filasHtml = data.filas
    .map((f) => {
      const balTxt =
        f.balanceMinutos > 0
          ? `+${formatearMinutos(f.balanceMinutos)}`
          : f.balanceMinutos < 0
            ? formatearMinutos(f.balanceMinutos)
            : 'Al día'
      const veredicto =
        f.estadoVeredicto === 'CALIFICA'
          ? `<span class="badge-ok">100% Descuento</span>`
          : f.estadoVeredicto === 'NO_CUMPLE'
            ? `<span class="badge-fail">No cumplió · Debe ${formatearMinutos(f.minutosAdeudados)}</span>`
            : `<span class="badge-neu">Sin meta</span>`

      return `
        <tr>
          <td><strong>${f.nombre}</strong><div class="sub">${f.oficina}</div></td>
          <td>${f.supervisor}</td>
          <td class="tc">${f.diasEvaluados}${f.tieneDiasCustom ? '*' : ''}</td>
          <td class="tc">${formatearMinutos(f.subtotalMinutos)}</td>
          <td class="tc">${formatearMinutos(f.metaMinutos)}</td>
          <td class="tc">${balTxt}</td>
          <td class="tc">${veredicto}</td>
        </tr>
      `
    })
    .join('')

  const win = window.open('', '_blank', 'width=980,height=740')
  if (!win) {
    mostrarToast(
      'Permite las ventanas emergentes para imprimir o guardar en PDF.',
      'warning',
    )
    return
  }

  win.document.write(`<!doctype html>
  <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Reporte de Descuentos - ${data.periodo.etiqueta}</title>
      <style>
        * { box-sizing: border-box; font-family: 'Segoe UI', Arial, sans-serif; }
        body { margin: 28px; color: #0f172a; background: #fff; }
        .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #4b0082; padding-bottom: 14px; margin-bottom: 18px; }
        .head h1 { margin: 0; font-size: 20px; color: #4b0082; }
        .head p { margin: 4px 0 0; font-size: 12px; color: #64748b; }
        .meta { text-align: right; font-size: 11.5px; color: #475569; line-height: 1.5; }
        .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px; }
        .kpi { border: 1px solid #d7e0ec; border-radius: 10px; padding: 10px 14px; }
        .kpi-l { font-size: 11px; color: #64748b; }
        .kpi-v { font-size: 18px; font-weight: 800; margin-top: 2px; font-variant-numeric: tabular-nums; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
        th { background: #f8fafc; color: #475569; text-align: left; padding: 9px 10px; border-bottom: 1px solid #cbd5e1; font-size: 11px; }
        td { padding: 9px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
        .tc { text-align: center; white-space: nowrap; }
        .sub { font-size: 10.5px; color: #64748b; }
        .badge-ok { background: #f0fdfa; color: #0f766e; border: 1px solid #99f6e4; padding: 2px 8px; border-radius: 99px; font-weight: 700; font-size: 11px; }
        .badge-fail { background: #fff1f2; color: #e11d48; border: 1px solid #fecdd3; padding: 2px 8px; border-radius: 99px; font-weight: 700; font-size: 11px; }
        .badge-neu { background: #f8fafc; color: #64748b; border: 1px solid #e2e8f0; padding: 2px 8px; border-radius: 99px; font-size: 11px; }
        .foot { margin-top: 18px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
        @media print { body { margin: 14px; } }
      </style>
    </head>
    <body>
      <div class="head">
        <div>
          <h1>Reporte de Cumplimiento y Descuentos</h1>
          <p>Control de Asistencia · Oficina: ${oficina}</p>
        </div>
        <div class="meta">
          <div><strong>Período:</strong> ${data.periodo.etiqueta}</div>
          <div><strong>Días hábiles base:</strong> ${data.diasHabilesBase}${data.excluirHoyEfectivo ? ' (sin hoy)' : ''}</div>
          <div><strong>Emitido:</strong> ${fechaEmision}</div>
        </div>
      </div>

      <div class="kpis">
        <div class="kpi">
          <div class="kpi-l">Califican al 100% de descuento</div>
          <div class="kpi-v" style="color:#0f766e;">${califican.length} de ${data.filas.length}</div>
        </div>
        <div class="kpi">
          <div class="kpi-l">No cumplieron meta</div>
          <div class="kpi-v" style="color:#e11d48;">${noCumplen.length}</div>
        </div>
        <div class="kpi">
          <div class="kpi-l">Regla de evaluación</div>
          <div class="kpi-v" style="font-size:14px;color:#1d4ed8;">${data.tolerancia === 0 ? 'Estricto (0 min)' : `Tolerancia ${data.tolerancia} min`}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Practicante</th>
            <th>Supervisor</th>
            <th class="tc">Días Meta</th>
            <th class="tc">Horas Computadas</th>
            <th class="tc">Meta</th>
            <th class="tc">Balance</th>
            <th class="tc">Descuento</th>
          </tr>
        </thead>
        <tbody>${filasHtml}</tbody>
      </table>

      <div class="foot">
        <span>Permisos autorizados, descansos médicos y feriados computan horas. * Indica días hábiles ajustados manualmente.</span>
        <span>Responsable: ${obtenerNombreSupervisorActual()}</span>
      </div>
      <script>window.onload = function () { window.print(); };</script>
    </body>
  </html>`)
  win.document.close()
}
