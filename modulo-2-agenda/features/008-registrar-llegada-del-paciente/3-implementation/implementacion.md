<!-- Feature M2-008 -->
# Implementación de Registrar llegada del paciente

Recepción y administración pueden registrar llegadas y marcar inasistencias en la sede activa. La pantalla «Llegadas del día» reutiliza la agenda de M2-006 y las dos acciones reutilizan la máquina de estados de M2-007.

## Archivos por capa

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `domain/model/citas/llegada.ts`, `agenda.ts`, `cambio-cita.ts`, `domain/errors/cita-no-es-de-hoy.error.ts` | FR-001/002/003, BR-001. Día local, tolerancia, datos de agenda e historial. |
| Puertos | `registrar-llegada-del-paciente.use-case.ts`, `cita-cambio.repository.port.ts` | FR-001/002. Operaciones de recepción y nuevas variantes de actualización. |
| Aplicación | `registrar-llegada-del-paciente.service.ts` | FR-001/002/003, BR-001. Sede activa, versión, transición, reloj y auditoría. |
| Persistencia | `prisma-cita-cambio.repository.ts`, `prisma-cita.repository.ts` | FR-001/002, NFR-001. Bloqueo por clínica, actualización por versión, historial transaccional y proyección de agenda. Se usan las tablas `cita` y `cita_cambio`. |
| HTTP y configuración | `registrar-llegada-del-paciente.controller.ts`, `consultar-agenda.controller.ts`, `citas.module.ts` | FR-001/002, T021. Roles, sede, validación, OpenAPI e inyección de puertos. |
| Frontend | `RegistrarLlegadaDelPacientePage.tsx`, `api/llegadas.ts`, `api/agenda.ts`, `ReprogramarOCancelarCita.tsx`, `App.tsx`, `lib/roles.ts` | FR-001/002/003. Lista del día, acciones con nombre accesible, refresco en segundo plano e historial de inasistencia. |
| Pruebas | `test/unit/citas/`, `test/e2e/`, `test/integration/citas/`, `test/support/` y Vitest junto a la página y al componente de historial | Escenarios funcionales, seguridad por rol y sede, persistencia, concurrencia y rendimiento. [TC-008](../4-testing/TC-008-registrar-llegada-del-paciente.md) |

## Recorrido

1. El guard valida el rol y la sede activa. El controlador valida el cuerpo, los parámetros y el UUID. El caso de uso bloquea por clínica y cita, comprueba la sede activa y la versión, y pide la transición a M2-007.
2. Llegada lee el reloj, calcula el intervalo local de hoy y guarda `EN_SALA` con `llegada_en`, versión y auditoría. La respuesta lleva el offset de la clínica. El listado de agenda devuelve el estado, `llegadaEn` y `version`.
3. Inasistencia comprueba 15 minutos desde el inicio y guarda `NO_ASISTIO` con versión y auditoría. En la misma transacción registra `INASISTENCIA` con el inicio y el veterinario previos y los datos del autor. El historial de M2-007 muestra «Inasistencia» y «Hora de la cita» con el inicio.
4. `/recepcion` consulta la fecha de hoy y conserva el orden de la agenda. Los botones identifican la acción, la mascota y la hora. La pantalla envía la versión de cada cita con la sede activa y refresca en segundo plano tras una acción exitosa o un conflicto de versión. La tabla y el aviso de la acción siguen visibles durante la consulta. La carga inicial y el cambio de sede muestran el indicador de carga.

## Decisiones de implementación por confirmar

- El resumen de agenda incorpora `version` y `llegadaEn` de forma aditiva. `version` es obligatoria en el tipo del cliente.
- Tras una acción, los botones se habilitan cuando llega la lista actualizada. Si falla la consulta, la pantalla conserva la tabla de ese día y ofrece reintentar.
- La pantalla revisa el reloj del navegador cada segundo para mostrar «No asistió» y detectar el cambio de fecha local. La autorización de la transición y el límite de 15 minutos se evalúan con el reloj inyectado del backend.
- El filtro global existente traduce el nuevo error de dominio a 409. Los archivos con marca `Feature BASE` ampliados son `frontend/src/App.tsx` y `frontend/src/lib/roles.ts`, para registrar la ruta y el menú por rol.

## Cómo probar

En `modulo-2-agenda`, ejecutar `npm run typecheck`, `npm run lint`, `npx prettier --check "src/**/*.ts" "test/**/*.ts"`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` y `npm run build`.

En `frontend/`, ejecutar `npm run build` y `npm test -- --maxWorkers=2 --minWorkers=1`. En esta corrida esbuild recibió un error de permisos al cargar la configuración desde ambas CLI. La comprobación de TypeScript se ejecutó con el script de compilación. Se usaron las API de Vite y Vitest con configuración en línea, React, jsdom, el archivo de inicialización y el límite de trabajadores de Vitest.

- `RegistrarLlegadaDelPacientePage.test.tsx` comprueba «Conserva la tabla y la confirmación de llegada mientras recarga la agenda» con la segunda consulta pendiente. También comprueba los nombres accesibles y que el aviso de conflicto siga visible después de recibir la agenda.
- `ReprogramarOCancelarCita.test.tsx` comprueba «La fila de inasistencia muestra el autor, el registro y la hora de la cita» con el texto completo de la fila.

La suite de PostgreSQL requiere las migraciones existentes y `TEST_DATABASE_URL`. Se ejecuta con `npm test -- --runInBand --runTestsByPath test/integration/citas/registrar-llegada-del-paciente.repository.spec.ts`. El orquestador la ejecutó el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1` (integración 59 de 59): pasaron el aislamiento físico, las carreras, la reversión y los dos p95. Al quitar `llegada_en` del `UPDATE` fallaron «Aísla la llegada y la inasistencia cuando dos clínicas comparten el UUID de la cita» y «Dos llegadas simultáneas con la misma versión producen un éxito y un conflicto»; el archivo se restauró con el mismo SHA-256. La e2e verifica que M2-006 entrega la llegada registrada. M2-009 permitirá medir los 30 segundos de SC-001.

## Rupturas controladas

Cada alteración temporal hizo fallar la prueba indicada. Se restauraron los bytes originales y se verificó el SHA-256 del archivo antes de continuar.

| Regla alterada | Prueba que falló | SHA-256 restaurado |
|---|---|---|
| Día local | Hoy local: incluye las 20:00 y la medianoche inicial, excluye la medianoche siguiente y las 00:30 de mañana | `18afec5c6362120ec5e6b7f8f7ef145b764d9271f1a585cb31aceb45debc79c2` |
| Tolerancia | Demasiado pronto: a las 10:05 se rechaza sin actualizar ni guardar historial | `18afec5c6362120ec5e6b7f8f7ef145b764d9271f1a585cb31aceb45debc79c2` |
| Transición de llegada | Transición de llegada desde EN_SALA | `e3b8f00cdb8b26d6b50076c31db386927235c810e1cd172d53e66e6d862e3912` |
| Transición de inasistencia | Transición de inasistencia desde EN_SALA | `e3b8f00cdb8b26d6b50076c31db386927235c810e1cd172d53e66e6d862e3912` |
| Sede activa | llegada: primero sede activa, después versión, después transición | `e3b8f00cdb8b26d6b50076c31db386927235c810e1cd172d53e66e6d862e3912` |
| Versión del caso de uso | inasistencia: primero sede activa, después versión, después transición | `e3b8f00cdb8b26d6b50076c31db386927235c810e1cd172d53e66e6d862e3912` |
| Persistencia de llegada_en | El UPDATE de EN_SALA escribe las columnas previstas con auditoría, clínica y versión | `5ad2b362476d3e40bb6bed572cd886428d43deaed11750b599711f33b8c05540` |
| Registro de inasistencia | Inasistencia: a las 10:20 guarda el estado y el historial con la misma transacción | `e3b8f00cdb8b26d6b50076c31db386927235c810e1cd172d53e66e6d862e3912` |
| Transacción del historial | Inasistencia: a las 10:20 guarda el estado y el historial con la misma transacción | `e3b8f00cdb8b26d6b50076c31db386927235c810e1cd172d53e66e6d862e3912` |
| Aislamiento del bloqueo | Bloqueo y UPDATE filtran por clínica y el UPDATE usa la versión esperada | `5ad2b362476d3e40bb6bed572cd886428d43deaed11750b599711f33b8c05540` |
| Aislamiento del UPDATE | El UPDATE de NO_ASISTIO escribe las columnas previstas con auditoría, clínica y versión | `5ad2b362476d3e40bb6bed572cd886428d43deaed11750b599711f33b8c05540` |
| Versión del UPDATE | El UPDATE de NO_ASISTIO escribe las columnas previstas con auditoría, clínica y versión | `5ad2b362476d3e40bb6bed572cd886428d43deaed11750b599711f33b8c05540` |
| Tabla visible durante la recarga | Conserva la tabla y la confirmación de llegada mientras recarga la agenda | `7480b69ce755a3b26239aadd7774477b262f807843185f65f919eb384b18ce4c` |
| Hora de inasistencia en el historial | La fila de inasistencia muestra el autor, el registro y la hora de la cita | `f487edad51d2153cf9b7faf0732439e6da1a49a3b1ae442f94cf85641ec68c24` |
