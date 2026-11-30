import { useCallback } from 'react'
import { useConsulta } from '../../hooks/useConsulta'
import { servicioInvernaderos } from '../../services/invernaderos'
import { servicioEquipos } from '../../services/equipos'
import { servicioRiego } from '../../services/riego'
import { servicioHistorial } from '../../services/historial'
import type { Sensor, TipoSensor } from '../../types/equipos'
import type { RangoHistorial } from '../../types/mediciones'
import { estadoBomba, type EstadoBomba } from '../../types/riego'

export type UltimaMedicion = { valor: number; fechaHora: string }
/** Última lectura por tipo de sensor; null indica un sensor sin lecturas recientes. */
export type MedicionesDetalle = Partial<Record<TipoSensor, UltimaMedicion | null>>

/** Solo se consideran lecturas guardadas durante la última hora; más antiguas se muestran como "sin datos". */
const ventanaMs = 60 * 60 * 1000

/** El historial se ordena de la más antigua a la más reciente: con límite 1, la última lectura es la última página. */
async function ultimaMedicion(sensor: Sensor, rango: RangoHistorial, signal: AbortSignal): Promise<UltimaMedicion | null> {
  const consulta = { rango, agrupacion: 'none' as const, limite: 1 }
  const primera = await servicioHistorial.consultar(sensor, { ...consulta, pagina: 1 }, signal)
  const total = Number(primera.paginacion.total)
  if (total === 0) return null
  const ultima = total === 1 ? primera : await servicioHistorial.consultar(sensor, { ...consulta, pagina: total }, signal)
  const lectura = ultima.lecturas.at(-1)
  return lectura ? { valor: lectura.valor, fechaHora: lectura.fechaHora } : null
}

/** Consulta el invernadero, el resumen del equipo (solo ADMIN), la bomba y la última medición de cada sensor.
 * La bomba y las mediciones son opcionales: si fallan, el Detalle sigue funcionando y muestra "—".
 */
export function useDetalleInvernadero(id: string) {
  const consultar = useCallback(async (signal: AbortSignal) => {
    const invernadero = await servicioInvernaderos.consultar(id, signal)
    const consultarEquipo = async () => {
      try {
        const equipo = invernadero.rol === 'ADMIN' ? await servicioEquipos.consultar(id, signal) : null
        return { equipo, errorEquipo: '' }
      } catch (error) {
        if (signal.aborted) throw error
        return { equipo: null, errorEquipo: error instanceof Error ? error.message : 'No se pudo consultar el equipo.' }
      }
    }
    /** La bomba se deduce de la última ejecución del historial: no existe un endpoint directo de estado. */
    const consultarBomba = async (): Promise<EstadoBomba | null> => {
      try {
        return estadoBomba(await servicioRiego.consultarOperacion(id, signal))
      } catch (error) {
        if (signal.aborted) throw error
        return null
      }
    }
    const consultarMediciones = async (): Promise<MedicionesDetalle | null> => {
      try {
        const inventario = await servicioHistorial.sensores(id, signal)
        const ahora = Date.now()
        const rango = { desde: new Date(ahora - ventanaMs).toISOString(), hasta: new Date(ahora).toISOString() }
        const ultimas = await Promise.all(inventario.sensores.map(async (sensor) => {
          try {
            return [sensor.tipo, await ultimaMedicion(sensor, rango, signal)] as const
          } catch (error) {
            if (signal.aborted) throw error
            return [sensor.tipo, null] as const
          }
        }))
        return Object.fromEntries(ultimas) as MedicionesDetalle
      } catch (error) {
        if (signal.aborted) throw error
        return null
      }
    }
    const [resultadoEquipo, bomba, mediciones] = await Promise.all([consultarEquipo(), consultarBomba(), consultarMediciones()])
    return { invernadero, ...resultadoEquipo, bomba, mediciones }
  }, [id])
  return useConsulta(consultar)
}
