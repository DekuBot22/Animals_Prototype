<!-- // Feature M4-012 -->
# Implementación de M4-012 · Generar orden de compra

[Especificación](../1-functional/generar_orden_de_compra.md) · [Plan](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-012-generar-orden-de-compra.md)

## Archivos por capa

| Capa | Archivos | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/compras/orden-compra.ts`, cinco errores en `src/domain/errors/` y puertos en `src/domain/ports/{in,out}/compras/` | Cantidades y costos en texto decimal, transición de estados, control de versión, motivo de cancelación, sobre-recepción y contrato de correo. |
| Aplicación | `src/application/services/compras/generar-orden-de-compra.service.ts` | FR-001 a FR-005. Usa catálogo, reloj, consecutivo, stock bajo, entradas de mercancía y correo. |
| Inventario reutilizado | `src/domain/ports/out/inventario/alertas.repository.port.ts`, `prisma-alertas.repository.ts`, y el modelo, puerto, servicio y adaptador de M4-003 | La consulta agregada incluye el proveedor preferido. La recepción usa el contexto transaccional y la referencia a la orden al guardar la entrada. |
| Persistencia | `prisma/schema.prisma`, `prisma/migrations/20261204001200_generar_orden_de_compra/migration.sql` y `src/infrastructure/adapters/out/persistence/compras/` | Dos tablas, restricciones, índices por clínica, vínculo de la entrada y bloqueo de la orden antes de escribir. |
| HTTP y correo | `src/infrastructure/adapters/in/http/compras/`, `src/infrastructure/adapters/out/correo/smtp-correo-proveedor.ts`, `src/infrastructure/config/{compras.module,entorno}.ts` | Siete operaciones, roles, validación de sede y OpenAPI en `/docs`. La recepción documenta que se admite un proveedor desactivado después del envío. Envío en español por SMTP después de la confirmación de la orden. |
| Pantalla | `frontend/src/pages/compras/`, `frontend/src/api/ordenes-compra.ts`, `frontend/src/App.tsx`, `frontend/src/lib/roles.ts`, `frontend/src/components/layout/AppLayout.tsx` | Ruta `/compras/ordenes`, filtros, edición, envío, reenvío, cancelación y recepción. Usa las sedes de M0 que ya carga la barra lateral. |

## Recorrido y reglas

1. «Sugerir productos» consulta los candidatos de stock bajo de M4-011 en la sede activa y conserva los del proveedor preferido. La misma regla de dominio de alertas excluye existencias vencidas y conserva los saldos negativos de los lotes disponibles. Compras calcula `2 × mínimo − existencia` y redondea hacia arriba a dos decimales. Cada producto se incorpora al borrador por selección del administrador.
2. La pantalla precarga la dirección desde `GET /api/sedes?activa=true` de M0. Si M0 entrega la dirección vacía, el formulario permite escribirla. Crear y editar guardan el borrador en M4 y edición exige la versión de la orden.
3. El envío bloquea el borrador, comprueba el correo del proveedor y guarda el consecutivo, el estado `ENVIADA`, la dirección y el intento pendiente en una transacción. Con la confirmación hecha, el adaptador SMTP despacha número, productos, cantidades, costos estimados, observaciones y dirección. Si SMTP falla, la respuesta indica que el correo está pendiente. Si falla el cierre del intento, el servicio emite una advertencia a través del registro configurado en `compras.module.ts` y responde según el resultado de SMTP. La reserva persistida vence tras 60 segundos y, si el intento sigue pendiente, permite el reenvío con la versión vigente.
4. La recepción exige el identificador de la sede activa en `X-Sede-Id` y bloquea la orden con `SELECT … FOR UPDATE`. M4-003 crea la entrada y los movimientos con la misma transacción, incluso si el proveedor se desactivó después del envío. Se guardan los acumulados de los productos recibidos y se cierra la orden cuando todos alcanzan su cantidad pedida. La cancelación exige motivo y se permite desde `BORRADOR` o `ENVIADA`.

## Decisiones de diseño por confirmar con el equipo

- El reenvío usa la operación de envío con `reenviar: true` y la versión vigente. La API también informa `correoPendiente`. El reenvío está disponible para órdenes numeradas con correo pendiente, incluidas las que ya recibieron mercancía. Una reserva de 60 segundos evita reenvíos simultáneos mientras el intento está vigente y permite recuperar uno interrumpido. Una confirmación SMTP perdida puede ocasionar una entrega duplicada al reenviar con el mismo número.
- La lista entrega el detalle de los ítems y el nombre del proveedor para abrir las acciones de la misma pantalla. Usa la fecha local de creación para los filtros `desde` y `hasta`, ambos inclusive. Las órdenes de una sede que no figura en el token se ocultan mediante el mismo 404 que las de otra clínica.
- Cada producto aparece una vez en el borrador. Las recepciones admiten líneas repetidas por producto para distintos lotes. El borrador admite hasta 200 líneas, igual que el límite de entrada de M4-003. Las cantidades se conservan en `numeric(12,2)` y las que desbordan el acumulado se rechazan antes de guardar. La advertencia se identifica con `CANTIDAD_SUPERA_PEDIDO`.
- Se agruparon las tablas y la nueva referencia de `entrada_mercancia` en una migración para aplicar juntas T002 y T004. Se emplean las versiones ya instaladas de `nodemailer` 6.10.1 y `@types/nodemailer` 6.4.17.

## Decisión de implementación (por confirmar)

- El reenvío durante una reserva vigente devuelve `VERSION_EN_CONFLICTO` con el mensaje global «Otra persona modificó el recurso; recárguelo y vuelva a intentar.». El plan carece de un código o mensaje específico para este caso.

## Cómo verificar

- `npm test -- --runInBand` ejecuta dominio, aplicación, arquitectura e integración habilitada. Con `TEST_DATABASE_URL` y las migraciones aplicadas a esa base, la integración prueba aislamiento, recepciones simultáneas y reversión entre compras e inventario.
- `npm run test:e2e -- --runInBand test/e2e/generar-orden-de-compra.e2e-spec.ts` usa los módulos reales de compras, catálogo, inventario y autenticación con adaptadores de datos y correo en memoria.
- La e2e de redondeo carga el mínimo `10.251` directamente en el adaptador de datos en memoria. El alta de mínimos admite dos decimales. La sugerencia por HTTP calcula `20.502` antes de redondear y devuelve `20.51`.
- En `frontend/`, `npm test` verifica la pantalla con sesión y rutas reales, simulando las respuestas HTTP. El caso de la dirección usa el cliente real de M0 y comprueba la ruta y el origen de la petición.
- Para comprobar SMTP local, iniciar Mailpit y configurar las variables `FARMACIA_SMTP_*` documentadas en `.env.example`. Crear un borrador para un proveedor con correo, enviarlo desde la pantalla y abrir el mensaje en Mailpit. Confirmar número y dirección. Con SMTP detenido, enviar otra orden, comprobar «Correo pendiente», restablecer SMTP y reenviar comprobando el mismo consecutivo.
- En la revalidación de auditoría, Jest aprobó 864 pruebas en 61 suites, omitió 113 de integración en 14 suites y aprobó las 340 e2e en 15 suites. Vitest aprobó 149 pruebas en 17 archivos con la configuración de Vite cargada desde Node. El cargador de configuración de esbuild falló por permisos en los comandos npm del frontend.

## Rupturas deliberadas

| Prueba | Cambio temporal | Fallo observado |
|---|---|---|
| Sugerencia | Multiplicar el mínimo por 3. | Primer resultado `33.50` en lugar de `23.25`. |
| Sin correo | Solicitar el número antes de revisar el destinatario. | Se observó una solicitud al contador. La prueba esperaba cero. |
| Producto ajeno | Omitir el producto ajeno al acumular y permitir que la entrada lo procese. | La API cambió de 409 a 201. |
| Recepción parcial | Cerrar la orden cuando cualquier ítem completa lo pedido. | La API devolvió `RECIBIDA` en la recepción parcial. |
| Unitarias de cierre de correo | Quitar el `try/catch` de `cerrarIntentoDeCorreo`. | Fallaron las dos unitarias nuevas. El envío exitoso rechazó con «Base de datos no disponible» y el caso de expiración se detuvo en ese mismo cierre. |

Se restauraron los archivos byte por byte y se comparó su SHA-256 después de cada prueba.

<!-- Feature M4-012 -->
## Tramo de cierre 3

`test/integration/compras/smtp-correo-proveedor.integracion.spec.ts` crea el adaptador con `TEST_SMTP_URL`, envía una orden a una dirección única y consulta la API indicada por `TEST_MAILPIT_URL`. La búsqueda por destinatario evita confundir mensajes anteriores.

Pruebas omitidas en el cierre local. El orquestador la verificó con `pruebas-reales.ps1` y Mailpit el 17-dic-2026 (farmacia 125 de 125) y marcó T022.
