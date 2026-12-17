<!-- Feature M2-006 -->
# Implementación de Consultar agenda

[Especificación](../1-functional/consultar_agenda.md) · [Plan](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-006-consultar-agenda.md)

## Recorrido

- `GET /api/citas` usa la clínica, sede activa y zona de la petición autenticada. Valida las fechas locales, consulta el intervalo semiabierto y ordena las citas por inicio e identificador. Lee en paralelo citas, horarios y bloqueos. La respuesta incluye los bloqueos cruzados y los datos de cada veterinario con franja de la sede que cumple el filtro, incluidos los inactivos sin citas.
- `GET /api/citas/{citaId}` busca mediante la clave compuesta de clínica e identificador. Si la sede figura en el claim `sedes`, devuelve la ficha copiada al agendar y la versión. La ruta funciona sin `X-Sede-Id`. El filtro común convierte `CITA_NO_ENCONTRADA` en 404 tanto para citas ausentes como para las que quedan fuera de la clínica o de las sedes del token.
- El dominio traduce el `RangeError` de los cálculos de límites locales de la agenda y de disponibilidad, y del desplazamiento horario al validar el inicio del alta. El campo del 400 `DATOS_INVALIDOS` es `desde`, `hasta`, `fecha` o `inicio` según la operación. Disponibilidad valida su fecha antes de consultar el servicio en M1 y los horarios.
- `/agenda` consulta el día o la semana de lunes a domingo. Los fondos muestran el horario semanal y los bloqueos de cada columna. Las citas coincidentes tienen carriles independientes para que sus botones sigan accesibles. El clic consulta el detalle de la cita y lo abre en el diálogo común.

## Archivos por capa

Rutas relativas a `modulo-2-agenda/`.

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/citas/{agenda,calcular-en-zona}.ts`, `src/domain/errors/cita-no-encontrada.error.ts` | FR-001 a FR-003. Invariantes del rango, proyecciones, fechas con offset y traducción de errores de rango en cálculos locales. |
| Puertos y aplicación | `src/domain/ports/in/citas/consultar-agenda.use-case.ts`, `src/domain/ports/out/citas/cita.repository.port.ts`, `src/domain/ports/out/horarios/horarios.repository.port.ts`, `src/application/services/citas/{consultar-agenda,agendar-cita}.service.ts` | FR-001 a FR-003. Lecturas por clínica y sede, actividad de los veterinarios con franja y verificación de sede en el detalle. Disponibilidad y alta reutilizan la traducción de errores de rango en cálculos locales. |
| HTTP entrante | `src/infrastructure/adapters/in/http/citas/consultar-agenda.controller.ts`, `src/infrastructure/config/citas.module.ts` | FR-001, FR-003 y BR-001. Autenticación, rol, sede donde aplica, validaciones, dos rutas de lectura y OpenAPI. |
| Persistencia | `src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository.ts`, `src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository.ts` | FR-001 y FR-002. Índice existente por sede e inicio, clave de detalle y lectura de franjas y actividad histórica de la clínica. |
| Pantalla | `frontend/src/api/agenda.ts`, `frontend/src/pages/citas/{ConsultarAgendaPage.tsx,ConsultarAgendaPage.module.css,calendario-agenda.ts}`, `frontend/src/{App.tsx,lib/roles.ts,components/layout/AppLayout.tsx}` | US1 y US2. Filtros, fondo, horario local, permisos, consulta de detalle y menú con coincidencia exacta de ruta. |
| Pruebas | `test/unit/citas/consultar-agenda.{service,repository}.spec.ts`, `test/unit/citas/agendar-cita.service.spec.ts`, `test/e2e/{consultar-agenda,agendar-cita}.e2e-spec.ts`, `test/integration/citas/consultar-agenda.repository.spec.ts`, `test/support/{citas,horarios}.ts`, `frontend/src/pages/citas/ConsultarAgendaPage.test.tsx` | Casos de la spec, fechas extremas, sedes del token, actividad sin citas, zona horaria de Tokio, filtros, fronteras y p95. |

La implementación original amplió los archivos `// Feature BASE` `frontend/src/App.tsx`, `frontend/src/lib/roles.ts` y `frontend/src/components/layout/AppLayout.tsx`. La ruta y la entrada de menú son específicas de M2. La opción `exacta` de la base hace que «Agenda» solo se resalte en `/agenda`.

## Decisiones y contrato

- Las decisiones del encargo están en las notas del plan. El listado suma `veterinarios` a `items`, `franjas` y `bloqueos`. El detalle usa `especie` con el nombre guardado y `email` siguiendo la copia de M1.
- **Decisión de diseño (por confirmar con el equipo).** Si una cita asignada carece de copia del veterinario en horarios, el indicador se proyecta como inactivo y el nombre histórico sigue disponible en la cita.
- **Decisión de diseño (por confirmar con el equipo).** La pantalla toma el nombre y la actividad de la columna de `veterinarios`. Usa las citas y `GET /api/veterinarios` de M2-001 como respaldo. Si una franja histórica carece de nombre en todas esas fuentes, la columna se identifica por el prefijo del UUID.
- La feature utiliza el esquema y el índice `idx_cita_sede_inicio` existentes de M2-005. No hay dependencias ni migraciones nuevas. No se identificaron huecos nuevos en el contrato entre módulos.

## Cómo probar

En el módulo ejecutar `npm run typecheck`, `npm run lint`, `npx prettier --check "src/**/*.ts" "test/**/*.ts"`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` y `npm run build`. En `frontend/` ejecutar `npm run build` y `npm test -- --maxWorkers=2 --minWorkers=1`.

En esta corrida el entorno denegó a esbuild el acceso a un directorio superior al resolver `vite.config.ts` con la CLI. Se verificó el typecheck del frontend y se ejecutaron `build` de Vite y `startVitest` con el plugin React, jsdom, la inicialización de pruebas y los límites de workers equivalentes, pasando la configuración en línea.

Con `TEST_DATABASE_URL` y las migraciones aplicadas, `npm test -- --runInBand test/integration/citas/consultar-agenda.repository.spec.ts` ejecuta los casos de aislamiento, p95, filtro de estado sin veterinario y fronteras de bloqueos. El caso de rendimiento siembra 300 citas objetivo y 600 de otras sedes o clínicas, ejecuta `ANALYZE cita` y mide 30 consultas, además de una lectura inicial. El orquestador verificó los casos originales de aislamiento y p95 en PostgreSQL el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1` (42 de 42 en integración y ruptura del filtro por clínica detectada). Los dos casos nuevos de la vuelta de correcciones también pasaron allí el 10-dic-2026 (44 de 44). Al quitar el filtro de estado del acceso a datos falló «Filtra por estado sin veterinario y conserva el aislamiento por sede y clínica»; el archivo se restauró con el mismo SHA-256.

## Rupturas controladas

Cada cambio temporal produjo un fallo en la prueba indicada. Se restauraron los bytes originales y se comparó el SHA-256 tras cada ejecución.

| Regla | Cambio temporal | Prueba que falló |
|---|---|---|
| Máximo de 31 días | Permitir 32 días. | «Máximo 31 días: 31 fechas locales incluidas pasan y 32 se rechazan». |
| Rango invertido | Permitir que `hasta` preceda un día a `desde`. | «Valida hasta anterior a desde con el mensaje estándar». |
| Sede, veterinario y estado | Quitar cada uno por separado de la consulta Prisma. | «Prisma aplica clínica, sede, inicio semiabierto, veterinario y estado al listar». |
| Día local | Interpretar ambas medianoches en UTC. | «Horas en la zona de la clínica: incluye las 20:00 locales aunque en UTC ya sea el día siguiente». |
| Clínica en el listado | Quitar la clínica primero en Prisma y luego en el doble de citas, en ejecuciones separadas. | «Prisma aplica clínica, sede, inicio semiabierto, veterinario y estado al listar» y «Aísla citas, franjas y bloqueos de otra clínica aunque coincida la sede». |
| Clínica en el detalle | Sustituir la clínica en la clave compuesta Prisma y, por separado, eliminar la comprobación en memoria. | «Prisma busca el detalle por la clave compuesta de clínica y cita» y «Aislamiento del detalle: devuelve 404 para el id de una cita de otra clínica». |
| 404 del detalle | Cambiar a 409 el estado HTTP del error. | «Detalle devuelve 404 CITA_NO_ENCONTRADA para UUID inexistente» y «Detalle devuelve 404 CITA_NO_ENCONTRADA para id mal formado». |
| Veterinario inactivo | Proyectar el indicador como activo en todas las citas de la lista. | «Marca al veterinario inactivo en lista y detalle, aun sin franjas en la sede». |
| Urgencia sin veterinario | Descartarla del resultado de aplicación y, por separado, admitirla con filtro de veterinario en el doble. | «Incluye urgencias sin veterinario y las excluye al filtrar por uno». |
| Bloqueos | Quitar la selección de veterinarios con franjas y, por separado, omitir los dos límites del rango en el filtro. | «El fondo incluye solo franjas de la sede y bloqueos cruzados de sus veterinarios». |
| Fechas extremas | Propagar el `RangeError` en `calcular-en-zona.ts`. SHA-256 alterado `ED42C3EDCEC33CC8E3A6B1437312E7EB72E106E48108AD671A2BE7FD996D8589`. Original y restaurado `9948109D11A14F9DC59FBA2F0C5676AEDC5E6B101E95C9A3C58996907E9697FD`. | Fallaron las unitarias «Rechaza desde», «Rechaza hasta» y «Valida el campo de las fechas extremas». Las e2e «Fechas extremas de la agenda» y «Fechas extremas de disponibilidad» recibieron 422 en lugar de 400 para `desde` (2011-12-30 en Pacific/Apia), `hasta` y `fecha` (9999-12-31). |
| Sede del detalle | Quitar la comprobación del claim `sedes`. | «Aislamiento del detalle: devuelve 404 para una cita de una sede fuera del token» recibió 200. |
| Veterinario inactivo con franja y sin citas | Fijar `activo: true` en la respuesta de agenda y, en otra corrida, en la columna del frontend. | La unitaria y la e2e de inactivo con franja recibieron `true`. Vitest «Muestra Inactivo en la columna de un veterinario con franja y sin citas» falló al desaparecer la marca. |
