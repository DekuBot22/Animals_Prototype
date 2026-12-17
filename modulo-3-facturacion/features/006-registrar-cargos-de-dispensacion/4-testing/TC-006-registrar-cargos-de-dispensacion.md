<!-- Feature M3-006 -->
# Casos de prueba del registro de cargos de dispensación

**TC-006-registrar-cargos-de-dispensacion** · 15 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Claude (constructor de respaldo) · Revisión de Orquestación · P1.

**Aprobado.** La selección de M3-006 (unitarias y contrato) dio 67 de 67. En M3 pasaron 647 con 76 omitidas y 196 de 196 e2e. El 15-dic-2026 Orquestación corrió la integración con PostgreSQL 16 y RabbitMQ: 75 de 75 en M3, 15 de ellas de M3-006.

## Objetivo y referencias

Comprobar que cada dispensación deja un cargo `PRODUCTO` por línea en la cuenta del tutor y la sede de la entrega, con el precio base de Farmacia, sin recargo y sin duplicar. Ver [especificación](../1-functional/registrar_cargos_de_dispensacion.md), [plan](../2-technical/plan.md), [ejemplo completo](../2-technical/contracts/evento-PRODUCTOS_DISPENSADOS.md) e [implementación y rupturas](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

El ejemplo de Ana Pérez y Luna: 14 tabletas de amoxicilina a 1.200, entregadas el 2 de diciembre de 2026 a las 08:30 en Bogotá. No hay pantalla. Se entrega el aviso al consumidor con inbox y canal en memoria. Los casos de uso se prueban con acceso a datos simulado.

Para repetir los escenarios con PostgreSQL se necesita la migración de M3-004 aplicada y `TEST_DATABASE_URL`. El bloque de transporte requiere además `TEST_RABBITMQ_URL` en un entorno aislado. Se crean clínicas y eventos independientes y se eliminan tras cada prueba. Resultados locales: [unitarias](../../../test/unit/cargos/registrar-cargos-de-dispensacion.service.spec.ts) y [contrato](../../../test/contract/productos-dispensados.consumo.spec.ts). Escritas y pendientes de correr: [integración](../../../test/integration/cargos/registrar-cargos-de-dispensacion.consumer.spec.ts).

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Cargo | Entregar el aviso de ejemplo. | Un cargo `PRODUCTO` `PENDIENTE` de 14 × 1.200, impuesto `EXCLUIDO`, sin recargo, con la sede, el tutor, su documento, la mascota y la fecha de entrega originales. | Pasan «Cargo: 14 tabletas…» y «Cargo del ejemplo completo del contrato» (todos los campos). Pasa con PostgreSQL 16 (15-dic-2026). |
| US1.2 Dispensación parcial | Dos entregas de la misma receta (distinto `dispensacionId`; la segunda repite el `lineaId` y suma otra línea). | Tres cargos, los de cada entrega. | Pasa en memoria «Dispensación parcial…» (claves distintas). La integración con PostgreSQL con el mismo nombre pasa; tomar `origen_id` de `sedeId` la hace fallar con la base real. |
| US1.3 Reenvío | Repetir el evento y luego enviar otro evento de la misma dispensación con cambio de precio y nombre. | No se duplica nada y se conserva el cargo inicial. | El mismo evento se confirma dos veces con un solo lote en memoria. Con PostgreSQL pasa también el segundo identificador. |

## Límites, controles y errores

| Prueba | Acción y expectativa | Resultado |
|---|---|---|
| Validación de la dispensación | Alterar emisor, versión, UUID, fecha, textos, documento, arreglos, impuesto, cantidades, precios y líneas repetidas (incluso en mayúsculas). Aceptar límites y datos ajenos sin consumirlos (receta, producto, lote, unidad). | Unitarias aprobadas. |
| Carácter nulo | Un `\u0000` en cada texto (mascota, tutor, documento, nombre del producto). | Rechazado en todos. |
| T014 | Una entrega de noche no lleva recargo ni categoría de servicio. | Pasa en memoria. Con regla nocturna real, pasa con PostgreSQL. |
| Importe máximo | 6000000000.00 × 2 se rechaza antes de insertar, con «La línea <id> excede el importe máximo permitido.», y no deja las demás líneas del aviso. 3333333333.33 × 3 (= 9999999999.99) se acepta y 9999999999.99 × 1.01 se rechaza. | Unitarias y contrato aprobadas: `RECHAZADO` a la DLQ. Con PostgreSQL queda `RECHAZADO` sin cargos. |
| Contrato | Rechazo directo a la DLQ de: sin `clinicaId`, zona inválida, línea inválida, otro emisor, versión 2, importe fuera de rango y carácter nulo; otro tipo de evento en la cola. | Aprobado: `RECHAZADO` con `x-estado`, sin reintentos y sin llamar al acceso a datos. |
| Fallo transitorio | Hacer fallar el lote, comprobar reversión de la reclamación y entregar de nuevo. | Pasa en memoria con reintento (`.retry.30s`) y posterior `PROCESADO`. |
| T003 | Comprobar las tres colas, el enlace a `farmacia.productos.dispensados` y el retorno a los 30 segundos. | Topología aprobada con canal simulado y con RabbitMQ real. |
| Aislamiento y convivencia con M3-004 | Misma dispensación en dos clínicas. Una atención y una dispensación con el mismo `origen_id` y `origen_linea`. | Pasa con PostgreSQL: quedan dos cargos por clínica y dos por convivencia (el `origen` distingue). |
| Concurrencia | Parejas simultáneas con el mismo evento y con eventos distintos y líneas invertidas. Exigir `PROCESADO` y ausencia de 40P01. | Pasa con PostgreSQL. El orden de inserción lo protege la prueba unitaria; con la base, quitarlo no hizo fallar esta prueba en 5 corridas, porque el interbloqueo depende del momento. |
| NFR-001 y SC-001 | Medir el procesamiento del ejemplo (menos de 5 s) y comprobar su cargo. | Pasa con PostgreSQL. |
| Transporte con RabbitMQ | Publicar el ejemplo en `veterinaria.events` con `farmacia.productos.dispensados`. Publicar otro sin `clinicaId`. | Pasa con RabbitMQ: queda el cargo y el segundo termina en `facturacion.productos-dispensados.dlq` como `RECHAZADO`. |

**Severidad crítica** para mezcla de clínicas, duplicados, pérdida de cargos, recargo en un producto o importes alterados. **Mayor** para rechazo, reintento o plazo incorrectos. Registrar la prueba, la entrega y el estado del inbox al informar una falla.

<!-- Feature M3-006 -->
## Tramo de cierre 3

En `topologia-modulo.integracion.spec.ts`, comprobar que `veterinaria.events` dirige `farmacia.productos.dispensados` a `facturacion.productos-dispensados`. Comprobar también que `facturacion.direct` enlaza esa cola, su `.retry.30s` y su `.dlq` por sus nombres exactos. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (facturación 146 de 146).
