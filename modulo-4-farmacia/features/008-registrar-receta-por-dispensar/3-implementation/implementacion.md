<!-- Feature M4-008 -->
# Implementación: Registrar receta por dispensar (M4-008)

**Spec**: [registrar_receta_por_dispensar.md](../1-functional/registrar_receta_por_dispensar.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato**: [evento-RECETA_EMITIDA.md](../2-technical/contracts/evento-RECETA_EMITIDA.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-008-registrar-receta-por-dispensar.md](../4-testing/TC-008-registrar-receta-por-dispensar.md)
**Rama**: `feature/M4-008-registrar-receta-por-dispensar` (la crea el usuario)

Mapa de dónde está el código de M4-008. Es una reacción a un evento recibido por cola: no tiene endpoints ni pantalla; sí crea dos tablas. Reutiliza el consumidor base y el inbox de la base de M4 y el procesador de revisión manual que comparte con M4-007.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-008`.

---

## 1. Recorrido de un aviso

`RECETA_EMITIDA` llega a `farmacia.receta-emitida` con la receta RX-000045 (14 tabletas de amoxicilina):

```text
RabbitMQ (pacientes.receta.emitida)
 ─► RecetaEmitidaConsumer (ConsumidorBase)        solo traduce; ack manual al terminar
     ─► ProcesadorConRevisionManual (compartido)   RECHAZADO con RECETA_EN_CONFLICTO o RECETA_NO_GUARDABLE pasa a REVISION_MANUAL
         ─► ProcesarEventoService (inbox)          valida el sobre; abre la transacción
              ├─ evento_procesado.reclamar         el mismo eventoId otra vez → duplicado, ack sin efecto
              └─ RegistrarRecetaPorDispensarService.registrar(clinicaId, datos, tx)
                   ├─ leerRecetaEmitida (dominio)           DATOS_INVALIDOS con todas las faltas juntas
                   ├─ recetas.existe(clinicaId, recetaId)    primera revisión de idempotencia: ya guardada → ack sin efecto
                   ├─ productos.buscar por cada productoId   los que existen (activos o archivados) son «del catálogo»
                   ├─ RecetaDispensar.recibir               ítems del catálogo dispensables; el resto «se compra afuera»; PK propia por ítem
                   ├─ recetas.insertarSiNoExiste            INSERT … ON CONFLICT DO NOTHING sobre la PK = recetaId
                   │    └─ si no insertó: ¿es de esta clínica? sí → reenvío; no → RECETA_EN_CONFLICTO
                   └─ items.agregar                          los ítems, solo si la receta se creó ahora; violación permanente → RECETA_NO_GUARDABLE
 ─► ack (PROCESADO)
```

| Situación | Resultado | Mensaje |
|---|---|---|
| Receta guardada, reenvío (mismo o distinto `eventoId`) o con ítems externos | `PROCESADO` | ack |
| Falla transitoria (base de datos, red) | sin cambio en `evento_procesado` | `.retry.30s` hasta 5 veces; luego DLQ con `REVISION_MANUAL` (`REINTENTOS_AGOTADOS`, base) |
| Sobre o datos inválidos (`DATOS_INVALIDOS`) | `RECHAZADO` | DLQ sin reintentos |
| `RECETA_EN_CONFLICTO` (el `recetaId` es de otra clínica) | `REVISION_MANUAL` con el `codigoError` | DLQ sin reintentos; el administrador de clínica lo revisa y se puede reprocesar |
| `RECETA_NO_GUARDABLE` (violación permanente de la base: única, clave foránea, CHECK, valor largo) | `REVISION_MANUAL` con el `codigoError` | DLQ sin reintentos, nunca a `.retry.30s` |

- **Un producto desconocido no frena la receta (decisión 2, SC-001).** No hay `LOTE_NO_VALIDO` ni `PRODUCTO_NO_ENCONTRADO` aquí: el ítem se guarda «se compra afuera». La fila «Referencia desconocida» del plan queda reducida al único estado imposible que existe: un `recetaId` repetido entre clínicas.
- **Idempotencia (FR-003, decisión 1).** Por evento (`evento_procesado`) y por receta (PK `receta_por_dispensar.id = recetaId`). La segunda revisión es la inserción misma (`ON CONFLICT DO NOTHING`), así que dos avisos simultáneos con distinto `eventoId` no duplican ni fallan: el que pierde ve `count = 0`, confirma que la receta es de su clínica y sale como reenvío.
- **Identidad del ítem (auditoría).** El `itemId` de M1 solo es único dentro de su receta. La tabla tiene PK propia `id` (la genera M4 con `GeneradorIdPort`), la columna `item_id` y `UNIQUE (clinica_id, receta_id, item_id)`; `orden` también es único con `clinica_id`. Antes la PK era el `itemId`: un `itemId` ya usado en otra receta daba P2002, tratado como falla transitoria y reintentado 5 veces sin resolverse, y la receta legítima nunca aparecía en farmacia.
- **Violaciones permanentes.** Los accesos a datos de M4-008 traducen P2002 (única que no sea la idempotencia por `recetaId`), P2003, P2004, P2000 y las violaciones de CHECK sin código `P20xx` a `RecetaNoGuardableError`. Una falla de conexión o de tiempo de espera sigue siendo transitoria. Un `itemId` repetido dentro del mismo aviso ni siquiera llega a la base: se rechaza antes como `DATOS_INVALIDOS`.
- **Todo o nada por aviso.** La receta y sus ítems van en la transacción del inbox: si falla guardar los ítems, no queda la receta y el reintento la guarda completa.
- **Sin sede de dispensación (decisión 4).** `sede_emision_id` es solo un dato; ningún puerto de M4-008 recibe sede.
- **Cantidades.** Texto decimal, `NUMERIC(10,2)`, cálculos con `decimal.js`. No hay dinero en esta feature.
- **Sin endpoints, sin pantalla, sin eventos publicados.**

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/dispensacion/receta-dispensar.ts` | `RecetaDispensar` (nace `PENDIENTE`, `recibir` cruza con el catálogo), `ItemPorDispensar` (`id` propio generado por M4 y `itemId` de M1; `seCompraAfuera`, `dispensable`, `cantidadPendiente = prescrita − dispensada`) y `leerRecetaEmitida` (lee y valida los `datos` del contrato; `DATOS_INVALIDOS` con todas las faltas) | FR-002, BR-001, decisiones 2 a 5, T005 |
| `errors/receta-en-conflicto.error.ts` | `RECETA_EN_CONFLICTO` (409): el `recetaId` ya está en otra clínica | T005 |
| `errors/receta-no-guardable.error.ts` | `RECETA_NO_GUARDABLE` (409): la base rechaza el aviso de forma permanente; va a revisión manual | T005 |
| `ports/in/dispensacion/registrar-receta-por-dispensar.use-case.ts` | Puerto de entrada `registrar(clinicaId, datos, tx)` y su resultado | T006 |
| `ports/out/dispensacion/receta-por-dispensar.repository.port.ts` | `existe` e `insertarSiNoExiste` (clave natural: `recetaId`) | FR-003, T006 |
| `ports/out/dispensacion/receta-item-por-dispensar.repository.port.ts` | `agregar` los ítems de una receta nueva | T006 |

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/dispensacion/registrar-receta-por-dispensar.service.ts` | `RegistrarRecetaPorDispensarService`: lee el aviso, idempotencia por `recetaId` (antes y en la inserción), resuelve el catálogo, genera la PK de cada ítem con `GeneradorIdPort`, guarda receta e ítems | FR-001 a FR-003, T014 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `adapters/in/messaging/dispensacion/receta-emitida.consumer.ts` | `RecetaEmitidaConsumer` y el conjunto `CODIGOS_DE_RECETA_PARA_REVISION_MANUAL` | FR-001, T008 |
| `adapters/out/persistence/dispensacion/prisma-receta-por-dispensar.repository.ts` | `existe` y `createMany({ skipDuplicates })`, siempre con `clinicaId` | T007 |
| `adapters/out/persistence/dispensacion/prisma-receta-item-por-dispensar.repository.ts` | `createMany` de los ítems; violación permanente → `RecetaNoGuardableError` | T007 |
| `adapters/out/persistence/dispensacion/traduccion-errores-receta.ts` | Distingue violaciones permanentes (P2000, P2002, P2003, P2004, CHECK) de fallas transitorias; la violación de la idempotencia por `recetaId` no es permanente | T007 |
| `adapters/in/messaging/procesador-con-revision-manual.ts` (compartido M4-007 y M4-008) | `ProcesadorConRevisionManual` y `CODIGOS_PARA_REVISION_MANUAL` (los de M4-007, por defecto); movidos desde el consumidor de M4-007 sin cambio de comportamiento | T008 |
| `config/dispensacion.module.ts` | Puertos, adaptadores y caso de uso, con el generador de identificadores del catálogo (nuevo; M4-009 le agregará los suyos) | T003 |
| `config/dispensacion-eventos.module.ts` | Módulo aparte del consumidor, para que las e2e sin mensajería sigan armándose | T003 |
| `app.module.ts` (modificado, aditivo) | Importa `DispensacionModule` y `DispensacionEventosModule` | T003 |
| `config/modulo.config.ts` (base, sin cambios) | Ya declaraba la cola `farmacia.receta-emitida` y su routing key; la topología común crea `.retry.30s` y `.dlq` | T004 |
| `adapters/in/messaging/inventario/atencion-finalizada.consumer.ts` (M4-007, modificado) | Importa `ProcesadorConRevisionManual` del archivo compartido (la clase y `CODIGOS_PARA_REVISION_MANUAL` salieron de aquí) | T008 |

### Datos (`prisma/`)

| Archivo | Qué hace |
|---|---|
| `schema.prisma` (modificado, aditivo) | Modelos `RecetaPorDispensar` y `RecetaItemPorDispensar`; relación inversa `recetaItems` en `Producto` |
| `migrations/20261204000800_registrar_receta_por_dispensar/migration.sql` | Tablas (el ítem con PK propia `id`, `item_id` y `UNIQUE (clinica_id, receta_id, item_id)`), CHECK (estado, tipo de documento, cantidades, `se_compra_afuera = (producto_id IS NULL)`, `pendiente = prescrita − dispensada`), índices únicos con `clinica_id`, índices para el listado de M4-009 y claves foráneas sin cascada |

Columnas pensadas para M4-009 (solo lectura de su plan, nada de M4-009 implementado; cómo enlazar el ítem está en las Notes del plan: resolver por `(clinica_id, receta_id, item_id)` y guardar la PK `id`): `estado` (`PENDIENTE` → `PARCIAL` → `DISPENSADA`), `cantidad_dispensada` y `cantidad_pendiente` por ítem, `producto_id` y `se_compra_afuera` para saber qué se puede entregar, `vence_en` para `RECETA_VENCIDA`, y los índices por estado, código y documento del tutor para la búsqueda.

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/dispensacion/registrar-receta-por-dispensar.service.spec.ts` (41) | Dominio (`leerRecetaEmitida`, `RecetaDispensar`, `ItemPorDispensar`) y caso de uso con doble en memoria y rollback real: escenarios, casos límite, FR, decisiones 1 a 5, carrera, conflicto entre clínicas, todo o nada |
| `test/unit/dispensacion/registrar-receta-infraestructura.spec.ts` (27) | Adaptadores Prisma con cliente falso, las violaciones permanentes (P2002, P2003, P2000, P2004, CHECK) y la clasificación de errores del consumidor |
| `test/contract/receta-emitida.consumo.spec.ts` (11) | El sobre recibido contra `docs/contratos-integracion.md` de la raíz: campos, ejemplo, `productoId` opcional, el consumidor real con el ejemplo, reenvío, sobre sin `clinicaId` a la DLQ. Se llama `.spec.ts` y no `.contract-spec.ts` porque Jest solo recoge `*.spec.ts` |
| `test/e2e/registrar-receta-por-dispensar.e2e-spec.ts` (22) | App con el catálogo y el consumidor reales y el doble de mensajería: cada escenario, caso límite y decisión, mismo `itemId` en dos recetas, violación permanente a revisión manual, `itemId` repetido en el aviso, reintento, DLQ, aislamiento, NFR-001, SC-001 |
| `test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts` (14) | PostgreSQL real: PK con avisos simultáneos, mismo `itemId` en dos recetas, violaciones permanentes reales (clave foránea, única), conflicto entre clínicas, todo o nada, CHECK de la migración, aislamiento. **Se omite sin `TEST_DATABASE_URL`** |
| `test/support/recetas-memoria.ts`, `test/support/receta-emitida.ts`, `test/support/app-dispensacion.ts` (nuevos) | Doble en memoria, datos de ejemplo del contrato y app de pruebas de `dispensacion`; no tocan los archivos compartidos |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/dispensacion test/contract/receta-emitida && npm run test:e2e -- registrar-receta
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/dispensacion
# Frontend (sin cambios en esta feature)
cd frontend && npm run build && npm test
```

---

## 4. Decisiones de implementación (por confirmar)

Las decisiones del orquestador están en las Notes del plan como «Decisión de diseño (por confirmar con el equipo)». Además:

- **Violación permanente de la base → `RECETA_NO_GUARDABLE` → revisión manual.** Reintentar una restricción única, una clave foránea, una CHECK o un valor demasiado largo nunca la arregla; se manda a `REVISION_MANUAL` y DLQ sin pasar por `.retry.30s`. Una violación única de la idempotencia por `recetaId` no cuenta como permanente.
- **`RECETA_EN_CONFLICTO` va a revisión manual.** Si el `recetaId` ya existe en otra clínica no se puede tratar como reenvío (sería mezclar clínicas) ni como falla transitoria. Es un estado imposible según el contrato (los identificadores de M1 no se repiten), así que `evento_procesado` queda en `REVISION_MANUAL` y el mensaje va a la DLQ. El procesador de revisión manual es el de M4-007, ahora en un archivo compartido (ver sección 5).
- **Validación del aviso**: `codigo` con la forma `RX-` y al menos 6 dígitos (el contrato da `RX-000123`), `venceEn` fecha de calendario real, `tutor.tipoDocumento` entre los cinco del contrato, textos obligatorios no vacíos (se recortan los espacios), al menos un ítem y `itemId` sin repetir en el aviso.
- **Se descarta el `productoId` desconocido** en lugar de guardarlo junto a «se compra afuera»: la receta es de M1 y la columna se mantiene como `NULL` cuando se compra afuera, como dice el plan.
- **`itemId` repetido dentro del mismo aviso → `DATOS_INVALIDOS`** (por confirmar). La spec y el contrato no dicen qué hacer; se rechaza el aviso completo en vez de quedarse con uno o fusionarlos. El mismo `itemId` en recetas distintas ya no es problema: se guarda (identidad = clínica + receta + `itemId`).
- **Identidad del ítem con PK propia** (decisión del orquestador, por confirmar): ver Notes del plan. Para M4-009: resolver el ítem por `(clinica_id, receta_id, item_id)` y enlazar `dispensacion_item.item_id` a la PK `receta_item_por_dispensar.id`.
- **`vence_en` como `date`** (día de calendario, sin zona): el contrato manda `date`. M4-009 deberá comparar con el día de hoy en la zona de la clínica.
- **Sin `veterinario.usuarioId`** guardado: el plan solo pide nombre y tarjeta profesional.
- **`recibida_en`** = reloj del servicio al guardar.

## 5. Cambios a archivos compartidos y de la base

- Aditivos: `src/app.module.ts`, `prisma/schema.prisma` (modelos nuevos y una relación inversa en `Producto`).
- **Refactor sin cambio de comportamiento (M4-007)**: `ProcesadorConRevisionManual` y `CODIGOS_PARA_REVISION_MANUAL` pasaron de `src/infrastructure/adapters/in/messaging/inventario/atencion-finalizada.consumer.ts` a `src/infrastructure/adapters/in/messaging/procesador-con-revision-manual.ts` (marcado M4-007 y M4-008); los dos consumidores lo importan de ahí. El tercer parámetro opcional `codigos` (por defecto, los de M4-007) sigue igual. En `test/unit/inventario/descontar-insumos-infraestructura.spec.ts` (M4-007) solo cambió la ruta del `import`; ninguna prueba cambió de contenido.
- Archivos de la base (`// Feature BASE`): ninguno modificado.

## 6. Dependencias nuevas

Ninguna.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Idempotencia por `recetaId` (FR-003, escenario «Reenvío», decisión 1) | Las dos revisiones del servicio: la primera pasó a `false && …` y la segunda dejó de mirar si el insert creó la fila (`if (false)`) | Fallaron 5 de las unitarias y de contrato (el reenvío duplica los ítems; el mismo `recetaId` de otra clínica se mezcla) y 2 e2e («Reenvío» por receta y «recetaId de otra clínica») | Sí, diff limpio |
| «Se compra afuera» (escenario «Medicamento externo», decisión 2) | `RecetaDispensar.recibir` guarda el `productoId` del aviso sin cruzarlo con el catálogo | Fallaron 3 unitarias y 2 e2e (un producto desconocido o de otra clínica quedaba dispensable) | Sí, diff limpio |
| Violación permanente de la base no se reintenta (auditoría 1b) | `traducirErrorDeReceta` dejó de reconocer violaciones permanentes (`if (false)`) | Fallaron 10 unitarias (P2002, P2003, P2000, P2004 y CHECK, en ítems y en receta) | Sí, diff limpio |
| `RECETA_NO_GUARDABLE` va a revisión manual | Se quitó el código de `CODIGOS_DE_RECETA_PARA_REVISION_MANUAL` | Fallaron 2 unitarias y la e2e «violación permanente…» (salía RECHAZADO, no REVISION_MANUAL) | Sí, diff limpio |
| Identidad del ítem con PK propia (auditoría 1a) | `RecetaDispensar.recibir` volvió a usar el `itemId` de M1 como `id` | Fallaron 4 unitarias (el mismo `itemId` en dos recetas chocaba en el doble, que reproduce la PK) | Sí, diff limpio |

Cada ruptura se hizo sobre una copia en `/tmp` y se restauró copiando el original; `diff` contra la copia salió vacío.

La prueba de integración «todo o nada» guarda el primer ítem con el adaptador Prisma y fuerza una violación de clave foránea en el segundo usando un producto inexistente. Comprueba `RecetaNoGuardableError`, dos intentos de inserción y cero filas de la receta y sus ítems después de revertir la transacción.

Ruptura comprobada con PostgreSQL 16 real (8-dic-2026, orquestador): en la prueba «todo o nada» se llamó a `registrar` con el cliente Prisma sin transacción en lugar de `tx`; la prueba falló (`Expected: 0`, `Received: 1`: la receta quedó guardada). Se restauró el archivo (mismo SHA-256) y la prueba vuelve a pasar.

## 8. Pendiente y huecos

- La prueba de integración (14) no se ejecutó: no hay PostgreSQL aquí. Solo allí se comprueban la PK con avisos simultáneos, las violaciones permanentes reales (P2003, P2002), los CHECK y claves foráneas de la migración y el aislamiento con el verificador de `clinicaId`. La migración tampoco se aplicó contra PostgreSQL real (solo `prisma validate` y `generate` con motores simulados).
- No se probó con RabbitMQ real (ack, reintento con TTL de 30 s, DLQ): se usó el doble de mensajería de las e2e.
- **Hueco del contrato (lección 12), menor**: `docs/contratos-integracion.md` no dice si un `itemId` puede repetirse dentro de un aviso ni si un `recetaId` puede repetirse entre clínicas; se tomó la opción más simple (`DATOS_INVALIDOS` / revisión manual). No bloquea la feature.
- El listado y la búsqueda de recetas son de M4-009.

<!-- Feature M4-008 -->
## Tramo de cierre 3

`test/integration/mensajeria/topologia-modulo.integracion.spec.ts` comprueba T004 con la configuración de Farmacia y la API de gestión. `test/integration/mensajeria/consumidores-farmacia.integracion.spec.ts` inicia los módulos de eventos con Prisma, un reloj fijo y una clínica nueva por caso. En T016 mide desde que se inicia la publicación con confirmación de `RECETA_EMITIDA` en `veterinaria.events` hasta leer el inbox y la receta `PENDIENTE` con 14 tabletas por dispensar en PostgreSQL.

En T012, la prueba envuelve el efecto de `procesar` y espera a que termine. Solo para el evento de prueba, lee la receta `PENDIENTE` y su ítem con `clienteDe(tx)` y provoca SQLSTATE `40001` en esa misma transacción. Tras cada fallo comprueba que no se guardaron la receta ni su ítem. Reinyecta cada reintento por `farmacia.direct` con sus cabeceras, sin esperar el TTL.

Ruptura de T012. En una copia de la prueba, sustituir `await efecto(evento, tx)` por `await efecto(evento, evento.eventoId === sobre.eventoId ? (prisma as unknown as typeof tx) : tx)`. Conservar la lectura y el fallo en `tx`. Al primer reintento, `comprobarReversion` debe fallar porque persisten la receta y su ítem. Restaurar la llamada original y repetir con los dos servicios.

El orquestador la corrió el 17-dic-2026 con PostgreSQL y RabbitMQ. Con la ruptura fallan en `comprobarReversion` las 3 variantes de T012, una por consumidor, porque el efecto queda guardado. Restaurada con el SHA-256 igual, pasan (farmacia 125 de 125). T012 de la base quedó marcada.
