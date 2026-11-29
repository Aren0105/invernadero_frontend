import { io } from 'socket.io-client'
import { nombresSensor, tiposSensor, type TipoSensor } from '../types/equipos'
import { gestorSesion, peticionApi } from './api'
import { objeto, solicitarApi, type TransporteApi } from './contratoApi'
import { ambitoApi } from './http'

export type EstadoNotificacion = 'Pendiente' | 'Atendida' | 'Resuelta'
export type Alerta = {
  id: string
  titulo: string
  invernadero: string
  sensor: string
  valor: string
  umbral: string
  fecha: string
  estado: EstadoNotificacion
  nivel: 'Alta' | 'Media'
  descripcion: string
}

export type ListaNotificaciones = {
  items: Alerta[]
  nextBeforeId: string | null
  summary: { pending: number; attended: number; resolved: number }
}

export type EstadoCanalNotificaciones = 'conectando' | 'conectado' | 'reconectando' | 'desconectado' | 'error'

type NotificacionServidor = {
  id: string
  sensorType: TipoSensor
  sensorUnit: string
  greenhouseName: string
  type: 'BajoLimiteMinimo' | 'SobreLimiteMaximo'
  detectedValue: number
  minLimit: number | null
  maxLimit: number | null
  status: EstadoNotificacion
  generatedAt: string
}

const maximoId = 9223372036854775807n

/** Valida el contrato HTTP de alertas antes de mostrar los datos enviados por el servidor. */
function leerNotificacion(valor: unknown): NotificacionServidor {
  const datos = objeto(valor)
  const id = datos.id
  const sensorType = datos.sensorType
  const sensorUnit = datos.sensorUnit
  const greenhouseName = datos.greenhouseName
  const type = datos.type
  const status = datos.status
  const generatedAt = datos.generatedAt
  const esId = typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= maximoId
  const esFecha = typeof generatedAt === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(generatedAt) && Number.isFinite(Date.parse(generatedAt))
  const limiteValido = (limite: unknown) => limite === null || (typeof limite === 'number' && Number.isFinite(limite))
  if (!esId || !tiposSensor.includes(sensorType as TipoSensor)
    || typeof sensorUnit !== 'string' || !sensorUnit.trim()
    || typeof greenhouseName !== 'string' || !greenhouseName.trim()
    || (type !== 'BajoLimiteMinimo' && type !== 'SobreLimiteMaximo')
    || typeof datos.detectedValue !== 'number' || !Number.isFinite(datos.detectedValue)
    || !limiteValido(datos.minLimit) || !limiteValido(datos.maxLimit)
    || (status !== 'Pendiente' && status !== 'Atendida' && status !== 'Resuelta')
    || !esFecha) {
    throw new Error('El servidor devolvió una notificación inválida.')
  }
  return {
    id,
    sensorType: sensorType as TipoSensor,
    sensorUnit,
    greenhouseName,
    type,
    detectedValue: datos.detectedValue,
    minLimit: datos.minLimit as number | null,
    maxLimit: datos.maxLimit as number | null,
    status,
    generatedAt,
  }
}

/** Convierte la notificación de dominio a los textos que presentan las pantallas de alertas. */
function presentarNotificacion(notificacion: NotificacionServidor): Alerta {
  const esMinimo = notificacion.type === 'BajoLimiteMinimo'
  const limite = esMinimo ? notificacion.minLimit : notificacion.maxLimit
  const nombreSensor = nombresSensor[notificacion.sensorType]
  return {
    id: notificacion.id,
    titulo: `${nombreSensor} ${esMinimo ? 'por debajo del límite' : 'por encima del límite'}`,
    invernadero: notificacion.greenhouseName,
    sensor: nombreSensor,
    valor: `${notificacion.detectedValue} ${notificacion.sensorUnit}`,
    umbral: limite === null ? 'No disponible' : `${limite} ${notificacion.sensorUnit}`,
    fecha: new Date(notificacion.generatedAt).toLocaleString('es-PE'),
    estado: notificacion.status,
    nivel: esMinimo ? 'Media' : 'Alta',
    descripcion: esMinimo
      ? 'La lectura del sensor está por debajo del límite mínimo configurado.'
      : 'La lectura del sensor superó el límite máximo configurado.',
  }
}

/** Separa el acceso autenticado a notificaciones de la presentación y valida las rutas consultadas. */
export function crearServicioNotificaciones(enviar: TransporteApi) {
  function ruta(id: string): string {
    if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > maximoId) throw new Error('El identificador de la notificación no es válido.')
    return `/notifications/${id}`
  }

  /** Consulta la lista y el resumen de notificaciones del usuario autenticado. */
  function listar(signal?: AbortSignal): Promise<ListaNotificaciones> {
    return solicitarApi(enviar, '/notifications', { signal }, (valor) => {
      const datos = objeto(valor)
      const resumen = objeto(datos.summary)
      const conteo = (dato: unknown) => {
        if (typeof dato !== 'number' || !Number.isSafeInteger(dato) || dato < 0) throw new Error('El resumen de notificaciones no es válido.')
        return dato
      }
      if (!Array.isArray(datos.items) || datos.items.length > 50
        || (datos.nextBeforeId !== null && typeof datos.nextBeforeId !== 'string')) {
        throw new Error('La lista de notificaciones no es válida.')
      }
      return {
        items: datos.items.map((item) => presentarNotificacion(leerNotificacion(item))),
        nextBeforeId: datos.nextBeforeId,
        summary: {
          pending: conteo(resumen.pending),
          attended: conteo(resumen.attended),
          resolved: conteo(resumen.resolved),
        },
      }
    })
  }

  /** Recupera el detalle de una notificación mediante el endpoint autenticado del servidor. */
  function detalle(id: string, signal?: AbortSignal): Promise<Alerta> {
    return solicitarApi(enviar, ruta(id), { signal }, (valor) => presentarNotificacion(leerNotificacion(valor)))
  }

  return { listar, detalle }
}

export const servicioNotificaciones = crearServicioNotificaciones(peticionApi)

type SocketNotificaciones = {
  on: (evento: string, oyente: () => void) => unknown
  connect: () => unknown
  disconnect: () => unknown
  removeAllListeners: () => unknown
}

type DependenciasCanalNotificaciones = {
  estadoSesion: () => string
  suscribirSesion: (oyente: () => void) => () => void
  acceder: (signal: AbortSignal) => Promise<{ token: string }>
  crearSocket: (autenticar: (callback: (datos: Record<string, unknown>) => void) => void) => SocketNotificaciones
}

/** Administra el canal autenticado y reemplaza la conexión cuando cambia o termina la sesión. */
export function crearEscuchaNotificacionesEnVivo(dependencias: DependenciasCanalNotificaciones) {
  return (alRecibir: () => void, alCambiarEstado: (estado: EstadoCanalNotificaciones) => void) => {
    let socket: SocketNotificaciones | undefined
    let controlador: AbortController | undefined
    let revision = 0
    let cerrada = false

    const publicarEstado = (estado: EstadoCanalNotificaciones, turno: number) => {
      if (!cerrada && turno === revision) alCambiarEstado(estado)
    }

    const cerrarSocket = () => {
      const anterior = socket
      socket = undefined
      anterior?.removeAllListeners()
      anterior?.disconnect()
    }

    const conectar = async () => {
      const turno = ++revision
      controlador?.abort()
      controlador = new AbortController()
      cerrarSocket()
      publicarEstado('conectando', turno)
      try {
        await dependencias.acceder(controlador.signal)
        if (cerrada || turno !== revision) return
        const nuevo = dependencias.crearSocket((callback) => {
          void dependencias.acceder(controlador!.signal)
            .then(({ token }) => {
              if (!cerrada && turno === revision) callback({ token })
            })
            .catch(() => {
              if (!cerrada && turno === revision) callback({})
            })
        })
        socket = nuevo
        nuevo.on('connect', () => {
          publicarEstado('conectado', turno)
          alRecibir()
        })
        nuevo.on('notification.created', alRecibir)
        nuevo.on('notification.updated', alRecibir)
        nuevo.on('disconnect', () => publicarEstado('reconectando', turno))
        nuevo.on('connect_error', () => publicarEstado('reconectando', turno))
        nuevo.connect()
      } catch {
        publicarEstado('error', turno)
      }
    }

    // Reautentica y abre un socket nuevo tras la renovación o el cambio de cuenta.
    const cancelarSesion = dependencias.suscribirSesion(() => {
      if (dependencias.estadoSesion() === 'autenticada') {
        void conectar()
        return
      }
      revision++
      controlador?.abort()
      cerrarSocket()
      publicarEstado('desconectado', revision)
    })
    void conectar()

    // Aborta autenticaciones pendientes y elimina listeners al desmontar la pantalla.
    return () => {
      cerrada = true
      revision++
      cancelarSesion()
      controlador?.abort()
      cerrarSocket()
    }
  }
}

/** Abre Socket.IO en /notifications con un token efímero y lo renueva al reconectar. */
export function suscribirNotificacionesEnVivo(
  alRecibir: () => void,
  alCambiarEstado: (estado: EstadoCanalNotificaciones) => void,
): () => void {
  const escuchar = crearEscuchaNotificacionesEnVivo({
    estadoSesion: () => gestorSesion.obtenerEstado().estado,
    suscribirSesion: gestorSesion.suscribir,
    acceder: (signal) => gestorSesion.accesoParaCanal(signal),
    crearSocket(autenticar) {
      const url = new URL(ambitoApi)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        throw new Error('La dirección del canal de notificaciones no es válida.')
      }
      return io(`${url.origin}/notifications`, {
        path: `${url.pathname.replace(/\/$/, '')}/socket.io`,
        transports: ['websocket'],
        autoConnect: false,
        reconnection: true,
        forceNew: true,
        multiplex: false,
        timeout: 10000,
        auth: autenticar,
        withCredentials: false,
      })
    },
  })
  return escuchar(alRecibir, alCambiarEstado)
}
