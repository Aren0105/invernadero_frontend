import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { crearGestorDetalleVivo } from '../../services/gestorDetalleVivo'
import { crearMonitoreo } from '../../services/monitoreo'
import { servicioHistorial } from '../../services/historial'
import type { useDetalleInvernadero } from './useDetalleInvernadero'
import type { TipoSensor } from '../../types/equipos'
import { inventarioDelTipo } from '../../types/historial'

type DatosDetalle = ReturnType<typeof useDetalleInvernadero>['datos']

/** Monitorea solo el tipo visible; al cambiar selección cierra el canal anterior y descarta respuestas tardías. */
export function useDetalleVivo(id: string, datos: DatosDetalle, tipo: TipoSensor) {
  const gestor = useMemo(() => crearGestorDetalleVivo({
    iniciales: datos?.invernadero.id === id ? datos.mediciones.filter(({ sensor }) => sensor.tipo === tipo) : [],
    inventario: datos?.invernadero.id === id && datos.inventario ? inventarioDelTipo(datos.inventario, tipo) : null,
    errorInicial: datos?.errorMediciones ?? '',
    consultar: async (signal) => inventarioDelTipo(await servicioHistorial.sensores(id, signal), tipo),
    crear: (sensor) => crearMonitoreo(id, sensor),
  }), [id, datos, tipo])
  const estado = useSyncExternalStore(gestor.suscribir, gestor.obtenerEstado)
  useEffect(() => {
    if (!datos || datos.invernadero.id !== id) return
    const sincronizar = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) gestor.iniciar()
      else gestor.cerrar()
    }
    const salir = () => gestor.cerrar()
    sincronizar()
    document.addEventListener('visibilitychange', sincronizar)
    window.addEventListener('online', sincronizar)
    window.addEventListener('offline', sincronizar)
    window.addEventListener('pagehide', salir)
    window.addEventListener('pageshow', sincronizar)
    return () => {
      document.removeEventListener('visibilitychange', sincronizar)
      window.removeEventListener('online', sincronizar)
      window.removeEventListener('offline', sincronizar)
      window.removeEventListener('pagehide', salir)
      window.removeEventListener('pageshow', sincronizar)
      gestor.cerrar()
    }
  }, [gestor, id, datos])
  return estado
}
