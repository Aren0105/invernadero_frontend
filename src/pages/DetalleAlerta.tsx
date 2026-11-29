import { useCallback } from 'react'
import { ArrowLeft, Bell, CircleAlert, CircleCheck } from 'lucide-react'
import NavegacionPrincipal from '../components/NavegacionPrincipal'
import { opcionesNavegacion } from '../config/navegacion'
import { useConsulta } from '../hooks/useConsulta'
import { servicioNotificaciones } from '../services/notificaciones'

type Props = {
  id: string
  onVolver: () => void
  onInicio: () => void
  onConfigurar: () => void
  onPerfil: () => void
}

export default function DetalleAlerta({ id, onVolver, onInicio, onConfigurar, onPerfil }: Props) {
  // El detalle se obtiene por id para que también funcionen los enlaces abiertos directamente.
  const consultar = useCallback((signal: AbortSignal) => servicioNotificaciones.detalle(id, signal), [id])
  const { datos: alerta, error, cargando, recargar } = useConsulta(consultar)
  const Icono = alerta?.estado === 'Resuelta' ? CircleCheck : CircleAlert

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F8F5] text-[#233D32]">
      <header className="flex items-center gap-2 border-b border-[#D8DEDA] bg-white px-4 py-3">
        <button type="button" onClick={onVolver} aria-label="Volver a alertas" className="flex h-11 w-11 items-center justify-center rounded-xl">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h1 className="text-lg font-semibold">Detalle de alerta</h1>
      </header>

      <main className="flex-1 space-y-5 px-5 py-6">
        {cargando && !alerta && <p role="status" className="py-10 text-center text-sm text-[#64766A]">Cargando notificación...</p>}
        {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700"><p>{error}</p><button type="button" onClick={recargar} className="mt-2 font-semibold underline">Reintentar</button></div>}
        {alerta && <>
          <section className="text-center">
            <span className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${alerta.estado === 'Resuelta' ? 'bg-[#E6F3E9] text-[#47885C]' : 'bg-red-50 text-red-700'}`}>
              <Icono className="h-7 w-7" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-xl font-semibold">{alerta.titulo}</h2>
            <p className="mt-2 text-sm text-[#64766A]">{alerta.invernadero}</p>
          </section>

          <section aria-label="Estado de la alerta" className="flex items-center justify-between gap-3 rounded-2xl border border-[#D8E1DA] bg-white p-4">
            <span className="flex items-center gap-2"><Bell className="h-5 w-5 text-[#47885C]" aria-hidden="true" /><span className="text-sm font-medium">Estado</span></span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${alerta.estado === 'Resuelta' ? 'bg-[#E6F3E9] text-[#2F704B]' : 'bg-red-50 text-red-700'}`}>{alerta.estado}</span>
          </section>

          <section aria-labelledby="lectura-alerta">
            <h2 id="lectura-alerta" className="mb-3 text-xs font-semibold tracking-wide text-[#64766A]">LECTURA Y LÍMITE</h2>
            <dl className="space-y-4 rounded-2xl border border-[#D8E1DA] bg-white p-4">
              <div className="flex justify-between gap-4"><dt className="text-sm text-[#64766A]">Sensor</dt><dd className="text-right text-sm font-medium">{alerta.sensor}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-sm text-[#64766A]">Lectura</dt><dd className="text-right text-lg font-semibold">{alerta.valor}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-sm text-[#64766A]">Límite configurado</dt><dd className="text-right text-sm font-medium">{alerta.umbral}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-sm text-[#64766A]">Fecha y hora</dt><dd className="text-right text-sm">{alerta.fecha}</dd></div>
            </dl>
          </section>

          <section className="rounded-2xl border border-[#D8E1DA] bg-white p-4">
            <h2 className="text-sm font-semibold">Qué ocurrió</h2>
            <p className="mt-2 text-sm text-[#64766A]">{alerta.descripcion}</p>
          </section>
        </>}
      </main>


      <NavegacionPrincipal
        activa="notificaciones"
        opciones={opcionesNavegacion.map((opcion) => ({
          ...opcion,
          onClick:
            opcion.id === 'inicio' ? onInicio :
            opcion.id === 'notificaciones' ? onVolver :
            opcion.id === 'configuracion' ? onConfigurar :
            opcion.id === 'perfil' ? onPerfil :
            undefined,
        }))}
      />
    </div>
  )
}
