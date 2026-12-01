import { operacionAbierta, type OperacionRiego } from '../types/riego'

type Opciones = {
    consultar: (signal: AbortSignal) => Promise<OperacionRiego>
    recibir: (operacion: OperacionRiego) => void
    agotado: () => void
    programar?: (accion: () => void, ms: number) => () => void
}

/**
 * Consulta la confirmación durante cinco segundos, con un segundo entre respuestas y sin reenviar órdenes.
 * Al vencer libera la espera del botón, sin interpretar el plazo como apagado confirmado.
 * @returns Función que cancela consultas y temporizadores al abandonar la pantalla.
 */
export function seguirParada({ consultar, recibir, agotado,
    programar = (accion, ms) => { const id = setTimeout(accion, ms); return () => clearTimeout(id) },
}: Opciones) {
    const controlador = new AbortController()
    let terminado = false
    let cancelarEspera: (() => void) | undefined
    function cancelar() {
        terminado = true
        controlador.abort()
        cancelarEspera?.(); cancelarPlazo()
    }
    async function comprobar() {
        try {
            const operacion = await consultar(controlador.signal)
            if (terminado) return
            const cerrada = !operacionAbierta(operacion)
            if (cerrada) cancelar()
            recibir(operacion)
            if (cerrada) return
        } catch { /* Un error transitorio no reenvía la parada; se vuelve a consultar hasta el plazo. */ }
        if (!terminado) cancelarEspera = programar(() => { void comprobar() }, 1000)
    }
    const cancelarPlazo = programar(() => { cancelar(); agotado() }, 5000)
    void comprobar()
    return cancelar
}
