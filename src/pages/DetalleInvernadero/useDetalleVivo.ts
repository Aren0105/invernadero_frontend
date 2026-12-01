import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { crearGestorDetalleVivo } from '../../services/gestorDetalleVivo'
import { crearMonitoreo } from '../../services/monitoreo'
import { servicioHistorial } from '../../services/historial'
import type { useDetalleInvernadero } from './useDetalleInvernadero'

type DatosDetalle = ReturnType<typeof useDetalleInvernadero>['datos']

/** Inicia el resumen en vivo al entrar y libera canales, consultas y temporizadores al salir o perder visibilidad. */
export function useDetalleVivo(id: string, datos: DatosDetalle) {
  const gestor = useMemo(() => crearGestorDetalleVivo({
    iniciales: datos?.invernadero.id === id ? datos.mediciones : [],
    inventario: datos?.invernadero.id === id ? datos.inventario : null,
    errorInicial: datos?.errorMediciones ?? '',
    consultar: (signal) => servicioHistorial.sensores(id, signal),
    crear: (sensor) => crearMonitoreo(id, sensor),
  }), [id, datos])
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
