### Especificación del caso de prueba: Consultar carnet de vacunación (M1-015)
**Creado**: 2026-12-03  **Enlace a spec/plan**: [spec](../1-functional/consultar_carnet_de_vacunacion.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Revisión de impresión pendiente.

#### Resumen de la prueba

**ID del caso**: TC-015-ConsultarCarnetDeVacunacion
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que recepción, veterinario y administrador abren el carnet de una mascota con sus vacunas aplicadas (fecha, vacuna, dosis, lote, veterinario y próxima dosis), que las dosis pendientes del esquema de su especie salen con la fecha sugerida y el estado «Vencida», «Próxima» o «Al día» calculados con el día local de la clínica, que el carnet dice si está al día, que se imprime con los datos de la clínica, la mascota y el tutor, y que no muestra datos clínicos fuera de las vacunas.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-015 | Especificación | [consultar_carnet_de_vacunacion.md](../1-functional/consultar_carnet_de_vacunacion.md) |
| Plan de M1-015 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código y decisiones | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno
- Backend: `npm test`, `npm run test:e2e` (dobles en memoria; reloj fijo, «hoy» = 3 de diciembre de 2026 en Bogotá). Frontend: `npm test` en `frontend/`.
- Manual (pendiente): PostgreSQL con `prisma migrate deploy`; usuarios RECEPCIONISTA, VETERINARIO y ADMIN_CLINICA; una mascota con esquema de tres dosis y dos vacunas aplicadas; otra sin fecha de nacimiento.

--------------------------------------------------------------------------------

#### Casos y resultados

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 1 | Carnet (escenario 1, FR-001) | Con Múltiple y Rabia aplicadas se ven fecha (hora de la clínica), vacuna, dosis, lote, veterinario y próxima dosis de cada una, de la más antigua a la más reciente; mascota y tutor presentes; sin pendientes y `alDia = true` | e2e «Carnet: dada una mascota con Múltiple y Rabia…» + unit «Carnet: arma mascota, tutor, aplicadas…» | Pasa |
| 2 | Pendientes (escenario 2, FR-002, FR-004) | Esquema de tres dosis con dos aplicadas: la tercera pendiente con fecha sugerida = aplicación de la anterior + intervalo; «Vencida» si ya pasó, «Próxima» si cae en los próximos 30 días | e2e «Pendientes…» + unit `calcularPendientes` (varios casos) | Pasa |
| 3 | Al día (escenario 3) | Dosis pendiente a más de 30 días: `AL_DIA` y `alDia = true` | e2e «Al día…» + unit | Pasa |
| 4 | Impresión (escenario 4, FR-003) | La respuesta trae mascota y tutor; la pantalla pone los datos de la clínica (M0), muestra «Imprimir» y llama a `window.print`; sin datos clínicos (BR-001) | e2e «Impresión…» + unit «BR-001» + `ConsultarCarnetDeVacunacionPage.test.tsx` («imprime con los datos de la clínica…») | Pasa |
| 5 | Límites del estado (FR-002) | ayer = Vencida; hoy = Próxima; hoy + 30 = Próxima; hoy + 31 = Al día | unit `estadoDeDosis` | Pasa |
| 6 | Sin esquema (caso límite) | Solo lo aplicado, sin pendientes | e2e «Una mascota sin esquema…» + unit | Pasa |
| 7 | Fecha local de la clínica (caso límite) | A las 22:30 del 2 de dic en Bogotá (ya 3 de dic en UTC) una dosis del 2 de dic es «Próxima» y del 3 de dic también; al día siguiente la del 2 es «Vencida»; una aplicación de las 22:00 cuenta el día de Bogotá | e2e «El estado de cada dosis se calcula con la fecha local…» + unit (2 casos) | Pasa |
| 8 | Sin fecha de nacimiento (caso límite) | Primera dosis pendiente, `fechaSugerida` nula, «Próxima»; el carnet no queda al día; la pantalla avisa al veterinario | e2e «Sin fecha de nacimiento…» + unit + pantalla | Pasa |
| 9 | SC-001 | El 100% de las vacunas aplicadas aparece (12 de 12); no entran las de otra mascota ni de otra clínica | e2e «SC-001…» | Pasa |
| 10 | Acceso | Los tres roles 200 sin sede; CAJERO 403 `PROHIBIDO`; sin token 401 | e2e «Roles…» + arquitectura | Pasa |
| 11 | Errores | `MASCOTA_NO_ENCONTRADA` (404) si no existe, no es UUID o es de otra clínica, con «La mascota no existe en la clínica.»; sin clínica en el token `PROHIBIDO` | e2e + unit | Pasa |
| 12 | Solo lectura | No cambia el almacén de vacunas ni escribe en el outbox; el servicio no usa transacción ni outbox | e2e «el carnet es de solo lectura…» + arquitectura | Pasa |
| 13 | Mascota fallecida | Se consulta igual | unit | Pasa |
| 14 | Dosis inactivas, repetidas y fuera de esquema | No son pendientes; la última aplicación cuenta | unit | Pasa |
| 15 | NFR-001 (T019) | p95 de 50 consultas con 30 vacunas < 300 ms con el acceso a datos en memoria | e2e «NFR-001…» | Pasa en memoria. Véase el caso 21 para PostgreSQL |
| 16 | OpenAPI (T018) | `/docs-json` documenta el endpoint con roles y errores 403 y 404 | e2e «T018…» | Pasa |
| 17 | Arquitectura | Marca, solo `GET`, roles, dominio sin NestJS ni Prisma, sin `new Date()`, `where` con `clinicaId` | `marca-y-aislamiento.spec.ts` (bloque M1-015) | Pasa |
| 18 | Pantalla | Fecha en la zona de la clínica, estados con su etiqueta, carnet al día, sin fecha, estados vacío, de carga y de error con «Reintentar», ruta protegida, solo lectura | `ConsultarCarnetDeVacunacionPage.test.tsx` | Pasa |
| 19 | Índice y aislamiento en PostgreSQL | `idx_vacuna_aplicada_historia` existe; `listarPorMascota` no devuelve datos de otra clínica | `test/integration/clinica/consultar-carnet-de-vacunacion.repository.spec.ts` | Pasan la comprobación de existencia del índice y la consulta sin datos con PostgreSQL 16 real el 8-dic-2026. Véase el caso 20. |

#### Resultados de la última corrida (salida de Jest y Vitest)
- Unitarias de la feature: 23 pasan. e2e de la feature: 14 pasan. Arquitectura, bloque M1-015: 5 pasan. Integración: 2 pasan con PostgreSQL 16 real el 8-dic-2026. Frontend del carnet: 10 pasan.
- Suite completa: `npm test` 1093 pasan, 108 omitidas (integración); `npm run test:e2e` 513 pasan; frontend 222 pasan; `typecheck`, `lint`, `build` y `prettier --check` limpios.

#### Pendiente de verificar en un entorno real
Revisar en un navegador la hoja impresa (membrete, tablas y que el menú lateral no salga).

<!-- // Feature M1-015 -->
#### Cierre 2 (17-dic-2026): pruebas nuevas

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 20 | T006: aislamiento con vacunas de dos clínicas | Cada clínica ve solo sus vacunas, en orden de aplicación | `consultar-carnet-de-vacunacion.repository.spec.ts`, bloque «aislamiento del carnet entre clínicas» (2 casos) | La prueba pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El orquestador decide la marca `[x]` |
| 21 | T019, NFR-001: p95 del carnet sobre PostgreSQL | p95 < 300 ms (40 vacunas, 5 dosis, 30 consultas) | mismo archivo, bloque «rendimiento del carnet» | Con un p95 de 12,6 ms, la prueba pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El orquestador decide la marca `[x]` |
