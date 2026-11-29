
import { cerrarSesion } from './services/api'
import Perfil from './pages/Perfil'
import NoEncontrada from './pages/NoEncontrada'
import { Navigate, Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router'
import type { ContextoSesion } from './App'
import Login from './pages/Login'
import RegistroUsuario from './pages/RegistroUsuario'
import MisInvernaderos from './pages/MisInvernaderos'
import RegistrarInvernadero from './pages/RegistrarInvernadero'
import EditarInvernadero from './pages/EditarInvernadero'
import ConfigurarEquipo from './pages/ConfigurarEquipo'
import GestionSensores from './pages/GestionSensores'
import ConexionControlador from './pages/ConexionControlador'
import { esIdInvernadero } from './types/invernaderos'
import { tiposSensor, type TipoSensor } from './types/equipos'
import DetalleInvernadero from './pages/DetalleInvernadero'
import MonitoreoMediciones from './pages/MonitoreoMediciones'
import MonitoreoTiempoReal from './pages/MonitoreoTiempoReal'
import HistorialRiego from './pages/HistorialRiego'
import ControlRiego from './pages/ControlRiego'
import Alertas, { alertasEjemplo } from './pages/Alertas'
import DetalleAlerta from './pages/DetalleAlerta'
import ConfiguracionAlertas from './pages/ConfiguracionAlertas'

/** Redirige al acceso y conserva la URL solicitada cuando no hay sesión vigente. */
export function RutaProtegida() {
  const sesion = useOutletContext<ContextoSesion>()
  const ubicacion = useLocation()
  return sesion.autenticado
    ? <Outlet context={sesion} />
    : <Navigate to="/login" replace state={{ destino: ubicacion.pathname + ubicacion.search + ubicacion.hash }} />
}

/** Recupera la ruta protegida solicitada después de un acceso exitoso. */
export function RutaLogin() {
  const sesion = useOutletContext<ContextoSesion>()
  const navegar = useNavigate()
  const ubicacion = useLocation()
  const solicitado: unknown = ubicacion.state?.destino
  const destino = typeof solicitado === 'string' && /^\/(?:invernaderos|perfil|alertas)(?:\/|$|[?#])/.test(solicitado)
    ? solicitado : '/invernaderos'

  if (sesion.autenticado) return <Navigate to={destino} replace />
  return <Login onRegistro={() => navegar('/registro')} mensajeSesion={sesion.mensaje} onAcceso={() => {
    navegar(destino, { replace: true })
  }} />
}

export function RutaRegistroUsuario() {
  const sesion = useOutletContext<ContextoSesion>()
  const navegar = useNavigate()
  return sesion.autenticado ? <Navigate to="/invernaderos" replace />
    : <RegistroUsuario onVolver={() => navegar('/login')} onRegistrado={() => navegar('/invernaderos', { replace: true })} />
}

export function RutaInvernaderos() {
  const navegar = useNavigate()

  return (
    <MisInvernaderos
      onRegistrar={() => navegar('/invernaderos/nuevo')}
      onPerfil={() => navegar('/perfil')}
      onAbrir={(id) => navegar(`/invernaderos/${encodeURIComponent(id)}`)}
      onEditar={(id) => navegar(`/invernaderos/${encodeURIComponent(id)}/editar`)}
      onAlertas={() => navegar('/alertas')}
      onConfiguracionAlertas={() => navegar('/alertas/configuracion')}
    />
  )
}

/** Crear un invernadero exige sesión; el servidor asigna ADMIN al creador en ese recurso. */
export function RutaRegistroInvernadero() {
  const navegar = useNavigate()
  return <RegistrarInvernadero onVolver={() => navegar('/invernaderos')}
    onRegistrado={(id) => navegar(`/invernaderos/${encodeURIComponent(id)}`, { replace: true, state: { invernaderoCreado: id } })} />
}

/** Valida el identificador antes de consultar; la clave descarta datos al cambiar de invernadero. */
export function RutaEditarInvernadero() {
  const { invernaderoId } = useParams()
  const navegar = useNavigate()
  return esIdInvernadero(invernaderoId)
    ? <EditarInvernadero key={invernaderoId} id={invernaderoId} onVolver={() => navegar('/invernaderos')} />
    : <NoEncontrada />
}

export function RutaDetalle() {
  const navegar = useNavigate()
  const { invernaderoId } = useParams()
  const ubicacion = useLocation()

  return esIdInvernadero(invernaderoId)
    ? <DetalleInvernadero
        key={invernaderoId}
        id={invernaderoId}
        recienCreado={ubicacion.state?.invernaderoCreado === invernaderoId}
        onPerfil={() => navegar('/perfil')}
        onVolver={() => navegar('/invernaderos')}
        onMediciones={() => navegar('mediciones')}
        onConfigurar={() => navegar('equipo')}
        onSensores={() => navegar('equipo/sensores')}
        onConexion={() => navegar('equipo/conexion')}
        onEditar={() => navegar('editar')}
        onHistorialRiego={() => navegar('historial-riego')}
        onControlRiego={() => navegar('riego')}
        onAlertas={() => navegar('/alertas')}
        onConfiguracionAlertas={() => navegar('/alertas/configuracion')}
      />
    : <NoEncontrada />
}

/** Construye las rutas de navegación compartidas entre las tres pantallas de equipo. */
function rutasEquipo(invernaderoId: string) {
  const base = `/invernaderos/${encodeURIComponent(invernaderoId)}`
  return {
    detalle: base,
    controlador: `${base}/equipo`,
    sensores: `${base}/equipo/sensores`,
    conexion: `${base}/equipo/conexion`,
  }
}

/** Pantalla 1: Asociar controlador al invernadero y crear su token de conexión. */
export function RutaConfigurarEquipo() {
  const navegar = useNavigate()
  const { invernaderoId } = useParams()
  if (!esIdInvernadero(invernaderoId)) return <NoEncontrada />
  const rutas = rutasEquipo(invernaderoId)
  return (
    <ConfigurarEquipo
      key={invernaderoId}
      id={invernaderoId}
      onVolver={() => navegar(rutas.detalle)}
      onIrSensores={() => navegar(rutas.sensores)}
      onIrConexion={() => navegar(rutas.conexion)}
    />
  )
}

/** Pantalla 2: Gestión y asociación de sensores al controlador del invernadero. */
export function RutaGestionSensores() {
  const navegar = useNavigate()
  const { invernaderoId } = useParams()
  if (!esIdInvernadero(invernaderoId)) return <NoEncontrada />
  const rutas = rutasEquipo(invernaderoId)
  return (
    <GestionSensores
      key={invernaderoId}
      id={invernaderoId}
      onVolver={() => navegar(rutas.detalle)}
      onIrControlador={() => navegar(rutas.controlador)}
      onIrConexion={() => navegar(rutas.conexion)}
    />
  )
}

/** Pantalla 3: Prueba de conexión, parámetros del firmware y activación del controlador. */
export function RutaConexionControlador() {
  const navegar = useNavigate()
  const { invernaderoId } = useParams()
  if (!esIdInvernadero(invernaderoId)) return <NoEncontrada />
  const rutas = rutasEquipo(invernaderoId)
  return (
    <ConexionControlador
      key={invernaderoId}
      id={invernaderoId}
      onVolver={() => navegar(rutas.detalle)}
      onIrControlador={() => navegar(rutas.controlador)}
      onIrSensores={() => navegar(rutas.sensores)}
    />
  )
}

export function RutaMediciones() {
  const navegar = useNavigate()
  const { invernaderoId } = useParams()
  if (!esIdInvernadero(invernaderoId)) return <NoEncontrada />
  const detalle = `/invernaderos/${encodeURIComponent(invernaderoId)}`
  return <MonitoreoMediciones key={invernaderoId} id={invernaderoId} onVolver={() => navegar(detalle)} onTiempoReal={(tipo) => navegar(`${detalle}/mediciones/tiempo-real/${tipo}`)} />
}

/** Valida el tipo de sensor de la URL antes de mostrar la pantalla de tiempo real. */
export function RutaTiempoReal() {
  const navegar = useNavigate()
  const { invernaderoId, tipo } = useParams()
  if (!esIdInvernadero(invernaderoId)) return <NoEncontrada />
  const mediciones = `/invernaderos/${encodeURIComponent(invernaderoId)}/mediciones`
  if (!tiposSensor.includes(tipo as TipoSensor)) return <Navigate to={mediciones} replace />
  return <MonitoreoTiempoReal key={`${invernaderoId}:${tipo}`} id={invernaderoId} tipo={tipo as TipoSensor} onVolver={() => navegar(mediciones)} />
}

export function RutaHistorialRiego() {
  const navegar = useNavigate()
  const { invernaderoId } = useParams()

  if (!esIdInvernadero(invernaderoId)) {
    return <NoEncontrada />
  }

  return (
    <HistorialRiego
      key={invernaderoId}
      id={invernaderoId}
      onVolver={() =>
        navegar(`/invernaderos/${encodeURIComponent(invernaderoId)}`)
      }
    />
  )
}

/** Valida el identificador antes de mostrar el control de riego. */
export function RutaControlRiego() {
  const navegar = useNavigate()
  const { invernaderoId } = useParams()
  return esIdInvernadero(invernaderoId)
    ? <ControlRiego key={invernaderoId} id={invernaderoId} onVolver={() => navegar(`/invernaderos/${encodeURIComponent(invernaderoId)}`)} />
    : <NoEncontrada />
}

export function RutaNoEncontrada() {
  return <NoEncontrada />
}

/** Perfil protegido con datos de la sesión; el cierre solo navega al acceso tras revocar la cookie. */
export function RutaPerfil() {
  const { usuario } = useOutletContext<ContextoSesion>()
  const navegar = useNavigate()
  if (!usuario) return <Navigate to="/login" replace />
  return <Perfil usuario={usuario} onVolver={() => navegar('/invernaderos')} onCerrarSesion={async () => {
    await cerrarSesion()
    navegar('/login', { replace: true })
  }} />
}

export function RutaAlertas() {
  const navegar = useNavigate()
  return (
    <Alertas
      onAbrirAlerta={(id) => navegar(`/alertas/${encodeURIComponent(id)}`)}
      onInicio={() => navegar('/invernaderos')}
      onConfigurar={() => navegar('/alertas/configuracion')}
      onPerfil={() => navegar('/perfil')}
    />
  )
}

export function RutaDetalleAlerta() {
  const navegar = useNavigate()
  const { alertaId } = useParams()
  const alerta = alertasEjemplo.find((item) => item.id === alertaId)

  if (!alerta) return <NoEncontrada />

  return (
    <DetalleAlerta
      alerta={alerta}
      onVolver={() => navegar('/alertas')}
      onInicio={() => navegar('/invernaderos')}
      onConfigurar={() => navegar('/alertas/configuracion')}
      onPerfil={() => navegar('/perfil')}
    />
  )
}

export function RutaConfiguracionAlertas() {
  const navegar = useNavigate()

  return (
    <ConfiguracionAlertas
      onVolver={() => navegar('/alertas')}
      onInicio={() => navegar('/invernaderos')}
      onPerfil={() => navegar('/perfil')}
    />
  )
}
