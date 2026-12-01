export const estadosOperacion = ['Solicitado', 'EnEjecucion', 'Finalizado', 'Cancelado', 'Rechazado', 'Desconocido'] as const
export type EstadoOperacion = typeof estadosOperacion[number]
export type ModoRiego = 'Manual' | 'Automatico'

/** Una ejecución del historial de riegos; el servidor permite una sola abierta por invernadero. */
export type OperacionRiego = { id: string; modo: ModoRiego; estado: EstadoOperacion }

export type ValoresAutomatico = { humedadMinima: number; duracionMinutos: number; habilitada: boolean }
/** `armada` indica que el disparador está preparado para el próximo descenso de humedad. */
export type ConfigAutomatica = ValoresAutomatico & { armada: boolean }

/** Estado combinado de la pantalla: modo del invernadero, configuración guardada y última ejecución. */
export type EstadoRiego = {
    modo: ModoRiego
    automatico: ConfigAutomatica | null
    operacion: OperacionRiego | null
    /** Necesario para las órdenes manuales, que se envían por controlador; null si no hay equipo registrado. */
    controladorId: string | null
}

/** La bomba solo es "Encendida" cuando el equipo confirmó la activación; el resto de estados no se presentan como encendido. */
export type EstadoBomba = 'Encendida' | 'Apagada' | 'Pendiente' | 'Desconocida'

export const etiquetasBomba: Record<EstadoBomba, string> = {
    Encendida: 'encendida',
    Apagada: 'apagada',
    Pendiente: 'por confirmar',
    Desconocida: 'desconocida',
}

const abiertas: readonly EstadoOperacion[] = ['Solicitado', 'EnEjecucion', 'Desconocido']

/** Solicitado, EnEjecucion y Desconocido bloquean nuevas órdenes hasta que se confirme el cierre. */
export function operacionAbierta(operacion: OperacionRiego | null): boolean {
    return operacion !== null && abiertas.includes(operacion.estado)
}

/** Deriva el último estado registrado; sin ejecución no se presupone una confirmación física de apagado. */
export function estadoBomba(operacion: OperacionRiego | null): EstadoBomba {
    if (!operacion) return 'Desconocida'
    if (operacion.estado === 'EnEjecucion') return 'Encendida'
    if (operacion.estado === 'Solicitado') return 'Pendiente'
    if (operacion.estado === 'Desconocido') return 'Desconocida'
    return 'Apagada'
}
