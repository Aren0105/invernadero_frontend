import { useEffect, useMemo, useRef, useState } from 'react'
import { servicioRiego } from '../../services/riego'
import { gestorSesion } from '../../services/api'
import { crearInicioManualPendiente } from '../../services/inicioManualPendiente'
import { seguirParada } from '../../services/seguimientoParada'
import { ErrorOperacion } from '../../services/contratoApi'
import { registrarCambioRiego, registrarRiego } from '../../utils/diagnosticoRiego'
import type { Invernadero } from '../../types/invernaderos'
import { estadoBomba, operacionAbierta, type EstadoOperacion, type EstadoRiego, type ValoresAutomatico } from '../../types/riego'

export type Accion = 'iniciar' | 'detener' | 'guardar' | 'habilitar' | 'revisar'
const mensajes: Partial<Record<EstadoOperacion, string>> = {
    Finalizado: 'El equipo confirmó el fin del riego.',
    Cancelado: 'El equipo confirmó la parada del riego.',
    Rechazado: 'El equipo rechazó el inicio del riego.',
    Desconocido: 'No se pudo confirmar el estado del equipo. Solicita la parada para reconciliarlo.',
}

/** Coordina el contrato confirmado del riego y conserva la identidad de inicios inciertos.
 * Las consultas no se solapan y descartan resultados anteriores a una orden. Solo las acciones del usuario envían órdenes.
 */
export function useControlRiego(invernadero: Invernadero, inicial: EstadoRiego) {
    const id = invernadero.id
    const usuarioId = gestorSesion.obtenerEstado().usuario?.id ?? 'sin-sesion'
    const inicio = useMemo(() => {
        const clave = `riego-pendiente:${usuarioId}:${id}`
        return crearInicioManualPendiente({
            leer: () => window.sessionStorage.getItem(clave),
            guardar: (valor) => window.sessionStorage.setItem(clave, valor),
            borrar: () => window.sessionStorage.removeItem(clave),
            enviar: (controlador, minutos, requestId) => servicioRiego.iniciarManual(id, controlador, minutos, requestId),
        })
    }, [id, usuarioId])
    const [riego, setRiego] = useState(inicial)
    const [accion, setAccion] = useState<Accion | null>(null)
    const [error, setError] = useState('')
    const [aviso, setAviso] = useState('')
    const [requiereRevisar, setRequiereRevisar] = useState(() => { try { return inicio.pendiente() } catch { return true } })
    const [guardadoAbierto, setGuardadoAbierto] = useState(false)
    const [deteniendo, setDeteniendo] = useState(false)
    const [desactualizado, setDesactualizado] = useState(false)
    const operando = useRef(false)
    const revision = useRef(0)
    const actual = useRef(inicial)
    const bloqueado = invernadero.estado !== 'Activo'
    const soloLectura = invernadero.rol !== 'ADMIN'
    const abierta = operacionAbierta(riego.operacion)
    const bomba = desactualizado ? 'Desconocida' : estadoBomba(riego.operacion)

    useEffect(() => {
        registrarCambioRiego('Estado del formulario', {
            invernaderoId: id, controladorId: riego.controladorId, ejecucionId: riego.operacion?.id,
            estadoServidor: riego.operacion?.estado, modo: riego.modo, bomba,
            inicioBloqueado: bloqueado || abierta || desactualizado || requiereRevisar || soloLectura || !riego.controladorId || accion !== null,
            motivos: { invernaderoInactivo: bloqueado, ejecucionAbierta: abierta, desactualizado, requiereRevisar, soloLectura, sinControlador: !riego.controladorId, accion, deteniendo },
        }, `formulario:${id}`)
    }, [id, riego, bomba, bloqueado, abierta, desactualizado, requiereRevisar, soloLectura, accion, deteniendo])

    useEffect(() => {
        if (!deteniendo) return
        const estado = actual.current
        if (!estado.operacion) return
        const operacion = estado.operacion
        const turno = revision.current
        return seguirParada({
            consultar: (signal) => servicioRiego.consultarEjecucion(id, estado.controladorId, operacion, signal),
            recibir: (nueva) => {
                if (turno !== revision.current || operando.current) return
                actual.current = { ...actual.current, operacion: nueva }
                setRiego(actual.current); setDesactualizado(false)
                if (!operacionAbierta(nueva)) {
                    setDeteniendo(false)
                    setAviso(mensajes[nueva.estado] ?? '')
                    // Solo se retira el bloqueo adicional si no queda un inicio incierto por recuperar.
                    try { if (!inicio.pendiente()) { setRequiereRevisar(false); setError('') } } catch { /* Conserva la revisión pendiente. */ }
                }
            },
            agotado: () => {
                if (turno !== revision.current) return
                setDeteniendo(false)
                setAviso('La confirmación está tardando. Seguimos consultando el estado del riego.')
            },
        })
    }, [deteniendo, id, inicio])

    useEffect(() => {
        const controlador = new AbortController()
        let consultando = false
        async function consultar() {
            if (deteniendo || consultando || operando.current || document.visibilityState !== 'visible' || !navigator.onLine) return
            consultando = true
            const turno = revision.current
            try {
                // La ruta de ejecución, a diferencia del historial, reconcilia plazos sin confirmación.
                const previa = actual.current
                if (!soloLectura && previa.operacion && operacionAbierta(previa.operacion)) {
                    const operacion = await servicioRiego.consultarEjecucion(id, previa.controladorId, previa.operacion, controlador.signal)
                    if (controlador.signal.aborted || turno !== revision.current || operando.current) return
                    actual.current = { ...previa, operacion }
                    setRiego(actual.current)
                    if (!operacionAbierta(operacion)) { setDeteniendo(false); setAviso(mensajes[operacion.estado] ?? '') }
                }
                // También descubre riegos y cambios de configuración iniciados desde otra sesión.
                const nuevo = await servicioRiego.consultar(id, controlador.signal, !soloLectura)
                if (controlador.signal.aborted || turno !== revision.current || operando.current) return
                actual.current = nuevo
                setRiego(nuevo)
                setDesactualizado(false)
                if (!operacionAbierta(nuevo.operacion)) {
                    setDeteniendo(false)
                    // El cierre puede llegar por el historial después de consultar la ejecución; retira el aviso de espera.
                    if (nuevo.operacion && previa.operacion?.id === nuevo.operacion.id && operacionAbierta(previa.operacion)) {
                        setAviso(mensajes[nuevo.operacion.estado] ?? '')
                    }
                }
            } catch (fallo) {
                if (!controlador.signal.aborted) registrarCambioRiego('Falló la actualización automática', { invernaderoId: id,
                    error: fallo instanceof Error ? fallo.message : 'Error desconocido' }, `actualizacion:${id}`)
                if (!controlador.signal.aborted && turno === revision.current && !operando.current) setDesactualizado(true)
            } finally { consultando = false }
        }
        const temporizador = window.setInterval(() => { void consultar() }, 4000)
        const actualizar = () => { void consultar() }
        document.addEventListener('visibilitychange', actualizar)
        window.addEventListener('online', actualizar)
        return () => {
            controlador.abort(); window.clearInterval(temporizador)
            document.removeEventListener('visibilitychange', actualizar)
            window.removeEventListener('online', actualizar)
        }
    }, [id, soloLectura, deteniendo])

    async function ejecutar(nombre: Accion, operacion: (estado: EstadoRiego) => Promise<EstadoRiego>, exito: string): Promise<boolean> {
        registrarRiego('Acción del usuario', { accion: nombre, invernaderoId: id, ejecucionId: actual.current.operacion?.id, requiereRevisar, soloLectura, operando: operando.current })
        if (operando.current || soloLectura || (requiereRevisar && nombre !== 'detener')) return false
        operando.current = true
        revision.current++
        setAccion(nombre); setError(''); setAviso('')
        try {
            const nuevo = await operacion(actual.current)
            actual.current = nuevo
            setRiego(nuevo); setDesactualizado(false); setAviso(exito)
            return true
        } catch (fallo) {
            registrarRiego('Falló la acción', { accion: nombre, invernaderoId: id, http: fallo instanceof ErrorOperacion ? fallo.status : null,
                resultado: fallo instanceof ErrorOperacion ? fallo.resultado : null, error: fallo instanceof Error ? fallo.message : 'Error desconocido' })
            setError(fallo instanceof Error ? fallo.message : 'No se pudo completar la operación de riego.')
            if (fallo instanceof ErrorOperacion && (fallo.resultado !== 'rechazada' || [403, 404, 409].includes(fallo.status ?? 0))) setRequiereRevisar(true)
            try { if (inicio.pendiente()) setRequiereRevisar(true) } catch { setRequiereRevisar(true) }
            setDesactualizado(true)
            return false
        } finally { operando.current = false; setAccion(null) }
    }

    /** Recupera explícitamente un inicio incierto con su mismo UUID y luego consulta el estado real. Nunca crea otro inicio. */
    async function revisar() {
        if (operando.current) return
        operando.current = true
        revision.current++
        setAccion('revisar'); setError(''); setAviso('')
        try {
            if (inicio.pendiente()) {
                if (soloLectura) throw new Error('Solo un administrador puede recuperar la solicitud pendiente.')
                const operacion = await inicio.recuperar()
                actual.current = { ...actual.current, operacion }
                setRiego(actual.current)
            }
            const nuevo = await servicioRiego.consultar(id, undefined, !soloLectura)
            actual.current = nuevo
            setRiego(nuevo); setDeteniendo(false); setRequiereRevisar(false); setDesactualizado(false)
        } catch (fallo) {
            setDesactualizado(true)
            setError(fallo instanceof Error ? fallo.message : 'No se pudo actualizar el estado del riego.')
        } finally { operando.current = false; setAccion(null) }
    }

    function iniciar(minutos: number): Promise<boolean> {
        if (bloqueado || abierta || desactualizado || !riego.controladorId || riego.modo !== 'Manual') return Promise.resolve(false)
        return ejecutar('iniciar', async (estado) => ({ ...estado, operacion: await inicio.iniciar(estado.controladorId!, minutos) }),
            'Solicitud enviada. Esperando la confirmación del equipo.')
    }

    async function detener(): Promise<boolean> {
        const operacion = actual.current.operacion
        if (!operacion || !operacionAbierta(operacion) || deteniendo) return false
        const resultado = { cerrada: false }
        const enviada = await ejecutar('detener', async (estado) => {
            const nueva = await servicioRiego.detener(id, estado.controladorId, operacion)
            resultado.cerrada = !operacionAbierta(nueva)
            return { ...estado, operacion: nueva }
        }, 'Parada solicitada. Esperando la confirmación del equipo.')
        if (enviada) setDeteniendo(!resultado.cerrada)
        return enviada
    }

    async function guardarAutomatico(valores: ValoresAutomatico): Promise<boolean> {
        if (abierta || desactualizado || (bloqueado && valores.habilitada)) return false
        const guardado = await ejecutar('guardar', async (estado) => {
            const respuesta = await servicioRiego.guardarAutomatico(id, valores)
            return { ...estado, modo: respuesta.modo, automatico: respuesta.automatico }
        }, '')
        if (guardado) setGuardadoAbierto(true)
        return guardado
    }

    /** Alterna enabled conservando umbral y duración; desactivar no borra la configuración ni detiene una ejecución. */
    function cambiarHabilitacion(habilitada: boolean): Promise<boolean> {
        const config = riego.automatico
        if (!config || abierta || desactualizado || (habilitada && bloqueado)) return Promise.resolve(false)
        return ejecutar('habilitar', async (estado) => {
            const respuesta = await servicioRiego.guardarAutomatico(id, { humedadMinima: config.humedadMinima, duracionMinutos: config.duracionMinutos, habilitada })
            return { ...estado, modo: respuesta.modo, automatico: respuesta.automatico }
        }, habilitada ? 'Riego automático activado.' : 'Riego automático desactivado. La configuración se conserva.')
    }

    return {
        riego, bomba, accion, error, aviso, requiereRevisar, bloqueado, soloLectura, abierta, deteniendo, guardadoAbierto, desactualizado,
        revisar, iniciar, detener, guardarAutomatico, cambiarHabilitacion,
        cerrarGuardado: () => setGuardadoAbierto(false),
    }
}
