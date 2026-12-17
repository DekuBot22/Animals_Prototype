### Especificación del caso de prueba: Firmar consentimiento informado (M1-012)
**Creado**: 2026-12-03  **Enlace a spec/plan**: [spec](../1-functional/firmar_consentimiento_informado.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Prueba manual del lienzo pendiente.

#### Resumen de la prueba

**ID del caso**: TC-012-FirmarConsentimientoInformado
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el veterinario registra el consentimiento firmado (texto, firmante tutor o autorizado con su relación, firma PNG de hasta 200 KB y hora); que una atención con un servicio que requiere consentimiento no se finaliza sin él; y que un consentimiento firmado no se modifica ni se borra y se imprime.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-012 | Especificación | [firmar_consentimiento_informado.md](../1-functional/firmar_consentimiento_informado.md) |
| Plan de M1-012 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno
- Backend: `npm test`, `npm run test:e2e` (dobles en memoria, reloj fijo 2026-12-01 22:55 Bogotá). Frontend: `npm test` en `frontend/`.
- Manual (pendiente): PostgreSQL con `prisma migrate deploy`; tableta o pantalla táctil; usuario VETERINARIO con sede; un servicio de cirugía en el catálogo.

--------------------------------------------------------------------------------

#### Casos y resultados

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 1 | Bloqueo sin firma (spec, escenario 1) | Finalizar rechaza con «Un servicio de la atención requiere consentimiento firmado» (`CONSENTIMIENTO_REQUERIDO`); nada cambia | e2e «Bloqueo sin firma» + unit | Pasa |
| 2 | Firma (escenario 2) | Se guarda texto, firma (mismos bytes), firmante y hora (`-05:00`); luego se finaliza; sin avisos propios | e2e «Firma» | Pasa |
| 3 | Firma inválida (escenario 3) | 500 KB: «La firma debe ser un PNG de hasta 200 KB» (`FIRMA_INVALIDA`), no 413; no se guarda nada | e2e «Firma inválida» (envía 500 KB reales) | Pasa |
| 4 | Límite y formato de la firma | 204800 bytes valen, 204801 no; JPEG, PNG truncado, no base64, `data:`, vacío y nulo se rechazan | e2e + unit | Pasa |
| 5 | No se edita ni se borra | PUT/PATCH/DELETE: `RUTA_NO_ENCONTRADA`; en atención finalizada no se agregan más (`ATENCION_NO_EDITABLE`) | e2e + arquitectura | Pasa |
| 6 | Error se corrige con otro | Ambos se conservan en orden | e2e «Si hubo un error se registra otro» | Pasa |
| 7 | Firmante tutor o autorizado | Tipo, nombre, documento y relación libre opcional; relación con `TUTOR` se rechaza; datos inválidos juntos; `DOCUMENTO_INVALIDO` | e2e + unit | Pasa |
| 8 | Texto fijo completable | Se guarda tal cual (espacios y saltos incluidos) | e2e «Texto» | Pasa |
| 9 | Exigencia por servicio, no por tipo de atención | Consulta con cirugía se bloquea; urgencia sin servicios que lo exijan no; lo marca el catálogo; basta uno; quitar el servicio lo deja de exigir | e2e + unit | Pasa |
| 10 | SC-001 | Ninguna de 5 atenciones con servicio que lo exige se finaliza sin él | e2e «SC-001» | Pasa |
| 11 | Autoría, clínica, línea, orden de errores | `NO_ES_AUTOR`, `PROHIBIDO`, `ATENCION_NO_ENCONTRADA`, `LINEA_NO_ENCONTRADA`, `ATENCION_NO_EDITABLE` primero | e2e | Pasa |
| 12 | Carrera firma / finalización | Si se finaliza antes del bloqueo, no se guarda nada | e2e | Pasa (simulada) |
| 13 | Descartar el borrador | Se van sus consentimientos | e2e | Pasa |
| 14 | Impresión (FR-004) | Texto, firmante, firma, hora, mascota, tutor, veterinario; VETERINARIO y ADMIN_CLINICA; otro rol 403; otra clínica 404 | e2e | Pasa |
| 15 | Enchufe y OpenAPI | Regla y complemento registrados una vez, ningún efecto; 2 endpoints documentados sin PUT/DELETE | e2e | Pasa |
| 16 | Arquitectura | Marca, sin operaciones de cambio, `where` con `clinicaId`, sin logs ni AMQP, migración, 2 endpoints | `marca-y-aislamiento.spec.ts` | Pasa |
| 17 | Sección y hoja en pantalla | Visible solo cuando aplica; tutor y autorizado; firma obligatoria y tope de 200 KB; errores; lista; solo lectura; hoja y ruta protegida | `FirmarConsentimientoInformado.test.tsx` | Pasa |
| 18 | CHECK de firma, relación, cascada y sin llave foránea de la línea en PostgreSQL | — | `test/integration/clinica/firmar-consentimiento-informado.repository.spec.ts` | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| 19 | Firmar con dedo, lápiz y ratón; imprimir | — | manual | **Pendiente** |

#### Pendiente de verificar en un entorno real
Firmar en una tableta real y comprobar el tamaño del PNG, imprimir la hoja y confirmar los textos con la clínica.

<!-- // Feature M1-012 -->
#### Cierre 2 (17-dic-2026): pruebas nuevas

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 20 | T007 y T012: aislamiento con datos de dos clínicas | `crear`, `buscar`, `listarPorAtencion` y `contarPorAtencion` solo leen y escriben lo de su clínica | `firmar-consentimiento-informado.repository.spec.ts`, bloque «aislamiento entre clínicas del consentimiento» (3 casos) | La prueba pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El orquestador decide la marca `[x]` |
