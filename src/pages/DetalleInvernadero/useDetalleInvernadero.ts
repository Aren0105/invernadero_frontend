import { useCallback } from 'react'
import { useConsulta } from '../../hooks/useConsulta'
import { servicioInvernaderos } from '../../services/invernaderos'
import { servicioEquipos } from '../../services/equipos'
import { servicioRiego } from '../../services/riego'
import { servicioHistorial } from '../../services/historial'
import type { MedicionDetalle } from '../../types/detalle'

/** Consulta el equipo, el riego y el inventario; el detalle está temporalmente en modo exclusivamente en vivo.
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
        return await servicioRiego.consultar(id, signal, invernadero.rol === 'ADMIN')
      } catch (error) {
        if (signal.aborted) throw error
        return null
      }
    }
    const consultarMediciones = async () => {
      try {
        const inventario = await servicioHistorial.sensores(id, signal)
        // Prueba temporal: las tarjetas parten vacías y solo reciben muestras del canal en vivo.
        const mediciones: MedicionDetalle[] = inventario.sensores.map((sensor) => ({ sensor, lectura: null, error: '' }))
        return { inventario, mediciones, errorMediciones: '' }
      } catch (error) {
        if (signal.aborted) throw error
        return { inventario: null, mediciones: [], errorMediciones: 'No se pudo consultar el inventario de sensores.' }
      }
    }
    const [resultadoEquipo, riego, resultadoMediciones] = await Promise.all([consultarEquipo(), consultarRiego(), consultarMediciones()])
    return { invernadero, ...resultadoEquipo, riego, ...resultadoMediciones }
  }, [id])
  return useConsulta(consultar)
}
