import type { ReactNode } from 'react'
import { opcionesNavegacion } from '../../config/navegacion'
import { ArrowLeft, ArrowRight, Droplets, Waves, Thermometer } from 'lucide-react'
import Boton from '../../components/ui/Boton'
import NavegacionPrincipal from '../../components/NavegacionPrincipal'
import Tarjeta from '../../components/ui/Tarjeta'
import { Texto, Titulo } from '../../components/ui/Tipografia'
import { nombresEstado } from '../../types/invernaderos'
import { tiposSensor, type TipoSensor } from '../../types/equipos'
import { fechaLectura } from '../../types/mediciones'
import { etiquetasBomba } from '../../types/riego'
import { useDetalleInvernadero } from './useDetalleInvernadero'
import SeccionEquipo from './components/SeccionEquipo'

type DetalleInvernaderoProps = {
  id: string
  onVolver: () => void
  onPerfil: () => void
  onMediciones: () => void
  onConfigurar: () => void
  /** Ya no se usa: la edición se abre desde el lápiz de Mis invernaderos. Se mantiene opcional para no romper rutas.tsx. */
  onEditar?: () => void
  recienCreado?: boolean
  onControlRiego?: () => void
  onHistorialRiego?: () => void
  onAlertas: () => void
  onConfiguracionAlertas: () => void
}

const estiloEnlace = 'flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-[#D8E1DA] bg-white px-4 py-3 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#47885C] disabled:cursor-default'

const formato = (valor: number | null) => valor == null ? '—' : valor.toLocaleString('es-PE', { maximumFractionDigits: 1 })

function TarjetaMedicion({ icono, valor, unidad, etiqueta }: { icono: ReactNode; valor: number | null; unidad: string; etiqueta: string }) {
  return <Tarjeta como="article">
    {icono}
    <Texto className="text-xl font-semibold">{formato(valor)} <span className="text-sm font-normal">{unidad}</span></Texto>
    <Titulo nivel={3} className="mt-1 text-xs text-[#64766A]">{etiqueta}</Titulo>
  </Tarjeta>
}

/** Consulta el registro real y permite retomar el equipo; las mediciones y el riego conservan sus integraciones independientes. */
export default function DetalleInvernadero({ id, onVolver, onPerfil, onMediciones, onConfigurar, recienCreado, onControlRiego, onHistorialRiego, onAlertas, onConfiguracionAlertas }: DetalleInvernaderoProps) {
  const { datos, error, cargando, recargar } = useDetalleInvernadero(id)
  const invernadero = datos?.invernadero
  const area = invernadero?.area != null ? Number(invernadero.area) : null
  const subtitulo = invernadero ? [invernadero.cultivo, invernadero.ubicacion].filter(Boolean).join(' · ') : ''
  const modo = invernadero?.modoOperacion ?? null
  const bomba = datos?.bomba ?? null

  const ultima = (tipo: TipoSensor) => datos?.mediciones?.[tipo] ?? null
  const fechas = tiposSensor.flatMap((tipo) => { const medicion = ultima(tipo); return medicion ? [medicion.fechaHora] : [] })
  const reciente = fechas.length ? fechas.reduce((a, b) => Date.parse(a) >= Date.parse(b) ? a : b) : null
  const agua = ultima('NivelAgua')?.valor ?? null

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F8F5] text-[#233D32]">
      <header className="bg-[#E6F3E9] px-5 pb-5 pt-4">
        <div className="flex items-start gap-2">
          <Boton type="button" onClick={onVolver} aria-label="Volver a Mis invernaderos" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-[#47885C]">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Boton>
          <div className="min-w-0 pt-1">
            <Titulo className="break-words text-xl font-semibold">{invernadero?.nombre || 'Detalle del invernadero'}</Titulo>
            <Texto className="mt-1 break-words text-sm text-[#64766A]">{subtitulo || '—'}</Texto>
          </div>
        </div>
        <span className="mt-3 inline-flex rounded-full bg-[#DCE6DF] px-3 py-1 text-xs text-[#52675A]">{invernadero ? nombresEstado[invernadero.estado] : '—'}</span>
      </header>

      <main className="flex-1 space-y-6 px-5 py-6">
        {cargando && <Texto role="status">Cargando invernadero…</Texto>}
        {error && <div><Texto role="alert" className="text-sm text-red-700">{error}</Texto><Boton type="button" onClick={recargar} className="mt-3 min-h-11 rounded-xl border px-4">Reintentar</Boton></div>}
        {datos && <>
          {recienCreado && <Tarjeta variante="aviso"><Texto role="status">Invernadero creado. Puedes configurar su controlador ahora o más adelante.</Texto></Tarjeta>}

          <section aria-labelledby="estado-actual">
            <Titulo nivel={2} id="estado-actual" variante="seccion">ESTADO ACTUAL</Titulo>
            <div className="grid grid-cols-3 gap-2">
              <TarjetaMedicion icono={<Droplets className="mb-2 h-4 w-4 text-[#2B7E9B]" aria-hidden="true" />} valor={ultima('HumedadSuelo')?.valor ?? null} unidad="%" etiqueta="Humedad del suelo" />
              <TarjetaMedicion icono={<Droplets className="mb-2 h-4 w-4 text-[#2B7E9B]" aria-hidden="true" />} valor={ultima('HumedadAmbiental')?.valor ?? null} unidad="%" etiqueta="Humedad ambiental" />
              <TarjetaMedicion icono={<Thermometer className="mb-2 h-4 w-4 text-[#2B7E9B]" aria-hidden="true" />} valor={ultima('Temperatura')?.valor ?? null} unidad="°C" etiqueta="Temperatura" />
            </div>
            <Tarjeta como="article" variante="normal" className="mt-3">
              <div className="flex items-center justify-between gap-3">
                <Titulo nivel={3} className="flex items-center gap-2 text-sm font-medium"><Waves className="h-5 w-5 text-[#2B7E9B]" aria-hidden="true" />Nivel de agua</Titulo>
                <Texto className="font-semibold text-[#2B7E9B]">{formato(agua)} %</Texto>
              </div>
              <div aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#DCE2DE]">
                <div className="h-full rounded-full bg-[#2B7E9B]" style={{ width: `${agua == null ? 0 : Math.min(100, Math.max(0, agua))}%` }} />
              </div>
            </Tarjeta>
            <Texto className="mt-2 text-xs text-[#64766A]">{reciente ? `Última medición: ${fechaLectura(reciente)}` : 'Sin datos disponibles · Última medición: —'}</Texto>
          </section>

          <section aria-labelledby="sistema-riego" className="space-y-3">
            <Titulo nivel={2} id="sistema-riego" variante="seccion">SISTEMA DE RIEGO</Titulo>
            <Tarjeta como="div" variante="verde">
              <Boton type="button" onClick={onControlRiego} disabled={!onControlRiego} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-[#47885C] disabled:cursor-default">
                <span>
                  <span className="block text-sm font-semibold">Control de riego</span>
                  <span className="mt-0.5 block text-xs font-normal text-[#64766A]">Modo {modo ? (modo === 'Automatico' ? 'automático' : 'manual') : '—'} · Bomba {bomba ? etiquetasBomba[bomba] : '—'}</span>
                </span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </Boton>
            </Tarjeta>
            <Boton type="button" onClick={onHistorialRiego} disabled={!onHistorialRiego} className={estiloEnlace}>
              Historial de riego <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Boton>
            <Boton type="button" onClick={onMediciones} className={estiloEnlace}>
              Monitoreo de mediciones <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Boton>
          </section>

          <section aria-labelledby="informacion">
            <Titulo nivel={2} id="informacion" variante="seccion">INFORMACIÓN</Titulo>
            <Tarjeta como="dl" variante="normal" className="space-y-3 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-[#64766A]">Cultivo</dt><dd className="break-words text-right">{invernadero?.cultivo || 'No registrado'}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-[#64766A]">Ubicación</dt><dd className="break-words text-right">{invernadero?.ubicacion}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-[#64766A]">Dimensión</dt><dd>{area != null && Number.isFinite(area) ? `${area.toLocaleString('es-PE', { maximumFractionDigits: 2 })} m²` : 'No registrada'}</dd></div>
              {invernadero?.descripcion && <div><dt className="text-[#64766A]">Descripción</dt><dd className="mt-1 whitespace-pre-line break-words">{invernadero.descripcion}</dd></div>}
            </Tarjeta>
          </section>

          {invernadero?.rol === 'ADMIN' && <SeccionEquipo equipo={datos.equipo} error={datos.errorEquipo} onConfigurar={onConfigurar} />}
        </>}
      </main>

      <NavegacionPrincipal activa="inicio" opciones={opcionesNavegacion.map((opcion) => ({
        ...opcion,
        onClick:
          opcion.id === 'inicio' ? onVolver :
            opcion.id === 'perfil' ? onPerfil :
              opcion.id === 'notificaciones' ? onAlertas :
                opcion.id === 'configuracion' ? onConfiguracionAlertas :
                  undefined,
      }))} />
    </div>
  )
}
