import Tarjeta from '../../../components/ui/Tarjeta'
import { Texto } from '../../../components/ui/Tipografia'
import type { EstadoBomba } from '../../../types/riego'

const textos: Record<EstadoBomba, string> = {
    Encendida: 'Encendida',
    Apagada: 'Apagada',
    Pendiente: 'Esperando confirmación…',
    Desconocida: 'Sin conexión confirmada',
}

const colores: Record<EstadoBomba, string> = {
    Encendida: 'text-[#2F704B]',
    Apagada: 'text-[#233D32]',
    Pendiente: 'text-[#64766A]',
    Desconocida: 'text-amber-800',
}

/** Muestra un estado breve; la ausencia de confirmación no asegura que la bomba esté apagada. */
export default function TarjetaBomba({ bomba }: { bomba: EstadoBomba }) {
    return <Tarjeta className="rounded-2xl border border-[#D8E1DA] bg-white p-4 text-center">
        <Texto className="text-xs text-[#64766A]">Estado de la bomba</Texto>
        <Texto role="status" className={`mt-1 text-2xl font-semibold ${colores[bomba]}`}>{textos[bomba]}</Texto>
    </Tarjeta>
}
