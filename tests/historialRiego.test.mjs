import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'

const respuesta = (id) => ({
    greenhouseId: id,
    pagination: {
        page: 1,
        limit: 10,
        total: '0',
        hasNext: false,
    },
    items: [],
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
})