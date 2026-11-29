import { peticionApi } from './api'
import { esIdInvernadero } from '../types/invernaderos'
import { cuerpoJson, objeto, solicitarApi, type TransporteApi } from './contratoApi'
import type { ConfigAutomatica, EstadoRiego } from '../types/riego'

/** Mensajes de rechazo del servidor que pueden mostrarse tal cual a la persona. */
const mensajesPublicos = [
    'Controlador desconectado, no se puede enviar la orden',
    'Invernadero en mantenimiento/desactivado',
    'El riego ya está en curso',
    'Hay un riego automático activo',
    'Hay un riego manual en curso',
] as const

/** Acepta números JSON o cadenas decimales (PostgreSQL numeric) y rechaza todo lo demás. */
function numero(valor: unknown): number {
    const convertido = typeof valor === 'string' && valor.trim() ? Number(valor) : valor
    if (typeof convertido !== 'number' || !Number.isFinite(convertido)) throw new Error('El servidor devolvió un estado de riego inválido.')
    return convertido
}

/** Interpreta únicamente el contrato público del estado de riego. */
function leerRiego(valor: unknown): EstadoRiego {
    const datos = objeto(valor)
    if ((datos.pumpStatus !== 'Encendida' && datos.pumpStatus !== 'Apagada') || (datos.operationMode !== 'Manual' && datos.operationMode !== 'Automatico')) {
        throw new Error('El servidor devolvió un estado de riego inválido.')
    }
    let finEn: number | null = null
    if (datos.endsAt != null) {
        finEn = typeof datos.endsAt === 'string' ? Date.parse(datos.endsAt) : NaN
        if (Number.isNaN(finEn)) throw new Error('El servidor devolvió un estado de riego inválido.')
    }
    let automatico: ConfigAutomatica | null = null
    if (datos.autoConfig != null) {
        const config = objeto(datos.autoConfig)
        automatico = { humedadMinima: numero(config.minSoilHumidity), duracionMinutos: numero(config.durationMinutes) }
    }
    return { bomba: datos.pumpStatus, modo: datos.operationMode, finEn, automatico }
}

/** Separa el contrato HTTP del riego de las páginas y permite sustituir el transporte en las pruebas. */
export function crearServicioRiego(enviar: TransporteApi) {
    function ruta(id: string): string {
        if (!esIdInvernadero(id)) throw new Error('El identificador del invernadero no es válido.')
        return `/greenhouses/${id}/irrigation`
    }

    /** Consulta el estado actual de la bomba, el modo y la configuración automática guardada. */
    function consultar(id: string, signal?: AbortSignal): Promise<EstadoRiego> {
        return solicitarApi(enviar, ruta(id), { signal }, leerRiego)
    }

    /** Inicia el riego manual; la bomba permanece encendida hasta que se llame a detener. */
    function iniciar(id: string): Promise<EstadoRiego> {
        return solicitarApi(enviar, `${ruta(id)}/start`, cuerpoJson('POST', {}), (valor) => {
            const estado = leerRiego(valor)
            if (estado.bomba !== 'Encendida') throw new Error('El servidor no confirmó el inicio del riego.')
            return estado
        }, mensajesPublicos)
    }

    /** Detiene el riego antes de que se cumpla la duración. */
    function detener(id: string): Promise<EstadoRiego> {
        return solicitarApi(enviar, `${ruta(id)}/stop`, cuerpoJson('POST', {}), (valor) => {
            const estado = leerRiego(valor)
            if (estado.bomba !== 'Apagada') throw new Error('El servidor no confirmó la detención del riego.')
            return estado
        }, mensajesPublicos)
    }

    /** Guarda o reemplaza la configuración del riego automático. */
    function guardarAutomatico(id: string, config: ConfigAutomatica): Promise<EstadoRiego> {
        return solicitarApi(enviar, `${ruta(id)}/auto`, cuerpoJson('PUT', { minSoilHumidity: config.humedadMinima, durationMinutes: config.duracionMinutos }), (valor) => {
            const estado = leerRiego(valor)
            if (estado.automatico?.humedadMinima !== config.humedadMinima || estado.automatico.duracionMinutos !== config.duracionMinutos) {
                throw new Error('El servidor no confirmó la configuración solicitada.')
            }
            return estado
        }, mensajesPublicos)
    }

    /** Cancela el riego automático y elimina su configuración. */
    function cancelarAutomatico(id: string): Promise<EstadoRiego> {
        return solicitarApi(enviar, `${ruta(id)}/auto`, { method: 'DELETE' }, (valor) => {
            const estado = leerRiego(valor)
            if (estado.automatico !== null) throw new Error('El servidor no confirmó la cancelación del riego automático.')
            return estado
        }, mensajesPublicos)
    }

    return { consultar, iniciar, detener, guardarAutomatico, cancelarAutomatico }
}

// ===== TEMPORAL: DATOS SIMULADOS. Para volver: borra este bloque y restaura la línea original =====
void peticionApi // evita el aviso de import sin usar mientras dure la simulación
export const riegoSimulado = true

const simulado: { bomba: 'Encendida' | 'Apagada'; modo: 'Manual' | 'Automatico'; finEn: number | null; auto: { minSoilHumidity: number; durationMinutes: number } | null } =
    { bomba: 'Apagada', modo: 'Manual', finEn: null, auto: null }

function vistaSimulada() {
    // El riego manual termina solo al cumplirse la duración.
    if (simulado.bomba === 'Encendida' && simulado.finEn !== null && Date.now() >= simulado.finEn) { simulado.bomba = 'Apagada'; simulado.finEn = null }
    return { pumpStatus: simulado.bomba, operationMode: simulado.modo, endsAt: simulado.finEn === null ? null : new Date(simulado.finEn).toISOString(), autoConfig: simulado.auto }
}

const transporteSimulado: TransporteApi = async (ruta, opciones = {}) => {
    await new Promise((resolver) => setTimeout(resolver, 400))
    const metodo = opciones.method ?? 'GET'
    const cuerpo = (typeof opciones.body === 'string' ? JSON.parse(opciones.body) : {}) as Record<string, unknown>
    if (ruta.endsWith('/start') && metodo === 'POST') {
        if (simulado.bomba === 'Encendida') return Response.json({ message: 'El riego ya está en curso' }, { status: 409 })
        simulado.bomba = 'Encendida'
        simulado.finEn = null

    } else if (ruta.endsWith('/stop') && metodo === 'POST') {
        simulado.bomba = 'Apagada'
        simulado.finEn = null
    } else if (ruta.endsWith('/auto') && metodo === 'PUT') {
        simulado.auto = { minSoilHumidity: Number(cuerpo.minSoilHumidity), durationMinutes: Number(cuerpo.durationMinutes) }
        simulado.modo = 'Automatico'
    } else if (ruta.endsWith('/auto') && metodo === 'DELETE') {
        simulado.auto = null
        simulado.modo = 'Manual'
    }
    return Response.json(vistaSimulada())
}

export const servicioRiego = crearServicioRiego(transporteSimulado)