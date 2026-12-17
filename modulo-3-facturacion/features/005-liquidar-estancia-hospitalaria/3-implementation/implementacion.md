<!-- Feature M3-005 -->
# Implementación de la liquidación de estancia hospitalaria

[Especificación](../1-functional/liquidar_estancia_hospitalaria.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Contrato](../2-technical/contracts/evento-ALTA_REGISTRADA.md) · [Casos de prueba](../4-testing/TC-005-liquidar-estancia-hospitalaria.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Cobertura |
|---|---|---|
| Entrada | `src/infrastructure/adapters/in/messaging/cargos/{alta-registrada.consumer,leer-alta,campos-evento}.ts` | FR-001. Sobre común, datos de Agenda y clasificación por el inbox. Reutiliza los lectores de M3-006 y la lista `IMPUESTOS`, que `campos-evento.ts` exporta y `leer-alta.ts` importa. |
| Dominio | `src/domain/model/cargos/estancia-liquidada.ts` | FR-002, T017 y T018. Orden por fecha, agrupación, validación del tramo e importe con decimal.js. |
| Puertos | `src/domain/ports/in/cargos/liquidar-estancia-hospitalaria.use-case.ts`, `src/domain/ports/out/cargos/estancia.repository.port.ts` | FR-001 a FR-004. Alta validada y escrituras con la misma transacción. |
| Aplicación | `src/application/services/cargos/liquidar-estancia-hospitalaria.service.ts` | FR-003 y FR-004. La primera alta habilita la escritura del lote. |
| Persistencia | `prisma/schema.prisma`, `prisma/migrations/20261222000000_liquidar_estancia_hospitalaria/migration.sql`, `src/infrastructure/adapters/out/persistence/cargos/prisma-estancia.repository.ts` | FR-003, FR-004 y BR-001. Clave compuesta y consulta por clínica y hospitalización. |
| Configuración | `src/infrastructure/config/{cargos,facturas}.module.ts` | FR-001 y BR-001. Se registra el consumidor y se sustituye el adaptador neutro de estancias, eliminado tras comprobar que nadie más lo usaba. |
| Pruebas | `test/support/{alta-registrada,facturar-cuenta}.ts`, `test/unit/cargos/liquidar-estancia-hospitalaria.service.spec.ts`, `test/contract/alta-registrada.consumo.spec.ts`, `test/e2e/liquidar-estancia-hospitalaria.e2e-spec.ts`, `test/integration/cargos/liquidar-estancia-hospitalaria.consumer.spec.ts` | Cuatro escenarios, límites, contrato, factura, aislamiento, concurrencia, NFR-001 y SC-001. |

## Recorrido

1. La cola existente `facturacion.alta-registrada` recibe `agenda.alta.registrada`. El inbox valida el sobre y reclama el evento en la transacción del efecto. Un evento procesado se confirma sin repetir el trabajo. El lector comprueba Agenda v1, UUID, fechas, textos, enumeraciones y cada noche antes de guardar.
2. El dominio compara los instantes de ingreso y alta. Ordena las noches por fecha y rechaza fechas repetidas, inconsistencias de tramo e importes fuera de rango. El mapa conserva el orden de la primera noche de cada tramo. Cada cargo copia tutor, mascota, sede, hospitalización e impuesto. La cantidad es texto decimal. La fecha de servicio es la del alta. El consumidor no consulta otros módulos ni calcula recargos.
3. La aplicación intenta insertar la estancia antes de tocar los cargos. Si dos eventos distintos llegan a la vez, la clave compuesta deja que solo uno obtenga fila en RETURNING. El otro conserva los datos iniciales y queda procesado. El acceso a datos de M3-004 inserta el lote con la clave de clínica, origen, hospitalización y tramo. Un error revierte el efecto y la reclamación.
4. La base envía datos inválidos a la DLQ como RECHAZADO, con constancia si hay eventoId válido. Reintenta los fallos transitorios cada 30 segundos hasta cinco veces. Los errores permanentes de persistencia y los reintentos agotados van a revisión manual.
5. En M3-010, la cuenta muestra la hospitalización en curso y el grupo sin liquidar. Al emitir, se exige la estancia en la misma clínica. Tras el alta, la cuenta permite facturar las evoluciones y la estancia juntas.

## Decisiones y límites

- **Decisión de implementación (por confirmar)**. El tipo de cargo previo admite atención y dispensación. `CargoEstancia` especializa origen y tipo, y `CargosEstanciaPort` usa el mismo proveedor `CARGO_REPOSITORY` para aprovechar su SQL sin modificar M3-004 ni M3-006. El adaptador de estancia implementa tanto la inserción como la consulta de M3-010.
- **Decisión de implementación (por confirmar)**. La primera noche se determina por fecha local aunque el arreglo venga desordenado. Las tarifas se normalizan a dos decimales antes de compararlas. Se conserva el texto original válido como en M3-004. Jest recoge el contrato con el sufijo `.consumo.spec.ts`.
- M2-015 construye las fechas con offset y calcula una noche por fecha, incluida una para el alta el día de ingreso. Su prueba de contrato compara el sobre de salida con el ejemplo común salvo eventoId. Las dos variantes pasan en M3. No se ejecutó M2.
- **Huecos del contrato**. En `docs/contratos-integracion.md:445-452` falta el máximo de 1000 noches, la precisión y el tope de tarifa y total, y la lista de categorías de impuesto. El bucle de `modulo-2-agenda/src/domain/model/hospitalizacion/noche-cobrable.ts` no limita la duración a 1000 noches. Una estancia mayor podría llegar a la DLQ. M3 aplica los límites decididos por Orquestación. No se modificó el contrato.
- Sin dependencias nuevas ni pantalla.

## Cómo probar

Desde el módulo, ejecutar en serie `npx jest --runInBand --runTestsByPath test/unit/cargos/liquidar-estancia-hospitalaria.service.spec.ts test/contract/alta-registrada.consumo.spec.ts` y `npx jest --config ./test/jest-e2e.json --runInBand liquidar-estancia-hospitalaria`. Pasaron 62 de 62 y 1 de 1 respectivamente.

Orquestación aplica las migraciones en una base de prueba, verifica que el diff de Prisma quede vacío y configura TEST_DATABASE_URL y TEST_RABBITMQ_URL para un entorno aislado. Ejecuta `npx jest --runInBand --runTestsByPath test/integration/cargos/liquidar-estancia-hospitalaria.consumer.spec.ts`. Hay seis casos de PostgreSQL y dos que además usan RabbitMQ. Los tiempos de espera de apertura y cierre son explícitos.

## Rupturas controladas

Se ejecutó cada unitaria por separado, se comprobó su fallo y se restauraron los bytes originales. Las tres primeras alteraciones fueron en `estancia-liquidada.ts` y la última en `prisma-estancia.repository.ts`.

| Ruptura detectada | SHA-256 original | Alterado | Restaurado |
|---|---|---|---|
| Asignar 500.00 de recargo. Falló «Estancia con un cargo por tramo sin recargo». | `038f99b817b3c99e927a6810f578b0735301baa0dd6a2685c27f9ed6e7caafa2` | `d73b9d2b16227cf085c5e6adc7d26f7e6c8816650c631dfd2d55df85a3a31ddc` | `038f99b817b3c99e927a6810f578b0735301baa0dd6a2685c27f9ed6e7caafa2` |
| Guardar por fecha. «Estancia» recibió dos cargos de una noche. | `038f99b817b3c99e927a6810f578b0735301baa0dd6a2685c27f9ed6e7caafa2` | `e2479b2f2562148f534d426bcddffa4ecb6112d1cbd7cdbefffff20a9b5f86e2` | `038f99b817b3c99e927a6810f578b0735301baa0dd6a2685c27f9ed6e7caafa2` |
| Omitir la comparación de tarifa. «RECHAZADO sin escribir por tarifas distintas» recibió PROCESADO. | `038f99b817b3c99e927a6810f578b0735301baa0dd6a2685c27f9ed6e7caafa2` | `8386ba52712d83e68e3ed7ab450bd336b6ddbc8848a5babeeea90177b213ab17` | `038f99b817b3c99e927a6810f578b0735301baa0dd6a2685c27f9ed6e7caafa2` |
| Devolver siempre false en liquidada. Falló «liquidada usa el cliente recibido y ambas claves». | `86493778544090ae9de44bbf768922b7d7a3156b97ba9a0c6fb51640d7838b05` | `004e5e72ab722ce34c3bd224b9ccdc75d78733064c3a8850faf517d08e73a989` | `86493778544090ae9de44bbf768922b7d7a3156b97ba9a0c6fb51640d7838b05` |

## Correcciones de la auditoría (15-dic-2026)

Dos hallazgos bajos, sin cambio de comportamiento:

1. **Constante repetida.** `leer-alta.ts` definía su propia lista `IMPUESTOS`. Ahora usa la de `campos-evento.ts`, que pasa a exportarla (`export const IMPUESTOS`). Archivos tocados: `src/infrastructure/adapters/in/messaging/cargos/{campos-evento,leer-alta}.ts`.
2. **Orden de los imports.** En `src/infrastructure/config/cargos.module.ts`, `import { Module }` queda primero, como en los demás módulos.

Las pruebas de M3-005 no se modificaron. Con las correcciones pasan `test/unit/cargos/liquidar-estancia-hospitalaria.service.spec.ts` y `test/contract/alta-registrada.consumo.spec.ts` dentro de la corrida completa (Jest 931 de 1061 con 130 omitidas, e2e 293 de 293).

### Ruptura pendiente para Orquestación con PostgreSQL

Guardar el archivo original y su SHA-256. En `prisma-estancia.repository.ts` quitar solo `ON CONFLICT (clinica_id, hospitalizacion_id) DO NOTHING`, conservando RETURNING. Con TEST_DATABASE_URL, ejecutar la integración anterior con `-t "Reenvío|concurrentes"`. Debe fallar el procesamiento del segundo eventoId por la clave repetida. Registrar el SHA-256 alterado, restaurar el original, comparar su SHA-256 y repetir los casos en verde.

<!-- Feature M3-005 -->
## Tramo de cierre 3

Para T011 de la base, `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` inicia `MensajeriaModule` con la configuración real. Consulta de forma pasiva los exchanges y las colas del consumidor y lee los enlaces desde la API de gestión en el puerto 15672. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (facturación 146 de 146).
