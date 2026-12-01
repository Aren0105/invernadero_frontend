import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/** Simula las respuestas públicas del servidor sin usar controladores ni cuentas reales. */
const uuid = '3d819f26-6ef5-4a19-9fa6-eb8120a6f902'
const historial = (items = []) => ({ greenhouseId: '7', filters: { from: null, to: null, mode: null }, pagination: { page: 1, limit: 1, total: String(items.length), hasNext: false }, items })
const fila = (extras = {}) => ({ id: '12', startedAt: '2026-11-29T10:30:00.000000', endedAt: null, mode: 'Manual', status: 'EnEjecucion', durationSeconds: null, user: null, ...extras })
const configuracion = (extras = {}) => ({ id: '1', humidityThreshold: 20, durationMinutes: 5, enabled: true, armed: true, ...extras })
const automatico = (config = null, operationMode = 'Manual') => ({ greenhouseId: '7', operationMode, configuration: config })
const ejecucion = (extras = {}) => ({ id: '12', greenhouseId: '7', requestId: uuid, status: 'Solicitado', durationMinutes: 30, ...extras })

test('Control de riego', async (t) => {
    const servidor = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
    t.after(() => servidor.close())
    const { crearServicioRiego } = await servidor.ssrLoadModule('/src/services/riego.ts')
    const { validarDuracion, validarHumedad, validarAutomatico, duracionMaxima } = await servidor.ssrLoadModule('/src/utils/riego.ts')
    const { operacionAbierta, estadoBomba } = await servidor.ssrLoadModule('/src/types/riego.ts')

    await t.test('consulta la última ejecución del historial con límite 1', async () => {
        const servicio = crearServicioRiego(async (ruta) => {
            assert.equal(ruta, '/greenhouses/7/irrigation-history?limit=1&page=1')
            return Response.json(historial([fila()]))
        })
        assert.deepEqual(await servicio.consultarOperacion('7'), { id: '12', modo: 'Manual', estado: 'EnEjecucion' })
        const vacio = crearServicioRiego(async () => Response.json(historial([])))
        assert.equal(await vacio.consultarOperacion('7'), null)
    })

    await t.test('rechaza identificadores inválidos y respuestas de otro invernadero', async () => {
        let llamadas = 0
        const servicio = crearServicioRiego(async () => { llamadas++; return Response.json({ ...historial([fila()]), greenhouseId: '8' }) })
        await assert.rejects(async () => servicio.consultarOperacion('../perfil'), /identificador/)
        assert.equal(llamadas, 0)
        await assert.rejects(servicio.consultarOperacion('7'), /no es válida/)
        for (const estado of ['Inventado', 5]) {
            await assert.rejects(crearServicioRiego(async () => Response.json(historial([fila({ status: estado })]))).consultarOperacion('7'))
        }
    })

    await t.test('reúne modo, configuración, última ejecución y controlador', async () => {
        const servicio = crearServicioRiego(async (ruta) => {
            if (ruta === '/greenhouses/7/irrigation/automatic') return Response.json(automatico(configuracion({ humidityThreshold: '20.50' }), 'Automatico'))
            if (ruta === '/greenhouses/7/irrigation-history?limit=1&page=1') return Response.json(historial([fila({ mode: 'Automatico', status: 'Finalizado' })]))
            if (ruta === '/greenhouses/7/sensors') return Response.json({ greenhouseId: '7', controllerId: '3', items: [] })
            return new Response(null, { status: 404 })
        })
        const estado = await servicio.consultar('7')
        assert.equal(estado.modo, 'Automatico')
        assert.deepEqual(estado.automatico, { humedadMinima: 20.5, duracionMinutos: 5, habilitada: true, armada: true })
        assert.deepEqual(estado.operacion, { id: '12', modo: 'Automatico', estado: 'Finalizado' })
        assert.equal(estado.controladorId, '3')
    })

    await t.test('configuración inexistente y sin controlador se representan como null', async () => {
        const servicio = crearServicioRiego(async (ruta) => {
            if (ruta.endsWith('/automatic')) return Response.json(automatico(null))
            if (ruta.endsWith('/sensors')) return Response.json({ greenhouseId: '7', controllerId: null, items: [] })
            return Response.json(historial([]))
        })
        const estado = await servicio.consultar('7')
        assert.equal(estado.automatico, null)
        assert.equal(estado.operacion, null)
        assert.equal(estado.controladorId, null)
    })

    await t.test('inicia el riego manual por controlador con UUID y duración, y acepta 202', async () => {
        const servicio = crearServicioRiego(async (ruta, opciones) => {
            assert.equal(ruta, '/controllers/3/irrigation/manual')
            assert.equal(opciones.method, 'POST')
            assert.deepEqual(JSON.parse(opciones.body), { requestId: uuid, durationMinutes: 30 })
            return Response.json(ejecucion(), { status: 202 })
        })
        assert.deepEqual(await servicio.iniciarManual('7', '3', 30, uuid), { id: '12', modo: 'Manual', estado: 'Solicitado' })
    })

    await t.test('genera un UUID v4 nuevo por operación cuando no se indica', async () => {
        const enviados = []
        const servicio = crearServicioRiego(async (_, opciones) => {
            const cuerpo = JSON.parse(opciones.body)
            enviados.push(cuerpo.requestId)
            return Response.json(ejecucion({ requestId: cuerpo.requestId }), { status: 202 })
        })
        await servicio.iniciarManual('7', '3', 30)
        await servicio.iniciarManual('7', '3', 30)
        assert.match(enviados[0], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        assert.notEqual(enviados[0], enviados[1])
    })

    await t.test('rechaza duraciones fuera de 1 a 30 y respuestas que no corresponden, sin reenviar', async () => {
        let llamadas = 0
        const servicio = crearServicioRiego(async () => { llamadas++; return Response.json(ejecucion({ requestId: 'otro' }), { status: 202 }) })
        for (const minutos of [0, 31, 1.5, NaN]) await assert.rejects(async () => servicio.iniciarManual('7', '3', minutos, uuid), /duración/)
        assert.equal(llamadas, 0)
        await assert.rejects(servicio.iniciarManual('7', '3', 30, uuid), (error) => error.resultado === 'confirmada')
        assert.equal(llamadas, 1)
    })

    await t.test('detiene un riego manual por controlador y uno automático por invernadero', async () => {
        const manual = crearServicioRiego(async (ruta, opciones) => {
            assert.equal(ruta, '/controllers/3/irrigation/manual/12/stop')
            assert.equal(opciones.method, 'POST')
            assert.equal(opciones.body, undefined)
            return Response.json(ejecucion({ status: 'EnEjecucion' }), { status: 202 })
        })
        assert.equal((await manual.detener('7', '3', { id: '12', modo: 'Manual', estado: 'EnEjecucion' })).estado, 'EnEjecucion')
        const auto = crearServicioRiego(async (ruta, opciones) => {
            assert.equal(ruta, '/greenhouses/7/irrigation/automatic/executions/12/stop')
            assert.equal(opciones.method, 'POST')
            return Response.json(ejecucion({ status: 'Cancelado' }), { status: 202 })
        })
        assert.deepEqual(await auto.detener('7', null, { id: '12', modo: 'Automatico', estado: 'EnEjecucion' }), { id: '12', modo: 'Automatico', estado: 'Cancelado' })
    })

    await t.test('detener exige controlador para el manual y la misma ejecución en la respuesta', async () => {
        let llamadas = 0
        const servicio = crearServicioRiego(async () => { llamadas++; return Response.json(ejecucion({ id: '99' }), { status: 202 }) })
        await assert.rejects(servicio.detener('7', null, { id: '12', modo: 'Manual', estado: 'EnEjecucion' }), /controlador/)
        assert.equal(llamadas, 0)
        await assert.rejects(servicio.detener('7', '3', { id: '12', modo: 'Manual', estado: 'EnEjecucion' }), (error) => error.resultado === 'confirmada')
    })

    await t.test('guarda la configuración automática con PUT y exige la misma confirmación', async () => {
        const servicio = crearServicioRiego(async (ruta, opciones) => {
            assert.equal(ruta, '/greenhouses/7/irrigation/automatic')
            assert.equal(opciones.method, 'PUT')
            assert.deepEqual(JSON.parse(opciones.body), { humidityThreshold: 20, durationMinutes: 5, enabled: true })
            return Response.json(automatico(configuracion(), 'Automatico'))
        })
        const respuesta = await servicio.guardarAutomatico('7', { humedadMinima: 20, duracionMinutos: 5, habilitada: true })
        assert.equal(respuesta.modo, 'Automatico')
        assert.equal(respuesta.automatico.habilitada, true)
        const distinta = crearServicioRiego(async () => Response.json(automatico(configuracion({ enabled: false }))))
        await assert.rejects(distinta.guardarAutomatico('7', { humedadMinima: 20, duracionMinutos: 5, habilitada: true }), (error) => error.resultado === 'confirmada')
    })

    await t.test('desactivar conserva los valores y solo cambia enabled', async () => {
        const servicio = crearServicioRiego(async (_, opciones) => {
            assert.deepEqual(JSON.parse(opciones.body), { humidityThreshold: 20, durationMinutes: 5, enabled: false })
            return Response.json(automatico(configuracion({ enabled: false }), 'Manual'))
        })
        const respuesta = await servicio.guardarAutomatico('7', { humedadMinima: 20, duracionMinutos: 5, habilitada: false })
        assert.equal(respuesta.modo, 'Manual')
        assert.deepEqual(respuesta.automatico, { humedadMinima: 20, duracionMinutos: 5, habilitada: false, armada: true })
    })

    await t.test('rechaza configuraciones inválidas antes de enviar', async () => {
        let llamadas = 0
        const servicio = crearServicioRiego(async () => { llamadas++; return Response.json(automatico(configuracion())) })
        for (const valores of [{ humedadMinima: -1, duracionMinutos: 5 }, { humedadMinima: 101, duracionMinutos: 5 }, { humedadMinima: 20, duracionMinutos: 0 }, { humedadMinima: 20, duracionMinutos: 31 }, { humedadMinima: 20, duracionMinutos: 2.5 }]) {
            await assert.rejects(async () => servicio.guardarAutomatico('7', { ...valores, habilitada: true }), /configuración/)
        }
        assert.equal(llamadas, 0)
    })

    await t.test('las órdenes no se reenvían ante respuestas perdidas o 5xx', async () => {
        for (const responder of [() => { throw new TypeError('Red caída') }, () => new Response(null, { status: 500 })]) {
            let llamadas = 0
            const servicio = crearServicioRiego(async () => { llamadas++; return responder() })
            await assert.rejects(servicio.iniciarManual('7', '3', 30, uuid), (error) => error.resultado === 'incierta')
            await assert.rejects(servicio.detener('7', '3', { id: '12', modo: 'Manual', estado: 'EnEjecucion' }), (error) => error.resultado === 'incierta')
            await assert.rejects(servicio.guardarAutomatico('7', { humedadMinima: 20, duracionMinutos: 5, habilitada: true }), (error) => error.resultado === 'incierta')
            assert.equal(llamadas, 3)
        }
    })

    await t.test('traduce los rechazos conocidos sin exponer mensajes internos', async () => {
        const rechazo = (status) => crearServicioRiego(async () => Response.json({ message: 'detalle interno' }, { status }))
        await assert.rejects(rechazo(409).iniciarManual('7', '3', 30, uuid), (error) => error.status === 409 && error.resultado === 'rechazada' && /activo/.test(error.message) && !error.message.includes('interno'))
        await assert.rejects(rechazo(503).iniciarManual('7', '3', 30, uuid), (error) => error.status === 503 && error.resultado === 'incierta' && /confirmar/.test(error.message))
        await assert.rejects(rechazo(403).detener('7', '3', { id: '12', modo: 'Manual', estado: 'EnEjecucion' }), (error) => /administrador/.test(error.message))
        await assert.rejects(rechazo(409).guardarAutomatico('7', { humedadMinima: 20, duracionMinutos: 5, habilitada: true }), (error) => /sensor de humedad/.test(error.message))
    })

    await t.test('valida duración de 1 a 30 minutos', () => {
        assert.equal(duracionMaxima, 30)
        for (const texto of ['1', '15', '30']) assert.equal(validarDuracion(texto), null, texto)
        for (const texto of ['', '  ', '0', '-3', '1.5', 'abc', '31']) assert.notEqual(validarDuracion(texto), null, texto)
    })

    await t.test('valida humedad de 0 a 100 y agrupa los errores del automático', () => {
        for (const texto of ['0', '30', '100', '45.5']) assert.equal(validarHumedad(texto), null, texto)
        for (const texto of ['', '-1', '100.01', '101', 'x', '1.234']) assert.notEqual(validarHumedad(texto), null, texto)
        assert.deepEqual(validarAutomatico('30', '10'), {})
        assert.deepEqual(Object.keys(validarAutomatico('', '0')).sort(), ['duracion', 'humedad'])
    })

    await t.test('deriva la bomba de la ejecución y detecta operaciones abiertas', () => {
        const operacion = (estado) => ({ id: '1', modo: 'Manual', estado })
        assert.equal(estadoBomba(null), 'Desconocida')
        assert.equal(estadoBomba(operacion('EnEjecucion')), 'Encendida')
        assert.equal(estadoBomba(operacion('Solicitado')), 'Pendiente')
        assert.equal(estadoBomba(operacion('Desconocido')), 'Desconocida')
        for (const estado of ['Finalizado', 'Cancelado', 'Rechazado']) assert.equal(estadoBomba(operacion(estado)), 'Apagada', estado)
        for (const estado of ['Solicitado', 'EnEjecucion', 'Desconocido']) assert.equal(operacionAbierta(operacion(estado)), true, estado)
        for (const estado of ['Finalizado', 'Cancelado', 'Rechazado']) assert.equal(operacionAbierta(operacion(estado)), false, estado)
        assert.equal(operacionAbierta(null), false)
    })
    await t.test('consulta la ejecución concreta para reconciliar pendientes, sin enviar órdenes', async () => {
        const rutas = []
        const servicio = crearServicioRiego(async (ruta, opciones) => {
            assert.equal(opciones.method, undefined)
            rutas.push(ruta)
            if (ruta.endsWith('/automatic')) return Response.json(automatico(null))
            if (ruta.endsWith('/sensors')) return Response.json({ greenhouseId: '7', controllerId: '3', items: [] })
            if (ruta.includes('irrigation-history')) return Response.json(historial([fila({ status: 'Solicitado' })]))
            assert.equal(ruta, '/controllers/3/irrigation/manual/12')
            return Response.json(ejecucion({ status: 'Desconocido' }))
        })
        const actual = await servicio.consultar('7', undefined, true)
        assert.equal(actual.operacion.estado, 'Desconocido')
        assert.equal(estadoBomba(actual.operacion), 'Desconocida')
        assert.ok(rutas.includes('/controllers/3/irrigation/manual/12'))
        rutas.length = 0
        await servicio.consultar('7', undefined, false)
        assert.ok(!rutas.some((ruta) => ruta.startsWith('/controllers/')))
    })

    await t.test('consulta estados automáticos por invernadero y rechaza ejecuciones cruzadas', async () => {
        const operacion = { id: '12', modo: 'Automatico', estado: 'EnEjecucion' }
        const servicio = crearServicioRiego(async (ruta) => {
            assert.equal(ruta, '/greenhouses/7/irrigation/automatic/executions/12')
            return Response.json(ejecucion({ status: 'Finalizado' }))
        })
        assert.equal((await servicio.consultarEjecucion('7', null, operacion)).estado, 'Finalizado')
        const ajena = crearServicioRiego(async () => Response.json(ejecucion({ id: '99' })))
        await assert.rejects(ajena.consultarEjecucion('7', null, operacion))
    })

    await t.test('rechaza precisión, tipos, inventario y modo de respuesta incompatibles con el contrato', async () => {
        let llamadas = 0
        const servicio = crearServicioRiego(async () => { llamadas++; return Response.json(automatico(configuracion())) })
        for (const valores of [
            { humedadMinima: 20.001, duracionMinutos: 5, habilitada: true },
            { humedadMinima: 20, duracionMinutos: 5, habilitada: 'true' },
        ]) await assert.rejects(servicio.guardarAutomatico('7', valores))
        await assert.rejects(servicio.iniciarManual('7', '3', 5, 'uuid-inválido'))
        assert.equal(llamadas, 0)
        await assert.rejects(crearServicioRiego(async () => Response.json(automatico(configuracion(), 'Manual')))
            .guardarAutomatico('7', { humedadMinima: 20, duracionMinutos: 5, habilitada: true }))
        const ajeno = crearServicioRiego(async (ruta) => {
            if (ruta.endsWith('/automatic')) return Response.json(automatico(null))
            if (ruta.endsWith('/sensors')) return Response.json({ greenhouseId: '8', controllerId: '3' })
            return Response.json(historial([]))
        })
        await assert.rejects(ajeno.consultar('7'))
    })

    await t.test('un inicio incierto conserva su identidad incluso al reconstruir el coordinador', async () => {
        const { crearInicioManualPendiente } = await servidor.ssrLoadModule('/src/services/inicioManualPendiente.ts')
        let almacenado = null
        let incierto = true
        const solicitudes = []
        const servicio = crearServicioRiego(async (_, opciones) => {
            const cuerpo = JSON.parse(opciones.body)
            solicitudes.push(cuerpo)
            if (incierto) throw new TypeError('Respuesta perdida')
            return Response.json(ejecucion({ requestId: cuerpo.requestId, durationMinutes: cuerpo.durationMinutes }), { status: 202 })
        })
        const dependencias = {
            leer: () => almacenado, guardar: (valor) => { almacenado = valor }, borrar: () => { almacenado = null },
            enviar: (controlador, minutos, requestId) => servicio.iniciarManual('7', controlador, minutos, requestId),
        }
        const primero = crearInicioManualPendiente(dependencias)
        await assert.rejects(primero.iniciar('3', 5))
        assert.ok(primero.pendiente())
        const reconstruido = crearInicioManualPendiente(dependencias)
        await assert.rejects(reconstruido.iniciar('3', 10), /anterior/)
        assert.equal(solicitudes.length, 1)
        incierto = false
        assert.equal((await reconstruido.recuperar()).estado, 'Solicitado')
        assert.deepEqual(solicitudes[0], solicitudes[1])
        assert.equal(reconstruido.pendiente(), false)
    })

    await t.test('un rechazo definitivo libera la solicitud y almacenamiento fallido impide enviar', async () => {
        const { crearInicioManualPendiente } = await servidor.ssrLoadModule('/src/services/inicioManualPendiente.ts')
        let almacenado = null
        let llamadas = 0
        const servicio = crearServicioRiego(async () => { llamadas++; return new Response(null, { status: 409 }) })
        const dependencias = {
            leer: () => almacenado, guardar: (valor) => { almacenado = valor }, borrar: () => { almacenado = null },
            enviar: (controlador, minutos, requestId) => servicio.iniciarManual('7', controlador, minutos, requestId),
        }
        const inicio = crearInicioManualPendiente(dependencias)
        await assert.rejects(inicio.iniciar('3', 5))
        assert.equal(inicio.pendiente(), false)
        const bloqueado = crearInicioManualPendiente({ ...dependencias, guardar() { throw new Error('Almacenamiento no disponible') } })
        await assert.rejects(bloqueado.iniciar('3', 5))
        assert.equal(llamadas, 1)
    })

    await t.test('un resultado tardío de otra visita no borra una solicitud más nueva', async () => {
        const { crearInicioManualPendiente } = await servidor.ssrLoadModule('/src/services/inicioManualPendiente.ts')
        let almacenado = null
        let resolver
        const inicio = crearInicioManualPendiente({
            leer: () => almacenado, guardar: (valor) => { almacenado = valor }, borrar: () => { almacenado = null },
            enviar: () => new Promise((resolve) => { resolver = resolve }),
        })
        const pendiente = inicio.iniciar('3', 5)
        const nueva = { controladorId: '3', minutos: 10, requestId: '22222222-2222-4222-8222-222222222222' }
        almacenado = JSON.stringify(nueva)
        resolver({ id: '12', modo: 'Manual', estado: 'Solicitado' })
        await pendiente
        assert.deepEqual(JSON.parse(almacenado), nueva)
    })

    await t.test('la vista automática no activa un umbral por defecto y OPERATOR no tiene controles de escritura', async () => {
        const { default: RiegoAutomatico } = await servidor.ssrLoadModule('/src/pages/ControlRiego/components/RiegoAutomatico.tsx')
        const props = { config: null, bloqueado: false, soloLectura: false, accion: null, hayConflicto: false,
            onConflicto() {}, onGuardar() {}, onActivar() {}, onDesactivar() {} }
        const html = renderToStaticMarkup(createElement(RiegoAutomatico, props))
        assert.match(html, /type="checkbox"/)
        assert.doesNotMatch(html, /checked=""/)
        const lectura = renderToStaticMarkup(createElement(RiegoAutomatico, { ...props, soloLectura: true }))
        assert.doesNotMatch(lectura, /<button|<input/)
        const guardada = { humedadMinima: 20, duracionMinutos: 5, habilitada: false, armada: true }
        const vista = renderToStaticMarkup(createElement(RiegoAutomatico, { ...props, config: guardada }))
        assert.match(vista, /Activar riego automático/)
        assert.doesNotMatch(vista, /Cancelar riego automático/)
    })

    await t.test('seguimiento de parada consulta hasta el cierre y cancela plazo y esperas', async () => {
        const { seguirParada } = await servidor.ssrLoadModule('/src/services/seguimientoParada.ts')
        const tareas = new Map()
        let llamadas = 0
        const recibidas = []
        seguirParada({
            consultar: async () => ({ id: '12', modo: 'Manual', estado: ++llamadas < 3 ? 'Desconocido' : 'Cancelado' }),
            recibir: (operacion) => recibidas.push(operacion.estado),
            agotado() { assert.fail('No debe vencer después de confirmar cierre') },
            programar(accion, ms) { tareas.set(accion, ms); return () => tareas.delete(accion) },
        })
        const avanzar = async () => {
            await new Promise((resolve) => setImmediate(resolve))
            const siguiente = [...tareas].find(([, ms]) => ms === 1000)
            if (siguiente) { tareas.delete(siguiente[0]); siguiente[0]() }
        }
        await avanzar(); await avanzar()
        await new Promise((resolve) => setImmediate(resolve))
        assert.deepEqual(recibidas, ['Desconocido', 'Desconocido', 'Cancelado'])
        assert.equal(tareas.size, 0)
    })

    await t.test('el plazo aborta un GET pendiente y no interpreta una respuesta tardía como cierre', async () => {
        const { seguirParada } = await servidor.ssrLoadModule('/src/services/seguimientoParada.ts')
        let vencer, resolver, signal
        let vencimientos = 0
        seguirParada({
            consultar: (s) => { signal = s; return new Promise((resolve) => { resolver = resolve }) },
            recibir() { assert.fail('No aplicar una respuesta posterior al plazo') },
            agotado() { vencimientos++ },
            programar(accion, ms) { assert.equal(ms, 5000); vencer = accion; return () => {} },
        })
        vencer()
        assert.ok(signal.aborted)
        assert.equal(vencimientos, 1)
        resolver({ id: '12', modo: 'Manual', estado: 'Cancelado' })
        await new Promise((resolve) => setImmediate(resolve))
    })


})
