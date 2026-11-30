import { useEffect, useRef, useState } from 'react'
import { servicioRiego } from '../../services/riego'
import { ErrorOperacion } from '../../services/contratoApi'
import type { Invernadero } from '../../types/invernaderos'
import { estadoBomba, operacionAbierta, type EstadoOperacion, type EstadoRiego, type OperacionRiego, type ValoresAutomatico } from '../../types/riego'

export type Accion = 'iniciar' | 'detener' | 'guardar' | 'habilitar' | 'revisar'

const mensajeCierre: Partial<Record<EstadoOperacion, string>> = {
    Finalizado: 'El riego finalizó.',
    Cancelado: 'Riego detenido.',
    Rechazado: 'El equipo rechazó la orden de riego.',
}

/** Coordina las órdenes de riego. Las órdenes se envían y el estado real se confirma consultando la ejecución;
 * una respuesta incierta exige actualizar el estado antes de repetir.
 */
export function useControlRiego(invernadero: Invernadero, inicial: EstadoRiego) {
    const [riego, setRiego] = useState(inicial)
    const [accion, setAccion] = useState<Accion | null>(null)
    const [error, setError] = useState('')
    const [aviso, setAviso] = useState('')
    const [requiereRevisar, setRequiereRevisar] = useState(false)
    const [guardadoAbierto, setGuardadoAbierto] = useState(false)
    /** Se pidió la parada y todavía falta la confirmación del equipo. */
    const [deteniendo, setDeteniendo] = useState(false)
    const operando = useRef(false)
    const ultima = useRef<OperacionRiego | null>(inicial.operacion)
    const id = invernadero.id
    const bloqueado = invernadero.estado !== 'Activo'
    const soloLectura = invernadero.rol !== 'ADMIN'
    const abierta = operacionAbierta(riego.operacion)
    const bomba = estadoBomba(riego.operacion)
    // Con el modo automático el servidor puede iniciar un ciclo en cualquier momento, así que se vigila también sin riego abierto.
    const vigilar = abierta || deteniendo || riego.modo === 'Automatico'

    useEffect(() => {
        if (!vigilar) return
        const controlador = new AbortController()
        const temporizador = window.setInterval(() => {
            if (operando.current || document.visibilityState !== 'visible') return
            servicioRiego.consultarOperacion(id, controlador.signal).then((nueva) => {
                if (operando.current) return
                const previa = ultima.current
                ultima.current = nueva
                setRiego((actual) => ({ ...actual, operacion: nueva }))
                if (previa && operacionAbierta(previa) && nueva && nueva.id === previa.id && !operacionAbierta(nueva)) {
                    setDeteniendo(false)
                    setAviso(mensajeCierre[nueva.estado] ?? '')
                }
            }).catch(() => { /* El siguiente ciclo vuelve a consultar. */ })
        }, 4000)
        return () => { window.clearInterval(temporizador); controlador.abort() }
    }, [vigilar, id])

    async function ejecutar(nombre: Accion, operacion: (actual: EstadoRiego) => Promise<EstadoRiego>, exito: string): Promise<boolean> {
        if (operando.current || requiereRevisar || soloLectura) return false
        operando.current = true
        setAccion(nombre)
        setError('')
        setAviso('')
        try {
            const nuevo = await operacion(riego)
            ultima.current = nuevo.operacion
            setRiego(nuevo)
            setAviso(exito)
            return true
        } catch (fallo) {
            setError(fallo instanceof Error ? fallo.message : 'No se pudo completar la operación de riego.')
            if (fallo instanceof ErrorOperacion && (fallo.resultado !== 'rechazada' || [403, 404, 409].includes(fallo.status ?? 0))) setRequiereRevisar(true)
            return false
        } finally { operando.current = false; setAccion(null) }
    }

    /** Vuelve a consultar el estado real tras una respuesta incierta o un rechazo por estado desactualizado. */
    async function revisar() {
        if (operando.current) return
        operando.current = true
        setAccion('revisar')
        setError('')
        setAviso('')
        try {
            const nuevo = await servicioRiego.consultar(id)
            ultima.current = nuevo.operacion
            setRiego(nuevo)
            setDeteniendo(false)
            setRequiereRevisar(false)
        } catch (fallo) {
            setError(fallo instanceof Error ? fallo.message : 'No se pudo actualizar el estado del riego.')
        } finally { operando.current = false; setAccion(null) }
    }

    function iniciar(minutos: number): Promise<boolean> {
        const controladorId = riego.controladorId
        if (bloqueado || abierta || !controladorId || riego.modo !== 'Manual') return Promise.resolve(false)
        return ejecutar('iniciar', async (actual) => ({ ...actual, operacion: await servicioRiego.iniciarManual(id, controladorId, minutos) }),
            'Solicitud enviada. Esperando la confirmación del equipo.')
    }

    async function detener(): Promise<boolean> {
        const operacion = riego.operacion
        if (!operacion || !operacionAbierta(operacion) || deteniendo) return false
        const resultado = { cerrada: false }
        const solicitada = await ejecutar('detener', async (actual) => {
            const nueva = await servicioRiego.detener(id, actual.controladorId, operacion)
            resultado.cerrada = !operacionAbierta(nueva)
            return { ...actual, operacion: nueva }
        }, 'Parada solicitada. Esperando la confirmación del equipo.')
        if (solicitada) setDeteniendo(!resultado.cerrada)
        return solicitada
    }

    async function guardarAutomatico(valores: ValoresAutomatico): Promise<boolean> {
        if (bloqueado && valores.habilitada) return false
        const guardado = await ejecutar('guardar', async (actual) => {
            const respuesta = await servicioRiego.guardarAutomatico(id, valores)
            return { ...actual, modo: respuesta.modo, automatico: respuesta.automatico }
        }, '')
        if (guardado) setGuardadoAbierto(true)
        return guardado
    }

    /** Activa o desactiva el modo automático conservando humedad y duración guardadas. */
    function cambiarHabilitacion(habilitada: boolean): Promise<boolean> {
        const config = riego.automatico
        if (!config || (habilitada && bloqueado)) return Promise.resolve(false)
        return ejecutar('habilitar', async (actual) => {
            const respuesta = await servicioRiego.guardarAutomatico(id, { humedadMinima: config.humedadMinima, duracionMinutos: config.duracionMinutos, habilitada })
            return { ...actual, modo: respuesta.modo, automatico: respuesta.automatico }
        }, habilitada ? 'Riego automático activado.' : 'Riego automático desactivado. La configuración se conserva.')
    }

    return {
        riego, bomba, accion, error, aviso, requiereRevisar, bloqueado, soloLectura, abierta, deteniendo, guardadoAbierto,
        revisar, iniciar, detener, guardarAutomatico, cambiarHabilitacion,
        cerrarGuardado: () => setGuardadoAbierto(false),
    }
}
