### Especificación del caso de prueba: Consultar historia clínica (M1-013)
**Creado**: 2026-12-03  **Enlace a spec/plan**: [spec](../1-functional/consultar_historia_clinica.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Aislamiento y rendimiento medidos en el cierre 2. Falta ejecutar el caso ampliado de consentimientos. Actualizado con M1-014 (adendas)

#### Resumen de la prueba

**ID del caso**: TC-013-ConsultarHistoriaClinica
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el veterinario y el administrador de la clínica ven la historia de una mascota ordenada de más reciente a más antigua (atenciones finalizadas con sus adendas, vacunas, recetas, consentimientos), con filtros por tipo y fechas, paginación y curva de peso; que nunca aparecen borradores; y que la recepción no entra.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-013 | Especificación | [consultar_historia_clinica.md](../1-functional/consultar_historia_clinica.md) |
| Plan de M1-013 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno
- Backend: `npm test`, `npm run test:e2e` (dobles en memoria, reloj fijo que la prueba mueve). Frontend: `npm test` en `frontend/`.
- Manual (pendiente): PostgreSQL con `prisma migrate deploy`; una mascota con 200 atenciones finalizadas; usuarios VETERINARIO, ADMIN_CLINICA y RECEPCIONISTA.

--------------------------------------------------------------------------------

#### Casos y resultados

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 1 | Línea de tiempo (spec, escenario 1) | Mascota con 5 atenciones, 3 vacunas y 1 receta: 9 registros de más reciente a más antigua; filtrable por tipo y por fechas | e2e «Línea de tiempo: una mascota con 5 atenciones…» | Pasa |
| 2 | Páginas | Recorrer páginas de 2 en 2 no repite ni salta registros | e2e «las páginas se recorren…» | Pasa |
| 3 | Consentimiento en la historia | Aparece sin la imagen de la firma | e2e «el consentimiento firmado…» | Pasa |
| 4 | Borradores (escenario 2, FR-004, SC-002) | Un borrador de otro veterinario, o propio, con receta o consentimiento, no aparece ni cuenta en el total | e2e «Borradores» + unit | Pasa |
| 5 | Recepción (escenario 3) | 403 `PROHIBIDO` con «El rol del usuario no permite esta operación o el recurso no le corresponde.»; sin token, 401 | e2e «Recepción» | Pasa |
| 6 | Administrador y sin sede | El administrador la ve sin `X-Sede-Id` | e2e | Pasa |
| 7 | Solo lectura (FR-004) | POST, PUT, PATCH y DELETE sobre la ruta no existen | e2e + arquitectura | Pasa |
| 8 | Mascota fallecida (caso límite) | Su historia y su curva siguen disponibles | e2e | Pasa |
| 9 | Cambio de tutor (BR-001) | La historia conserva los registros de antes y de después | e2e | Pasa |
| 10 | Curva de peso (FR-003, caso límite) | Peso de cada atención finalizada, de la más antigua a la más reciente; sin peso no hay punto; un borrador no cuenta; no depende de filtros ni páginas | e2e + unit | Pasa |
| 11 | SC-001 | Las 25 atenciones finalizadas aparecen al recorrer las páginas | e2e «SC-001» | Pasa |
| 12 | Errores | `MASCOTA_NO_ENCONTRADA` (inexistente, otra clínica, id no UUID); `DATOS_INVALIDOS` con el campo (tipo, fechas, rango invertido, página, tamaño) | e2e | Pasa |
| 13 | Filtro del dominio | Días de la clínica (`hasta` incluye todo el día), todos los problemas juntos, tope de registros recorribles | unit | Pasa |
| 14 | NFR-001 (parcial) | Con 200 atenciones, la primera página pide 20 registros a cada fuente y sale ordenada; solo se consultan las fuentes del filtro | unit | Pasa |
| 15 | OpenAPI (T015) | `/docs-json` documenta el endpoint con roles, parámetros y errores | e2e «OpenAPI» | Pasa |
| 16 | Arquitectura | Marca, sin escritura, `where` con `clinicaId`, nunca por tutor, solo lo definitivo, migración sin tablas | `marca-y-aislamiento.spec.ts` (bloque M1-013) | Pasa |
| 17 | Pantalla | Encabezado, orden, fechas de la clínica, detalle, enlaces a hojas solo para el veterinario, filtros con la consulta exacta, rango invertido, estados vacío/carga/error con «Reintentar», fallecida, ruta protegida, no se edita nada (lo único que se agrega es una adenda, M1-014) | `ConsultarHistoriaClinicaPage.test.tsx` | Pasa |
| 18 | Índices y aislamiento entre clínicas en PostgreSQL | — | `test/integration/clinica/consultar-historia-clinica.repository.spec.ts` | Pasan los índices y la consulta sin datos con PostgreSQL 16 real el 8-dic-2026. Véase el caso 22. |
| 19 | NFR-001: p95 < 400 ms con 200 atenciones sobre la base real | — | medición automática | Véase el caso 23 |
| 20 | Adendas en la historia (M1-014, FR-001, SC-001) | Cada atención trae sus `adendas` con autor y hora de la clínica, de la más antigua a la más reciente; vacías si no tiene; los otros registros no llevan el campo; no cuentan en el total; las de otra clínica no salen; con `tipo=VACUNA` no salen | e2e «Adendas (M1-014)…» + unit «M1-014 · adendas en la historia» (3) + `agregar-adenda.e2e-spec.ts` | Pasa |
| 21 | Pantalla: adendas (M1-014) | Adendas bajo la atención con autor y hora, sin botones de editar o borrar; «Agregar adenda» solo para el veterinario y solo en atenciones | `ConsultarHistoriaClinicaPage.test.tsx` (bloque «adendas (M1-014)») | Pasa |

#### Resultados de la última corrida (salida de Jest y Vitest)
- Unitarias de la feature: 18 pasan (3 de ellas de adendas). e2e de la feature: 15 pasan (1 de adendas). Frontend de la feature: 18 pasan (6 de adendas).
- Suite completa (tras M1-014): `npm test` 1065 pasan, 106 omitidas (integración); `npm run test:e2e` 499 pasan; frontend 212 pasan.

#### Pendiente de verificar en un entorno real
Verificar el consentimiento de B vinculado a una atención finalizada de A, medir la variante con varias recetas y vacunas y revisar la pantalla en un navegador.

<!-- // Feature M1-013 -->
#### Cierre 2 (17-dic-2026): pruebas nuevas

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 22 | T006: aislamiento con datos de dos clínicas sobre la misma mascota | Cada clínica ve solo sus atenciones, vacunas, recetas, consentimientos y curva de peso. A debe excluir también el consentimiento de B ligado a una atención de A | `consultar-historia-clinica.repository.spec.ts`, bloque «aislamiento de la historia entre clínicas» (2 casos) | La prueba original pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). La ampliación con el consentimiento cruzado queda pendiente de ejecución |
| 23 | T016, NFR-001: p95 de la primera página con 200 atenciones | p95 < 400 ms (30 consultas) | mismo archivo, bloque «rendimiento de la historia» | Con un p95 de 16,5 ms, la prueba pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El orquestador decide la marca `[x]` |
