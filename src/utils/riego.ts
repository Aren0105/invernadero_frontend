/** Duración máxima que acepta el servidor, en minutos. */
export const duracionMaxima = 30

export type ErroresAutomatico = { humedad?: string; duracion?: string }

/** Exige un entero de 1 al máximo permitido; devuelve el mensaje de error o null. */
export function validarDuracion(texto: string): string | null {
    const valor = texto.trim()
    if (!valor) return 'Ingresa la duración en minutos.'
    if (!/^\d+$/.test(valor)) return 'Ingresa un número entero de minutos, sin decimales.'
    const minutos = Number(valor)
    if (minutos < 1) return 'La duración debe ser mayor que cero.'
    if (minutos > duracionMaxima) return `La duración máxima es de ${duracionMaxima} minutos.`
    return null
}

/** Acepta de 0 a 100 %, con hasta dos decimales. */
export function validarHumedad(texto: string): string | null {
    const valor = texto.trim()
    if (!valor) return 'Ingresa la humedad mínima.'
    if (!/^\d+(?:\.\d{1,2})?$/.test(valor) || Number(valor) > 100) return 'Ingresa un porcentaje entre 0 y 100.'
    return null
}

/** Devuelve errores por campo para el bloque de humedad y duración que admite la API. */
export function validarAutomatico(humedad: string, duracion: string): ErroresAutomatico {
    const errores: ErroresAutomatico = {}
    const errorHumedad = validarHumedad(humedad)
    const errorDuracion = validarDuracion(duracion)
    if (errorHumedad) errores.humedad = errorHumedad
    if (errorDuracion) errores.duracion = errorDuracion
    return errores
}
