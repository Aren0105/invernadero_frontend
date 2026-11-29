import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'

/** Contrato de ejemplo del servidor para verificar el consumo HTTP sin credenciales reales. */
const notificacion = {
  id: '9007199254740993',
  sensorId: '4',
  sensorType: 'Temperatura',
  sensorUnit: '°C',
  controllerId: '3',
  greenhouseId: '2',
  greenhouseName: 'Invernadero Norte',
  type: 'SobreLimiteMaximo',
  detectedValue: 34,
  minLimit: 15,
  maxLimit: 30,
  status: 'Pendiente',
  generatedAt: '2026-11-28T19:35:00.000Z',
  attendedAt: null,
  attendedBy: null,
  resolvedAt: null,
  resolvedBy: null,
}

test('Notificaciones: consumo de rutas autenticadas y proyección del contrato', async (t) => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  t.after(() => vite.close())
  const { crearServicioNotificaciones } = await vite.ssrLoadModule('/src/services/notificaciones.ts')

  await t.test('consulta la lista y presenta estado, magnitud, umbral y resumen del servidor', async () => {
    const rutas = []
    const servicio = crearServicioNotificaciones(async (ruta) => {
      rutas.push(ruta)
      return Response.json({
        items: [notificacion],
        nextBeforeId: null,
        summary: { pending: 1, attended: 0, resolved: 2 },
      })
    })
    const resultado = await servicio.listar()
    assert.deepEqual(rutas, ['/notifications'])
    assert.deepEqual(resultado.summary, { pending: 1, attended: 0, resolved: 2 })
    assert.equal(resultado.items[0].id, notificacion.id)
    assert.equal(resultado.items[0].sensor, 'Temperatura')
    assert.equal(resultado.items[0].valor, '34 °C')
    assert.equal(resultado.items[0].umbral, '30 °C')
    assert.equal(resultado.items[0].estado, 'Pendiente')
  })

  await t.test('consulta el detalle por id numérico grande sin perder precisión', async () => {
    const rutas = []
    const servicio = crearServicioNotificaciones(async (ruta) => {
      rutas.push(ruta)
      return Response.json(notificacion)
    })
    const detalle = await servicio.detalle(notificacion.id)
    assert.deepEqual(rutas, [`/notifications/${notificacion.id}`])
    assert.equal(detalle.id, notificacion.id)
  })

  await t.test('rechaza identificadores inválidos y respuestas que no respetan el contrato', async () => {
    const servicio = crearServicioNotificaciones(async () => Response.json(notificacion))
    assert.throws(() => servicio.detalle('temperatura-alta'), /identificador.*no es válido/i)
    await assert.rejects(crearServicioNotificaciones(async () => Response.json({
      items: [{ ...notificacion, status: 'Activa' }],
      nextBeforeId: null,
      summary: { pending: 0, attended: 0, resolved: 0 },
    })).listar())
  })
})

test('Notificaciones en vivo: suscripción, actualización y ciclo de sesión', async (t) => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  t.after(() => vite.close())
  const { crearEscuchaNotificacionesEnVivo } = await vite.ssrLoadModule('/src/services/notificaciones.ts')
  let estadoSesion = 'autenticada'
  const oyentesSesion = new Set()
  const canales = []
  const estados = []
  let actualizaciones = 0

  const detener = crearEscuchaNotificacionesEnVivo({
    estadoSesion: () => estadoSesion,
    suscribirSesion(oyente) {
      oyentesSesion.add(oyente)
      return () => oyentesSesion.delete(oyente)
    },
    async acceder() {
      return { token: 'token-de-prueba' }
    },
    crearSocket(autenticar) {
      const eventos = new Map()
      const canal = {
        autenticar,
        conectado: false,
        on(evento, oyente) { eventos.set(evento, oyente) },
        connect() { canal.conectado = true; eventos.get('connect')?.() },
        disconnect() { canal.conectado = false },
        removeAllListeners() { eventos.clear() },
        emitir(evento) { eventos.get(evento)?.() },
      }
      canales.push(canal)
      return canal
    },
  })(() => { actualizaciones++ }, (estado) => estados.push(estado))

  await new Promise((resolver) => setImmediate(resolver))
  assert.equal(canales.length, 1)
  assert.equal(actualizaciones, 1, 'se sincroniza la lista al conectar para cubrir eventos durante la carga inicial')
  assert.ok(estados.includes('conectado'))
  let credenciales
  canales[0].autenticar((datos) => { credenciales = datos })
  await new Promise((resolver) => setImmediate(resolver))
  assert.deepEqual(credenciales, { token: 'token-de-prueba' })

  canales[0].emitir('notification.created')
  canales[0].emitir('notification.updated')
  assert.equal(actualizaciones, 3)

  oyentesSesion.forEach((oyente) => oyente())
  await new Promise((resolver) => setImmediate(resolver))
  assert.equal(canales.length, 2, 'renueva el canal cuando cambia la sesión')
  assert.equal(canales[0].conectado, false)

  estadoSesion = 'anonima'
  oyentesSesion.forEach((oyente) => oyente())
  assert.equal(canales[1].conectado, false)
  assert.ok(estados.includes('desconectado'))
  detener()
  assert.equal(oyentesSesion.size, 0)
})
