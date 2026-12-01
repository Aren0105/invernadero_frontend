import { useState } from 'react'
import Boton from '../../../components/ui/Boton'
import ProteccionSalida from '../../../components/ProteccionSalida'
import VentanaFlotante from '../../../components/VentanaFlotante'
import { Texto } from '../../../components/ui/Tipografia'
import { nombresEstado, type Invernadero } from '../../../types/invernaderos'
import type { EstadoRiego } from '../../../types/riego'
import { useControlRiego } from '../useControlRiego'
import PestanasRiego, { type Pestana } from './PestanasRiego'
import RiegoAutomatico from './RiegoAutomatico'
import RiegoManual from './RiegoManual'
import TarjetaBomba from './TarjetaBomba'

const estiloVentana = 'min-h-11 flex-1 rounded-xl px-3 text-sm font-semibold disabled:opacity-60'
const estiloNota = 'rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900'

/** Compone el control de riego; la bomba y la configuración provienen siempre del servidor. */
export default function PanelRiego({ invernadero, inicial }: { invernadero: Invernadero; inicial: EstadoRiego }) {
    const control = useControlRiego(invernadero, inicial)
    const [pestana, setPestana] = useState<Pestana>(inicial.modo === 'Automatico' ? 'automatico' : 'manual')
    const [avisoAbierto, setAvisoAbierto] = useState(control.bloqueado)
    const [confirmando, setConfirmando] = useState(false)
    /** 'automatico-activo' impide iniciar el manual; 'riego-abierto' impide cambiar la configuración automática. */
    const [conflicto, setConflicto] = useState<'automatico-activo' | 'riego-abierto' | null>(null)
    const estado = nombresEstado[invernadero.estado].toLowerCase()
    const textoBloqueo = pestana === 'automatico'
        ? `El riego automático está suspendido mientras el invernadero esté ${estado}.`
        : `No se pueden iniciar nuevos riegos mientras el invernadero esté ${estado}.`
    const config = control.riego.automatico
    const automaticoActivo = control.riego.modo === 'Automatico'

    const iniciarManual = (minutos: number) => {
        if (automaticoActivo) { setConflicto('automatico-activo'); return Promise.resolve(false) }
        return control.iniciar(minutos)
    }
    const activar = () => {
        if (control.abierta) setConflicto('riego-abierto')
        else void control.cambiarHabilitacion(true)
    }
    const desactivar = () => {
        if (control.abierta) setConflicto('riego-abierto')
        else setConfirmando(true)
    }

    return <div className="space-y-4">
        <ProteccionSalida pendiente={control.accion !== null} />
        <PestanasRiego activa={pestana} onSeleccionar={(siguiente) => { setPestana(siguiente); setAvisoAbierto(control.bloqueado) }} />
        <TarjetaBomba bomba={control.bomba} />
        <div role="tabpanel" id="panel-riego" aria-labelledby={`pestana-${pestana}`} className="space-y-4">
            {pestana === 'manual'
                ? <RiegoManual abierta={control.abierta} deteniendo={control.deteniendo} bloqueado={control.bloqueado || control.requiereRevisar || control.desactualizado} soloLectura={control.soloLectura}
                    sinControlador={control.riego.controladorId === null} accion={control.accion} onIniciar={iniciarManual} onDetener={control.detener} />
                : <RiegoAutomatico key={config ? `${config.humedadMinima}:${config.duracionMinutos}:${config.habilitada}` : 'sin-configuracion'} config={config}
                    bloqueado={control.bloqueado} inhibido={control.requiereRevisar || control.desactualizado} soloLectura={control.soloLectura} accion={control.accion} hayConflicto={control.abierta}
                    onConflicto={() => setConflicto('riego-abierto')} onGuardar={control.guardarAutomatico} onActivar={activar} onDesactivar={desactivar} />}
        </div>
        {control.soloLectura && <Texto role="note" className={estiloNota}>Solo un administrador del invernadero puede operar el riego. Estás en modo de solo lectura.</Texto>}
        {control.bloqueado && <Texto role="note" className={estiloNota}>{textoBloqueo}</Texto>}
        {pestana === 'manual' && automaticoActivo && <Texto role="note" className={estiloNota}>Hay un riego automático activo. Para iniciar el riego manual, primero desactívalo.</Texto>}
        {pestana === 'automatico' && control.abierta && <Texto role="note" className={estiloNota}>Hay un riego en curso. Para cambiar la configuración automática, primero detén el riego.</Texto>}
        {pestana === 'automatico' && control.abierta && !control.soloLectura && <Boton type="button" disabled={control.accion !== null || control.deteniendo}
            onClick={() => { void control.detener() }} className="min-h-12 w-full rounded-full border border-red-300 px-4 text-sm font-semibold text-red-700 disabled:opacity-50">
            {control.accion === 'detener' || control.deteniendo ? 'Deteniendo…' : 'Detener riego en curso'}
        </Boton>}
        {control.error && <Texto role="alert" className="text-sm text-red-700">{control.error}</Texto>}
        {control.aviso && <Texto role="status" className="text-sm text-[#2F704B]">{control.aviso}</Texto>}
        {control.desactualizado && <Texto role="status" className={estiloNota}>No se ha podido actualizar la confirmación del equipo. El estado de la bomba es desconocido.</Texto>}
        {(control.requiereRevisar || control.desactualizado) && <div className="space-y-2">
            <Texto className="text-sm text-[#64766A]">Actualiza el estado del riego antes de enviar otra orden.</Texto>
            <Boton type="button" variante="verde" disabled={control.accion !== null} onClick={() => { void control.revisar() }}>Revisar solicitud y estado</Boton>
        </div>}

        <VentanaFlotante id="conflicto" abierta={conflicto !== null} titulo={conflicto === 'riego-abierto' ? 'Riego en curso' : 'Riego automático activo'}
            bloquearCierre={control.accion === 'detener'} onCerrar={() => setConflicto(null)}>
            <Texto className="mt-3 text-sm text-[#64766A]">
                {conflicto === 'riego-abierto'
                    ? 'Para cambiar la configuración del riego automático, primero debes detener el riego en curso.'
                    : 'Para iniciar el riego manual, primero debes desactivar el riego automático.'}
            </Texto>
            <div className="mt-5 flex gap-3">
                <Boton autoFocus type="button" disabled={control.accion === 'detener'} onClick={() => setConflicto(null)} className={`${estiloVentana} border`}>Entendido</Boton>
                {conflicto === 'riego-abierto'
                    ? <Boton type="button" disabled={control.accion !== null || control.deteniendo || control.soloLectura} onClick={() => { void control.detener().then(() => setConflicto(null)) }} className={`${estiloVentana} bg-red-700 text-white`}>
                        {control.accion === 'detener' ? 'Deteniendo…' : 'Detener riego'}
                    </Boton>
                    : <Boton type="button" disabled={control.soloLectura} onClick={() => { setConflicto(null); desactivar() }} className={`${estiloVentana} bg-red-700 text-white`}>Desactivar automático</Boton>}
            </div>
        </VentanaFlotante>

        <VentanaFlotante id="aviso-estado" abierta={avisoAbierto} titulo="Riego no disponible" onCerrar={() => setAvisoAbierto(false)}>
            <Texto className="mt-3 text-sm text-[#64766A]">{textoBloqueo}</Texto>
            <Boton autoFocus type="button" onClick={() => setAvisoAbierto(false)} className={`${estiloVentana} mt-5 w-full bg-[#2F704B] text-white`}>Entendido</Boton>
        </VentanaFlotante>

        <VentanaFlotante id="guardado" abierta={control.guardadoAbierto} titulo="Configuración guardada" onCerrar={control.cerrarGuardado}>
            <Texto className="mt-3 text-sm text-[#64766A]">
                {config?.habilitada
                    ? `Se regará durante ${config.duracionMinutos} min cuando la humedad del suelo baje de ${config.humedadMinima} %.`
                    : 'La configuración se guardó. El riego automático sigue desactivado.'}
            </Texto>
            <Boton autoFocus type="button" onClick={control.cerrarGuardado} className={`${estiloVentana} mt-5 w-full bg-[#2F704B] text-white`}>Aceptar</Boton>
        </VentanaFlotante>

        <VentanaFlotante id="desactivar-auto" abierta={confirmando} titulo="¿Desactivar riego automático?" bloquearCierre={control.accion === 'habilitar'} onCerrar={() => setConfirmando(false)}>
            <Texto className="mt-3 text-sm text-[#64766A]">Se dejará de regar por humedad. La configuración se conserva y podrás activarla de nuevo.</Texto>
            <div className="mt-5 flex gap-3">
                <Boton autoFocus type="button" disabled={control.accion === 'habilitar'} onClick={() => setConfirmando(false)} className={`${estiloVentana} border`}>Volver</Boton>
                <Boton type="button" disabled={control.accion !== null} onClick={() => { void control.cambiarHabilitacion(false).then(() => setConfirmando(false)) }} className={`${estiloVentana} bg-red-700 text-white`}>
                    {control.accion === 'habilitar' ? 'Desactivando…' : 'Sí, desactivar'}
                </Boton>
            </div>
        </VentanaFlotante>
    </div>
}
