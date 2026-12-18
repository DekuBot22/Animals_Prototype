<!-- Feature M3-004 -->
# Casos de prueba del registro de cargos de la atención

**TC-004-registrar-cargos-de-la-atencion** · 14 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Codex · Revisión de Orquestación · P1.

**Aprobado.** Con las correcciones de la auditoría, la selección de cargos (M3-004 y M3-006) dio 158 de 158. En M3 pasaron 647 con 76 omitidas y 196 de 196 e2e. El 15-dic-2026 Orquestación corrió la integración con PostgreSQL 16 y RabbitMQ: 75 de 75 en M3, 18 de ellas de M3-004.

## Objetivo y referencias

Comprobar que cada atención deja las líneas cobrables en su clínica, sede y cuenta sin duplicar ni alterar precios. Ver [especificación](../1-functional/registrar_cargos_de_la_atencion.md), [plan](../2-technical/plan.md), [ejemplo completo](../2-technical/contracts/evento-ATENCION_FINALIZADA.md) e [implementación y rupturas](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

El ejemplo de Ana Pérez y Luna inicia el 1 de diciembre de 2026 a las 22:55 en Bogotá. No hay pantalla. Se entrega el aviso al consumidor con inbox y canal en memoria. Las pruebas del caso de uso simulan los puertos y la prueba de zona usa RecargosService con reglas en memoria. El arranque se verifica con la aplicación e2e del módulo.

Para repetir los escenarios en PostgreSQL se necesita la migración aplicada y TEST_DATABASE_URL. Las pruebas de transporte requieren además TEST_RABBITMQ_URL en un entorno aislado. Se crean clínicas y eventos independientes y se eliminan sus datos tras cada prueba. Los cinco casos tienen el nombre exacto de la especificación en [la integración](../../../test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts). Los resultados locales provienen de [unitarias](../../../test/unit/cargos/registrar-cargos-de-la-atencion.service.spec.ts) y [contrato](../../../test/contract/atencion-finalizada.consumo.spec.ts).

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Cargos | Entregar la urgencia de ejemplo sin reglas. | Servicio de 95.000 y producto de 18.000 pendientes, con la sede, el tutor, su documento, la mascota y el inicio originales. | Pasa «Cargos del ejemplo completo» en memoria con todos los campos. Pasa con PostgreSQL 16 (15-dic-2026). |
| US1.2 Recargo | Activar nocturno del 30 % de 19:00 a 07:00 para URGENCIA. Entregar la atención. | Recargo de 28.500 en el servicio. Producto sin recargo. | Pasan «Recargo de la línea» y «el insumo no lleva recargo». Pasa con PostgreSQL 16 (15-dic-2026). |
| US1.3 Insumo no facturable | Cambiar facturable a false y procesar. | Solo un servicio. | Pasa «Insumo no facturable no genera cargo». Pasa con PostgreSQL 16 (15-dic-2026). |
| US1.4 Evolución | Usar EVOLUCION con UUID de hospitalización. Procesar varias líneas. | Todas comparten hospitalización. | Pasan «Evolución exige hospitalización» y «Evolución agrupa». Pasa con PostgreSQL 16 (15-dic-2026). |
| US1.5 Reenvío | Repetir el evento y luego enviar otro evento de la misma atención con cambio de precio y nombre. | Se mantienen los dos cargos iniciales sin cambios. | El mismo evento se confirma dos veces con un solo lote en memoria. Con PostgreSQL pasa también el segundo identificador. |

## Límites, controles y errores

| Prueba | Acción y expectativa | Resultado |
|---|---|---|
| Validación de la atención | Alterar origen, versión, UUID, tipo, hospitalización, fecha, campos de texto, documento, arreglos, categorías, importes y booleano. Repetir líneas entre listas. Aceptar límites válidos y datos ajenos sin consumirlos. | Unitarias aprobadas. |
| BR-001 y BR-002 | Probar cantidad 2 y precio 95.000 al 30 %, y 0.15 al 30 %. | Se obtuvieron 57000.00 y 0.05. El producto conserva los tres valores nulos. |
| T017 y T018 | Comparar Bogotá y Tokio al mismo instante. Enviar zona inexistente, desplazamiento sin zona, falta de clínica e insumo inválido tras servicio válido. | Recargo solo en Bogotá. Contrato aprobado con RECHAZADO directo a DLQ, sin consultar recargos ni guardar filas. Pasa con PostgreSQL 16 (15-dic-2026). |
| Fallo transitorio | Hacer fallar el lote, comprobar reversión de la reclamación y entregar de nuevo. | Pasa en memoria con reintento y posterior PROCESADO. |
| T004 y transporte | Comprobar las tres colas, publicar en veterinaria.events con pacientes.atencion.finalizada y repetir sin clínica. | Topología y DLQ pasan con canal simulado. Con RabbitMQ real pasan las tres colas, el ejemplo publicado y el sobre sin clínica en la DLQ. |
| Aislamiento y orden | Enviar las mismas claves en clínicas con reglas distintas. Verificar un lote ordenado por origen_linea. | Pasa [la sentencia parametrizada](../../../test/unit/cargos/prisma-cargo.repository.spec.ts) con doble. El aislamiento pasa con PostgreSQL 16 (15-dic-2026). |
| Concurrencia y SC-002 | Entregar parejas simultáneas con el mismo evento y con eventos distintos y servicios invertidos. Exigir tres líneas únicas, PROCESADO y ausencia de 40P01. | Pasa con PostgreSQL. El orden de inserción lo protege la prueba unitaria; con la base, el interbloqueo depende del momento. |
| NFR-001 y SC-001 | Medir el procesamiento del ejemplo y comprobar las dos líneas en menos de 5 segundos. | Pasa con PostgreSQL 16 (15-dic-2026). |
| Importe de la línea fuera de `numeric(12,2)` | Servicio de 6000000000.00 × 2 con 100 % de recargo, servicio sin recargo, insumo de 6000000000.00 × 2 y servicio de 5000000000.00 × 1 con 100 %. Una línea que se desborda junto a una válida. Límite exacto de 9999999999.99 (servicio sin recargo, insumo, 3 × 3333333333.33 y 6666666666.66 con 50 %). | Unitarias aprobadas: error «La línea <lineaId> excede el importe máximo permitido.» antes de insertar y sin cargos parciales. Contrato aprobado: RECHAZADO a la DLQ sin reintentos ni inserción. Pasa con PostgreSQL 16 (15-dic-2026). |
| Carácter nulo en un texto | `\u0000` en mascota, tutor, documento, código y nombre de servicio e insumo. | Unitarias aprobadas. Contrato aprobado: RECHAZADO a la DLQ. Con PostgreSQL, «tutor.nombre» queda RECHAZADO sin cargos (15-dic-2026). |
| M3-002 T027 (SC-002) | Con nocturno de 30 % y festivo de 25 % activos para URGENCIA, procesar una urgencia de las 22:55 de un festivo. | Pasa con PostgreSQL (15-dic-2026): un solo cargo de servicio con recargo NOCTURNO de 30 % y valor 28500.00, no 55 %. |
| M3-002 T024 y M3-003 T022 | Guardar nocturno de 28.500 y festivo de 23.750. Cambiar porcentaje, desactivar y quitar el festivo. Comparar todas las filas tras cada paso. | Pasa con PostgreSQL 16 (15-dic-2026). |

Rupturas de las dos correcciones (quitar el tope del importe y aceptar el carácter nulo), con su prueba y sus SHA-256, en [implementación](../3-implementation/implementacion.md#correcciones-de-la-auditoría-importe-fuera-de-rango-y-carácter-nulo).

**Severidad crítica** para mezcla de clínicas, duplicados, pérdida de cargos o importes alterados. **Mayor** para rechazo, reintento o plazo incorrectos. Registrar la prueba, la entrega y el estado del inbox al informar una falla.

<!-- Feature M3-004 -->
## Tramo de cierre 3

T012 en `registrar-cargos-de-la-atencion.consumer.spec.ts` debe observar los dos cargos de la atención dentro de la transacción antes del error `40001` en cada una de las seis entregas. Tras cada fallo debe comprobar cero cargos. Los reintentos del 1 al 5 deben llegar sin registro confirmado en el inbox. Tras el sexto fallo, la DLQ y `evento_procesado` deben coincidir en `REVISION_MANUAL` y `REINTENTOS_AGOTADOS`.

El orquestador la ejecutó el 17-dic-2026 con PostgreSQL y RabbitMQ: pasa (facturación 146 de 146), y con el efecto fuera de la transacción del inbox falla.

En `topologia-modulo.integracion.spec.ts`, comprobar que `veterinaria.events` dirige `pacientes.atencion.finalizada` a `facturacion.atencion-finalizada`. Comprobar también que `facturacion.direct` enlaza esa cola, su `.retry.30s` y su `.dlq` por sus nombres exactos. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (facturación 146 de 146).

<!-- Feature M3-004 -->
## Tramo de integración (17-dic-2026)

| Caso | Preparación y acción | Resultado esperado | Prueba | Resultado real |
|---|---|---|---|---|
| `hospitalizacionId` ausente | Entregar el evento de ejemplo sin la clave `hospitalizacionId`. | Se procesa como una atención sin hospitalización: los cargos quedan con `hospitalizacionId` nulo. | `leer-atencion.spec.ts` y `atencion-finalizada.consumo.spec.ts` | Pasa |
| Evolución sin la clave | Cambiar el tipo a `EVOLUCION` y quitar la clave. | `SOBRE_EVENTO_INVALIDO`: la evolución exige su hospitalización. | `leer-atencion.spec.ts` | Pasa |
| Hospitalización en una consulta | Enviar una hospitalización con un tipo distinto de `EVOLUCION`. | `SOBRE_EVENTO_INVALIDO`. Con `EVOLUCION` se lee. | `leer-atencion.spec.ts` | Pasa |
