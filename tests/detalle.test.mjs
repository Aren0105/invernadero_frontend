import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

test('Detalle: últimas mediciones persistidas y desconexión', async (t) => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  t.after(() => vite.close())
  const { crearServicioHistorial } = await vite.ssrLoadModule('/src/services/historial.ts')
  const { fechaLectura } = await vite.ssrLoadModule('/src/types/mediciones.ts')
  const { default: Componente } = await vite.ssrLoadModule('/src/pages/DetalleInvernadero/components/UltimasMediciones.tsx')
  const sensor = { id: '9', controladorId: '7', tipo: 'Temperatura', unidad: '°C', conexion: 'Desconectado' }
  const respuesta = { sensor: { id: '9', controllerId: '7', type: 'Temperatura', unit: '°C' }, reading: { id: '9007199254740993', value: 0, timestamp: '2025-01-01T15:00:00Z' } }
  const servicio = crearServicioHistorial(async (ruta) => {
    assert.equal(ruta, '/telemetry/sensors/9/latest')
    return Response.json(respuesta)
  })
  const lectura = await servicio.ultima(sensor)
  assert.deepEqual(lectura, { id: '9007199254740993', valor: 0, fechaHora: '2025-01-01T15:00:00Z' })
  assert.equal(await crearServicioHistorial(async () => Response.json({ ...respuesta, reading: null })).ultima(sensor), null)
  await assert.rejects(crearServicioHistorial(async () => new Response(null, { status: 403 })).ultima(sensor))
  for (const dato of [
    { ...respuesta, sensor: { ...respuesta.sensor, id: '10' } },
    { ...respuesta, reading: { ...respuesta.reading, timestamp: 'inválida' } },
    { ...respuesta, reading: { ...respuesta.reading, value: -274 } },
  ]) await assert.rejects(crearServicioHistorial(async () => Response.json(dato)).ultima(sensor))
  const html = renderToStaticMarkup(createElement(Componente, {
    mediciones: [{ sensor, lectura, error: '' }], desconectado: true, error: '',
  }))
  assert.match(html, /ÚLTIMA MEDICIÓN REGISTRADA - INVERNADERO DESCONECTADO/)
  assert.match(html, /0\s*<span class="text-xl">°C<\/span>/)
  assert.ok(!html.includes(fechaLectura(lectura.fechaHora)))
  assert.match(html, /Sensor no registrado/)
  assert.doesNotMatch(html, /ESTADO ACTUAL/)
  const vacio = renderToStaticMarkup(createElement(Componente, {
    mediciones: [{ sensor, lectura: null, error: '' }], desconectado: false, error: '',
  }))
  assert.match(vacio, /Sin mediciones registradas/)
  assert.doesNotMatch(vacio, /INVERNADERO DESCONECTADO/)
  const fallo = renderToStaticMarkup(createElement(Componente, {
    mediciones: [], desconectado: false, error: 'Error al consultar.',
  }))
  assert.match(fallo, /Error al consultar/)
  assert.doesNotMatch(fallo, /Sensor no registrado/)
  const errores = renderToStaticMarkup(createElement(Componente, {
    mediciones: [sensor, { ...sensor, id: '10', tipo: 'HumedadSuelo' }].map((sensor) => ({ sensor, lectura: null, error: 'No se pudo cargar la última medición.' })),
    desconectado: true, error: '',
  }))
  assert.equal((errores.match(/role="alert"/g) ?? []).length, 1)
  assert.ok([...errores.matchAll(/<article[^>]*>([\s\S]*?)<\/article>/g)].every(([, tarjeta]) => !tarjeta.includes('No se pudo cargar')))
  assert.doesNotMatch(errores, /Actualizar mediciones|<button/)
  const vivo = renderToStaticMarkup(createElement(Componente, {
    mediciones: [{ sensor, lectura, error: '' }], desconectado: false, enVivo: true, error: '',
    aviso: 'Algunos sensores todavía no tienen lecturas en tiempo real.',
  }))
  assert.match(vivo, /ESTADO ACTUAL/)
  assert.doesNotMatch(vivo, /ÚLTIMA MEDICIÓN REGISTRADA|Sin mediciones registradas|Sensor no registrado|<button/)
  assert.match(vivo, /role="status"/)
  assert.ok(!vivo.includes(fechaLectura(lectura.fechaHora)))
  const seleccionado = renderToStaticMarkup(createElement(Componente, {
    mediciones: [{ sensor, lectura, error: '' }], desconectado: false, enVivo: true, error: '',
    soloTiempoReal: true, seleccionado: 'Temperatura', onSeleccionar() {},
  }))
  assert.equal((seleccionado.match(/<article/g) ?? []).length, 1)
  assert.equal((seleccionado.match(/<select/g) ?? []).length, 1)
  assert.equal((seleccionado.match(/<option/g) ?? []).length, 4)
  assert.match(seleccionado, /value="Temperatura" selected=""/)
  assert.match(seleccionado, /Seleccionar sensor/)
  assert.match(seleccionado, /Temperatura/)

})
