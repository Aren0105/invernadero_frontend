
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Droplets,
  Clock,
  User,
  CircleCheck,
  AlertCircle,
  LoaderCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'

import {
  servicioHistorialRiego,
  type RespuestaHistorialRiego,
} from '../../services/historialRiego'

type Props = {
  id: string
  onVolver: () => void
}

type Filtro = 'Todos' | 'Manual' | 'Automático'

// Formatea la fecha local devuelta por el servidor.
function formatearFecha(fecha: string): string {
  const valor = new Date(fecha)

  if (Number.isNaN(valor.getTime())) {
    return fecha
  }

  return valor.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

// Convierte la duración real de segundos a minutos.
function formatearDuracion(segundos: number | null): string {
  if (segundos === null) {
    return 'No disponible'
  }

  const minutos = Math.floor(segundos / 60)
  const restantes = Math.floor(segundos % 60)

  if (minutos === 0) {
    return `${restantes} segundos`
  }

  if (restantes === 0) {
    return `${minutos} minutos`
  }

  return `${minutos} min ${restantes} s`
}

export default function HistorialRiego({ id, onVolver }: Props) {
  const [filtro, setFiltro] = useState<Filtro>('Todos')
  const [pagina, setPagina] = useState(1)
  const [historial, setHistorial] =
    useState<RespuestaHistorialRiego | null>(null)

  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [intento, setIntento] = useState(0)

  // Consulta los registros reales del servidor.
  useEffect(() => {
    const controlador = new AbortController()

    async function cargarHistorial() {
      setCargando(true)
      setError(null)
      setHistorial(null)

      try {
        const respuesta = await servicioHistorialRiego.consultar(
          id,
          {
            mode:
              filtro === 'Todos'
                ? undefined
                : filtro === 'Automático'
                  ? 'Automatico'
                  : 'Manual',
            page: pagina,
            limit: 10,
          },
          controlador.signal,
        )

        if (!controlador.signal.aborted) {
          setHistorial(respuesta)
        }
      } catch (err) {
        if (!controlador.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudo consultar el historial de riegos.',
          )
        }
      } finally {
        if (!controlador.signal.aborted) {
          setCargando(false)
        }
      }
    }

    void cargarHistorial()

    return () => controlador.abort()
  }, [id, filtro, pagina, intento])

  function cambiarFiltro(tipo: Filtro) {
    setFiltro(tipo)
    setPagina(1)
  }

  const registros = historial?.items ?? []

  return (
    <div className="min-h-dvh bg-[#F3F7F3] text-[#233D32]">

      {/* Encabezado */}
      <header className="flex items-center gap-2 border-b border-[#D8DEDA] bg-[#E2EFE5] px-4 py-3">
        <button
          type="button"
          onClick={onVolver}
          aria-label="Volver"
          className="flex h-11 w-11 items-center justify-center rounded-xl"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <h1 className="text-lg font-semibold">
          Historial de riegos
        </h1>
      </header>

      <main className="space-y-4 px-4 py-5">

        <p className="text-sm text-[#64766A]">
          Consulta los riegos de tu invernadero.
        </p>

        {/* Botones de filtrado */}
        <div className="flex gap-2">
          {(['Todos', 'Manual', 'Automático'] as const).map(
            (tipo) => (
              <button
                key={tipo}
                type="button"
                onClick={() => cambiarFiltro(tipo)}
                aria-pressed={filtro === tipo}
                className={`min-h-11 flex-1 rounded-full border px-3 py-2 text-sm font-medium transition-colors ${
                  filtro === tipo
                    ? 'border-[#245B40] bg-[#245B40] text-white'
                    : 'border-[#D8DEDA] bg-white text-[#245B40] hover:bg-[#E2EFE5]'
                }`}
              >
                {tipo}
              </button>
            ),
          )}
        </div>

        {/* Estado de carga */}
        {cargando && (
          <div
            role="status"
            className="rounded-2xl border border-[#D8DEDA] bg-white p-8 text-center"
          >
            <LoaderCircle className="mx-auto mb-3 h-8 w-8 animate-spin text-[#43865C]" />

            <p className="text-sm font-medium">
              Consultando historial de riegos...
            </p>
          </div>
        )}

        {/* Error de conexión */}
        {!cargando && error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-white p-6 text-center"
          >
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-500" />

            <p className="text-sm font-semibold text-red-700">
              No se pudo cargar el historial
            </p>

            <p className="mt-2 text-xs text-[#64766A]">
              {error}
            </p>

            <button
              type="button"
              onClick={() => setIntento((valor) => valor + 1)}
              className="mt-4 rounded-xl bg-[#245B40] px-4 py-2 text-sm text-white"
            >
              Reintentar
            </button>
          </div>
        )}

        {/* Tarjetas con registros reales */}
        {!cargando && !error && registros.map((registro) => (
          <article
            key={registro.id}
            className="space-y-2 rounded-2xl border border-[#D8DEDA] bg-white p-4 shadow-sm"
          >

            {/* Fecha y tipo de riego */}
            <div className="flex items-center gap-2">

              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E2EFE5]">
                <Droplets className="h-5 w-5 text-[#43865C]" />
              </div>

              <p className="flex-1 text-sm font-semibold">
                {formatearFecha(registro.startedAt)}
              </p>

              <span
                className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${
                  registro.mode === 'Automatico'
                    ? 'bg-[#E0EFE1] text-[#245B40]'
                    : 'bg-[#EEEEEE] text-[#555555]'
                }`}
              >
                {registro.mode === 'Automatico'
                  ? 'Automático'
                  : 'Manual'}
              </span>

            </div>

            {/* Línea divisoria */}
            <div className="border-t border-[#EDF0ED]" />

            {/* Duración real */}
            <div className="flex items-center gap-2 text-sm text-[#64766A]">
              <Clock className="h-4 w-4" />

              <span>
                Duración: {formatearDuracion(registro.durationSeconds)}
              </span>
            </div>

            {/* Usuario del riego manual */}
            {registro.mode === 'Manual' && (
              <div className="flex items-center gap-2 text-sm text-[#64766A]">
                <User className="h-4 w-4" />

                <span>
                  Usuario: {registro.user?.name ?? 'No disponible'}
                </span>
              </div>
            )}

            {/* Estado real del riego */}
            <div
              className={`flex items-center gap-2 text-sm font-medium ${
                registro.status === 'Finalizado'
                  ? 'text-[#43865C]'
                  : registro.status === 'Rechazado'
                    ? 'text-red-600'
                    : 'text-[#64766A]'
              }`}
            >
              {registro.status === 'Finalizado' ? (
                <CircleCheck className="h-4 w-4" />
              ) : registro.status === 'Rechazado' ? (
                <AlertCircle className="h-4 w-4" />
              ) : (
                <Clock className="h-4 w-4" />
              )}

              <span>{registro.status}</span>
            </div>

          </article>
        ))}

        {/* Estado sin registros */}
        {!cargando && !error && registros.length === 0 && (
          <div className="rounded-2xl border border-[#D8DEDA] bg-white p-8 text-center">

            <Droplets className="mx-auto mb-3 h-8 w-8 text-[#43865C]" />

            <p className="text-sm font-medium">
              No hay registros de riego
            </p>

            <p className="mt-2 text-xs text-[#64766A]">
              No se encontraron riegos para este filtro.
            </p>

          </div>
        )}

        {/* Paginación */}
        {!cargando && !error && historial && (
          <div className="space-y-3 rounded-2xl border border-[#D8DEDA] bg-white p-4">

            <p className="text-center text-xs text-[#64766A]">
              Total de registros: {historial.pagination.total}
            </p>

            <div className="flex items-center justify-between gap-2">

              <button
                type="button"
                disabled={pagina <= 1}
                onClick={() => setPagina((valor) => valor - 1)}
                className="flex items-center gap-1 rounded-xl border border-[#D8DEDA] px-3 py-2 text-xs font-medium disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </button>

              <span className="text-xs font-medium">
                Página {historial.pagination.page}
              </span>

              <button
                type="button"
                disabled={!historial.pagination.hasNext}
                onClick={() => setPagina((valor) => valor + 1)}
                className="flex items-center gap-1 rounded-xl border border-[#D8DEDA] px-3 py-2 text-xs font-medium disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="h-4 w-4" />
              </button>

            </div>
          </div>
        )}

      </main>
    </div>
  )
}
