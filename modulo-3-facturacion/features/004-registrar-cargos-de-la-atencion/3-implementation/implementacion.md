<!-- Feature M3-004 -->
# Implementación del registro de cargos de la atención

[Especificación](../1-functional/registrar_cargos_de_la_atencion.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Contrato](../2-technical/contracts/evento-ATENCION_FINALIZADA.md) · [Casos de prueba](../4-testing/TC-004-registrar-cargos-de-la-atencion.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Cobertura |
|---|---|---|
| Entrada | `src/infrastructure/adapters/in/messaging/cargos/{atencion-finalizada.consumer,leer-atencion,campos-evento}.ts` | FR-001, T017 y T018. Consumidor, lectura de los campos necesarios y lectores comunes con M3-006 (`campos-evento.ts`, que rechaza el carácter nulo en cualquier texto). |
| Dominio | `src/domain/model/cargos/cargo.ts` | FR-002 a FR-004, BR-001 y BR-002. Datos de cobro, copia del precio, cálculo decimal del recargo y tope del importe de la línea (`exigirImporteDeLinea`). |
| Puertos | `src/domain/ports/in/cargos/registrar-cargos-de-la-atencion.use-case.ts`, `src/domain/ports/out/cargos/cargo.repository.port.ts` | FR-001 y FR-005. Entrada validada y escritura transaccional por lote. |
| Aplicación | `src/application/services/cargos/registrar-cargos-de-la-atencion.service.ts` | FR-002 a FR-005. Consulta de reglas y orden de escritura. |
| Persistencia | `src/infrastructure/adapters/out/persistence/cargos/prisma-cargo.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/20261217000000_registrar_cargos_de_la_atencion/migration.sql` | FR-004, FR-005 y SC-002. Restricciones, identidad de línea por clínica y escritura sin sustitución. |
| Configuración | `src/infrastructure/config/cargos.module.ts`, `src/app.module.ts` | FR-001. Registro de puertos, consumidor y adaptador en la aplicación. |
| Pruebas | `test/support/atencion-finalizada.ts`, `test/unit/cargos/{registrar-cargos-de-la-atencion.service,prisma-cargo.repository}.spec.ts`, `test/contract/atencion-finalizada.consumo.spec.ts`, `test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts` | Escenarios, límites, aislamiento, concurrencia, NFR-001, SC-001, SC-002 y conservación de cargos de M3-002 y M3-003. |

## Recorrido

1. La topología existente enlaza `pacientes.atencion.finalizada` con `facturacion.atencion-finalizada`. ConsumidorBase delega en ProcesarEventoService la validación del sobre, la reclamación del evento y la transacción. Un duplicado ya procesado recibe confirmación sin repetir el efecto.
2. El lector valida la versión y el emisor. Rechaza cualquier texto con el carácter nulo, que PostgreSQL no guarda. Proyecta los datos usados por M3, incluida cada línea no facturable, y comprueba la unicidad entre ambas listas. Un error lanza SobreEventoInvalidoError antes de calcular o escribir cargos. El inbox revierte la reclamación y deja constancia del rechazo. El consumidor confirma la publicación en la DLQ antes de reconocer la entrega.
3. RecargosService recibe clínica, categoría, inicio, zona y la misma transacción del inbox. El dominio conserva el precio base y calcula el recargo sobre toda la línea. Después comprueba que precio base × cantidad + recargo no pase de 9999999999.99; si pasa, lanza SobreEventoInvalidoError («La línea <lineaId> excede el importe máximo permitido.») dentro de la transacción del inbox y antes del INSERT, así que el aviso queda RECHAZADO sin dejar ningún cargo. Para dos servicios de 95.000 cobrados como cantidad 2 al 30 % se guardan 57.000. El producto facturable conserva el impuesto y queda sin código, categoría de servicio ni recargo. La evolución copia su hospitalización en todas las filas.
4. La aplicación ordena los UUID de línea antes del único INSERT parametrizado. La clave única incluye clínica, origen, atención y línea. PostgreSQL asigna el id y la fecha de creación. El conflicto conserva el cargo inicial, incluso si el reenvío cambia la descripción o el precio. Un fallo transitorio revierte la transacción y permite reintentar. Se mantienen las políticas de la base, sin una clasificación propia de revisión manual.

### Concurrencia

Con igual eventoId, la segunda reclamación debe esperar la primera y devolver duplicado tras su confirmación. Con identificadores diferentes, ambos avisos pueden reclamar su evento. Las líneas en orden estable evitan que los dos lotes pidan las mismas claves en orden inverso. La prueba lanza cada par con Promise.all, admite REINTENTAR solo si la siguiente entrega queda PROCESADO y comprueba los estados, las claves finales y la ausencia de 40P01 aun cuando haya reintento. Con PostgreSQL 16 pasa (15-dic-2026). El orden de inserción lo protege la prueba unitaria: con la base, el interbloqueo depende del momento y la prueba de concurrencia no lo garantiza.

## Decisiones y límites

**Decisión de implementación (por confirmar).** Los UUID se normalizan a minúsculas porque origen_linea es texto. Se conservan sin recorte los campos descriptivos. Cada categoría se consulta una vez por aviso. Se usa el sufijo `.consumo.spec.ts` que descubre Jest. El lector complementa la validación común porque Intl en Node 24 acepta desplazamientos como `+03:00` sin nombre IANA. No se modificó el validador compartido. Sin dependencias nuevas.

**Contrato por aclarar.** El [tope de la línea](../../../../docs/contratos-integracion.md#L27) cubre cantidad por precio. Facturación comprueba además que la suma de ese importe y el recargo quepa en `numeric(12,2)` (`src/domain/model/cargos/cargo.ts:67–78`). Una unidad a 6000000000.00 cumple el contrato, pero con un recargo del 100 % suma 12000000000.00. M1 desconoce ese recargo. Falta acordar cómo tratar este caso entre los módulos.

La corrección previa de la auditoría evita que el desbordamiento llegue a PostgreSQL (SQLSTATE 22003) y acabe tras cinco reintentos en `REVISION_MANUAL`. El dominio rechaza el aviso completo y lo envía a la DLQ sin truncar el importe. El lector también rechaza los textos con el carácter nulo (SQLSTATE 22021). La [opcionalidad de la hospitalización](../../../../docs/contratos-integracion.md#L55) se detalla al final.

## Cómo probar

En M3, generar el cliente con `npx prisma generate`. Sin las URL de integración, ejecutar en serie `npx jest --runInBand` y `npx jest --config ./test/jest-e2e.json --runInBand`. Con las correcciones de la auditoría pasaron 647 de 723 con 76 omitidas (las pruebas con PostgreSQL y RabbitMQ) y 196 de 196 e2e. La selección de cargos (unitarias y contrato de M3-004 y M3-006) dio 158 de 158. Pasaron typecheck, lint, Prettier, validación Prisma con URL ficticia y build.

Orquestación puede aplicar la migración en una base de pruebas y definir TEST_DATABASE_URL. Con TEST_RABBITMQ_URL se habilita también la publicación en un broker de pruebas aislado. Ejecutar `npx jest --runInBand --runTestsByPath test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts`. Las clínicas y los eventos se generan por prueba. Los datos de negocio y el inicio del ejemplo son fijos. El cronómetro de NFR-001 mide únicamente el procesamiento. El cierre libera RabbitMQ y desconecta Prisma aun si falla el primer cierre.

## Rupturas controladas

Se alteró una regla por ejecución de `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/unit/cargos/registrar-cargos-de-la-atencion.service.spec.ts -t <filtro>`. Las cinco devolvieron 1 por la aserción indicada. Se restauraron los bytes en finally y se compararon las huellas antes de continuar. La selección completa habilitada pasó tras la restauración.

| Cambio y prueba que lo detectó | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| `cargo.ts` aplicó el recargo del servicio al producto. «el insumo no lleva recargo» detectó 5400.00. | `256A8C36EB0DEC48775B419A3C9BA0A991163ABE75017F342315C660AEA16CD2` | `16B93C0C0E245DB624351648D27B57174B8D1A4E1F053B63BD0AA8CBDC190FE4` | `256A8C36EB0DEC48775B419A3C9BA0A991163ABE75017F342315C660AEA16CD2` |
| `cargo.ts` omitió el filtro facturable. «Insumo no facturable» recibió dos cargos. | `256A8C36EB0DEC48775B419A3C9BA0A991163ABE75017F342315C660AEA16CD2` | `F80C113E5F4C72A6AD401D73E25A88AB6AD6F48D9F445F0970BB7FD3F0A9E8E2` | `256A8C36EB0DEC48775B419A3C9BA0A991163ABE75017F342315C660AEA16CD2` |
| El caso de uso sustituyó la zona por UTC. «T017 usa la zona» detectó 28500.00 de más en Tokio. | `9E74419F90E38A25ACCC47E5CB8A86A949FF44A33DEA16781B02361E67F39AAB` | `03E1871399D3E29E7AD4E3D455DC66E067D09350CEB048318BD5FE423358217D` | `9E74419F90E38A25ACCC47E5CB8A86A949FF44A33DEA16781B02361E67F39AAB` |
| `leer-atencion.ts` anuló la equivalencia. «Evolución exige hospitalización» dejó de lanzar el error esperado. | `B1F37C85C90DCD63EF67D88B5250944E7EE22DB5C8EB32474AF888E891AB46A2` | `F1F2F377E4F52ABB62663F7336B489E3749268411454AAD27B94E0180DAAB9FE` | `B1F37C85C90DCD63EF67D88B5250944E7EE22DB5C8EB32474AF888E891AB46A2` |
| `cargo.ts` cambió a ROUND_DOWN. «ROUND_HALF_UP» obtuvo 0.04 en vez de 0.05. | `256A8C36EB0DEC48775B419A3C9BA0A991163ABE75017F342315C660AEA16CD2` | `6F33A5BAC12A2ED8616B7A42C4D6DFFB4AF9B027E4B5AE873FAF182C71EF9F31` | `256A8C36EB0DEC48775B419A3C9BA0A991163ABE75017F342315C660AEA16CD2` |

### Dos rupturas para Orquestación con PostgreSQL

Aplicar por separado, guardar el SHA-256 alterado, restaurar siempre los bytes originales y repetir en verde el comando de integración con el filtro indicado.

1. Quitar `ON CONFLICT (clinica_id, origen, origen_id, origen_linea) DO NOTHING` en `prisma-cargo.repository.ts` y añadir `-t "Reenvío"`. El segundo evento con la misma atención debe fallar al intentar repetir las líneas. SHA-256 inicial `678847BAC2AD212928C4203C7FE91822235E7F45B49E2EF2D3BE6B5A0E59A128`.
2. Quitar `where: { clinicaId }` de `listar` en `src/infrastructure/adapters/out/persistence/configuracion/prisma-regla-recargo.repository.ts` y añadir `-t "Aislamiento entre clínicas"`. La segunda clínica recibiría el nocturno de la primera. Es la lectura con filtro por clínica de este recorrido. El adaptador de cargos solo inserta y delimita la clínica en la clave de conflicto. SHA-256 inicial `572F6D985DEE1E9619E8D1F54125666451F8D686C8A5D6AA1CB2125D1927FFBF`.

## Correcciones de la auditoría (importe fuera de rango y carácter nulo)

Se agregaron pruebas unitarias en `registrar-cargos-de-la-atencion.service.spec.ts` (servicio de 6000000000.00 × 2 con 100 % de recargo, servicio sin recargo, insumo, un servicio de 5000000000.00 × 1 con 100 %, el desbordamiento de una línea que deja sin cargos a las demás, y los límites exactos de 9999999999.99 con y sin recargo; el carácter nulo en cada campo de texto), casos en `atencion-finalizada.consumo.spec.ts` (RECHAZADO a la DLQ por importe y por carácter nulo) y dos casos de integración con PostgreSQL, que corre Orquestación. Con el importe fuera de rango, el contrato sí consulta el recargo (lo necesita para el total) y no inserta.

La integración de SC-002 sobre cargos almacenados (M3-002 T027) está escrita en `registrar-cargos-de-la-atencion.consumer.spec.ts` y queda para Orquestación: con la regla nocturna de 30 % y la festiva de 25 % activas para URGENCIA, la urgencia de las 22:55 de un festivo guarda un solo recargo, NOCTURNO de 30 % (el mayor, BR-001 de M3-002), con valor 28500.00.

### Rupturas de las dos correcciones

Cada una se aplicó, se corrió `npx jest --runInBand test/unit/cargos/registrar-cargos test/contract/atencion test/contract/productos` y se restauraron los bytes; los SHA-256 restaurados coinciden con los originales.

| Cambio y prueba que lo detectó | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| `cargo.ts`: se quitó la llamada a `exigirImporteDeLinea` en `cargosDeAtencion`. Fallaron 6 pruebas: los cuatro casos de «rechaza el … antes de insertar», «una línea que se desborda deja sin cargos a las demás» y «importe fuera de rango queda RECHAZADO en la DLQ». | `73115e3a2923ad80dccad12bbf2191ced65aec4b405e0083e77f7363445bc6c9` | `1121692ba06eef0e1b49be2abaff6870da614caff62ba96846657c7212d85011` | `73115e3a2923ad80dccad12bbf2191ced65aec4b405e0083e77f7363445bc6c9` |
| `campos-evento.ts`: `texto()` aceptó el carácter nulo. Fallaron 12 pruebas, las de cada campo de texto de los dos lectores y las dos de contrato «carácter nulo en un texto». | `a73aef699244be0eaa745a2ca68af7b68da83cd1188428d66d793828b0ad3565` | `46515ac34f2fb3eb1f13cbd6b0842022834f3ca700ef9aefa44d260967da06de` | `a73aef699244be0eaa745a2ca68af7b68da83cd1188428d66d793828b0ad3565` |

<!-- Feature M3-004 -->
## Tramo de cierre 3

`test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts` incorpora el agotamiento de reintentos de T012 de la base.

En T012, la prueba envuelve el efecto de `procesar` y espera a que termine. Solo para el evento de prueba, lee los dos cargos de la atención con `clienteDe(tx)` y provoca SQLSTATE `40001` en esa misma transacción. Tras cada fallo compara lo leído con el estado persistido, que debe mostrar cero cargos. Reinyecta cada reintento por `facturacion.direct` con sus cabeceras, sin esperar el TTL.

Ruptura de T012. En una copia de la prueba, sustituir `await efecto(evento, tx)` por `await efecto(evento, evento.eventoId === sobre.eventoId ? (prisma as unknown as typeof tx) : tx)`. Conservar la lectura y el fallo en `tx`. Al primer reintento, `comprobarReversion` debe fallar porque persisten los dos cargos. Restaurar la llamada original y repetir con los dos servicios.

El orquestador la corrió el 17-dic-2026 con PostgreSQL y RabbitMQ. Con la ruptura, T012 falla en `comprobarReversion` porque persisten los dos cargos. Restaurada con el SHA-256 igual, pasa (facturación 146 de 146). T012 de la base quedó marcada.

Para T011 de la base, `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` elimina las colas de prueba y sus enlaces antes de iniciar `MensajeriaModule` con el `MODULO` real, sin `AppModule`. Consulta de forma pasiva los exchanges y las colas del consumidor y lee los enlaces desde la API de gestión en el puerto 15672. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (facturación 146 de 146).

<!-- Feature M3-004 -->
## Tramo de integración (17-dic-2026): `hospitalizacionId` es opcional

El contrato (`docs/contratos-integracion.md`, campos de `ATENCION_FINALIZADA`) declara `hospitalizacionId` como opcional («No»). `src/infrastructure/adapters/in/messaging/cargos/leer-atencion.ts` exigía la clave aunque fuera nula y rechazaba un evento sin ella.

- Corrección: `datos.hospitalizacionId == null` (ausente o nulo) se lee como `null`, una atención sin hospitalización. Un valor que no es identificador sigue siendo `SOBRE_EVENTO_INVALIDO`, y la regla de que una evolución exige su hospitalización y las demás no la admiten sigue igual.
- Pruebas nuevas: `test/unit/cargos/leer-atencion.spec.ts` (4 pruebas: sin la clave, nulo, evolución sin la clave y hospitalización en una atención que no es evolución) y, en `test/contract/atencion-finalizada.consumo.spec.ts`, un evento sin la clave se procesa y deja cargos con `hospitalizacionId` nulo.
- Cambio de una prueba existente: en `test/unit/cargos/registrar-cargos-de-la-atencion.service.spec.ts` se quitó la fila `['datos.hospitalizacionId', undefined]` de las entradas que se rechazan, porque afirmaba justo la regla que el contrato no tiene.
- Ruptura: con `=== null` en lugar de `== null` fallan las 2 pruebas nuevas (1 en cada archivo). El SHA-256 está en `_orquestacion/INFORME.md`.
