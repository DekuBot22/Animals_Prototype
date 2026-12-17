<!-- Feature M3-014 -->
# Casos de prueba de «Anular factura»

**TC-014-anular-factura** · 16 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Claude (constructor de respaldo) · Revisión de Orquestación · P1.

**Resultados anteriores a la auditoría.** En M3 pasaron Jest 948 de 1091 (143 omitidas, las de PostgreSQL y RabbitMQ; 57 suites pasadas y 15 omitidas), 335 de 335 e2e en 18 suites y Vitest 134 de 134 en 18 archivos. De M3-014: 12 unitarias, 40 e2e y 12 de Vitest (más 3 en `FacturarCuentaPage.test.tsx`). La integración con PostgreSQL está escrita y no se corrió aquí.

## Correcciones de la auditoría

Las pruebas de pantalla están en [AnularFacturaPage.test.tsx](../../../frontend/src/pages/facturas/AnularFacturaPage.test.tsx). Las [rupturas de la auditoría](../3-implementation/implementacion.md#rupturas-de-la-auditoría-para-el-orquestador) quedan para el orquestador.

| Caso y prueba | Acción y resultado esperado | Verificación de esta entrega |
|---|---|---|
| T013, integración «Devolución tras anular» | Tras devolver y anular, repetir la devolución con «Devolución repetida». Se esperan 409 `PAGO_YA_DEVUELTO` y, al intentar pagar, 409 `FACTURA_ANULADA`. | [x] PostgreSQL. El orquestador la verificó el 17-dic-2026 (facturación 146 de 146); con «Otra vez» falla con 400 en vez de 409. |
| Lista, «La lista muestra el indicador Anulada» | Consultar `FE-1` anulada con saldo cero y `estadoPago=PENDIENTE`. El indicador de la fila dice «Anulada» y la fila no contiene «Pendiente». | [x] Vitest. El orquestador la verificó el 17-dic-2026 (15 de 15) y su ruptura la hace fallar. |
| Hoja, «La hoja muestra Estado: Anulada» | Abrir la misma factura. La hoja muestra «Estado: Anulada» y «Nota crédito NC-1», sin línea de estado de pago. | [x] Vitest. El orquestador la verificó el 17-dic-2026 (15 de 15) y su ruptura la hace fallar. |
| Refacturación, «Refactura a una empresa con NIT y muestra el número de la factura nueva» | Verificar la frase con `FE-2`. El nombre corregido refleja la comprobación existente. No hay ruta de detalle ni enlace al reemplazo. | [x] Vitest. El orquestador la verificó el 17-dic-2026 (15 de 15) y su ruptura la hace fallar. |
| «Un doble clic en Anular factura manda una sola petición» | Con observación válida, pulsar dos veces y enviar también el formulario durante la espera. El botón se deshabilita tras el primer clic, se registra un solo POST y aparece `NC-1`. | [x] Vitest. El orquestador la verificó el 17-dic-2026 (15 de 15) y su ruptura la hace fallar. |
| «Ante VERSION_EN_CONFLICTO vuelve a leer la factura y avisa» | La prueba existente cubre la recarga y el aviso. El formulario se reinicia y pierde la observación. | Solo documentación. La prueba no comprueba la pérdida de la observación. |

## Objetivo y referencias

Comprobar que el administrador anula una factura con una nota crédito por el total, que sus cargos vuelven a pendientes o se descartan, que puede refacturar en el mismo paso, y que todo ocurre junto o no ocurre. Ver [especificación](../1-functional/anular_factura.md), [plan](../2-technical/plan.md) e [implementación y rupturas](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

Las pruebas unitarias y e2e usan el almacén en memoria de `test/support/facturar-cuenta.ts` (con reversión real de la transacción), el acceso a datos de notas crédito de `test/support/anular-factura.ts`, el reloj de la prueba y un proveedor de prueba que envuelve a `SimuladorProveedorFe`. La factura de los ejemplos tiene una consulta de 60.000 con recargo y un producto excluido de 18.000: total 89.400. La clínica tiene numeración de facturas (`FE`) y de notas crédito (`NC`).

La integración necesita la migración `20261224000000_anular_factura` aplicada y `TEST_DATABASE_URL`. La corre el orquestador con `_orquestacion/pruebas-reales.ps1 -Modulos facturacion`: [integración](../../../test/integration/facturas/anular-factura.repository.spec.ts). Cada prueba crea sus clínicas con `randomUUID()` y las borra al terminar. Resultados locales: [unitarias](../../../test/unit/facturas/anular-factura.service.spec.ts), [e2e](../../../test/e2e/anular-factura.e2e-spec.ts) y [Vitest](../../../frontend/src/pages/facturas/AnularFacturaPage.test.tsx).

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Anular (e2e «Anular») | Factura sin pagos; anular por error en el cobro liberando los cargos. | 201 con `NC-1`; factura `ANULADA`, saldo 0 y versión 2; líneas anuladas; cargos `PENDIENTE` sin factura; los cargos se vuelven a facturar (`FE-2`). | Pasa en memoria. Con PostgreSQL: pendiente. |
| US1.2 Con pagos (e2e «Con pagos») | Un pago vigente; intentar anular. Devolver el pago y anular. | 409 `FACTURA_CON_PAGOS` con el aviso exacto, sin nota ni cambios ni consecutivo; tras la devolución se anula. | Pasa en memoria. Con PostgreSQL: pendiente. |
| US1.3 Ya anulada (e2e «Ya anulada») | Anular dos veces, con versión 1, 2 y 99. | 409 `FACTURA_ANULADA` («La factura está anulada.») sea cual sea la versión; una sola nota. | Pasa en memoria. |
| US1.4 Sin liberar (e2e «Sin liberar») | Anular con `liberarCargos: false`. | Cargos `DESCARTADO` con el motivo «Anulación de la factura FE-1: …» y quién los descartó. | Pasa en memoria. |
| US2.1 Refacturar (e2e «Refacturar») | Anular y refacturar a una empresa con NIT. | Nota `NC-1` y factura `FE-2` con los mismos cargos, adquiriente con NIT; la anulada enlaza a la nueva y la nueva dice a quién reemplaza; cada cargo en una sola línea vigente. | Pasa en memoria. Con PostgreSQL: pendiente. |
| US2.2 Venta de mostrador (e2e «Venta de mostrador») | Factura de una venta de mostrador; pedir refacturar y luego anular pidiendo liberar. | 400 en `refacturar` («Una venta de mostrador no se refactura.») sin consultar a M1; al anular, cargos `DESCARTADO`, nota con `cargosLiberados = false`; sin filas nuevas en el outbox y sin consultas a farmacia. | Pasa en memoria. |

## Límites, controles y errores

| Prueba | Acción y expectativa | Resultado |
|---|---|---|
| Validación del cuerpo (e2e, 16 casos) | Motivo inválido o ausente; observación corta, en blanco, de 501 caracteres o no texto; `liberarCargos` no booleano o nulo; versión 0, texto, decimal o ausente; `refacturar` no objeto, tipo de adquiriente o correo inválidos; refacturar sin liberar. | 400 `DATOS_INVALIDOS` con el campo; nada cambia. Pasa. |
| Observación y campos desconocidos (e2e) | 10 emojis cuentan como 10 caracteres; un campo `total` en el cuerpo. | La primera es válida (201); el campo desconocido da 400 (la anulación es total, T019). Pasa. |
| NFR-001 (e2e) | Con facturación electrónica activa, refacturar a un adquiriente sin correo. | 409 `DATOS_ADQUIRIENTE_INCOMPLETOS`; sin nota, factura aún `EMITIDA`, líneas y cargos como estaban, ni consecutivos ni transmisiones nuevas. Pasa en memoria. |
| Errores de la lista (e2e) | `SIN_RESOLUCION_VIGENTE`, `VERSION_EN_CONFLICTO`, `FACTURA_NO_ENCONTRADA` (id inválido, inexistente y de otra clínica), `TUTOR_NO_ENCONTRADO`, `PACIENTES_NO_DISPONIBLE` y `DATOS_ADQUIRIENTE_INCOMPLETOS`. | Cada código con su estado HTTP y sin cambios. Pasan. |
| Roles y sede (e2e) | Cajero, veterinario y recepcionista; sin `X-Sede-Id`; sede ajena; sin token; segunda sede propia. | 403 `PROHIBIDO` o `SEDE_NO_PERMITIDA`, 401, y con la segunda sede la nota queda en esa sede. El cajero puede leer el detalle de una anulada. Pasa. |
| T020, tarifa del día (e2e) | Cambiar la tarifa del impuesto general y refacturar después. | La factura nueva usa la tarifa vigente ese día (impuestos 3.000); la nota sigue por 89.400. Pasa. |
| Devolución tras anular (e2e) | Devolver el pago, anular, devolver otra vez y pagar. | 409 `PAGO_YA_DEVUELTO` y 409 `FACTURA_ANULADA`. Pasa en memoria. |
| Transmisión de la nota (e2e, FR-005) | Facturación activa: anular, procesar; rechazo o falla del proveedor y reintento; facturación inactiva; refacturar. | La nota queda `PENDIENTE` con CUDE de 96 caracteres, diferente del CUFE de la factura; el proceso la acepta, copia el estado a la nota, aparece en el panel como `NC-1` y el correo va al adquiriente de la factura anulada. Inactiva: sin transmisión. Pasan. |
| OpenAPI (e2e) | `/docs-json` del endpoint. | Rol en la descripción, errores 201, 400, 404, 409 y 424 y la cabecera `X-Sede-Id`. Pasa. |
| Orden de bloqueos (unitarias) | Registrar el orden de las llamadas con y sin refacturar. | Factura, pagos, [siembra], cargos, numeración, escritura, [emisión], efecto; todas con el mismo `tx`. Pasan. |
| Reglas del caso de uso (unitarias) | Pagos vigentes, anulada antes que la versión, versión distinta, venta de mostrador, cargos cambiados que no coinciden, id no UUID, cuerpo inválido antes de consultar a M1. | Los errores esperados y sin escrituras. Pasan. |
| CUDE (unitarias de M3-013) | Fórmula armada a mano con el PIN y los datos de la factura anulada; con otro PIN cambia; sin clave técnica en la numeración; sin configuración fiscal. | Coincide, difiere del CUFE y no lanza ningún error genérico. Pasan. |
| Pantalla (Vitest, 12 casos + 3) | Anular liberando; sin liberar; refacturar a un NIT y al tutor; venta de mostrador; pagos vigentes; error del servidor y de campo; conflicto de versión; factura ya anulada; falla de carga; ruta solo para administrador; botón «Anular» solo para el administrador con la factura emitida; hoja de una factura anulada. | Pasan. |

## Pendiente con PostgreSQL (integración)

Escritos en `test/integration/facturas/anular-factura.repository.spec.ts`. El orquestador los corrió con `pruebas-reales.ps1` el 17-dic-2026 y pasan los 9 (facturación 146 de 146).

| Prueba | Qué comprueba |
|---|---|
| Anular | La nota con `emitida_en` de PostgreSQL, factura `ANULADA`, líneas anuladas y cargos `PENDIENTE`; los cargos se vuelven a facturar. |
| NFR-001 | Un efecto que lanza al refacturar deja 422, sin nota, sin factura nueva, con los cargos facturados y los dos consecutivos sin avanzar. |
| SC-001 | Cuatro anulaciones simultáneas: un 201 y tres 409 `FACTURA_ANULADA`, con una sola nota y un solo consecutivo. |
| Pago contra anulación | Seis rondas de un pago y una anulación simultáneos: nunca una factura anulada con un pago vigente. |
| Devolución tras anular | `PAGO_YA_DEVUELTO` y `FACTURA_ANULADA`. |
| SC-002 | Tras refacturar, cada cargo está en una sola factura vigente y la nota enlaza con la nueva. |
| Refacturación contra facturación | Anulaciones con refacturación contra la facturación de los mismos cargos y de otro: sin `40P01` ni 5xx, consecutivos sin huecos. |
| Aislamiento | Otra clínica recibe 404 y no consume consecutivos. |
| Restricciones | La base rechaza una segunda nota por factura y un CUDE sin estado. |

**Severidad crítica** para una factura anulada con pagos vigentes, un cargo en dos facturas vigentes o una factura anulada sin nota crédito. **Mayor** para consecutivos con huecos o una anulación a medias. Registrar la prueba, la factura y el estado de sus cargos al informar una falla.
