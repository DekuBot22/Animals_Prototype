### Especificación del caso de prueba: Agregar adenda (M1-014)
**Creado**: 2026-12-03  **Enlace a spec/plan**: [spec](../1-functional/agregar_adenda.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Revisión manual de pantalla pendiente.

#### Resumen de la prueba

**ID del caso**: TC-014-AgregarAdenda
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que un veterinario agrega una adenda a una atención finalizada con su autor y la hora de la base de datos; que se ve debajo de la atención en la historia; que un borrador la rechaza; que el texto se limita a 10-2000 caracteres; que la adenda no se edita ni se borra y que la atención original, sus cargos y sus avisos no cambian.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-014 | Especificación | [agregar_adenda.md](../1-functional/agregar_adenda.md) |
| Plan de M1-014 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno
- Backend: `npm test`, `npm run test:e2e` (dobles en memoria, reloj fijo que hace de «hora de la base»). Frontend: `npm test` en `frontend/`.
- Manual (pendiente): PostgreSQL con `prisma migrate deploy`; usuarios VETERINARIO (dos), ADMIN_CLINICA y RECEPCIONISTA; una atención finalizada y otra en borrador.

--------------------------------------------------------------------------------

#### Casos y resultados

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 1 | Adenda (escenario 1, FR-001, FR-002) | 201 `{adendaId, creadaEn}`; la adenda queda con el autor del token y la hora de la base; la historia la muestra debajo de la atención; el detalle de la atención queda idéntico (BR-001) | e2e «Adenda: un veterinario agrega…» + unit «Adenda: guarda el texto…» | Pasa |
| 2 | Borrador (escenario 2) | 409 `ADENDA_SOLO_FINALIZADA` con «Solo se agregan adendas a atenciones finalizadas.»; nada se guarda | e2e «Borrador…» + unit | Pasa |
| 3 | Texto corto (escenario 3) | 400 `DATOS_INVALIDOS` con el campo `texto` y «Uno o más datos no cumplen las reglas; revise los campos marcados.» | e2e «Texto corto…» + unit | Pasa |
| 4 | Límites del texto (FR-001) | 10 y 2000 caracteres entran; 9, 2001, solo espacios, ausente, número y campo de más se rechazan; el emoji cuenta uno | e2e «Texto: 10 y 2000…» + unit `validarTextoDeAdenda` | Pasa |
| 5 | Adenda inmutable (escenario 4, FR-003) | PUT, PATCH y DELETE sobre las rutas posibles responden 404 o 405 y lo guardado no cambia; el puerto, el acceso a datos y el controlador no tienen esas operaciones | e2e «Adenda inmutable…» + arquitectura + unit «la clase no tiene operaciones de cambio» | Pasa |
| 6 | Cualquier veterinario (caso límite) | Un veterinario distinto del autor de la atención puede agregar; también el autor | e2e + unit | Pasa |
| 7 | Cargos e insumos y avisos (caso límite, FR-004, BR-001) | Las líneas de la atención, el outbox (un solo `ATENCION_FINALIZADA`) y las escrituras sobre la atención no cambian; el servicio solo llama a `buscar` | e2e «Cargos e insumos…» + unit «BR-001» + arquitectura | Pasa |
| 8 | SC-001 | Todas las adendas aparecen con autor y hora, cada una bajo su atención y de la más antigua a la más reciente; el total de la historia no las cuenta | e2e «SC-001…» + unit del caso de uso de la historia | Pasa |
| 9 | Historia: filtro y roles | El administrador ve las adendas; con `tipo=VACUNA` no salen y con `tipo=ATENCION` sí; los registros que no son atención no llevan el campo | e2e «el administrador…» | Pasa |
| 10 | Acceso | Recepción y administrador: 403 `PROHIBIDO`; sin token 401 | e2e «solo el veterinario agrega…» | Pasa |
| 11 | Errores de la atención | `ATENCION_NO_ENCONTRADA` (inexistente, de otra clínica, id no UUID); sin clínica en el token `PROHIBIDO` | e2e + unit | Pasa |
| 12 | Aislamiento por clínica | Una adenda guardada con otra clínica no aparece en la historia | e2e «aislamiento…» + unit | Pasa |
| 13 | OpenAPI (T018) | `/docs-json` documenta solo el `POST` con rol y errores 400, 404 y 409 | e2e «OpenAPI» | Pasa |
| 14 | Arquitectura | Marca, sin cambiar ni borrar, el servicio solo lee la atención y no usa outbox, `where` con `clinicaId`, la historia solo lee adendas, migración con CHECK, `now()`, disparador y RESTRICT | `marca-y-aislamiento.spec.ts` (bloque M1-014) | Pasa |
| 15 | Pantalla | Adendas bajo la atención con autor y hora de la clínica y sin botones de editar o borrar; el administrador las ve sin poder agregar; solo las atenciones ofrecen «Agregar adenda»; guardar envía el texto y relee la historia; el aviso de la API sale junto al campo y conserva el texto; error del servidor y «Cancelar» | `ConsultarHistoriaClinicaPage.test.tsx` (bloque «adendas (M1-014)») | Pasa |
| 16 | CHECK, hora `now()`, disparador de inmutabilidad, llave RESTRICT, índice y aislamiento en PostgreSQL | — | `test/integration/clinica/agregar-adenda.repository.spec.ts` | Pasan las cuatro pruebas con PostgreSQL 16 real el 8-dic-2026, incluida la consulta sin datos. Véase el caso 17. |

#### Resultados de la última corrida (salida de Jest y Vitest)
- Unitarias de la feature: 19 pasan (más 3 nuevas en `consultar-historia-clinica.service.spec.ts`: 18 en ese archivo). e2e de la feature: 13 pasan (más 1 nueva en `consultar-historia-clinica`: 15). Arquitectura, bloque M1-014: 7 pasan. Integración: 4 pasan con PostgreSQL 16 real el 8-dic-2026. Frontend de la historia: 18 pasan (6 de adendas).
- Suite completa: `npm test` 1065 pasan, 106 omitidas (integración); `npm run test:e2e` 499 pasan; frontend 212 pasan.

#### Pendiente de verificar en un entorno real
Revisar la pantalla en un navegador.

<!-- // Feature M1-014 -->
#### Cierre 2 (17-dic-2026): pruebas nuevas

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 17 | T007 y T013: aislamiento con atenciones y adendas de dos clínicas | Cada clínica solo ve sus adendas; un UPDATE y un DELETE reales fallan con el disparador | `agregar-adenda.repository.spec.ts`, bloque «aislamiento entre clínicas de la adenda» (4 casos) | La prueba pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El orquestador decide la marca `[x]` |
