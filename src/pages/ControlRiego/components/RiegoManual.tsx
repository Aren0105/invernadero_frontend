import Boton from '../../../components/ui/Boton'
import { Texto } from '../../../components/ui/Tipografia'
import type { Accion } from '../useControlRiego'

type Props = {
    encendida: boolean
    bloqueado: boolean
    accion: Accion | null
    onIniciar: () => Promise<boolean>
    onDetener: () => Promise<boolean>
}

/** Riego manual sin duración: la bomba permanece encendida hasta pulsar Detener riego.
 * Iniciar solo se deshabilita con la bomba encendida o el invernadero bloqueado; si hay un riego automático activo,
 * el padre muestra la ventana que explica cómo continuar.
 */
export default function RiegoManual({ encendida, bloqueado, accion, onIniciar, onDetener }: Props) {
    const ocupado = accion !== null
    return <div className="space-y-4" aria-busy={ocupado}>
        <Texto className="text-sm text-[#64766A]">
            {encendida ? 'El riego continuará hasta que pulses Detener riego.' : 'Pulsa Iniciar riego para encender la bomba. Se mantendrá encendida hasta que la detengas.'}
        </Texto>
        <Boton type="button" variante="verde" disabled={bloqueado || encendida || ocupado} onClick={() => { void onIniciar() }} className="disabled:cursor-not-allowed disabled:opacity-50">
            {accion === 'iniciar' ? 'Iniciando…' : 'Iniciar riego'}
        </Boton>
        <Boton type="button" disabled={!encendida || ocupado} onClick={() => { void onDetener() }}
            className="flex min-h-12 w-full items-center justify-center rounded-full border border-red-300 px-4 py-3 text-sm font-semibold text-red-700 disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[#E6E8E6] disabled:text-[#9AA39C]">
            {accion === 'detener' ? 'Deteniendo…' : 'Detener riego'}
        </Boton>
    </div>
}
