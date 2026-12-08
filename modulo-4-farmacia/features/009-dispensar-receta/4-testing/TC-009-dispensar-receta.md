### Especificación del caso de prueba: Dispensar receta (M4-009)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/dispensar_receta.md) · [plan](../2-technical/plan.md)  **Estado**: En proceso (automático ejecutado; integración con PostgreSQL, migración aplicada, outbox SQL real de NFR-001 y RabbitMQ real pendientes)

#### Resumen de la prueba

**ID del caso**: TC-009-DispensarReceta
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS y pantalla React) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el auxiliar de farmacia ve las recetas «Pendiente» y «Parcial» no vencidas, que cada ítem trae los lotes sugeridos en orden FEFO, y que al entregar se descuenta cada línea del lote (sin salir nunca de un lote vencido), se actualiza lo dispensado y el estado de la receta, y se escribe `PRODUCTOS_DISPENSADOS` en el outbox con el precio base y la categoría de impuesto vigentes, todo en una sola transacción (el aviso sale si y solo si la dispensación quedó guardada).

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-009 | Especificación | [dispensar_receta.md](../1-functional/dispensar_receta.md) |
| Plan de M4-009 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del evento | Contrato | [evento-PRODUCTOS_DISPENSADOS.md](../2-technical/contracts/evento-PRODUCTOS_DISPENSADOS.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria con rollback real: no ejercitan PostgreSQL (el `FOR UPDATE` real, los disparadores y CHECK de la migración, el outbox SQL) ni RabbitMQ (relevo del outbox y entrega a `M3-006`). La prueba de integración está escrita (6 casos) y se omite sin `TEST_DATABASE_URL`; **no se ejecutó**. La migración `20261204000900_dispensar_receta` se validó con `prisma validate` (motores simulados) pero no se aplicó.
* La doble entrega a la vez se prueba con candados en memoria que reproducen la espera de `FOR UPDATE`; el comportamiento con PostgreSQL real queda a la integración.
* La pantalla se probó con Vitest y Testing Library sobre un `fetch` simulado, no en un navegador.

##### Dependencias
* TC-008 (la receta llega por `RECETA_EMITIDA`), TC-003 (lotes y kardex), TC-005 (candado de lote) y TC-007 (lote técnico `SIN-LOTE`).

##### Precondiciones
* **Entorno automático**: `npm test`, `npm run test:e2e` en el backend y `npm test` en `frontend`. Reloj fijo (`2026-12-04T15:30:00Z`, 10:30 en Bogotá).
* **Entorno manual**: PostgreSQL con las migraciones hasta `20261204000900_dispensar_receta` aplicadas, RabbitMQ con la topología de M4, M4 y su pantalla en marcha, y un usuario `AUX_FARMACIA` con sede activa.
* **Datos de prueba**: la receta RX-000045 (14 tabletas de amoxicilina, precio base 1.200, impuesto EXCLUIDO) emitida por M1; lotes AMX0925 (vence 2027-03-31) y AMX1226 (vence 2027-09-30); un lote vencido; un producto sin manejo de lote; un ítem «se compra afuera».

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/dispensar-receta.e2e-spec.ts` (43), `test/unit/dispensacion/dispensar-receta.service.spec.ts` (18), `test/unit/dispensacion/dispensar-receta-infraestructura.spec.ts` (9), `test/unit/inventario/asignador-fefo.spec.ts` (3), `test/unit/inventario/lotes-sin-existencia.spec.ts` (2), `test/contract/productos-dispensados.publicacion.spec.ts` (6), `test/integration/dispensacion/dispensar-receta.repository.spec.ts` (6, omitida) y `frontend/src/pages/dispensacion/DispensarRecetaPage.test.tsx` (15). Conteos tomados del resumen de Jest y de Vitest de cada archivo.

##### Escenarios de la spec

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Dispensar: RX-000045 con 14 tabletas, se entregan 14 del lote que vence primero: «Dispensada», lote descontado, aviso con precio 1.200 | e2e «Escenario «Dispensar»…» (estado, saldo 20 a 6, kardex `SALIDA_DISPENSACION`, sobre del outbox); unitaria «entrega completa…»; contrato (sobre real); integración «Escenario «Dispensar»» (omitida) | Pasa (integración pendiente) |
| US1-2 Parcial: 14 recetadas y 10 en existencia, se entregan 10: «Parcial» con 4 pendientes | e2e «Escenario «Parcial»…»; unitaria «entrega parcial…»; pantalla «permite entregar menos…» | Pasa |
| US1-3 Dos lotes: lote con 6 y otro con 20, se entregan 14: se sugieren 6 y 8 (FEFO) | e2e «Escenario «Dos lotes»…» (sugerencia y entrega); unitarias de `AsignadorFefo` y del detalle; pantalla «Escenario «Dos lotes»…» | Pasa |
| US1-4 Vencida: receta vencida rechazada con «La receta venció; el veterinario debe emitir una nueva.» | e2e «Escenario «Vencida»…» (sin cambios); unitaria «receta vencida y receta completa…»; pantalla «una receta vencida no se puede entregar…» | Pasa |
| US1-5 Excede: con 4 pendientes, entregar 5 se rechaza con «La cantidad supera lo pendiente por dispensar.» | e2e «Escenario «Excede»…» y «…en varias líneas»; unitarias; pantalla «muestra el mensaje del servidor tal cual…» | Pasa |
| Caso límite 1: solo ítems con producto del catálogo y del mismo producto recetado | e2e «un ítem que se compra afuera…» (`ITEM_NO_DISPENSABLE`), «un ítem que no es de la receta…» (`ITEM_NO_ENCONTRADO`), «un lote de otro producto…» (`LOTE_NO_VALIDO`); unitaria «el orden de los errores…» | Pasa |
| Caso límite 2: sin existencia en el sistema pero en la mano, se entrega con advertencia y el lote queda negativo | e2e «Caso límite 2…» (advertencia `EXISTENCIA_INSUFICIENTE`, saldo −3,00; con lo justo no hay advertencia) y e2e «Caso límite 2 / FR-005…» (el detalle ofrece tras los sugeridos los lotes vigentes en 0 o negativos, sin vencidos ni técnico, y se entrega de uno en 0 con advertencia y saldo −4,00); unitarias (`lotesSinExistencia` y detalle); pantalla «entregar de un lote en 0 muestra la advertencia sin bloquear y se envía con ese lote» | Pasa |
| Caso límite 3: nunca de un lote vencido | e2e «Caso límite 3…» (lote vencido, el día del vencimiento todavía se entrega, el vencido y el técnico no se sugieren); unitaria; mutación (b) | Pasa |

##### Requisitos funcionales, reglas de negocio y no funcionales

| Requisito | Prueba automática | Resultado |
|---|---|---|
| FR-001 listar «Pendiente» y «Parcial» no vencidas con búsqueda por código, mascota o documento | e2e «FR-001…» (tres pruebas: orden por vencimiento, búsqueda, estado, paginación, filtros inválidos, vacío); adaptador con cliente falso; pantalla del listado y de la búsqueda | Pasa |
| FR-002 sugerir los lotes de la sede en orden FEFO | e2e y unitarias (`AsignadorFefo`, `detalle`); pantalla | Pasa |
| FR-003 una línea por ítem y lote; cantidad ≤ pendiente, lote no vencido de la sede y del producto, receta no vencida | e2e (todos los códigos: `CANTIDAD_EXCEDE_PENDIENTE`, `LOTE_NO_VALIDO` de otro producto, sede, clínica, técnico y vencido, `RECETA_VENCIDA`, `RECETA_COMPLETA`); unitarias de dominio | Pasa |
| FR-004 descontar cada línea, actualizar lo dispensado y el estado, y avisar con el precio y el impuesto vigentes | e2e «Dispensar», «producto archivado…» (precio actual 1.500,50 y GENERAL), kardex y estado; contrato | Pasa |
| FR-005 advertir sin bloquear si el lote no alcanza (también de un lote en 0, que la pantalla ofrece) | e2e «Caso límite 2…» y «Caso límite 2 / FR-005…»; unitarias; pantalla | Pasa |
| BR-001 FEFO | `AsignadorFefo` (3) y e2e «Dos lotes» | Pasa |
| BR-002 M4 no factura: avisa | Contrato (el sobre del outbox) y e2e del aviso | Pasa |
| NFR-001 el aviso sale si y solo si la dispensación quedó guardada | e2e «NFR-001…» (si falla el outbox o el descuento a mitad, no queda nada y el reintento funciona); unitaria «atomicidad…» (aviso, líneas, descuento); mutación (c); integración con el outbox real (omitida) | Pasa (integración pendiente) |
| SC-001 el 100% de las dispensaciones envía un aviso | e2e «SC-001…» (tres entregas, tres avisos con su `dispensacionId`) | Pasa |
| SC-002 el 0% de las entregas sale de un lote vencido | e2e «SC-002…» y «Caso límite 3 / SC-002…» (el kardex no tiene salidas del lote vencido); mutación (b) | Pasa |
| Contrato `PRODUCTOS_DISPENSADOS` | Contrato (6): copia igual a la raíz, campos exactos del sobre real, formatos, `loteId` y `codigoLote` en `null` para el producto sin lote | Pasa |
| Decisión 1: producto sin lote, del lote técnico, `loteId` nulo; `loteId` de más o de menos es `DATOS_INVALIDOS` | e2e (tres pruebas) y unitaria; contrato; integración (omitida) | Pasa (integración pendiente) |
| Decisión 4: concurrencia (receta bloqueada primero, lotes en orden ascendente) | Unitarias «los candados…», «doble entrega a la vez…» y «doble entrega parcial…»; adaptador («FOR UPDATE» antes de leer); integración con `FOR UPDATE` real (omitida) | Pasa (integración pendiente) |
| Decisión 5: «Dispensada» cuando los dispensables quedan en 0; «se compra afuera» no cuenta | e2e «decisión 5…»; unitaria de dominio `estadoTrasEntrega` | Pasa |
| Decisión 6: el día del vencimiento todavía se dispensa | e2e «decisión 6…»; unitaria `recetaVencida` | Pasa |
| Identidad del ítem (M4-008): mismo `itemId` en dos recetas; la línea guarda la PK | e2e «M4-008: el mismo itemId…» | Pasa |
| Roles y sede: solo `AUX_FARMACIA` entrega; `ADMIN_CLINICA` consulta; `CAJERO` y sin sede se rechazan | e2e «autorización…»; pantalla «el auxiliar la ve en el menú; el administrador y el cajero no» | Pasa |
| Validaciones: `DATOS_INVALIDOS` con todas las faltas, `CANTIDAD_INVALIDA`, receta inexistente, de otra clínica o id que no es uuid | e2e «RECETA_NO_ENCONTRADA…», «DATOS_INVALIDOS…», «CANTIDAD_INVALIDA…»; unitarias | Pasa |
| Ningún endpoint responde 5xx | e2e «ninguna falla responde 5xx…» (422, sin efectos) | Pasa |
| OpenAPI (`/docs-json`) | e2e «T026 OpenAPI…» (roles, `X-Sede-Id`, errores) | Pasa |
| Aislamiento entre clínicas | e2e (receta, lote y listado de otra clínica); adaptadores con cliente falso; integración (omitida) | Pasa (integración pendiente) |
| Pantalla «Recetas por dispensar» | 14 pruebas: listado, estados, búsqueda, entrega con lotes sugeridos, parcial, sin lote, «se compra afuera», advertencias, validación, errores y recarga ante conflicto, rol y cambio de sede | Pasa |

##### Reglas críticas comprobadas rompiéndolas
Ver la sección 7 de `implementacion.md`: el tope de pendiente (3 unitarias y 3 e2e fallan), el rechazo del lote vencido (1 unitaria y 2 e2e) el aviso en la misma transacción (1 unitaria y 1 e2e), la regla de los lotes en 0 o negativos (3 unitarias y 1 e2e) y su pantalla (1 prueba) hacen fallar sus pruebas cuando se rompen; todo se restauró con diff limpio.

#### Pruebas manuales pendientes
1. Con PostgreSQL: aplicar las migraciones y correr `test/integration/dispensacion/dispensar-receta.repository.spec.ts` (entrega completa, doble entrega con `FOR UPDATE`, producto sin lote, atomicidad con el outbox, aislamiento, disparadores y CHECK).
2. Con RabbitMQ y M4 vivos: entregar la receta RX-000045 desde la pantalla y comprobar que llega `PRODUCTOS_DISPENSADOS` a `veterinaria.events` con la routing key `farmacia.productos.dispensados` y que `M3-006` lo consume.
3. En el navegador: abrir `/farmacia/recetas` como auxiliar, entregar 10 de 14 («Parcial»), entregar el resto («Dispensada»), cambiar de sede y ver que la lista se recarga; intentar entregar desde un lote vencido o una cantidad mayor a la pendiente y ver el mensaje del servidor.
