### Especificación del caso de prueba: Emitir receta (M1-011)
**Creado**: 2026-12-01  **Enlace a spec/plan**: [spec](../1-functional/emitir_receta.md) · [plan](../2-technical/plan.md)  **Estado**: Integración con PostgreSQL verificada en el cierre 2. RabbitMQ pendiente.

#### Resumen de la prueba

**ID del caso**: TC-011-EmitirReceta
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el veterinario arma la receta en su borrador; que al finalizar recibe su consecutivo `RX-NNNNNN` sin huecos, queda emitida e inmutable y se publica `RECETA_EMITIDA` según el contrato; que el vencimiento va de 1 a 90 días contados desde el día local de la clínica; y que la receta emitida se imprime con los datos del tutor, la mascota y la tarjeta profesional.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-011 | Especificación | [emitir_receta.md](../1-functional/emitir_receta.md) |
| Plan de M1-011 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato | Entre módulos | `docs/contratos-integracion.md` (raíz) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno
- Backend: `npm test`, `npm run test:e2e` (dobles en memoria, reloj fijo 2026-12-01 22:55 Bogotá). Frontend: `npm test` en `frontend/`.
- Manual (pendiente): PostgreSQL con `prisma migrate deploy`, Farmacia simulada, usuario VETERINARIO con tarjeta profesional y sede.

--------------------------------------------------------------------------------

#### Casos y resultados

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 1 | Receta emitida (amoxicilina 14 tabletas) | Al finalizar: `RX-000045`, `EMITIDA`, vence en 30 días, un `RECETA_EMITIDA` | e2e «Receta emitida» | Pasa |
| 2 | Medicamento externo | Sin `productoId`, no llama a Farmacia, se imprime | e2e «Medicamento externo» | Pasa |
| 3 | Receta vacía | «La receta necesita al menos un medicamento» (`RECETA_SIN_ITEMS`) | e2e «Receta vacía» + unit | Pasa |
| 4 | Vencimiento 120 días | `VENCIMIENTO_RECETA_INVALIDO`; 1 y 90 valen; por defecto 30 | e2e + unit | Pasa |
| 5 | Vencimiento desde el día local | 22:55 Bogotá del 1 dic vence el 31 dic; Tokio y 90 días cruzan el año | e2e + unit | Pasa |
| 6 | Reemplazar y una receta por atención | Conserva la receta, sube su versión; dos PUT a la vez no crean dos | e2e | Pasa |
| 7 | Datos inválidos, versión, autoría, clínica, tarjeta | Errores por campo `items[i].campo`; `VERSION_EN_CONFLICTO`; `NO_ES_AUTOR`; `ATENCION_NO_ENCONTRADA`; `DATOS_INVALIDOS` | e2e + unit | Pasa |
| 8 | Quitar y descartar el borrador | La receta desaparece; sin consecutivo ni aviso | e2e | Pasa |
| 9 | Impresión | Consecutivo, mascota, tutor, medicamentos, indicaciones, vencimiento y tarjeta | e2e «Impresión» | Pasa |
| 10 | Inmutable | Modificar o quitar una emitida: «La atención ya está finalizada; use una adenda» | e2e «Inmutable» | Pasa |
| 11 | Consecutivo sin huecos y atomicidad | Si falla tras tomar el número, todo se revierte (reintento da `RX-000002`); contadores por clínica | e2e | Pasa |
| 12 | Carrera PUT / finalización | Nada se emite si la receta cambió antes del bloqueo | e2e | Pasa (simulada) |
| 13 | Contrato RECETA_EMITIDA | Sobre igual al del contrato (23 campos), importes y fechas con offset | `test/contract/receta-emitida.publicacion.spec.ts` | Pasa |
| 14 | Enchufe y OpenAPI | Regla, efecto y complemento registrados una vez; 3 endpoints documentados | e2e | Pasa |
| 15 | Arquitectura | Marca, `where` con `clinicaId`, outbox, registro, migración, contrato desde la raíz; M1-009 no importa receta | `marca-y-aislamiento.spec.ts` | Pasa |
| 16 | Sección y hoja en pantalla | Armar, Farmacia, errores, quitar, emitida y solo lectura, hoja y ruta protegida | `EmitirReceta.test.tsx` | Pasa |
| 17 | Índices únicos, CHECK y cascada en PostgreSQL | — | `test/integration/clinica/emitir-receta.repository.spec.ts` | Pasa con PostgreSQL 16 real el 8-dic-2026. |

#### Pendiente de verificar en un entorno real
Publicar por RabbitMQ real, probar la sección y la impresión con el navegador y el consumidor `M4-008`.

<!-- // Feature M1-011 -->
#### Cierre 2 (17-dic-2026): pruebas nuevas

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 18 | T008 y T015: aislamiento con datos de dos clínicas | `buscar`, `buscarPorAtencion`, ítems, `guardarBorrador`, `emitir` y `eliminarBorrador` respetan la clínica. `crear` escribe la clínica indicada en la receta sin aplicar un filtro. Dos clínicas emiten el mismo `RX-000001` | `emitir-receta.repository.spec.ts`, bloque «aislamiento entre clínicas de la receta» (6 casos) | La prueba pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El orquestador decide la marca `[x]` |
