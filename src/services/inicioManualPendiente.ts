import { ErrorOperacion } from './contratoApi'
import { esIdInvernadero } from '../types/invernaderos'
import type { OperacionRiego } from '../types/riego'

type Solicitud = { controladorId: string; minutos: number; requestId: string }
type Dependencias = {
    leer: () => string | null
    guardar: (valor: string) => void
    borrar: () => void
    enviar: (controladorId: string, minutos: number, requestId: string) => Promise<OperacionRiego>
}

/**
 * Conserva la identidad del inicio antes de enviarlo. El consumidor debe aislar el almacenamiento por cuenta e invernadero.
 * Un fallo de red, 5xx o respuesta inválida mantiene la solicitud; recuperarla requiere una acción explícita
 * y reutiliza exactamente el UUID y duración originales, según el contrato idempotente del servidor.
 */
export function crearInicioManualPendiente({ leer, guardar, borrar, enviar }: Dependencias) {
    let enviando = false
    function borrarSiMisma(solicitud: Solicitud) {
        const almacenada = leer()
        // Una respuesta de una visita anterior no puede eliminar una solicitud más nueva.
        if (almacenada && (JSON.parse(almacenada) as Solicitud).requestId === solicitud.requestId) borrar()
    }
    async function ejecutar(solicitud: Solicitud, recuperando: boolean) {
        if (enviando) throw new Error('Ya se está consultando la solicitud de riego.')
        enviando = true
        try {
            const resultado = await enviar(solicitud.controladorId, solicitud.minutos, solicitud.requestId)
            borrarSiMisma(solicitud)
            return resultado
        } catch (error) {
            // Solo un rechazo definitivo del primer envío permite crear una solicitud nueva.
            if (!recuperando && error instanceof ErrorOperacion && error.resultado === 'rechazada') borrarSiMisma(solicitud)
            throw error
        } finally { enviando = false }
    }
    return {
        pendiente: () => leer() !== null,
        async iniciar(controladorId: string, minutos: number) {
            if (leer() !== null) throw new Error('Revisa la solicitud anterior antes de iniciar otro riego.')
            const solicitud = { controladorId, minutos, requestId: crypto.randomUUID() }
            guardar(JSON.stringify(solicitud))
            return ejecutar(solicitud, false)
        },
        async recuperar() {
            const texto = leer()
            if (!texto) throw new Error('No hay una solicitud pendiente de revisar.')
            const dato = JSON.parse(texto) as Solicitud
            if (!esIdInvernadero(dato.controladorId) || !Number.isInteger(dato.minutos) || dato.minutos < 1 || dato.minutos > 30
                || typeof dato.requestId !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(dato.requestId)) throw new Error('No se pudo recuperar la identidad de la solicitud pendiente.')
            return ejecutar(dato, true)
        },
    }
}
