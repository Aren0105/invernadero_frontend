import { useState, type FormEvent } from 'react'
import Boton from '../../../components/ui/Boton'
import Entrada from '../../../components/ui/Entrada'
import { Texto } from '../../../components/ui/Tipografia'
import { enfocarPrimerError } from '../../../utils/validacion'
import { duracionMaxima, validarDuracion } from '../../../utils/riego'
import type { Accion } from '../useControlRiego'

type Props = {
    /** Hay una ejecución abierta (manual o automática): impide iniciar y habilita Detener. */
    abierta: boolean
    deteniendo: boolean
    bloqueado: boolean
    soloLectura: boolean
    sinControlador: boolean
    accion: Accion | null
    onIniciar: (minutos: number) => Promise<boolean>
    onDetener: () => Promise<boolean>
}

/** Duración obligatoria (entero de 1 a 30 minutos), Iniciar riego y Detener riego.
 * Si hay un riego automático activo, el padre muestra la ventana que explica cómo continuar.
 */
export default function RiegoManual({ abierta, deteniendo, bloqueado, soloLectura, sinControlador, accion, onIniciar, onDetener }: Props) {
    const [duracion, setDuracion] = useState('')
    const [error, setError] = useState<string | null>(null)
    const ocupado = accion !== null
    const sinInicio = bloqueado || abierta || ocupado || soloLectura || sinControlador
    const sugerencia = sinControlador
        ? 'Este invernadero no tiene un controlador registrado.'
        : abierta
            ? 'Hay un riego en curso. Puedes detenerlo con Detener riego.'
            : `Indica cuántos minutos regar (de 1 a ${duracionMaxima}). Puedes detenerlo antes con Detener riego.`

    function enviar(evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault()
        if (sinInicio) return
        const falla = validarDuracion(duracion)
        setError(falla)
        if (falla) { enfocarPrimerError(evento.currentTarget, { duracion: falla }); return }
        void onIniciar(Number(duracion.trim()))
    }

    return <form noValidate onSubmit={enviar} className="space-y-4" aria-busy={ocupado}>
        <div>
            <label htmlFor="duracion" className="mb-1.5 block text-sm font-semibold">Duración del riego (minutos) *</label>
            <Entrada id="duracion" name="duracion" type="number" required variante="redondeada" placeholder="Ej. 15" min="1" max={duracionMaxima} step="1" inputMode="numeric"
                value={duracion} disabled={sinInicio} onChange={(evento) => { setDuracion(evento.target.value); setError(null) }}
                aria-invalid={!!error} aria-describedby={error ? 'error-duracion' : 'ayuda-duracion'} />
            {error
                ? <Texto id="error-duracion" className="mt-1 text-sm text-red-700">{error}</Texto>
                : <Texto id="ayuda-duracion" className="mt-1 text-xs text-[#64766A]">{sugerencia}</Texto>}
        </div>
        <Boton type="submit" variante="verde" disabled={sinInicio} className="disabled:cursor-not-allowed disabled:opacity-50">
            {accion === 'iniciar' ? 'Enviando…' : 'Iniciar riego'}
        </Boton>
        <Boton type="button" disabled={!abierta || ocupado || deteniendo || soloLectura} onClick={() => { void onDetener() }}
            className="flex min-h-12 w-full items-center justify-center rounded-full border border-red-300 px-4 py-3 text-sm font-semibold text-red-700 disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[#E6E8E6] disabled:text-[#9AA39C]">
            {accion === 'detener' || deteniendo ? 'Deteniendo…' : 'Detener riego'}
        </Boton>
    </form>
}
