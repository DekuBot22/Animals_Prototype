### Especificación del caso de prueba: Registrar servicios e insumos aplicados (M1-010)
**Creado**: 2026-12-01  **Enlace a spec/plan**: [spec](../1-functional/registrar_servicios_e_insumos_aplicados.md) · [plan](../2-technical/plan.md)  **Estado**: Integración con PostgreSQL verificada en el cierre 2. RabbitMQ pendiente.

#### Resumen de la prueba

**ID del caso**: TC-010-RegistrarServiciosEInsumosAplicados
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el veterinario agrega y quita servicios e insumos en su borrador; que el lote debe ser vigente y de la sede; que una vacuna exige dosis del esquema de la especie y guarda su próxima dosis; que al finalizar se crea una vacuna aplicada con lote y dosis y se publica `VACUNA_APLICADA` según el contrato; y que `ATENCION_FINALIZADA` lleva los insumos reales.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-010 | Especificación | [registrar_servicios_e_insumos_aplicados.md](../1-functional/registrar_servicios_e_insumos_aplicados.md) |
| Plan de M1-010 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato | Entre módulos | `docs/contratos-integracion.md` (raíz) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno
- Backend: `npm test`, `npm run test:e2e` (dobles en memoria, reloj fijo 2026-12-01 22:55 Bogotá). Frontend: `npm test` en `frontend/`.
- Manual (pendiente): PostgreSQL con `prisma migrate deploy`, Farmacia simulada, usuario VETERINARIO con sede.

--------------------------------------------------------------------------------

#### Casos y resultados

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 1 | Agregar servicio | Línea con `lineaId`; precio nulo hasta finalizar | e2e «Agregar servicio» | Pasa |
| 2 | Agregar insumo | Línea copia nombre, lote, unidad, facturable, precio e impuesto de M4 | e2e «Agregar insumo» | Pasa |
| 3 | Lote vencido ayer / vence hoy | `LOTE_NO_VALIDO` / se acepta | e2e + unit | Pasa |
| 4 | Existencia insuficiente | Se acepta con advertencia | e2e | Pasa |
| 5 | Vacuna con dosis `RABIA` (365 d) | Próxima dosis hoy + 365, ajustable | e2e | Pasa |
| 6 | Vacuna sin dosis / dosis de otra especie / próxima dosis no posterior a hoy | `DOSIS_REQUERIDA` / `DOSIS_NO_CORRESPONDE` / `PROXIMA_DOSIS_INVALIDA` | e2e + unit | Pasa |
| 7 | Finalizar con dos vacunas | Dos `vacuna_aplicada` y dos `VACUNA_APLICADA` (un `ATENCION_FINALIZADA`) | e2e + contrato | Pasa |
| 8 | Contrato VACUNA_APLICADA | Sobre igual al del contrato, 19 campos, opcionales nulos, offset de la zona | `test/contract/vacuna-aplicada.publicacion.spec.ts` | Pasa |
| 9 | ATENCION_FINALIZADA con insumos reales | Cumple su contrato | contrato M1-009 + contrato M1-010 | Pasa |
| 10 | Farmacia caída | Servicios siguen; insumo `FARMACIA_NO_DISPONIBLE`; se reintenta | e2e | Pasa |
| 11 | Atomicidad | Falla la vacuna o el outbox: nada se finaliza; al reintentar sale todo | e2e | Pasa |
| 12 | Carrera línea / finalización (ambos sentidos) | `ATENCION_NO_EDITABLE`, nada escrito | e2e | Pasa (simulada) |
| 13 | Autoría, rol, sede, clínica, sin token | `NO_ES_AUTOR`, `PROHIBIDO`, `SEDE_NO_PERMITIDA`, `ATENCION_NO_ENCONTRADA`, `NO_AUTENTICADO` | e2e | Pasa |
| 14 | M1-002 T010, T020, T021 (parte de atención) | Precio por tamaño, precio vigente al finalizar, archivado no se ofrece | e2e | Pasa |
| 15 | Sección en pantalla | Agregar/quitar, vacuna exige dosis, avisos, solo lectura | `ServiciosEInsumosAplicados.test.tsx` | Pasa |
| 16 | Aislamiento por clínica, índice único, CHECK, bloqueo de fila en PostgreSQL | — | integración | Pasa la comprobación del índice y los CHECK con PostgreSQL 16 real el 8-dic-2026. El caso 26 cubre el aislamiento y el bloqueo del borrador. |
| 17 | Insumo sin manejo de lote (jeringa) sin `loteId` o con `null` | 201; la línea queda con `loteId` y `codigoLote` nulos | e2e + unitaria `elegirLote` | Pasa |
| 18 | Producto sin manejo de lote con `loteId` | 400 `DATOS_INVALIDOS`, campo `loteId`; no se guarda | e2e + unitaria | Pasa |
| 19 | Producto con lote sin `loteId` (ausente, `null` o mal escrito); una vacuna sin `loteId` | 400 `DATOS_INVALIDOS`, campo `loteId` | e2e + unitaria | Pasa |
| 20 | Lote de otro producto o que no está en la sede | 409 `LOTE_NO_VALIDO` (como antes) | e2e | Pasa |
| 21 | Finalizar con un insumo sin lote | `ATENCION_FINALIZADA` lleva `loteId` y `codigoLote` en `null`, cumple el contrato y no crea vacuna aplicada | e2e + contrato M1-009 | Pasa |
| 22 | Existencia insuficiente de un producto sin lote | Advertencia `EXISTENCIA_INSUFICIENTE` con la existencia de la sede y lo ya agregado sin lote | e2e | Pasa |
| 23 | Pantalla: producto sin manejo de lote | No muestra el campo Lote y envía solo `productoId` y `cantidad` | `ServiciosEInsumosAplicados.test.tsx` | Pasa |
| 24 | Migración `20261204001600_insumo_sin_lote` y CHECK `atencion_insumo_lote_chk` aplicados en PostgreSQL real | — | `test/integration/clinica/registrar-servicios-e-insumos-aplicados.repository.spec.ts` (describe «CHECK atencion_insumo_lote_chk») | Pasa con PostgreSQL 16 real el 8-dic-2026. |

#### Pendiente de verificar en un entorno real
Publicar por RabbitMQ real y probar la sección con el navegador.

<!-- // Feature M1-010 -->
#### Cierre 2 (17-dic-2026): pruebas nuevas

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 25 | T014: el caso de uso con puertos simulados | Se comprueban la clase, el código, el estado HTTP y el mensaje de los diez errores del plan, la suma del mismo lote sin distinguir mayúsculas, el orden de errores y de llamadas (Farmacia fuera de la transacción, bloqueo antes de escribir) y la reversión si la escritura falla | `test/unit/clinica/registrar-servicios-e-insumos-aplicados.service.spec.ts` (60 pruebas) | Pasa (`npx jest --runInBand`) |
| 26 | T008 y T015: aislamiento con datos de dos clínicas | Cada acceso a datos solo lee y escribe lo de su clínica; con los ids de la otra no ve ni cambia nada | `registrar-servicios-e-insumos-aplicados.repository.spec.ts`, bloque «aislamiento entre clínicas de lo aplicado» (6 casos) | La prueba pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El orquestador decide la marca `[x]` |

Rupturas: ver `implementacion.md`, sección 7.

<!-- // Feature M1-010 -->
#### Tramo de integración (17-dic-2026): topes de las líneas que consume Facturación

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 27 | Cantidad de un servicio | 99999999 pasa; 100000000 es `DATOS_INVALIDOS` en `cantidad` | e2e «Servicio: la cantidad llega hasta 99999999…» y dominio | Pasa (`npx jest --config ./test/jest-e2e.json --runInBand`) |
| 28 | Total de un servicio | 3 x 3333333333.33 pasa; 3 x 3333333333.34 es `DATOS_INVALIDOS` y no guarda nada | e2e «Servicio: el total…» y unitaria del caso de uso | Pasa |
| 29 | Precio por tamaño | El tope usa el precio del tamaño de la mascota | e2e «Servicio: el tope usa el precio del tamaño…» y unitaria | Pasa |
| 30 | El precio sube después de agregar la línea | Finalizar es `DATOS_INVALIDOS` en `servicios`, la atención sigue en borrador y, al quitar la línea, se finaliza | e2e «Servicio: si el precio sube…» | Pasa |
| 31 | Cantidad de un insumo | 99999999.99 pasa; 100000000.00 es `DATOS_INVALIDOS` | e2e «Insumo: la cantidad llega hasta…» y dominio | Pasa |
| 32 | Total de un insumo | Se acepta 3 × 3333333333.33. Se rechazan 3 × 3333333333.34 y 2.5 × 4000000000.00 sin guardar la línea. | e2e «Insumo: el total…» y unitaria | Pasa |
| 33 | Precio unitario con media unidad | Se acepta 9999999999.99 y se rechaza 10000000000.00 en `precioBase` aunque el total quepa. | «El precio unitario tiene su propio tope» en dominio y e2e | Pasa |
| 34 | Un centavo sobre el total máximo | Dos unidades de 5000000000.00 dan `DATOS_INVALIDOS` en `cantidad` sin guardar servicio ni insumo. | e2e «Rechaza un centavo…» y dominio | Pasa |
| 35 | Borrador anterior | Un servicio gratuito con 100000000 unidades o un insumo con total de 10000000000.00 impiden finalizar y publicar. | e2e «Un borrador anterior…» y dominio para la cantidad | Pasa |
| 36 | Cantidad de servicio de 0 o 100000000 | HTTP 400 y `DATOS_INVALIDOS` en `cantidad` con «Debe ser un número entero de 1 a 99999999» | «indica el rango de la cantidad del servicio» en dominio y e2e | Pasan los cuatro casos |

Rupturas: ver `implementacion.md`, sección 8.
