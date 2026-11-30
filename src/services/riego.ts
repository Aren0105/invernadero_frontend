import { peticionApi } from './api'
import { esIdInvernadero } from '../types/invernaderos'
import { cuerpoJson, ErrorOperacion, objeto, solicitarApi, type TransporteApi } from './contratoApi'
import {
    estadosOperacion, type ConfigAutomatica, type EstadoOperacion, type EstadoRiego, type ModoRiego, type OperacionRiego, type ValoresAutomatico,
} from '../types/riego'
import { duracionMaxima } from '../utils/riego'

/** Mensajes propios para los rechazos que el servidor responde con un código y un texto interno. */
const mensajesInicio = {
    403: 'Solo un administrador del invernadero puede operar el riego.',
    409: 'No se pudo iniciar: revisa que el invernadero esté activo y en modo manual, que el controlador esté habilitado y que no haya otro riego abierto.',
    503: 'El controlador no está conectado. No se envió la orden.',
}
const mensajesParada = {
    403: 'Solo un administrador del invernadero puede operar el riego.',
    404: 'El riego ya no está disponible. Actualiza el estado.',
    503: 'El controlador no está conectado: no se pudo enviar la parada. El estado físico es desconocido.',
}
const mensajesConfiguracion = {
    403: 'Solo un administrador del invernadero puede configurar el riego automático.',
    409: 'No se pudo guardar: revisa que el invernadero esté activo, que el controlador esté habilitado, que tenga un sensor de humedad del suelo en % y que no haya un riego abierto.',
}

function id(valor: unknown): string {
    if (!esIdInvernadero(valor)) throw new Error('El identificador no es válido.')
    return valor
}

/** Acepta números JSON o cadenas decimales (PostgreSQL numeric) y rechaza todo lo demás. */
function numero(valor: unknown): number {
    const convertido = typeof valor === 'string' && valor.trim() ? Number(valor) : valor
    if (typeof convertido !== 'number' || !Number.isFinite(convertido)) throw new Error('El servidor devolvió un dato de riego inválido.')
    return convertido
}

function modoRiego(valor: unknown): ModoRiego {
    if (valor !== 'Manual' && valor !== 'Automatico') throw new Error('El modo de riego no es válido.')
    return valor
}

function estadoOperacion(valor: unknown): EstadoOperacion {
    if (!estadosOperacion.includes(valor as EstadoOperacion)) throw new Error('El estado de la operación de riego no es válido.')
    return valor as EstadoOperacion
}

/** Toma la ejecución más reciente del historial; null si el invernadero nunca regó. */
function leerUltimaOperacion(valor: unknown, invernaderoId: string): OperacionRiego | null {
    const dato = objeto(valor)
    if (dato.greenhouseId !== invernaderoId || !Array.isArray(dato.items) || dato.items.length > 1) throw new Error('El historial de riegos no corresponde al invernadero.')
    if (!dato.items.length) return null
    const fila = objeto(dato.items[0])
    return { id: id(fila.id), modo: modoRiego(fila.mode), estado: estadoOperacion(fila.status) }
}

/** Respuesta de iniciar, consultar o detener: no incluye el modo, que conoce quien la solicita. */
function leerEjecucion(valor: unknown, invernaderoId: string, modo: ModoRiego, requestId?: string): OperacionRiego {
    const dato = objeto(valor)
    if (dato.greenhouseId !== invernaderoId || (requestId !== undefined && dato.requestId !== requestId)) throw new Error('La respuesta del servidor no corresponde a la solicitud.')
    return { id: id(dato.id), modo, estado: estadoOperacion(dato.status) }
}

function leerAutomatico(valor: unknown, invernaderoId: string): { modo: ModoRiego; automatico: ConfigAutomatica | null } {
    const dato = objeto(valor)
    if (dato.greenhouseId !== invernaderoId) throw new Error('La configuración pertenece a otro invernadero.')
    let automatico: ConfigAutomatica | null = null
    if (dato.configuration != null) {
        const config = objeto(dato.configuration)
        if (typeof config.enabled !== 'boolean' || typeof config.armed !== 'boolean') throw new Error('La configuración de riego no es válida.')
        automatico = { humedadMinima: numero(config.humidityThreshold), duracionMinutos: numero(config.durationMinutes), habilitada: config.enabled, armada: config.armed }
    }
    return { modo: modoRiego(dato.operationMode), automatico }
}

function leerControladorId(valor: unknown): string | null {
    const dato = objeto(valor)
    return dato.controllerId === null ? null : id(dato.controllerId)
}

/** Sustituye el mensaje genérico de ciertos códigos conservando su resultado y estado HTTP. */
function conMensajes<T>(promesa: Promise<T>, mensajes: Partial<Record<number, string>>): Promise<T> {
    return promesa.catch((error: unknown) => {
        const mensaje = error instanceof ErrorOperacion && error.status != null ? mensajes[error.status] : undefined
        if (error instanceof ErrorOperacion && mensaje) throw new ErrorOperacion(mensaje, error.resultado, error.status, error)
        throw error
    })
}

/** Contrato de riego: manual por controlador, automático e historial por invernadero. */
export function crearServicioRiego(enviar: TransporteApi) {
    /** Última ejecución del historial; sirve para saber si la bomba está encendida y qué ejecución detener. */
    async function consultarOperacion(invernaderoId: string, signal?: AbortSignal): Promise<OperacionRiego | null> {
        return solicitarApi(enviar, `/greenhouses/${id(invernaderoId)}/irrigation-history?limit=1&page=1`, { signal }, (valor) => leerUltimaOperacion(valor, invernaderoId))
    }

    /** Reúne modo, configuración guardada, última ejecución y el controlador del invernadero. */
    async function consultar(invernaderoId: string, signal?: AbortSignal): Promise<EstadoRiego> {
        id(invernaderoId)
        const [automatico, operacion, controladorId] = await Promise.all([
            solicitarApi(enviar, `/greenhouses/${invernaderoId}/irrigation/automatic`, { signal }, (valor) => leerAutomatico(valor, invernaderoId)),
            consultarOperacion(invernaderoId, signal),
            solicitarApi(enviar, `/greenhouses/${invernaderoId}/sensors`, { signal }, leerControladorId),
        ])
        return { modo: automatico.modo, automatico: automatico.automatico, operacion, controladorId }
    }

    /** Solicita el encendido; 202 no confirma que la salida esté encendida, el estado avanza al confirmar el equipo.
     * `requestId` debe ser nuevo para cada operación; repetirlo devuelve la misma operación sin enviar otro encendido.
     */
    async function iniciarManual(invernaderoId: string, controladorId: string, minutos: number, requestId: string = crypto.randomUUID()): Promise<OperacionRiego> {
        id(invernaderoId)
        if (!Number.isInteger(minutos) || minutos < 1 || minutos > duracionMaxima) throw new Error('La duración del riego no es válida.')
        return conMensajes(solicitarApi(enviar, `/controllers/${id(controladorId)}/irrigation/manual`, cuerpoJson('POST', { requestId, durationMinutes: minutos }),
            (valor) => leerEjecucion(valor, invernaderoId, 'Manual', requestId)), mensajesInicio)
    }

    /** Solicita la parada de la ejecución abierta; el cierre final depende de la confirmación del ESP32. */
    async function detener(invernaderoId: string, controladorId: string | null, operacion: OperacionRiego): Promise<OperacionRiego> {
        id(invernaderoId)
        id(operacion.id)
        let ruta: string
        if (operacion.modo === 'Manual') {
            if (!controladorId) throw new Error('Este invernadero no tiene un controlador registrado.')
            ruta = `/controllers/${id(controladorId)}/irrigation/manual/${operacion.id}/stop`
        } else {
            ruta = `/greenhouses/${invernaderoId}/irrigation/automatic/executions/${operacion.id}/stop`
        }
        return conMensajes(solicitarApi(enviar, ruta, { method: 'POST' }, (valor) => {
            const nueva = leerEjecucion(valor, invernaderoId, operacion.modo)
            if (nueva.id !== operacion.id) throw new Error('El servidor devolvió otra ejecución.')
            return nueva
        }), mensajesParada)
    }

    /** Crea o edita el único bloque del invernadero; `habilitada` activa o desactiva el modo automático sin borrar la configuración. */
    async function guardarAutomatico(invernaderoId: string, valores: ValoresAutomatico): Promise<{ modo: ModoRiego; automatico: ConfigAutomatica | null }> {
        id(invernaderoId)
        if (!Number.isFinite(valores.humedadMinima) || valores.humedadMinima < 0 || valores.humedadMinima > 100
            || !Number.isInteger(valores.duracionMinutos) || valores.duracionMinutos < 1 || valores.duracionMinutos > duracionMaxima) {
            throw new Error('La configuración del riego automático no es válida.')
        }
        const cuerpo = { humidityThreshold: valores.humedadMinima, durationMinutes: valores.duracionMinutos, enabled: valores.habilitada }
        return conMensajes(solicitarApi(enviar, `/greenhouses/${invernaderoId}/irrigation/automatic`, cuerpoJson('PUT', cuerpo), (valor) => {
            const respuesta = leerAutomatico(valor, invernaderoId)
            const guardada = respuesta.automatico
            if (!guardada || guardada.habilitada !== valores.habilitada || guardada.humedadMinima !== valores.humedadMinima || guardada.duracionMinutos !== valores.duracionMinutos) {
                throw new Error('El servidor no confirmó la configuración solicitada.')
            }
            return respuesta
        }), mensajesConfiguracion)
    }

    return { consultar, consultarOperacion, iniciarManual, detener, guardarAutomatico }
}

export const servicioRiego = crearServicioRiego(peticionApi)
