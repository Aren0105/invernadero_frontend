import { useCallback } from 'react'
import { useConsulta } from '../../hooks/useConsulta'
import { servicioInvernaderos } from '../../services/invernaderos'
import { servicioEquipos } from '../../services/equipos'
import { servicioRiego } from '../../services/riego'
import { servicioHistorial } from '../../services/historial'
import type { MedicionDetalle } from '../../types/detalle'

/** Consulta el equipo, el riego y la última muestra persistida de cada sensor sin abrir canales en vivo.
 * Las consultas opcionales fallan por separado para conservar el detalle y las mediciones disponibles.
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
    const consultarRiego = async () => {
      try {
        return await servicioRiego.consultar(id, signal)
      } catch (error) {
        if (signal.aborted) throw error
        return null
      }
    }
    const consultarMediciones = async () => {
      try {
        const inventario = await servicioHistorial.sensores(id, signal)
        const mediciones: MedicionDetalle[] = await Promise.all(inventario.sensores.map(async (sensor) => {
          try {
            return { sensor, lectura: await servicioHistorial.ultima(sensor, signal), error: '' }
          } catch (error) {
            if (signal.aborted) throw error
            return { sensor, lectura: null, error: 'No se pudo cargar la última medición.' }
          }
        }))
        return { inventario, mediciones, errorMediciones: '' }
      } catch (error) {
        if (signal.aborted) throw error
        return { inventario: null, mediciones: [], errorMediciones: 'No se pudieron consultar las mediciones registradas.' }
      }
    }
    const [resultadoEquipo, riego, resultadoMediciones] = await Promise.all([consultarEquipo(), consultarRiego(), consultarMediciones()])
    return { invernadero, ...resultadoEquipo, riego, ...resultadoMediciones }
  }, [id])
  return useConsulta(consultar)
}
