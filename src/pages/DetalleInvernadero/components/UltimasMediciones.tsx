import { Droplets, Thermometer, Waves } from 'lucide-react'
import Tarjeta from '../../../components/ui/Tarjeta'
import { Texto, Titulo } from '../../../components/ui/Tipografia'
import { nombresSensor, unidadesSensor, type TipoSensor } from '../../../types/equipos'
import type { MedicionDetalle } from '../../../types/detalle'

type Props = { mediciones: MedicionDetalle[]; desconectado: boolean; error: string; enVivo?: boolean; aviso?: string }
const tipos: TipoSensor[] = ['HumedadSuelo', 'HumedadAmbiental', 'Temperatura', 'NivelAgua']

/** Distingue valores actuales de referencias históricas y reúne los avisos fuera de las tarjetas. */
export default function UltimasMediciones({ mediciones, desconectado, error, enVivo = false, aviso }: Props) {
  const errorGeneral = error || (mediciones.some((medicion) => medicion.error) ? 'No se pudieron cargar algunas de las últimas mediciones registradas.' : '')
  return (
    <section aria-labelledby="ultimas-mediciones">
      <Titulo nivel={2} id="ultimas-mediciones" variante="seccion">
        {enVivo ? 'ESTADO ACTUAL' : `ÚLTIMA MEDICIÓN REGISTRADA${desconectado ? ' - INVERNADERO DESCONECTADO' : ''}`}
      </Titulo>
      <div className="grid grid-cols-3 gap-2">
        {tipos.map((tipo) => {
          const medicion = mediciones.find(({ sensor }) => sensor.tipo === tipo)
          const unidad = medicion?.sensor.unidad ?? unidadesSensor[tipo]
          const lectura = medicion?.lectura
          const Icono = tipo === 'Temperatura' ? Thermometer : tipo === 'NivelAgua' ? Waves : Droplets
          return (
            <Tarjeta como="article" key={tipo} className={tipo === 'NivelAgua' ? 'col-span-3' : ''}>
              <Icono className="mb-2 h-4 w-4 text-[#2B7E9B]" aria-hidden="true" />
              <Texto className="text-3xl font-semibold">
                {lectura ? lectura.valor.toLocaleString('es-PE', { maximumFractionDigits: 2 }) : '—'}
                {lectura && <> <span className="text-xl">{unidad}</span></>}
              </Texto>
              <Titulo nivel={3} className="mt-1 text-xs text-[#64766A]">{nombresSensor[tipo]}</Titulo>
              {!enVivo && !lectura && !error && !medicion?.error && (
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
