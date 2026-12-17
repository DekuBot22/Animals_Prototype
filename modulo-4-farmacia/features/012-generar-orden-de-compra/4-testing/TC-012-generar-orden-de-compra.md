<!-- // Feature M4-012 -->
# TC-012 · Generar orden de compra

| Dato | Valor |
|---|---|
| Creado | 2026-12-08 |
| Producto | Animals Prototype · Farmacia M4 |
| Autor | Codex |
| Responsable | Orquestación de M4 |
| Prioridad | P1 |
| Estado | Pruebas automatizadas ejecutadas. Integración PostgreSQL aprobada el 8-dic-2026. SMTP en Mailpit pendiente |

## Objetivo y referencias

Verificar el ciclo de compra por clínica y sede, desde la sugerencia y el borrador hasta el correo, la cancelación o la entrada de mercancía.

[Especificación](../1-functional/generar_orden_de_compra.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Entorno y precondiciones

- NestJS con autenticación RS256 de prueba, reloj fijo, catálogo de prueba y roles `ADMIN_CLINICA` y `AUX_FARMACIA`. Los módulos de la API usan adaptadores en memoria.
- En frontend, Vitest con jsdom, el cliente HTTP de la aplicación y respuestas controladas de M0 y M4.
- Las pruebas PostgreSQL requieren `TEST_DATABASE_URL` y la migración aplicada en esa base. Mailpit requiere un servidor SMTP local.

## Flujo de aceptación

Cada nombre identifica una prueba de `test/e2e/generar-orden-de-compra.e2e-spec.ts`.

| Caso | Acción y datos | Resultado esperado | Resultado real |
|---|---|---|---|
| Sugerencia | Consultar tres productos bajo el mínimo para un proveedor y una sede. | Tres sugerencias según la fórmula y ningún borrador. | Aprobado |
| Sugerencia con redondeo | Consultar con mínimo `10.251` sembrado en memoria y existencia `0.00`. | La fórmula da `20.502` y la respuesta propone `20.51`. | Aprobado |
| Enviar | Enviar un borrador con correo y dirección. | `OC-000001`, estado `ENVIADA`; el correo en memoria recibe los datos después de confirmar. | Aprobado |
| Sin correo | Enviar al proveedor sin correo. | 409 `PROVEEDOR_SIN_EMAIL`, el borrador conserva su versión y el contador queda intacto. | Aprobado |
| Editar enviada | Guardar cambios cuando la orden está en `ENVIADA`. | 409 `ORDEN_NO_EDITABLE`. | Aprobado |
| Cancelar | Cancelar con motivo una orden en borrador y otra enviada. | `CANCELADA`; enviar y recibir se rechazan. | Aprobado en ambos estados |
| Recepción parcial | Pedir 100 y 50 unidades. Recibir 100 y 20. | Entrada vinculada a la orden y estado `RECIBIDA_PARCIAL`. | Aprobado |
| Completa | Registrar una primera recepción parcial y recibir el resto en dos lotes. | Entrada vinculada y estado `RECIBIDA`, acumulados exactos. | Aprobado |
| Recepción con proveedor inactivo | Enviar, desactivar al proveedor y registrar dos entregas. | Dos entradas vinculadas, transición de `ENVIADA` a `RECIBIDA_PARCIAL` y a `RECIBIDA`, y stock actualizado. | Aprobado |
| Producto ajeno | Incluir un producto activo de la clínica que queda fuera de la orden. | 409 `PRODUCTO_NO_ESTA_EN_LA_ORDEN`. Inventario y orden conservan su estado. | Aprobado |

## Casos límite y cobertura adicional

| Caso | Prueba | Resultado real |
|---|---|---|
| Dirección de M0 editable | «precarga la dirección que da M0, permite editarla y agrega solo sugerencias elegidas», Vitest. «Borrador», e2e. | Aprobado |
| Existencia negativa y fecha de clínica | «Sugerencia», e2e y Jest unitario. | Aprobado |
| Sobre-recepción | «Completa» devuelve la advertencia y «el auxiliar registra la recepción» la muestra. | Aprobado |
| Cancelada sin reapertura o recepción | «Cancelar», e2e. | Aprobado |
| Correo pendiente y reenvío | «Reenviar correo», e2e. La pantalla muestra el error y permite reenviar con la versión vigente. | Aprobado con correo en memoria |
| Falla el cierre del intento de correo | Dos unitarias en `generar-orden-de-compra.service.spec.ts` comprueban la respuesta exitosa y la advertencia después de SMTP, un solo despacho inicial, el rechazo del reenvío durante la reserva y su aceptación a los 61 segundos. | Aprobado. Ambas fallan al quitar el manejo del error. |
| Plantilla SMTP y configuración local | `test/unit/compras/smtp-correo-proveedor.spec.ts` comprueba número, destinatario, dirección, cantidades, costo y parámetros locales. | Aprobado con transporte simulado |
| Aislamiento y atomicidad | «Roles y aislamiento» y «Recepción: hereda los errores», e2e. | Aprobado en memoria |
| PostgreSQL y Mailpit | Integración en `test/integration/compras/generar-orden-de-compra.repository.spec.ts` y envío manual de la implementación. | Pasa con PostgreSQL 16 real el 8-dic-2026. Mailpit sigue pendiente. |

## Resultado de la última corrida automática

- Aprobaron las 9 unitarias de órdenes de compra, las 2 de SMTP, las 16 e2e de la feature y las 6 de su pantalla. Se omitieron los 3 casos de integración de compras.
- En la revalidación de auditoría, Jest aprobó 864 pruebas en 61 suites, omitió 113 de integración en 14 suites y aprobó las 340 e2e en 15 suites. Vitest aprobó 149 pruebas en 17 archivos con la configuración de Vite cargada desde Node.

## Severidad

| Nivel | Impacto |
|---|---|
| Crítico | Una recepción deja inventario y orden en estados distintos o una clínica accede a las órdenes de otra. |
| Alto | Se pierde un consecutivo al enviar sin correo, falla la numeración o se cierra una recepción incompleta. |
| Menor | Los datos se conservan y el problema afecta solo la presentación. |

<!-- Feature M4-012 -->
## Tramo de cierre 3

«T022» en `smtp-correo-proveedor.integracion.spec.ts` exige un único mensaje, remitente y proveedor correctos, asunto con número de orden y cuerpo en español con dirección, dos productos, un costo opcional y observaciones. El adaptador entrega el detalle en texto plano, sin adjuntos.

Pruebas omitidas en el cierre local. El orquestador la verificó con `pruebas-reales.ps1` y Mailpit el 17-dic-2026 (farmacia 125 de 125) y marcó T022.
