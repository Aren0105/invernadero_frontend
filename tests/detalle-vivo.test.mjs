import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'

test('Detalle en vivo: inicio automático, recuperación y limpieza', async (t) => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  t.after(() => vite.close())
  const { crearGestorDetalleVivo } = await vite.ssrLoadModule('/src/services/gestorDetalleVivo.ts')
  const sensor = { id: '9', controladorId: '7', tipo: 'HumedadSuelo', unidad: '%', conexion: 'Conectado' }
  const historica = { valor: 30, fechaHora: '2026-11-01T12:00:00Z' }

  /** Simula gestores y un planificador para verificar carreras sin equipos ni esperas reales. */
  function entorno(inventario = { invernaderoId: '2', controladorId: '7', sensores: [sensor] }) {
    let remoto = inventario
    const canales = []
    const pendientes = new Set()
    const signals = []
    const gestor = crearGestorDetalleVivo({
      iniciales: inventario.sensores.map((sensor) => ({ sensor, lectura: historica, error: '' })),
      inventario, errorInicial: '',
      consultar: async (signal) => { signals.push(signal); return remoto },
      programar(accion, ms) {
        assert.equal(ms, 15000)
        pendientes.add(accion)
        return () => pendientes.delete(accion)
      },
      crear(sensor) {
        let estado = { fase: 'listo', lecturas: [] }
        const oyentes = new Set()
        const canal = {
          sensor, inicios: 0, cerrado: false,
          obtenerEstado: () => estado,
          suscribir(fn) { oyentes.add(fn); return () => oyentes.delete(fn) },
          async iniciar(intervalo) {
            assert.equal(intervalo, 1000)
            if (['conectando', 'solicitando', 'activo'].includes(estado.fase)) return
            canal.inicios++
            canal.emitir({ fase: 'conectando', lecturas: [] })
          },
          emitir(nuevo) { estado = { ...estado, ...nuevo }; oyentes.forEach((fn) => fn()) },
          cerrar() { canal.cerrado = true },
          oyentes,
        }
        canales.push(canal)
        return canal
      },
    })
    return {
      gestor, canales, pendientes, signals,
      remoto(nuevo) { remoto = nuevo },
      async paso() {
        for (const accion of [...pendientes]) { pendientes.delete(accion); accion() }
        await new Promise((resolve) => setImmediate(resolve))
      },
    }
  }

  await t.test('espera lecturas reales, vuelve al respaldo al caer y reintenta sin duplicar canales', async () => {
    const e = entorno()
    assert.equal(e.canales.length, 0)
    e.gestor.iniciar(); e.gestor.iniciar()
    await e.paso()
    assert.equal(e.canales.length, 1)
    assert.equal(e.canales[0].inicios, 1)
    e.canales[0].emitir({ fase: 'activo' })
    assert.equal(e.gestor.obtenerEstado().enVivo, false)
    e.canales[0].emitir({ lecturas: [{ valor: 45, fechaHora: '2026-12-01T12:00:00Z' }] })
    assert.equal(e.gestor.obtenerEstado().enVivo, true)
    assert.equal(e.gestor.obtenerEstado().mediciones[0].lectura.valor, 45)
    e.canales[0].emitir({ fase: 'desconectado' })
    assert.equal(e.gestor.obtenerEstado().enVivo, false)
    assert.equal(e.gestor.obtenerEstado().mediciones[0].lectura.valor, 45)
    assert.match(e.gestor.obtenerEstado().aviso, /últimas lecturas/)
    await e.paso()
    await e.paso()
    assert.equal(e.canales[0].inicios, 2)
    e.gestor.cerrar()
    assert.equal(e.pendientes.size, 0)
    assert.equal(e.canales[0].oyentes.size, 0)
    assert.ok(e.signals.at(-1).aborted)
  })

  await t.test('detecta reconexión por inventario y elimina sensores retirados', async () => {
    const e = entorno({ invernaderoId: '2', controladorId: '7', sensores: [{ ...sensor, conexion: 'Desconectado' }] })
    e.gestor.iniciar()
    await e.paso()
    assert.equal(e.canales.length, 0)
    assert.equal(e.gestor.obtenerEstado().desconectado, true)
    e.remoto({ invernaderoId: '2', controladorId: '7', sensores: [sensor] })
    await e.paso()
    assert.equal(e.canales.length, 1)
    e.remoto({ invernaderoId: '2', controladorId: null, sensores: [] })
    await e.paso()
    assert.equal(e.canales[0].cerrado, true)
    assert.equal(e.gestor.obtenerEstado().mediciones.length, 0)
    e.gestor.cerrar()
  })

  await t.test('no mezcla históricos con actuales y permite los cuatro sensores', async () => {
    const sensores = ['HumedadSuelo', 'Temperatura', 'HumedadAmbiental', 'NivelAgua'].map((tipo, i) => ({ ...sensor, tipo, id: String(i + 1) }))
    const e = entorno({ invernaderoId: '2', controladorId: '7', sensores })
    e.gestor.iniciar()
    await e.paso()
    assert.equal(e.canales.length, 4)
    e.canales[0].emitir({ fase: 'activo', lecturas: [{ valor: 0, fechaHora: '2026-12-01T12:00:00Z' }] })
    assert.equal(e.gestor.obtenerEstado().enVivo, true)
    assert.equal(e.gestor.obtenerEstado().mediciones[0].lectura.valor, 0)
    assert.ok(e.gestor.obtenerEstado().mediciones.slice(1).every(({ lectura }) => lectura === null))
    for (const canal of e.canales.slice(1)) canal.emitir({ fase: 'activo', lecturas: [{ valor: 20, fechaHora: '2026-12-01T12:00:00Z' }] })
    const estado = e.gestor.obtenerEstado()
    assert.equal(estado.enVivo, true)
    assert.equal(estado.mediciones[0].lectura.valor, 0)
    assert.ok(estado.mediciones.every(({ lectura }) => lectura !== null))
    e.gestor.cerrar()
    e.gestor.iniciar()
    await e.paso()
    assert.equal(e.canales.length, 8)
    e.gestor.cerrar()
  })

  await t.test('publica cada sensor al recibir su lectura sin esperar a los demás', async () => {
    const sensores = ['HumedadSuelo', 'Temperatura', 'NivelAgua'].map((tipo, i) => ({ ...sensor, tipo, id: String(i + 1) }))
    const e = entorno({ invernaderoId: '2', controladorId: '7', sensores })
    e.gestor.iniciar()
    assert.deepEqual(e.canales.map((c) => c.inicios), [1, 1, 1])
    e.canales[0].emitir({ fase: 'activo', lecturas: [{ valor: 40, fechaHora: '2026-12-01T12:00:00Z' }] })
    assert.equal(e.gestor.obtenerEstado().mediciones[0].lectura.valor, 40)
    assert.ok(e.gestor.obtenerEstado().mediciones.slice(1).every(({ lectura }) => lectura === null))
    for (const canal of e.canales.slice(1)) canal.emitir({ fase: 'activo', lecturas: [{ valor: 20, fechaHora: '2026-12-01T12:00:00Z' }] })
    assert.ok(e.gestor.obtenerEstado().mediciones.every(({ lectura }) => lectura !== null))
    e.gestor.cerrar()
  })

  await t.test('conserva cada lectura viva al caer y reconectar, y descarta valores de sensores retirados', async () => {
    const sensores = [sensor, { ...sensor, id: '10', tipo: 'HumedadAmbiental' }]
    const e = entorno({ invernaderoId: '2', controladorId: '7', sensores })
    e.gestor.iniciar()
    await e.paso()
    e.canales[0].emitir({ fase: 'activo', lecturas: [{ valor: 0, fechaHora: '2026-12-01T12:00:00Z' }] })
    await e.paso()
    e.canales[1].emitir({ fase: 'activo', lecturas: [{ valor: 81, fechaHora: '2026-12-01T12:00:00Z' }] })
    e.canales[0].emitir({ fase: 'desconectado' })
    e.canales[1].emitir({ fase: 'desconectado' })
    assert.equal(e.gestor.obtenerEstado().enVivo, false)
    assert.deepEqual(e.gestor.obtenerEstado().mediciones.map(({ lectura }) => lectura.valor), [0, 81])
    assert.match(e.gestor.obtenerEstado().aviso, /no se están actualizando/)
    await e.paso(); await e.paso()
    assert.deepEqual(e.gestor.obtenerEstado().mediciones.map(({ lectura }) => lectura.valor), [0, 81])
    e.canales[0].emitir({ fase: 'activo', lecturas: [{ valor: 12, fechaHora: '2026-12-01T12:01:00Z' }] })
    assert.equal(e.gestor.obtenerEstado().mediciones[0].lectura.valor, 12)
    e.remoto({ invernaderoId: '2', controladorId: null, sensores: [] })
    await e.paso()
    assert.equal(e.gestor.obtenerEstado().mediciones.length, 0)
    e.gestor.cerrar()
  })

  await t.test('la selección filtra el inventario real y crea un solo canal', async () => {
    const { inventarioDelTipo } = await vite.ssrLoadModule('/src/types/historial.ts')
    const completo = { invernaderoId: '2', controladorId: '7', sensores: ['HumedadSuelo', 'Temperatura', 'HumedadAmbiental', 'NivelAgua'].map((tipo, i) => ({ ...sensor, tipo, id: String(i + 1) })) }
    const filtrado = inventarioDelTipo(completo, 'Temperatura')
    assert.equal(completo.sensores.length, 4)
    const e = entorno(filtrado)
    e.gestor.iniciar()
    await e.paso()
    assert.equal(e.canales.length, 1)
    assert.equal(e.canales[0].sensor.tipo, 'Temperatura')
    e.gestor.cerrar()
    assert.equal(e.canales[0].cerrado, true)
    assert.equal(e.pendientes.size, 0)
    assert.equal(inventarioDelTipo({ ...completo, sensores: [] }, 'Temperatura').sensores.length, 0)
  })

  await t.test('ignora inventarios tardíos al abandonar la pantalla', async () => {
    let resolver
    const gestor = crearGestorDetalleVivo({
      iniciales: [], inventario: null, errorInicial: '',
      consultar: () => new Promise((resolve) => { resolver = resolve }),
      crear() { assert.fail('No debe crear un canal después del cierre') },
      programar() { assert.fail('No debe programar después del cierre') },
    })
    gestor.iniciar(); gestor.cerrar()
    resolver({ invernaderoId: '2', controladorId: '7', sensores: [sensor] })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(gestor.obtenerEstado().enVivo, false)
  })
})
