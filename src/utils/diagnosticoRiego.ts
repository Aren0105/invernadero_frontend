/** Registra instantáneas del diagnóstico en el navegador, sin tokens, cabeceras ni datos personales. */
export function registrarRiego(evento: string, datos: Record<string, unknown>) {
    if (typeof window === 'undefined') return
    console.info(`[Riego] ${evento}`, JSON.stringify({ hora: new Date().toISOString(), ...datos }))
}

const ultimos = new Map<string, string>()

/** Omite estados y errores idénticos consecutivos; acota la memoria de diagnóstico a 100 claves. */
export function registrarCambioRiego(evento: string, datos: Record<string, unknown>, clave = evento) {
    const firma = JSON.stringify(datos)
    if (ultimos.get(clave) === firma) return
    ultimos.set(clave, firma)
    if (ultimos.size > 100) ultimos.delete(ultimos.keys().next().value!)
    registrarRiego(evento, datos)
}
