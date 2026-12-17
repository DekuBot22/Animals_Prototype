<!-- Feature M2-002 -->
# Implementación de Gestionar jaulas y tarifas de estancia

[Especificación funcional](../1-functional/gestionar_jaulas_y_tarifas_de_estancia.md) · [Plan técnico](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-002-gestionar-jaulas-y-tarifas-de-estancia.md)

## Archivos por capa

| Capa | Archivos en Agenda | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/hospitalizacion/{jaula,tarifa-noche,historial-tarifa}.ts`, `src/domain/errors/jaulas.error.ts` | FR-001 a FR-003 y NFR-001. Código, tamaños compatibles, tarifa exacta, transiciones, restricciones por ocupación e historial. |
| Puertos | `src/domain/ports/in/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.use-case.ts`, `src/domain/ports/out/hospitalizacion/{jaula.repository,jaula-tarifa-historial.repository,ocupacion-jaulas}.port.ts` | Contrato de entrada, acceso a datos por clínica y consulta de ocupación por sede, con contexto transaccional para las escrituras. |
| Aplicación | `src/application/services/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.service.ts` | FR-001 a FR-004. Usa clínica y actor de la sesión, compone los listados y coordina actualización optimista e historial en una transacción. |
| HTTP y configuración | `src/infrastructure/adapters/in/http/hospitalizacion/{gestionar-jaulas-y-tarifas-de-estancia.controller,jaulas.dto}.ts`, `src/infrastructure/config/hospitalizacion.module.ts`, `src/app.module.ts` | Seis rutas documentadas en OpenAPI, autenticación, roles y sede operativa. El filtro común traduce los errores tipados. |
| Persistencia | `src/infrastructure/adapters/out/persistence/hospitalizacion/{prisma-jaula.repository,prisma-jaula-tarifa-historial.repository,ocupacion-jaulas-libre.adapter}.ts`, `prisma/schema.prisma`, `prisma/migrations/20261209000100_gestionar_jaulas_y_tarifas_de_estancia/migration.sql` | Lee la copia `datos_sede`. Filtra por clínica, traduce `P2002` del índice parcial y protege la versión en SQL. La FK compuesta vincula el historial con la jaula de la misma clínica. Prisma mantiene `actualizado_en` con `@updatedAt`. |
| Pantalla | `frontend/src/api/jaulas.ts`, `frontend/src/pages/hospitalizacion/`, `frontend/src/{App.tsx,lib/roles.ts}` | Jaulas y tarifas para administradores, con sede activa e historial en la zona horaria de la clínica. Recarga al detectar un conflicto de versión o una jaula que ya no se puede modificar. |
| Pruebas | `test/support/jaulas.ts`, `test/{unit/hospitalizacion,e2e,integration/hospitalizacion}/gestionar-jaulas-y-tarifas-de-estancia.*ts`, `frontend/src/pages/hospitalizacion/GestionarJaulasYTarifasDeEstanciaPage.test.tsx` | Escenarios funcionales, regresiones, aislamiento y cobertura de pantalla. |

## Recorrido

1. El alta valida campos, tarifa y sede activa en la copia de M2-001. Guarda la jaula activa con versión 1. Se puede repetir un código en otra sede u otra clínica.
2. El PUT consulta la jaula y la ocupación, verifica su versión y aplica las restricciones sobre área y tamaño. Persiste con un filtro por clínica, identificador, estado y versión. Un cambio de tarifa o categoría inserta una entrada de historial dentro de esa misma transacción. La tarifa canónica viaja como texto con dos decimales.
3. El PATCH gestiona las transiciones de estado y conserva el historial cuando archiva. La consulta del historial incluye jaulas archivadas de la clínica y ordena del cambio más reciente al más antiguo, con desempate por identificador descendente. `GET /api/jaulas?soloDisponibles=true` ofrece jaulas activas y libres de la sede validada por la cabecera con su tarifa vigente.
4. La pantalla abre el listado de la sede elegida en la barra existente. «Mostrar archivadas» permite abrir su historial en modo de solo lectura. La pantalla envía la versión en cada edición o transición, muestra el mensaje de la API al fallar y recarga el listado ante `VERSION_EN_CONFLICTO` o `JAULA_NO_ENCONTRADA`.

## Decisiones y dependencias

- Como en M1-002, el alta establece el importe inicial. El historial comienza con la primera edición que cambia tarifa o categoría.
- **Decisión de diseño (por confirmar con el equipo).** PUT y PATCH devuelven `{ version }`. Repetir el estado vigente con la versión correcta devuelve esa misma versión y conserva la auditoría original.
- **Decisión de diseño (por confirmar con el equipo).** Se reutiliza el selector general de sede. El listado administrativo devuelve la colección de esa sede para la clínica del token. El alta exige una sede activa en la copia de M2-001.
- **Decisión de diseño (por confirmar con el equipo).** El historial de una jaula archivada de la clínica se consulta en modo de solo lectura. Las solicitudes de edición o cambio de estado devuelven `JAULA_NO_ENCONTRADA`.
- **Decisión de diseño (por confirmar con el equipo).** Se aplica el máximo de `numeric(12,2)` en el dominio.
- **Decisión de diseño (por confirmar con el equipo).** Los cuatro errores propios se agrupan en `jaulas.error.ts`, según el patrón de M2-001.
- M2-012 reemplazará el adaptador de ocupación. Las e2e inyectan el puerto para simular pacientes. El congelamiento de tarifas en tramos y SC-002 quedan en M2-012 y M2-014. La e2e local de cambio verifica el historial y la nueva tarifa operativa.
- La ocupación se consulta sin bloqueo y el adaptador libre ignora la transacción. Al registrar un ingreso o traslado, M2-012 y M2-014 deben comprobar dentro de la misma transacción que la jaula está `ACTIVA` y serializar la operación con los cambios de estado mediante un bloqueo de la fila de la jaula o mediante su versión.
- Se emplearon las dependencias instaladas. El contrato entre módulos cubre las referencias usadas por M2-002.

## Cómo probar

En Agenda, ejecutar `npm run typecheck`, `npm run lint`, `npx prettier --check "src/**/*.ts" "test/**/*.ts"`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` y `npm run build`. Validar el esquema con `npx prisma validate` y una URL ficticia en la línea de comandos.

En `frontend/`, ejecutar `npm run build` y `npm test -- --maxWorkers=2 --minWorkers=1`. El detalle de la corrida figura en los [casos de prueba](../4-testing/TC-002-gestionar-jaulas-y-tarifas-de-estancia.md).

Orquestación aplicó la migración con `@updatedAt` y aprobó 6 de 6 casos de jaulas y 32 de 32 pruebas de integración (9-dic-2026). Para repetirlo: aplicar la migración en una base de pruebas y ejecutar `npm test -- --runInBand test/integration` con `TEST_DATABASE_URL`.

## Rupturas controladas

Cada variante se ejecutó por separado con Jest y la prueba pertinente. Se restauró el archivo original byte por byte en cada ejecución y su SHA-256 coincidió.

| Regla | Cambios temporales | Fallo observado |
|---|---|---|
| Código único en la sede entre vigentes | En la memoria, se aceptó un duplicado, se ignoró la sede y se incluyeron archivadas en la comparación, en tres ejecuciones distintas. | «Código repetido» detectó un 201 donde debía haber 409 y un 409 en cada alta permitida donde debía haber 201. |
| Historial de tarifa y categoría en la misma transacción | Se omitió el registro de cambios de tarifa y luego el de categoría. En otra ejecución se pasó un contexto transaccional distinto al insertar. | «Cambio de tarifa» y «Cambio de categoría» detectaron la entrada faltante. «Si falla el historial» detectó que la escritura no recibió la misma transacción. |
| Ocupada fuera de servicio o archivada | Se levantó cada una de las dos restricciones, por separado. | «Ocupada» recibió 200 donde esperaba 409 en ambas ejecuciones. |
| Archivada | En la corrida inicial se eliminó el rechazo de archivadas en el dominio. | «Archivada» recibió 409 al editar y reactivar frente al 404 esperado. |
| Disponible y reactivación | Se eliminó el filtro de estado activo y, por separado, se dejó la jaula fuera de servicio al reactivarla. | «Fuera de servicio» detectó una jaula ofrecida. «Reactivar» detectó que seguía sin ofrecerse. |
| Aislamiento en memoria | Se retiró del acceso en memoria el filtro por clínica del listado y, por separado, el de la búsqueda por identificador. | «Aislamiento» detectó una jaula ajena en el listado y acceso indebido a la jaula por identificador. |
| Aislamiento en PostgreSQL | Orquestación quitó el filtro por `clinica_id` de la búsqueda por identificador en `prisma-jaula.repository.ts`. | Fallaron los cuatro casos de integración de jaulas de esa corrida, incluido «Aislamiento». El acceso a datos se restauró con el mismo SHA-256. |
| Índice parcial en PostgreSQL | Orquestación quitó `WHERE "estado" <> 'ARCHIVADA'` del índice parcial en la migración. | Falló «Índice parcial: traduce P2002 al crear y editar, y permite reutilizar el código archivado». La migración se restauró con el mismo SHA-256. |
| Sede activa en PostgreSQL | Orquestación quitó `activa: true` de la lectura de la sede en `prisma-jaula.repository.ts`. | Falló «Sede inactiva: rechaza crear una jaula aunque la sede pertenezca a la clínica». El archivo se restauró con el mismo SHA-256. |
| Orden del historial en PostgreSQL | Orquestación invirtió el `orderBy` de `prisma-jaula-tarifa-historial.repository.ts` a ascendente. | Falló «Orden del historial: muestra primero el cambio de tarifa más reciente». El archivo se restauró con el mismo SHA-256. Tras restaurar, 32 de 32 en PostgreSQL. |
| Historial de una archivada | Orquestación hizo que `listarHistorial` exigiera una jaula no archivada (`verificarNoArchivada`) en el servicio. | Falló la e2e «Archivada: rechaza editar y cambiar de estado, y permite consultar el historial conservado». El servicio se restauró con el mismo SHA-256 (`443a006d…631b`). |
| Sede inactiva | Se quitó el requisito de sede activa del doble en memoria. | «Sede inactiva» recibió 201 en lugar de 404. |
| Orden del historial | Se invirtió el orden por `cambiadoEn` del doble en memoria. | «Orden del historial» recibió primero la entrada de 90.000 COP, que era la más antigua. |
| Tarifa inválida y JSON decimal | Se admitieron negativos, se aceptaron tres decimales y se devolvió una tarifa numérica, en tres ejecuciones. | «Tarifas inválidas» detectó las dos tarifas admitidas. «Tarifa cero» recibió el número 0 en vez del texto `"0.00"`. |
| Versión optimista | Se ignoró la versión recibida cuando era inferior a la vigente. | «Dos PUT» recibió dos respuestas 200 donde esperaba un 200 y un 409. |

| Archivo restaurado en la corrida inicial | SHA-256 |
|---|---|
| `test/support/jaulas.ts` | `7D04B49D78F269CB5C7A95A399C5BA527629621A5533587AA3F78ADFD3C64A0D` |
| `src/domain/model/hospitalizacion/jaula.ts` | `5ED270739EC88ADD65EA44CD702E39F7B80DC7F0CFE896EB4F0C5B66E9C8153E` |
| `src/domain/model/hospitalizacion/tarifa-noche.ts` | `546CCB55F92EA5A5F80ABBC9A5D7091E6B4E3B1D64602DD2C9DADE657370BE3A` |
| `src/application/services/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.service.ts` | `D8DB1B121DE1D112C5E6610A72D5975E075C250EE80921F2470B935240B997B6` |

En esta auditoría, `test/support/jaulas.ts` dio SHA-256 `A996E568C34BD805E1BDEED92ED56F98C76753EBCA0C0203DD99EC5B4C98EE96` antes y después de cada una de las dos rupturas en memoria.

<!-- Feature M2-002 -->
## Tramo de cierre 3

`test/integration/hospitalizacion/registrar-ingreso-a-hospitalizacion.repository.spec.ts` añade «M2-002 T011». El administrador cambia de 80.000 a 90.000 la tarifa de una jaula libre. El veterinario registra el ingreso con el reloj fijo de la suite. La lectura de PostgreSQL filtra por clínica, jaula e identificador del tramo.

Pruebas omitidas en el cierre local. El orquestador la verificó con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203) y marcó T011.
