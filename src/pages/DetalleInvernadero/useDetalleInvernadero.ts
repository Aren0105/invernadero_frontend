import { useCallback } from 'react'
import { useConsulta } from '../../hooks/useConsulta'
import { servicioInvernaderos } from '../../services/invernaderos'
import { servicioEquipos } from '../../services/equipos'
import { servicioRiego } from '../../services/riego'

/** Consulta el invernadero, el resumen del equipo (solo ADMIN, sin credenciales) y el estado de riego.
 * El riego es opcional: si falla, el Detalle sigue funcionando y muestra "—" en modo y bomba.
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
    const [resultadoEquipo, riego] = await Promise.all([consultarEquipo(), consultarRiego()])
    return { invernadero, ...resultadoEquipo, riego }
  }, [id])
  return useConsulta(consultar)
}
