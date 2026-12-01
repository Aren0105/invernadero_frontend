import { ChevronDown, Droplets, Thermometer, Waves } from 'lucide-react'
import Tarjeta from '../../../components/ui/Tarjeta'
import { Texto, Titulo } from '../../../components/ui/Tipografia'
import { nombresSensor, unidadesSensor, type TipoSensor } from '../../../types/equipos'
import type { MedicionDetalle } from '../../../types/detalle'

type Props = { mediciones: MedicionDetalle[]; desconectado: boolean; error: string; enVivo?: boolean; aviso?: string; soloTiempoReal?: boolean; seleccionado?: TipoSensor; onSeleccionar?: (tipo: TipoSensor) => void }
const tipos: TipoSensor[] = ['HumedadSuelo', 'HumedadAmbiental', 'Temperatura', 'NivelAgua']

/** Ofrece un selector desplegable de sensores, una tarjeta visible y avisos generales fuera del valor. */
export default function UltimasMediciones({ mediciones, desconectado, error, enVivo = false, aviso, soloTiempoReal = false, seleccionado, onSeleccionar }: Props) {
  const errorGeneral = error || (mediciones.some((medicion) => medicion.error) ? 'No se pudieron cargar algunas de las últimas mediciones registradas.' : '')
  return (
    <section aria-labelledby="ultimas-mediciones">
      <Titulo nivel={2} id="ultimas-mediciones" variante="seccion">
        {soloTiempoReal ? 'MEDICIONES EN TIEMPO REAL' : enVivo ? 'ESTADO ACTUAL' : `ÚLTIMA MEDICIÓN REGISTRADA${desconectado ? ' - INVERNADERO DESCONECTADO' : ''}`}
      </Titulo>
      {seleccionado && onSeleccionar && <div className="relative mb-3">
        <select aria-label="Seleccionar sensor" value={seleccionado}
          onChange={(evento) => {
            const tipo = tipos.find((tipo) => tipo === evento.target.value)
            if (tipo) onSeleccionar(tipo)
          }}
          className="min-h-12 w-full appearance-none rounded-2xl border border-[#D8E1DA] bg-white py-3 pl-4 pr-11 text-sm font-semibold text-[#233D32] focus-visible:outline-2 focus-visible:outline-[#47885C]">
          {tipos.map((tipo) => <option key={tipo} value={tipo}>{nombresSensor[tipo]}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64766A]" aria-hidden="true" />
      </div>}
      <div className={seleccionado ? '' : 'grid grid-cols-3 gap-2'}>
        {(seleccionado ? [seleccionado] : tipos).map((tipo) => {
          const medicion = mediciones.find(({ sensor }) => sensor.tipo === tipo)
          const unidad = medicion?.sensor.unidad ?? unidadesSensor[tipo]
          const lectura = medicion?.lectura
          const Icono = tipo === 'Temperatura' ? Thermometer : tipo === 'NivelAgua' ? Waves : Droplets
          return (
            <Tarjeta como="article" key={tipo} className={seleccionado ? 'py-6 text-center' : tipo === 'NivelAgua' ? 'col-span-3' : ''}>
              <Icono className={`mb-2 h-4 w-4 text-[#2B7E9B] ${seleccionado ? 'mx-auto' : ''}`} aria-hidden="true" />
              <Texto className={`${seleccionado ? 'text-5xl' : 'text-3xl'} font-semibold`}>
                {lectura ? lectura.valor.toLocaleString('es-PE', { maximumFractionDigits: 2 }) : '—'}
                {lectura && <> <span className="text-xl">{unidad}</span></>}
              </Texto>
              <Titulo nivel={3} className="mt-1 text-xs text-[#64766A]">{nombresSensor[tipo]}</Titulo>
              {!soloTiempoReal && !enVivo && !lectura && !error && !medicion?.error && (
                <Texto className="mt-2 text-xs text-[#64766A]">{medicion ? 'Sin mediciones registradas' : 'Sensor no registrado'}</Texto>
              )}
            </Tarjeta>
          )
        })}
      </div>
      {errorGeneral && <Texto role="alert" className="mt-2 text-sm text-red-700">{errorGeneral}</Texto>}
      {aviso && <Texto role="status" className="mt-2 text-sm text-[#64766A]">{aviso}</Texto>}
    </section>
  )
}
