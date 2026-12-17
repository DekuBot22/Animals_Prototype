<!-- Feature M3-006 -->
# Implementación del registro de cargos de dispensación

[Especificación](../1-functional/registrar_cargos_de_dispensacion.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Contrato](../2-technical/contracts/evento-PRODUCTOS_DISPENSADOS.md) · [Casos de prueba](../4-testing/TC-006-registrar-cargos-de-dispensacion.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Cobertura |
|---|---|---|
| Entrada | `src/infrastructure/adapters/in/messaging/cargos/{productos-dispensados.consumer,leer-dispensacion,campos-evento}.ts` | FR-001 y T007. Consumidor, lectura de los campos de cobro y lectores comunes con M3-004 (UUID, texto sin carácter nulo, líneas, tutor y mascota). |
| Dominio | `src/domain/model/cargos/cargo-dispensacion.ts` (usa `exigirImporteDeLinea` y `Cargo` de `cargo.ts`) | FR-002, BR-001 y T014. Un cargo `PRODUCTO` por línea, con el precio base de M4 y sin recargo. |
| Puertos | `src/domain/ports/in/cargos/registrar-cargos-de-dispensacion.use-case.ts`. Reutiliza `cargo.repository.port.ts` de M3-004. | FR-001 y FR-003. |
| Aplicación | `src/application/services/cargos/registrar-cargos-de-dispensacion.service.ts` | FR-002 y FR-003. Orden de escritura. |
| Persistencia | Reutiliza `prisma-cargo.repository.ts`, la tabla `cargo` y la migración de M3-004. No hay migración nueva. | FR-003. Mismo `INSERT ... ON CONFLICT DO NOTHING` ordenado. |
| Configuración | `src/infrastructure/config/cargos.module.ts`. La cola ya estaba en `modulo.config.ts` y la topología es genérica. | T002 y T003. |
| Pruebas | `test/support/productos-dispensados.ts`, `test/unit/cargos/registrar-cargos-de-dispensacion.service.spec.ts`, `test/contract/productos-dispensados.consumo.spec.ts`, `test/integration/cargos/registrar-cargos-de-dispensacion.consumer.spec.ts` | Escenarios, límites, aislamiento, convivencia con M3-004, concurrencia, NFR-001 y SC-001. |

## Recorrido

1. La topología existente enlaza `farmacia.productos.dispensados` con `facturacion.productos-dispensados` (más `.retry.30s` y `.dlq`). `ConsumidorBase` delega en `ProcesarEventoService` la validación del sobre, la reclamación del evento y la transacción.
2. El lector valida el emisor (`FARMACIA`) y la versión (1), y proyecta solo lo que describe o decide un cargo: dispensación, sede, fecha, mascota, tutor y las líneas. Un dato inválido lanza `SobreEventoInvalidoError` antes de escribir: el aviso queda `RECHAZADO` en la DLQ, sin reintentos y sin ningún cargo.
3. El dominio crea un cargo `PENDIENTE` por línea: `origen = DISPENSACION`, `origen_id = dispensacionId`, `origen_linea = lineaId`, `tipo = PRODUCTO`, sin código, sin categoría de servicio, sin hospitalización y sin recargo. El precio, la cantidad y el impuesto se copian como llegan. La fecha del servicio es `dispensadaEn`. Si el total de una línea no cabe en `numeric(12,2)` se rechaza todo el aviso.
4. La aplicación ordena las líneas por `origen_linea` y las inserta en un solo `INSERT`. La clave única incluye clínica, origen, dispensación y línea: dos entregas de la misma receta tienen `dispensacionId` distintos y dejan sus cargos, y un reenvío no duplica nada. No llama a ningún módulo por REST: precio y tutor vienen en el evento.

## Decisiones y límites

**Decisión de diseño (por confirmar con el equipo).** Las del plan: lector tolerante con las reglas de M3-004, un cargo por ítem, idempotencia con la clave natural de M3-004 sin casos de `REVISION_MANUAL`, y conexión en `cargos.module.ts`.

**Decisión de implementación (por confirmar).** Las funciones de validación que compartían los dos lectores se movieron a `campos-evento.ts` (`crearLector`), con el sustantivo del mensaje como parámetro («de la atención», «de la dispensación»). El comportamiento de M3-004 no cambió: sus pruebas pasan sin tocar su lógica. `Cargo.origen` admite ahora `ATENCION` y `DISPENSACION`. La prueba de contrato se llama `productos-dispensados.consumo.spec.ts` (lección 2). Sin dependencias nuevas.

**Huecos de contrato (pendiente 15 y 16 de `_orquestacion/PENDIENTES.md`).** El ejemplo del contrato se procesa sin cambios, pero el contrato no da la regla de `items[].categoriaImpuesto` (se aceptan los cuatro valores de M4) ni dice que M3 rechaza una línea cuyo total pasa de 9999999999.99. No se validan ni guardan `recetaId`, `recetaCodigo`, `productoId`, `loteId`, `codigoLote` ni `unidad`.

## Cómo probar

En M3, `npx prisma generate`, y en serie `npx jest --runInBand` y `npx jest --config ./test/jest-e2e.json --runInBand`. Sin las URL de integración, las pruebas con PostgreSQL y RabbitMQ se omiten. Para correrlas, el orquestador aplica las migraciones en una base de pruebas, define `TEST_DATABASE_URL` (y `TEST_RABBITMQ_URL` para el bloque con broker) y ejecuta `npx jest --runInBand --runTestsByPath test/integration/cargos/registrar-cargos-de-dispensacion.consumer.spec.ts`. Las clínicas y los eventos se generan por prueba y se borran al terminar.

Resultados locales: la selección de M3-006 (unitarias y contrato) dio 67 de 67; en todo M3, 647 aprobadas y 76 omitidas, y 196 de 196 e2e.

## Rupturas controladas

Se alteró el archivo, se corrió `npx jest --runInBand test/unit/cargos/registrar-cargos-de-dispensacion test/contract/productos` y se restauraron los bytes. En todas se comprobó que el SHA-256 restaurado coincide con el original.

| Cambio y prueba que lo detectó | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| `cargo-dispensacion.ts`: `origen` cambiado a `ATENCION`. Fallaron «Cargo: 14 tabletas…» (unitaria) y «Cargo del ejemplo completo del contrato» (2 pruebas). | `7de02db3dd61659c3d3c01491064c3463c512f31fdff583fc5a4b8c81907f623` | `ff3f975ecbb4a206744502e85067390688c12614e17f2404b6ca142db5793e49` | `7de02db3dd61659c3d3c01491064c3463c512f31fdff583fc5a4b8c81907f623` |
| `leer-dispensacion.ts`: se aceptó cualquier `moduloOrigen`. Fallaron «rechaza moduloOrigen con PACIENTES», «rechaza moduloOrigen con AGENDA» y «origen incorrecto queda RECHAZADO» (3 pruebas). | `3a1e5b104c9bdeaf51c6dd00e05f7aa0307f1d5fb40253ba62e2b6281707a48b` | `0a6c6077b4f414c3f5da643a9d8012ecf15c548b4af9ee9a82a4e6ffec2aa977` | `3a1e5b104c9bdeaf51c6dd00e05f7aa0307f1d5fb40253ba62e2b6281707a48b` |
| `cargo-dispensacion.ts`: se aplicó un recargo nocturno al producto. Fallaron «Cargo: 14 tabletas…», «T014 el producto no lleva recargo…» y el contrato (3 pruebas). | `7de02db3dd61659c3d3c01491064c3463c512f31fdff583fc5a4b8c81907f623` | `ef6686c3ff18f0529d1c672c591333ba4be8938fe8fa4c82cee12e1dac995184` | `7de02db3dd61659c3d3c01491064c3463c512f31fdff583fc5a4b8c81907f623` |
| `cargo-dispensacion.ts`: `origenId` tomado de `sedeId`. Fallaron «Cargo…», «Dispensación parcial: dos entregas… no comparten clave natural» y el contrato (3 pruebas). | `7de02db3dd61659c3d3c01491064c3463c512f31fdff583fc5a4b8c81907f623` | `bf2a084fbae993d9af57a40562cf4cb0de0066398e4bcc4311b6ff2fe73c2255` | `7de02db3dd61659c3d3c01491064c3463c512f31fdff583fc5a4b8c81907f623` |
| `cargo-dispensacion.ts`: se quitó `exigirImporteDeLinea`. Fallaron las cuatro pruebas del tope de importe (unitarias y contrato, 4 pruebas). | `7de02db3dd61659c3d3c01491064c3463c512f31fdff583fc5a4b8c81907f623` | `bb036b89fc59992ff680fec803a5de24012cccfa73ba10efb626aa92990e9d9b` | `7de02db3dd61659c3d3c01491064c3463c512f31fdff583fc5a4b8c81907f623` |
| `campos-evento.ts`: se aceptó el carácter nulo (también rompe M3-004). Fallaron 12 pruebas de los dos lectores y los dos contratos. | `a73aef699244be0eaa745a2ca68af7b68da83cd1188428d66d793828b0ad3565` | `46515ac34f2fb3eb1f13cbd6b0842022834f3ca700ef9aefa44d260967da06de` | `a73aef699244be0eaa745a2ca68af7b68da83cd1188428d66d793828b0ad3565` |

### Ruptura para Orquestación con PostgreSQL

La de `origenId` tomado de `sedeId` ya la detectan las pruebas locales, pero la que hace fallar «Dispensación parcial» con la base real es esta. Aplicarla, guardar el SHA-256 alterado, correr `npx jest --runInBand --runTestsByPath test/integration/cargos/registrar-cargos-de-dispensacion.consumer.spec.ts -t "Dispensación parcial"`, restaurar siempre los bytes originales y repetir en verde. Resultado de Orquestación el 15-dic-2026: con la base real fallaron «Cargo…» y «Dispensación parcial…»; SHA-256 alterado `bf2a084fbae993d9af57a40562cf4cb0de0066398e4bcc4311b6ff2fe73c2255` y restaurado igual al original.

1. En `src/domain/model/cargos/cargo-dispensacion.ts`, cambiar `origenId: dispensacion.dispensacionId,` por `origenId: dispensacion.sedeId,`. Las dos entregas del escenario comparten sede y `lineaId`, así que el segundo `INSERT` choca con la clave única, `ON CONFLICT DO NOTHING` lo descarta y quedan menos de 3 cargos. SHA-256 inicial `7de02db3dd61659c3d3c01491064c3463c512f31fdff583fc5a4b8c81907f623`.
2. Para «Reenvío» y el aislamiento, valen las dos de M3-004: quitar `ON CONFLICT (...) DO NOTHING` en `prisma-cargo.repository.ts` (falla «Reenvío») y quitar el filtro por clínica de la clave (falla «Aislamiento entre clínicas»).

<!-- Feature M3-006 -->
## Tramo de cierre 3

Para T011 de la base, `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` inicia `MensajeriaModule` con la configuración real. Consulta de forma pasiva los exchanges y las colas del consumidor y lee los enlaces desde la API de gestión en el puerto 15672. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (facturación 146 de 146).
