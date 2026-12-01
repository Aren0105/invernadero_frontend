import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'

const registro = (id) => ({
    id: String(id),
    startedAt: '2026-10-01T15:00:00Z',
    endedAt: '2026-10-01T15:01:00Z',
    mode: 'Manual',
    status: 'Finalizado',
    durationSeconds: 60,
    user: null,
})

const respuesta = (id, cantidad = 0, limite = 10) => ({
    greenhouseId: id,
    pagination: {
        page: 1,
        limit: limite,
        total: String(cantidad),
        hasNext: false,
    },
    items: Array.from(
        { length: cantidad },
        (_, i) => registro(i + 1)
    ),
})

test('Historial de riegos', async (t) => {
    const servidor = await createServer({
        configFile: false,
        server: {
            middlewareMode: true,
            hmr: false,
        },
        appType: 'custom',
    })

    t.after(() => servidor.close())

    const { crearServicioHistorialRiego } =
        await servidor.ssrLoadModule(
            '/src/services/historialRiego.ts'
        )

    await t.test('acepta el invernadero solicitado', async () => {
        const servicio = crearServicioHistorialRiego(
            async (ruta, opciones) => {
                assert.equal(
                    ruta,
                    '/greenhouses/1/irrigation-history?page=1&limit=10'
                )
                assert.equal(opciones.method, 'GET')

                return Response.json(respuesta('1'))
            }
        )

        const datos = await servicio.consultar('1')

        assert.equal(datos.greenhouseId, '1')
        assert.deepEqual(datos.items, [])
    })

    await t.test('rechaza el historial de otro invernadero', async () => {
        const servicio = crearServicioHistorialRiego(
            async () => Response.json(respuesta('3'))
        )

        await assert.rejects(servicio.consultar('1'))
    })

    await t.test('acepta hasta diez registros', async () => {
        for (const cantidad of [5, 10]) {
            const servicio = crearServicioHistorialRiego(
                async () => Response.json(
                    respuesta('1', cantidad)
                )
            )

            const datos = await servicio.consultar('1')

            assert.equal(datos.items.length, cantidad)
        }
    })

    await t.test('rechaza una cantidad superior al limite', async () => {
        const servicio = crearServicioHistorialRiego(
            async () => Response.json(respuesta('1', 11))
        )

        await assert.rejects(servicio.consultar('1'))
    })

    await t.test('rechaza un limite distinto al solicitado', async () => {
        const servicio = crearServicioHistorialRiego(
            async () => Response.json(respuesta('1', 5, 20))
        )

        await assert.rejects(servicio.consultar('1'))
    })

    await t.test('rechaza limites invalidos antes de consultar', async () => {
        let llamadas = 0

        const servicio = crearServicioHistorialRiego(
            async () => {
                llamadas++
                return Response.json(respuesta('1'))
            }
        )

        for (const limit of [0, -1, 501, 1.5, NaN]) {
            await assert.rejects(
                async () => servicio.consultar('1', { limit }),
                /límite/
            )
        }

        assert.equal(llamadas, 0)
    })
})