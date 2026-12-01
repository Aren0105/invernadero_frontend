
import { useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import Boton from '../../../components/ui/Boton'
import Seleccion from '../../../components/ui/Seleccion'
import { Texto } from '../../../components/ui/Tipografia'
import { nombresSensor, type Sensor, type TipoSensor } from '../../../types/equipos'
import type { AgrupacionHistorial } from '../../../types/historial'
import {
  rangoHistorial,
  rangoHistorialPersonalizado,
  fechaLectura,
  type PeriodoHistorial
} from '../../../types/mediciones'
import ConsultaHistorial from './ConsultaHistorial'

type Props = {
  sensores: Sensor[]
  onTiempoReal: (tipo: TipoSensor) => void
}

export default function HistorialSensores({ sensores }: Props) {

  const [seleccion, setSeleccion] = useState(() => ({
    sensorId: (
      sensores.find((sensor) => sensor.tipo === 'HumedadSuelo')
      ?? sensores[0]
    ).id,
    periodo: 'hoy' as PeriodoHistorial,
    agrupacion: 'none' as AgrupacionHistorial,
    rango: rangoHistorial('hoy'),
    pagina: 1,
    limite: 100,
    revision: 0,
  }))

  const [personalizado, setPersonalizado] = useState(false)
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')
  const [errorFechas, setErrorFechas] = useState('')

  const sensor = sensores.find(
    (item) => item.id === seleccion.sensorId
  )!

  const consulta = useMemo(() => ({
    rango: seleccion.rango,
    agrupacion: seleccion.agrupacion,
    pagina: seleccion.pagina,
    limite: seleccion.limite
  }), [seleccion])

  function cambiarPeriodo(periodo: PeriodoHistorial) {

    setErrorFechas('')

    if (periodo === 'personalizado') {
      setPersonalizado(true)
      return
    }

    setPersonalizado(false)

    setSeleccion((actual) => ({
      ...actual,
      periodo,
      rango: rangoHistorial(periodo),
      agrupacion: periodo === 'semana' ? 'hour' : 'none',
      pagina: 1,
      revision: actual.revision + 1
    }))
  }

function convertirFecha(fecha: string): string {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fecha)

  if (!partes) {
    throw new Error('Ingresa la fecha en formato DD/MM/AAAA.')
  }

  const [, dia, mes, anio] = partes
  const fechaISO = `${anio}-${mes}-${dia}`
  const valor = Date.parse(`${fechaISO}T00:00:00Z`)

  if (
    !Number.isFinite(valor) ||
    new Date(valor).toISOString().slice(0, 10) !== fechaISO
  ) {
    throw new Error('Ingresa una fecha válida.')
  }

  const hoy = new Date(Date.now() - 5 * 3600000)
    .toISOString().slice(0, 10)

  if (fechaISO > hoy) {
    throw new Error('No se permiten fechas futuras.')
  }

  return fechaISO
}

  function consultarFechas() {
    try {
     const rango = rangoHistorialPersonalizado(
  convertirFecha(fechaDesde),
  convertirFecha(fechaHasta)
)
      setErrorFechas('')

      setSeleccion((actual) => ({
        ...actual,
        periodo: 'personalizado',
        rango,
        agrupacion: 'none',
        pagina: 1,
        revision: actual.revision + 1
      }))

    } catch (error) {
      setErrorFechas(
        error instanceof Error
          ? error.message
          : 'No se pudo consultar el período.'
      )
    }
  }

  function actualizarLecturas() {
    setSeleccion((actual) => ({
      ...actual,
      rango: actual.periodo === 'personalizado'
        ? actual.rango
        : rangoHistorial(actual.periodo),
      pagina: 1,
      revision: actual.revision + 1
    }))
  }

  return (
    <div className="space-y-4">

      <div>
        <label
          htmlFor="sensor-historial"
          className="mb-2 block text-sm font-semibold"
        >
          Sensor
        </label>

        <Seleccion
          id="sensor-historial"
          value={seleccion.sensorId}
          onChange={(evento) => setSeleccion((actual) => ({
            ...actual,
            sensorId: evento.target.value,
            pagina: 1
          }))}
        >
          {sensores.map((item) => (
            <option key={item.id} value={item.id}>
              {nombresSensor[item.tipo]} ({item.unidad})
            </option>
          ))}
        </Seleccion>
      </div>

      <div
        role="group"
        aria-label="Período de consulta"
        className="flex gap-1 rounded-full border border-[#D8DEDA] bg-white p-1 shadow-sm"
      >
        {(['hoy', 'semana', 'personalizado'] as const).map((periodo) => {

          const activo = personalizado
            ? periodo === 'personalizado'
            : seleccion.periodo === periodo

          return (
            <Boton
              key={periodo}
              type="button"
              variante="segmento"
              aria-pressed={activo}
              onClick={() => cambiarPeriodo(periodo)}
              className={activo
                ? 'bg-[#245B40] font-medium text-white'
                : 'bg-white text-[#245B40] hover:bg-[#E2EFE5]'}
            >
              {periodo === 'hoy'
                ? 'Hoy'
                : periodo === 'semana'
                  ? 'Últimos 7 días'
                  : 'Personalizado'}
            </Boton>
          )
        })}
      </div>

      {personalizado && (
        <div className="space-y-3 rounded-2xl border border-[#D8DEDA] bg-white p-4 shadow-sm">

          <Texto className="text-sm font-semibold text-[#233D32]">
            Selecciona el rango de fechas
          </Texto>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

            <div>
              <label
                htmlFor="fecha-desde"
                className="mb-2 block text-sm font-medium"
              >
                Desde
              </label>


<input
  id="fecha-desde"
  type="text"
  inputMode="numeric"
  placeholder="DD/MM/AAAA"
  maxLength={10}
  value={fechaDesde}
  onChange={(evento) => {
    const numeros = evento.target.value.replace(/\D/g, '').slice(0, 8)
    const fecha = numeros.replace(/^(\d{2})(\d)/, '$1/$2')
      .replace(/^(\d{2}\/\d{2})(\d)/, '$1/$2')

    setFechaDesde(fecha)
    setErrorFechas('')
  }}
  className="min-h-11 w-full rounded-xl border border-[#D8DEDA] bg-white px-3 text-sm text-[#233D32]"
/>

            </div>

            <div>
              <label
                htmlFor="fecha-hasta"
                className="mb-2 block text-sm font-medium"
              >
                Hasta
              </label>


<input
  id="fecha-hasta"
  type="text"
  inputMode="numeric"
  placeholder="DD/MM/AAAA"
  maxLength={10}
  value={fechaHasta}
  onChange={(evento) => {
    const numeros = evento.target.value.replace(/\D/g, '').slice(0, 8)
    const fecha = numeros.replace(/^(\d{2})(\d)/, '$1/$2')
      .replace(/^(\d{2}\/\d{2})(\d)/, '$1/$2')

    setFechaHasta(fecha)
    setErrorFechas('')
  }}
  className="min-h-11 w-full rounded-xl border border-[#D8DEDA] bg-white px-3 text-sm text-[#233D32]"
/>

            </div>

          </div>

          <Texto className="text-xs text-[#64766A]">
            Puedes consultar un máximo de 31 días.
          </Texto>

          {errorFechas && (
            <Texto role="alert" className="text-sm text-red-700">
              {errorFechas}
            </Texto>
          )}

          <Boton
            type="button"
            variante="verde"
            onClick={consultarFechas}
            className="min-h-11 w-full"
          >
            Consultar mediciones
          </Boton>

        </div>
      )}

      <Texto className="text-xs text-[#64766A]">
        Consulta fijada: desde {fechaLectura(seleccion.rango.desde)}
        {' '}hasta {fechaLectura(seleccion.rango.hasta)}.
        {' '}Hora de Perú.
      </Texto>

      <div className="grid grid-cols-2 gap-3">

        <div>
          <label
            htmlFor="agrupacion-historial"
            className="mb-2 block text-sm font-semibold text-[#233D32]"
          >
            Mostrar
          </label>

          <Seleccion
            id="agrupacion-historial"
            value={seleccion.agrupacion}
            onChange={(evento) => setSeleccion((actual) => ({
              ...actual,
              agrupacion: evento.target.value as AgrupacionHistorial,
              pagina: 1
            }))}
          >
            <option value="none">Lecturas</option>
            <option value="hour">Promedios por hora</option>
          </Seleccion>
        </div>

        <div>
          <label
            htmlFor="limite-historial"
            className="mb-2 block text-sm font-semibold text-[#233D32]"
          >
            Por página
          </label>

          <Seleccion
            id="limite-historial"
            value={seleccion.limite}
            onChange={(evento) => setSeleccion((actual) => ({
              ...actual,
              limite: Number(evento.target.value),
              pagina: 1
            }))}
          >
            {[50, 100, 200, 500].map((limite) => (
              <option key={limite} value={limite}>
                {limite}
              </option>
            ))}
          </Seleccion>
        </div>

      </div>

      <Boton
        type="button"
        onClick={actualizarLecturas}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#D8DEDA] bg-white px-4 text-sm font-medium text-[#245B40] shadow-sm transition-colors hover:bg-[#E2EFE5]"
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Actualizar lecturas
      </Boton>

      <ConsultaHistorial
        key={`${sensor.id}:${JSON.stringify(consulta)}:${seleccion.revision}`}
        sensor={sensor}
        consulta={consulta}
        periodo={seleccion.periodo}
        onPagina={(pagina) => setSeleccion((actual) => ({
          ...actual,
          pagina
        }))}
      />

    </div>
  )
}
