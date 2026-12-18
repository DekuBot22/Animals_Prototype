// Feature ARRANQUE
// Respaldo si Windows cierra el supervisor sin darle tiempo de procesar SIGHUP.
// El canal no mantiene viva una pieza que ya terminó por sí sola.
process.once('disconnect', () => process.exit(1));
process.channel?.unref();
