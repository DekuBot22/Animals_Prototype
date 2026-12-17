<!-- Feature M3-012 -->
# Casos de prueba del registro de pagos y devoluciones

**TC-012-registrar-pago** · 15 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Codex · Revisión de Orquestación · P1 y P2.

**Verificación local parcial.** Pasan los siete escenarios en memoria. Jest del módulo dio 851 aprobadas y 109 omitidas de 960. Las e2e dieron 279 de 279. Pendientes PostgreSQL, Vitest y Vite.

## Objetivo y referencias

Comprobar que un cajero cobra hasta el saldo, que los pagos quedan asociados a su caja y que una única devolución repone el importe en la factura. Ver [especificación](../1-functional/registrar_pago.md), [plan](../2-technical/plan.md) e [implementación y rupturas](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

La [suite e2e](../../../test/e2e/registrar-pago.e2e-spec.ts) levanta Nest con los adaptadores en memoria, JWT de prueba y reloj fijo en Bogotá. Cada caso usa una clínica nueva, un cajero, una factura emitida por 89400.00 y una sesión de base cero. Otro cajero puede abrir en la segunda sede. Se escribe con CAJERO y X-Sede-Id. El listado admite también ADMIN_CLINICA sin sede.

Cobrar significa enviar POST /api/facturas/{id}/pagos. Devolver usa POST /api/pagos/{id}/devolucion. Se consulta por GET /api/facturas/{id}/pagos y por el detalle GET /api/facturas/{id}. Cada fila corresponde a la prueba e2e del mismo nombre.

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Pago total | Cobrar 89400 en efectivo y recibir 100000. Consultar lista y detalle. | Cambio 10600, saldo cero y PAGADA. | Pasa con 201, cambio 10600.00, versión 2 y un movimiento en la sesión. Un pago adicional da 409. |
| US1.2 Pago mixto | Cobrar 50000 con tarjeta de crédito y referencia. Completar en efectivo con 39400 exactos. | PARCIAL y después PAGADA. | Pasa con saldo 39400.00 y cambio null en tarjeta, saldo y cambio 0.00 en efectivo. Lista y detalle coinciden, con desempate por id. |
| US1.3 Excede saldo | Tras el primer pago de 50000, intentar otros 50000. | 409 PAGO_EXCEDE_SALDO. | Pasa con un pago, saldo 39400.00 y versión 2. |
| US1.4 Sin referencia | Enviar tarjeta con referencia en blanco. | 400 REFERENCIA_REQUERIDA. | Pasa con el mensaje de la especificación. |
| US1.5 Anulada | Poner ANULADA en el doble de factura e intentar el cobro. | 409 FACTURA_ANULADA. | Pasa sin movimientos. La preparación sustituye la anulación de M3-014. |
| US2.1 Devolución | Pagar en efectivo y devolver desde la caja del segundo cajero con «Se cobró dos veces». | 201, mismo medio, sesión de quien devuelve y saldo repuesto. | Pasa con 89400.00, PENDIENTE y versión 3. El original figura devuelto. El reverso carece de cambio, referencia y recibido. |
| US2.2 Doble devolución | Devolver dos veces el mismo pago con tarjeta. | 409 PAGO_YA_DEVUELTO en el segundo intento. | Pasa con dos movimientos y versión 3. |

## Límites, controles y errores

| Prueba | Acción y expectativa | Resultado |
|---|---|---|
| [Dominio y servicio](../../../test/unit/caja/registrar-pago.service.spec.ts) | Variar tipo, signo, máximo, precisión, recibido insuficiente, medio, referencia de 100 y 101 caracteres, motivo de 9, 10, 500 y 501. Comprobar el orden de los puertos y la transacción. | Pasa. Se detectaron las cuatro rupturas documentadas. |
| [SQL con doble](../../../test/unit/caja/prisma-pago.repository.spec.ts) | Comprobar FOR SHARE, FOR UPDATE, conflicto único, consulta con y sin transacción y filtros de clínica y sesión. | Pasa. Neto efectivo 9.30 y transferencia −3.00. |
| E2e de permisos, errores y BR-001 | Variar rol, sesión, sede, clínica, identificadores y datos de ambos cuerpos. Cobrar una factura de otra sede. | Pasan 401, 403, 404, 400 y 409 según la causa. El cobro entre sedes de la misma clínica queda en la sesión activa. |
| BR-002 y OpenAPI | Intentar PUT, PATCH y DELETE. Devolver un reverso. Inspeccionar /docs-json. | Pasan los 404 sin alterar el original. Se verifican roles, sede, ejemplos y errores de las tres operaciones. |
| Arqueo en memoria | Devolver la tarjeta de un pago mixto y cerrar. Repetir con una base máxima más el efectivo cobrado. | Pasa con saldo parcial 50000.00, neto de tarjeta cero, esperado 39400.00 y diferencia −400.00. El exceso devuelve 400 en efectivoContado y mantiene abierta la sesión. |
| [Venta](../../../test/e2e/registrar-venta-de-mostrador.e2e-spec.ts) | Cobrar los 202300.00 facturados en mostrador. | Pasa con cambio 7700.00 y un solo aviso de venta. |
| [Pantalla](../../../frontend/src/pages/caja/RegistrarPagoPage.test.tsx) | Pago total y mixto, referencia, devolución, falta de caja, hora de Bogotá, recarga tras conflictos, acceso directo y «Cobrar» según rol, estado y saldo. | TypeScript y formato pasan. Pendiente Vitest y compilación Vite. |

## Integración y criterios de éxito

En [la integración](../../../test/integration/caja/registrar-pago.repository.spec.ts) se requiere PostgreSQL aislado, migraciones aplicadas y TEST_DATABASE_URL. Todas las comprobaciones siguientes quedan pendientes de Orquestación.

| Caso | Pasos | Resultado exigido |
|---|---|---|
| NFR-001 y SC-001 | Lanzar dos cobros de 250000 por el total de la misma factura y observar el bloqueo. | Un 201 y un 409 PAGO_EXCEDE_SALDO. Saldo 0, versión 2, neto 250000. Ninguna factura con neto mayor al total. |
| SC-002 y devolución única | Devolver simultáneamente el mismo pago. Contrastar movimientos con las sesiones de la clínica. Repetir omitiendo la lectura previa de devolución. | Un 201 y un 409 PAGO_YA_DEVUELTO. Neto cero, saldo 250000, versión 3 y 100 % con sesión. La clave única detiene el duplicado. |
| Pago y cierre | Hacer que cada operación tome primero la caja en pruebas separadas. | Si gana el pago entra en el esperado de 350000. Si gana el cierre queda la base de 100000 y 409 CAJA_NO_ABIERTA sin pago. |
| Cerrar y devolver en otra caja | Base 100000, efectivo 250000 y contado 345000. Devolver después en otro turno. | Esperado 350000, diferencia −5000. Solo el segundo arqueo recibe la devolución y neto −250000. |
| Aislamiento | Intentar leer, cobrar y devolver desde otra clínica con caja abierta. | 404 en HTTP, lista vacía en el acceso a datos de la clínica ajena y saldo original intacto. |

Se considera crítico un sobrepago, una devolución duplicada o un movimiento en otra clínica o caja. Es mayor un bloqueo del cobro válido y menor un defecto de presentación sin efecto contable.

## Auditoría de pagos y arqueo

Pasan los dos casos «rechaza el pago por el campo» de `registrar-pago.e2e-spec.ts`. CHEQUE y efectivo sin recibido dan 400 DATOS_INVALIDOS en medio y recibido respectivamente. No hay pagos y la factura sigue pendiente con saldo 89400.00 y versión 1. El exceso da el mismo 400 al cerrar y consultar. Tras devolver el pago se recupera la consulta con el máximo y la sesión abierta.
