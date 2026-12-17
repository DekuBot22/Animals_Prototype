### Especificación del caso de prueba: Registrar receta por dispensar (M4-008)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/registrar_receta_por_dispensar.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Circuito de Farmacia con RabbitMQ pendiente.

#### Resumen de la prueba

**ID del caso**: TC-008-RegistrarRecetaPorDispensar
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que, al recibir `RECETA_EMITIDA`, la receta queda guardada como «Pendiente» con mascota, tutor, veterinario, vencimiento e ítems; que un ítem con producto del catálogo es dispensable y uno sin producto del catálogo queda «se compra afuera» sin frenar la receta; y que un reenvío (mismo `eventoId` o distinto, con la misma `recetaId`) no duplica la receta ni sus ítems.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-008 | Especificación | [registrar_receta_por_dispensar.md](../1-functional/registrar_receta_por_dispensar.md) |
| Plan de M4-008 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del evento | Contrato | [evento-RECETA_EMITIDA.md](../2-technical/contracts/evento-RECETA_EMITIDA.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos y mensajería en memoria: no ejercitan PostgreSQL (PK con avisos simultáneos, CHECK y claves foráneas de la migración) ni RabbitMQ (ack, reintento de 30 s, DLQ). La integración en `test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (14 pruebas).
* La feature no tiene pantalla ni endpoints: «ver la receta pendiente» se comprueba leyendo lo guardado; la lista de recetas es de M4-009.
* El tiempo de NFR-001 (menos de 5 s) se mide con el doble en memoria.

##### Precondiciones
* **Entorno automático**: `npm test` y `npm run test:e2e` en el backend. Reloj fijo (`2026-12-04T15:30:00Z`).
* **Entorno manual**: PostgreSQL con la migración `20261204000800_registrar_receta_por_dispensar` aplicada, RabbitMQ con la topología de M4 y M1 (o el ejemplo del contrato publicado a mano en `veterinaria.events` con la routing key `pacientes.receta.emitida`).
* **Datos de prueba**: el ejemplo de la receta RX-000045 del contrato (amoxicilina, 14 tabletas) con el producto en el catálogo de la clínica; un ítem sin `productoId`; un `productoId` que no está en el catálogo.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/registrar-receta-por-dispensar.e2e-spec.ts` (22), `test/unit/dispensacion/registrar-receta-por-dispensar.service.spec.ts` (41), `test/unit/dispensacion/registrar-receta-infraestructura.spec.ts` (27), `test/contract/receta-emitida.consumo.spec.ts` (11) y `test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts` (14 pasan con PostgreSQL 16 real el 8-dic-2026). Conteos tomados del resumen de Jest de cada archivo.

##### Escenarios de la spec

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Receta: con amoxicilina del catálogo queda «Pendiente» con su ítem dispensable | e2e «Escenario «Receta»…»; unitaria «Escenario «Receta»…»; contrato «procesa el ejemplo del contrato…»; integración «Escenario «Receta»…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US1-2 Medicamento externo: ítem sin producto del catálogo queda «se compra afuera» y no es dispensable | e2e y unitaria «Escenario «Medicamento externo»…»; unitarias de dominio (sin `productoId`, ausente o `null`); integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US1-3 Reenvío: la misma receta otra vez no se duplica | e2e «Reenvío» (mismo `eventoId`) y «Reenvío» por receta (otro `eventoId`); unitarias (incluida la carrera); contrato «el reenvío del ejemplo…»; integración con avisos simultáneos | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Caso límite: la receta se puede dispensar en cualquier sede de la clínica | e2e y unitaria «Caso límite…» (la sede de emisión es solo un dato; el puerto no recibe sede); unitaria de dominio «la receta no tiene sede de dispensación…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |

##### Requisitos funcionales, reglas de negocio y no funcionales

| Requisito | Prueba automática | Resultado |
|---|---|---|
| FR-001 atender cada aviso | e2e de cada escenario; contrato con el ejemplo de la raíz; la cola, la routing key y la feature en la configuración del consumidor | Pasa |
| FR-002 guardar mascota, tutor, veterinario, vencimiento e ítems en «Pendiente» | Unitarias «Escenario «Receta»…» y «BR-001…» (columnas guardadas); dominio «nace «Pendiente»…»; e2e | Pasa |
| FR-003 idempotencia por la receta | Unitarias «FR-003 / decisión 1…» (reenvío sin insertar; carrera), e2e «Reenvío» por receta; integración con 5 avisos simultáneos | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| BR-001 M1 es el dueño; M4 guarda lo que necesita | Unitaria «BR-001: guarda lo que dispensar necesita…» | Pasa |
| Decisión 1: el mismo `recetaId` de otra clínica no se mezcla | Unitaria y e2e «…de otra clínica» (`RECETA_EN_CONFLICTO` a `REVISION_MANUAL`, sin efecto); clasificación del consumidor; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Identidad del ítem (auditoría 1a): el mismo `itemId` en otra receta o clínica no choca; cada ítem tiene PK propia | Unitarias «el mismo itemId en otra receta no choca…», «…en otra clínica tampoco choca», «cada ítem lleva PK propia…» y «el doble de ítems reproduce los únicos…»; e2e «auditoría 1a…» (las dos recetas aparecen, ack); integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Violación permanente de la base (auditoría 1b): P2002, P2003, P2000, P2004 y CHECK van a `REVISION_MANUAL` con `RECETA_NO_GUARDABLE` y DLQ, nunca a reintento | Unitarias de los dos accesos a datos con cliente falso (cinco violaciones; la idempotencia por `recetaId` y la falla de conexión no cuentan); clasificación del consumidor (también con reintentos pendientes); e2e «auditoría 1b…» (sin reintento y sin efecto); integración con clave foránea y única reales | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Decisión de implementación (por confirmar): `itemId` repetido dentro del aviso | Unitaria y e2e «un itemId repetido dentro del aviso…» (`DATOS_INVALIDOS`, `RECHAZADO`, sin efecto) | Pasa |
| Decisión 2 / SC-001: producto desconocido o de otra clínica no frena la receta | Unitarias y e2e «decisión 2…» (ack, sin DLQ; ítem «se compra afuera»); dominio | Pasa |
| Decisión 3: producto archivado queda dispensable | Unitaria y e2e «decisión 3…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Decisión 5: pendiente = prescrita − dispensada | Dominio «nace «Pendiente»…» y «el ítem rechaza dispensado fuera de rango…»; integración de CHECK | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Receta ya vencida también se guarda | Unitaria y e2e «una receta (que llega) ya vencida…» | Pasa |
| Aviso inválido (cantidad 0, > 2 decimales, texto, sin ítems, `itemId` repetido, `codigo`, fecha, tipo de documento) | Unitarias de `leerRecetaEmitida` (reúne todas las faltas); e2e (`RECHAZADO` con `DATOS_INVALIDOS`, sin efecto) | Pasa |
| Todo o nada | Unitaria «todo o nada…» (rollback) y e2e «falla transitoria…» (sin efecto parcial; el reintento la guarda); integración «todo o nada: si falla el segundo ítem, se revierten la receta y el primero» | Pasa con PostgreSQL 16 real el 8-dic-2026. El orquestador comprobó que esta prueba falla al romper la atomicidad, como consta en `implementacion.md`. |
| Falla transitoria, 5 reintentos agotados, sobre inválido | e2e (`.retry.30s` con contador; `REINTENTOS_AGOTADOS`; sin `clinicaId` a la DLQ); contrato | Pasa |
| Aislamiento entre clínicas | e2e «aislamiento por clínica…» y «el producto de otra clínica…»; adaptadores con cliente falso (filtro `clinicaId` aceptado por el verificador); integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| NFR-001 se procesa de inmediato (< 5 s) | e2e «NFR-001…» (doble en memoria) | Pasa (con infraestructura real: pendiente) |
| SC-001 el 100% de las recetas aparece en farmacia | e2e «SC-001…» (20 recetas, con y sin producto del catálogo) | Pasa |
| Contrato: `productoId` opcional; cantidad > 0 con 2 decimales | Contrato «el productoId del ítem es opcional…», «los campos que el consumidor usa…» y «el lector acepta el ítem sin productoId…» | Pasa |

##### Reglas críticas comprobadas rompiéndolas
Ver la sección 7 de `implementacion.md`: la idempotencia por `recetaId` (fallan 5 pruebas unitarias o de contrato y 2 e2e), la marca «se compra afuera» (3 unitarias y 2 e2e), la traducción de violaciones permanentes (10 unitarias), el código en revisión manual (2 unitarias y 1 e2e) y la PK propia del ítem (4 unitarias) hacen fallar sus pruebas cuando se rompen; todo se restauró con diff limpio.

#### Pruebas manuales pendientes
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (14 pruebas).
2. Con RabbitMQ y M4 vivos: publicar el ejemplo del contrato y ver la receta `PENDIENTE` con su ítem; publicarlo otra vez (con otro `eventoId`) y comprobar que no cambia nada; publicar uno con un ítem sin `productoId` y ver «se compra afuera»; publicar uno con cantidad 0 y ver el mensaje en `farmacia.receta-emitida.dlq` con `RECHAZADO` en `evento_procesado`.

<!-- Feature M4-008 -->
## Tramo de cierre 3

- T004 en `topologia-modulo.integracion.spec.ts` comprueba `farmacia.receta-emitida`, sus colas `.retry.30s` y `.dlq` y los cuatro enlaces con los dos exchanges.
- T016 en `consumidores-farmacia.integracion.spec.ts` exige `PROCESADO` y la receta `PENDIENTE` con 14 tabletas por dispensar en menos de 5 s.
- T012 en la misma suite debe observar la receta `PENDIENTE` y su ítem dentro de la transacción antes del error `40001` en cada una de las seis entregas. Tras cada fallo debe comprobar que no se guardaron la receta ni su ítem. Los reintentos del 1 al 5 deben llegar sin registro confirmado en el inbox. Tras el sexto fallo, la DLQ y `evento_procesado` deben coincidir en `REVISION_MANUAL` y `REINTENTOS_AGOTADOS`.

El orquestador la ejecutó el 17-dic-2026 con PostgreSQL y RabbitMQ: pasa (farmacia 125 de 125), y con el efecto fuera de la transacción del inbox falla.
