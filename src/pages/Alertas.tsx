import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Bell, CircleAlert, CircleCheck, Settings } from 'lucide-react'
import NavegacionPrincipal from '../components/NavegacionPrincipal'
import { opcionesNavegacion } from '../config/navegacion'
import { useConsulta } from '../hooks/useConsulta'
import { servicioNotificaciones, suscribirNotificacionesEnVivo, type EstadoCanalNotificaciones } from '../services/notificaciones'

type Props = {
  onAbrirAlerta: (id: string) => void
  onInicio: () => void
  onConfigurar: () => void
  onPerfil: () => void
}

export default function Alertas({ onAbrirAlerta, onInicio, onConfigurar, onPerfil }: Props) {
  const [filtro, setFiltro] = useState<'Todas' | 'Activas' | 'Resueltas'>('Todas')
  const [estadoCanal, setEstadoCanal] = useState<EstadoCanalNotificaciones>('conectando')
  // La consulta protegida usa el endpoint del servidor en lugar de las alertas ilustrativas.
  const consultar = useCallback((signal: AbortSignal) => servicioNotificaciones.listar(signal), [])
  const { datos, error, cargando, recargar } = useConsulta(consultar)
  // Mantiene la lista sincronizada con eventos del servidor y libera el socket al salir.
  useEffect(() => suscribirNotificacionesEnVivo(recargar, setEstadoCanal), [recargar])
  const alertas = datos?.items ?? []
  const visibles = filtro === 'Todas'
    ? alertas
    : alertas.filter((alerta) => filtro === 'Activas' ? alerta.estado !== 'Resuelta' : alerta.estado === 'Resuelta')

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F8F5] text-[#233D32]">
      <header className="flex items-center justify-between bg-[#E6F3E9] px-5 pb-5 pt-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#64766A]">Centro de actividad</p>
          <h1 className="mt-1 text-2xl font-semibold">Alertas</h1>
        </div>
        <button type="button" onClick={onConfigurar} aria-label="Configurar alertas" className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#D8E1DA] bg-white">
          <Settings className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      <main className="flex-1 space-y-5 px-5 py-5">
        <section aria-label="Resumen de alertas" className="grid grid-cols-2 gap-3">
          <article className="flex items-center gap-3 rounded-2xl border border-[#D8E1DA] bg-white p-4">
            <CircleAlert className="h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
            <div><p className="text-xs text-[#64766A]">Activas</p><p className="mt-1 text-2xl font-semibold">{(datos?.summary.pending ?? 0) + (datos?.summary.attended ?? 0)}</p></div>
          </article>
          <article className="flex items-center gap-3 rounded-2xl border border-[#D8E1DA] bg-white p-4">
            <CircleCheck className="h-6 w-6 shrink-0 text-[#47885C]" aria-hidden="true" />
            <div><p className="text-xs text-[#64766A]">Resueltas</p><p className="mt-1 text-2xl font-semibold">{datos?.summary.resolved ?? 0}</p></div>
          </article>
        </section>
        {/* Informa si la pantalla está recibiendo actualizaciones o reintentando el canal en vivo. */}
        <p role="status" className="text-xs text-[#64766A]">
          {estadoCanal === 'conectado' ? 'Actualizaciones en tiempo real activas.'
            : estadoCanal === 'reconectando' ? 'Reconectando a las notificaciones en tiempo real…'
              : estadoCanal === 'error' ? 'No se pudo conectar al canal en tiempo real. Se reintentará.'
                : estadoCanal === 'desconectado' ? 'Canal de notificaciones desconectado.'
                  : 'Conectando a las notificaciones en tiempo real…'}
        </p>

        <div role="group" aria-label="Filtrar alertas" className="flex gap-2">
          {(['Todas', 'Activas', 'Resueltas'] as const).map((opcion) => (
            <button key={opcion} type="button" aria-pressed={filtro === opcion} onClick={() => setFiltro(opcion)}
              className={`min-h-10 rounded-full border px-4 text-sm font-medium ${filtro === opcion ? 'border-[#2F704B] bg-[#2F704B] text-white' : 'border-[#D8E1DA] bg-white text-[#52675A]'}`}>
              {opcion}
            </button>
          ))}
        </div>

        <section aria-label="Listado de alertas" className="space-y-3">
          {cargando && !datos && <p role="status" className="py-10 text-center text-sm text-[#64766A]">Cargando notificaciones...</p>}
          {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700"><p>{error}</p><button type="button" onClick={recargar} className="mt-2 font-semibold underline">Reintentar</button></div>}
          {visibles.map((alerta) => (
            <button key={alerta.id} type="button" onClick={() => onAbrirAlerta(alerta.id)}
              className="flex w-full items-start gap-3 rounded-2xl border border-[#D8E1DA] bg-white p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#47885C]">
              <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${alerta.nivel === 'Alta' ? 'bg-red-50 text-red-700' : alerta.estado === 'Resuelta' ? 'bg-[#E6F3E9] text-[#47885C]' : 'bg-amber-50 text-amber-700'}`}>
                {alerta.estado === 'Resuelta' ? <CircleCheck className="h-5 w-5" aria-hidden="true" /> : <Bell className="h-5 w-5" aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{alerta.titulo}</span>
                  <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[#64766A]" aria-hidden="true" />
                </span>
                <span className="mt-1 block text-xs text-[#64766A]">{alerta.invernadero} · {alerta.sensor}</span>
                <span className="mt-3 flex items-center justify-between gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${alerta.estado === 'Resuelta' ? 'bg-[#E6F3E9] text-[#2F704B]' : 'bg-red-50 text-red-700'}`}>{alerta.estado}</span>
                  <span className="text-xs text-[#64766A]">{alerta.fecha}</span>
                </span>
              </span>
            </button>
          ))}
          {!cargando && !error && !visibles.length && <p role="status" className="py-10 text-center text-sm text-[#64766A]">No hay alertas en esta categoría.</p>}
        </section>
      </main>


      <NavegacionPrincipal
        activa="notificaciones"
        paginaActual="notificaciones"
        opciones={opcionesNavegacion.map((opcion) => ({
          ...opcion,
          onClick:
            opcion.id === 'inicio' ? onInicio :
            opcion.id === 'configuracion' ? onConfigurar :
            opcion.id === 'perfil' ? onPerfil :
            undefined,
        }))}
      />
    </div>
  )
}
