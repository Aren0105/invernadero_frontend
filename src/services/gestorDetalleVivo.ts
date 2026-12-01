import type { MedicionDetalle } from '../types/detalle'
import type { InventarioSensores } from '../types/historial'
import type { Sensor } from '../types/equipos'
import type { crearGestorMonitoreo } from './gestorMonitoreo'

type GestorSensor = ReturnType<typeof crearGestorMonitoreo>
type VistaDetalle = { mediciones: MedicionDetalle[]; enVivo: boolean; desconectado: boolean; error: string; aviso: string }
type Dependencias = {
  iniciales: MedicionDetalle[]
  inventario: InventarioSensores | null
  errorInicial: string
  consultar: (signal: AbortSignal) => Promise<InventarioSensores>
  crear: (sensor: Sensor) => GestorSensor
  programar?: (accion: () => void, ms: number) => () => void
}

/**
 * Coordina los sensores del detalle sobre el gestor existente, sin reproducir órdenes de sockets anteriores.
 * Solo mantiene canales mientras la pantalla está visible; consulta presencia cada quince segundos
 * y reautoriza cada nuevo intento. Los valores históricos nunca se mezclan bajo «ESTADO ACTUAL».
 */
export function crearGestorDetalleVivo({ iniciales, inventario: inicial, errorInicial, consultar, crear,
  programar = (accion, ms) => { const id = setTimeout(accion, ms); return () => clearTimeout(id) },
}: Dependencias) {
  let inventario = inicial
  let errorInventario = errorInicial
  let activo = false
  let generacion = 0
  let aborto: AbortController | undefined
  let cancelar: (() => void) | undefined
  const canales = new Map<string, { sensor: Sensor; gestor: GestorSensor; desuscribir: () => void }>()
  const oyentes = new Set<() => void>()
  let vista: VistaDetalle = { mediciones: iniciales, enVivo: false, desconectado: inicial?.controladorId === null, error: errorInicial, aviso: '' }

  function publicar() {
    const sensores = inventario?.sensores ?? iniciales.map(({ sensor }) => sensor)
    const actuales = sensores.map((sensor) => {
      const estado = canales.get(sensor.id)?.gestor.obtenerEstado()
      const lectura = estado?.fase === 'activo' ? estado.lecturas.at(-1) ?? null : null
      return { sensor, lectura, error: '' }
    })
    const enVivo = actuales.some(({ lectura }) => lectura !== null)
    const mediciones = enVivo ? actuales : sensores.map((sensor) => {
      const anterior = iniciales.find((item) => item.sensor.id === sensor.id && item.sensor.controladorId === sensor.controladorId && item.sensor.tipo === sensor.tipo && item.sensor.unidad === sensor.unidad)
      return { sensor, lectura: anterior?.lectura ?? null, error: anterior?.error ?? '' }
    })
    const falloCanal = [...canales.values()].some(({ gestor }) => ['error', 'detenido', 'desconectado'].includes(gestor.obtenerEstado().fase))
    vista = {
      mediciones, enVivo,
      desconectado: !enVivo && !!inventario && (inventario.controladorId === null || (sensores.length > 0 && sensores.every((sensor) => sensor.conexion === 'Desconectado'))),
      error: enVivo ? '' : errorInventario,
      aviso: enVivo && actuales.some(({ lectura }) => !lectura)
        ? 'Algunos sensores todavía no tienen lecturas en tiempo real.'
        : falloCanal ? 'No se reciben lecturas en tiempo real. Se muestran los últimos valores registrados disponibles.' : '',
    }
    oyentes.forEach((oyente) => oyente())
  }

  function sincronizar() {
    for (const [id, canal] of canales) {
      const sensor = inventario?.sensores.find((item) => item.id === id)
      if (!sensor || sensor.conexion !== 'Conectado' || sensor.controladorId !== canal.sensor.controladorId || sensor.tipo !== canal.sensor.tipo || sensor.unidad !== canal.sensor.unidad) {
        canal.desuscribir(); canal.gestor.cerrar(); canales.delete(id)
      }
    }
    for (const sensor of inventario?.sensores ?? []) {
      if (sensor.conexion !== 'Conectado') continue
      let canal = canales.get(sensor.id)
      if (!canal) {
        const gestor = crear(sensor)
        canal = { sensor, gestor, desuscribir: gestor.suscribir(publicar) }
        canales.set(sensor.id, canal)
      }
      // El gestor evita inicios dobles y abre una instancia nueva al recuperarse de una caída.
      void canal.gestor.iniciar(2000)
    }
    publicar()
  }

  async function comprobar(turno: number) {
    aborto = new AbortController()
    try {
      const nuevo = await consultar(aborto.signal)
      if (!activo || turno !== generacion) return
      inventario = nuevo; errorInventario = ''
      sincronizar()
    } catch {
      if (!activo || turno !== generacion) return
      errorInventario = 'No se pudo comprobar la conexión del invernadero.'
      publicar()
    }
    if (activo && turno === generacion) cancelar = programar(() => { void comprobar(turno) }, 15000)
  }

  return {
    obtenerEstado: () => vista,
    suscribir(oyente: () => void) { oyentes.add(oyente); return () => { oyentes.delete(oyente) } },
    iniciar() {
      if (activo) return
      activo = true
      const turno = ++generacion
      sincronizar()
      void comprobar(turno)
    },
    cerrar() {
      activo = false; generacion++
      aborto?.abort(); cancelar?.(); cancelar = undefined
      canales.forEach(({ gestor, desuscribir }) => { desuscribir(); gestor.cerrar() })
      canales.clear()
      publicar()
    },
  }
}
