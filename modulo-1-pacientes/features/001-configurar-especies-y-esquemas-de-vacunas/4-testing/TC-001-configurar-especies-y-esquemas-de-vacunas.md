### Especificación del caso de prueba: Configurar especies y esquemas de vacunas (M1-001)
**Creado**: 2026-11-30  **Enlace a spec/plan**: [spec](../1-functional/configurar_especies_y_esquemas_de_vacunas.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Navegador pendiente.

#### Resumen de la prueba

**ID del caso**: TC-001-ConfigurarEspeciesYEsquemasDeVacunas
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el administrador de una clínica mantiene sus especies y razas (con siembra inicial, sin duplicados y sin borrar nada) y define el esquema de vacunación de cada especie, que el esquema se reemplaza completo y de forma atómica, y que cada clínica ve solo su catálogo.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-001 | Especificación | [configurar_especies_y_esquemas_de_vacunas.md](../1-functional/configurar_especies_y_esquemas_de_vacunas.md) |
| Plan de M1-001 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL, el índice único sobre `lower(nombre)`, los CHECK ni `skipDuplicates`. La integración en `test/integration/catalogos/configurar-especies-y-esquemas-de-vacunas.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (13 pruebas).
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real (SSO y CORS).
* «Las mascotas conservan la raza» y «vacunas ya aplicadas» dependen de M1-004 (Mascotas) y M1-010 (aplicaciones); aquí se comprueba que la raza o especie desactivada sigue existiendo y que la próxima dosis ya calculada no depende del esquema guardado después.

##### Precondiciones
* **Entorno automático**: Node 22, `npm test` y `npm run test:e2e`; frontend con `npm test` en `frontend/`.
* **Entorno manual**: PostgreSQL con migraciones aplicadas, M0 en `localhost:3000`, M1 en `localhost:3001` y el frontend en `localhost:5171`; usuario `ADMIN_CLINICA` de M0.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts` (40 pruebas, todas pasan) y `test/unit/catalogos/` (58, pasan). «Pasa» es el resultado real de Jest en la última corrida: backend 334 pasan y 32 omitidas (integración); e2e 97 de 97; frontend (Vitest) 49 de 49.

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Siembra inicial: existen Canino, Felino, Ave, Roedor, Reptil y Otro, editables | e2e «Siembra inicial: una clínica que usa M1 por primera vez ve Canino, Felino, Ave, Roedor, Reptil y Otro»; «…son editables (se renombran) y no se vuelven a sembrar»; «…una especie creada antes de cualquier consulta no impide sembrar las demás»; SC-001 | Pasa |
| US1-2 Raza duplicada: se rechaza con «Ya existe esa raza para la especie» | e2e «Raza duplicada: dada la raza Criollo en Canino…»; «Raza duplicada: renombrar una raza al nombre de otra…»; unitarias del dominio | Pasa |
| US1-3 Desactivar raza: se conserva, no se ofrece para nuevas | e2e «Desactivar raza: no se ofrece para mascotas nuevas, pero el administrador la conserva y puede reactivarla»; «Desactivar una especie no desactiva sus razas»; frontend «desactivar una raza envía su versión y recarga» | Pasa (parte «mascotas» pendiente de M1-004) |
| US1-4 Reactivar especie: vuelve a ofrecerse | e2e «Reactivar especie: una especie desactivada deja de ofrecerse y al reactivarla vuelve, con sus razas»; frontend «reactivar una especie inactiva la envía como activa» | Pasa (parte «mascotas» pendiente de M1-004) |
| US2-1 Guardar esquema: Múltiple (21 días) y Rabia (365) vigente, con su código | e2e «Guardar esquema: dada la especie Canino, guardar Múltiple (cada 21 días) y Rabia (cada 365 días)…»; frontend «guarda el esquema con la versión leída…» | Pasa |
| US2-2 Código repetido: «Dos dosis del esquema tienen el mismo código», el esquema anterior sigue igual | e2e «Código repetido: un esquema con dos dosis Rabia se rechaza…»; frontend «un código repetido se marca en la fila y no llama al servidor» | Pasa |
| US2-3 Cambio de intervalo: las próximas dosis ya calculadas no cambian | e2e «Cambio de intervalo: las próximas dosis ya calculadas no cambian…»; SC-002 | Pasa. Véase SC-002 con vacunas aplicadas en el cierre 2 |
| Caso límite: reemplazo completo; quitar una dosis la marca inactiva | e2e «El esquema se reemplaza completo en una sola operación…»; frontend «quitar una dosis…» y «Reincorporar» | Pasa |
| Caso límite: especie inactiva no se ofrece, las existentes la conservan | e2e «Una especie inactiva no se ofrece para mascotas nuevas…» | Pasa |
| Caso límite: dosis sin intervalo es la última | e2e «Una dosis sin intervalo es la última del esquema…» | Pasa |
| NFR-001 atomicidad | e2e «si algo falla a mitad del guardado, el esquema anterior… queda intacto» | Pasa |
| Aislamiento entre clínicas, roles y concurrencia | e2e «cada clínica ve solo su catálogo»; «solo ADMIN_CLINICA escribe…»; «control de versión… 409 VERSION_EN_CONFLICTO»; frontend «un conflicto de versión recarga…» | Pasa |
| OpenAPI | e2e «/docs-json documenta los 7 endpoints…» | Pasa |

##### Rompiendo reglas a propósito
Raza duplicada sin `toLowerCase()`: fallaron 3 pruebas e2e. Dosis retirada que queda activa: falló 1 e2e. Ambas restauradas (ver [implementacion.md](../3-implementation/implementacion.md#6-reglas-críticas-verificadas-rompiéndolas-a-propósito)).

#### Pruebas manuales pendientes
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/catalogos/configurar-especies-y-esquemas-de-vacunas.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (13 pruebas).
2. Entrar por M0 (SSO), abrir «Especies y vacunas», crear una especie y una raza duplicada con otra capitalización, guardar un esquema con dos pestañas abiertas para ver el conflicto de versión.

<!-- // Feature M1-001 -->
#### Cierre 2 (17-dic-2026): SC-002 sobre la fecha guardada

| Escenario | Prueba | Estado |
| ------ | ------ | ------ |
| SC-002 (T032): reemplazar el esquema (por el caso de uso y directo con los accesos a datos Prisma) no cambia la próxima dosis ya guardada en `vacuna_aplicada` ni en `atencion_insumo` | `configurar-especies-y-esquemas-de-vacunas.repository.spec.ts` «SC-002 (T032)» | La prueba pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El orquestador decide la marca `[x]` |
