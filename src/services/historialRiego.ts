import { peticionApi } from './api'
import { esIdInvernadero } from '../types/invernaderos'
import { objeto, solicitarApi, type TransporteApi } from './contratoApi'

export type ModoRiego = 'Manual' | 'Automatico'

export interface RegistroRiego {
    id: string
    startedAt: string
    endedAt: string | null
    mode: ModoRiego
    status: string
    durationSeconds: number | null
    user: {
        id: string
        name: string
    } | null
}

export interface FiltrosHistorialRiego {
    from?: string
    to?: string
    mode?: ModoRiego
    page?: number
    limit?: number
}

export interface RespuestaHistorialRiego {
    greenhouseId: string
    pagination: {
        page: number
        limit: number
        total: string
        hasNext: boolean
    }
    items: RegistroRiego[]
}

// Valida cada registro recibido del servidor.
function leerRegistro(valor: unknown): RegistroRiego {
    const datos = objeto(valor)

    if (
        typeof datos.id !== 'string' ||
        typeof datos.startedAt !== 'string' ||
        (datos.endedAt !== null && typeof datos.endedAt !== 'string') ||
        (datos.mode !== 'Manual' && datos.mode !== 'Automatico') ||
        typeof datos.status !== 'string' ||
        (datos.durationSeconds !== null &&
            (typeof datos.durationSeconds !== 'number' ||
                !Number.isFinite(datos.durationSeconds)))
    ) {
        throw new Error('Registro de riego inválido.')
    }

    let usuario: RegistroRiego['user'] = null

    if (datos.user !== null) {
        const user = objeto(datos.user)

        if (typeof user.id !== 'string' || typeof user.name !== 'string') {
            throw new Error('Usuario del riego inválido.')
        }

        usuario = {
            id: user.id,
            name: user.name,
        }
    }

    return {
        id: datos.id,
        startedAt: datos.startedAt,
        endedAt: datos.endedAt,
        mode: datos.mode,
        status: datos.status,
        durationSeconds: datos.durationSeconds,
        user: usuario,
    }
}

// Valida la respuesta completa de la API.
function leerHistorial(
    valor: unknown,
    idEsperado: string,
    limiteEsperado: number,
): RespuestaHistorialRiego {
    const datos = objeto(valor)
    const paginacion = objeto(datos.pagination)

    if (
        typeof datos.greenhouseId !== 'string' ||
        datos.greenhouseId !== idEsperado ||
        !Array.isArray(datos.items) ||
        datos.items.length > limiteEsperado ||
        typeof paginacion.page !== 'number' ||
        typeof paginacion.limit !== 'number' ||
        paginacion.limit !== limiteEsperado ||
        typeof paginacion.total !== 'string' ||
        typeof paginacion.hasNext !== 'boolean'
    ) {
        throw new Error('Respuesta del historial inválida.')
    }

    return {
        greenhouseId: datos.greenhouseId,
        pagination: {
            page: paginacion.page,
            limit: paginacion.limit,
            total: paginacion.total,
            hasNext: paginacion.hasNext,
        },
        items: datos.items.map(leerRegistro),
    }
}

// Servicio de consulta del historial de riegos.
export function crearServicioHistorialRiego(enviar: TransporteApi) {
    function consultar(
        id: string,
        filtros: FiltrosHistorialRiego = {},
        signal?: AbortSignal,
    ): Promise<RespuestaHistorialRiego> {
        if (!esIdInvernadero(id)) {
            throw new Error('El identificador del invernadero no es válido.')
        }

        const limite = filtros.limit ?? 10

        if (!Number.isInteger(limite) || limite < 1 || limite > 500) {
            throw new Error('El límite de registros no es válido.')
        }

        const parametros = new URLSearchParams()

        if (filtros.from) parametros.set('from', filtros.from)
        if (filtros.to) parametros.set('to', filtros.to)
        if (filtros.mode) parametros.set('mode', filtros.mode)

        parametros.set('page', String(filtros.page ?? 1))
        parametros.set('limit', String(limite))

        const ruta = `/greenhouses/${id}/irrigation-history?${parametros.toString()}`

        return solicitarApi(
            enviar,
            ruta,
            { method: 'GET', signal },
            (valor) => leerHistorial(valor, id, limite),
        )
    }

    return { consultar }
}

export const servicioHistorialRiego =
    crearServicioHistorialRiego(peticionApi)