import type { Sensor } from './equipos'
import type { Lectura } from './mediciones'

/** Valor de un sensor para el resumen; los errores se presentan fuera de su tarjeta. */
export type MedicionDetalle = { sensor: Sensor; lectura: Lectura | null; error: string }
