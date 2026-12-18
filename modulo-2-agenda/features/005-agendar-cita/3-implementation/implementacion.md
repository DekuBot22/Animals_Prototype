<!-- Feature M2-005 -->
<!-- Feature M2-011 -->
# Implementación de Agendar cita

[Especificación](../1-functional/agendar_cita.md) · [Plan](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-005-agendar-cita.md)

## Recorrido

- `GET /api/disponibilidad` lee el servicio en M1 y la copia de veterinarios con agenda de la sede. Calcula inicios cada 15 minutos de la fecha local, descarta los pasados y exige que la duración completa quepa en el horario. Quita bloqueos y programadas activas, incluso cuando una cita de ese veterinario pertenece a otra sede de la clínica.
- `POST /api/citas` valida el inicio, consulta la ficha y el detalle del servicio en M1 y entra en una transacción de Agenda. Las lecturas del veterinario, franjas, bloqueos y citas programadas y la inserción comparten el cliente de esa transacción. Las dos exclusiones GiST identifican el conflicto por veterinario o mascota, dentro de la clínica. El adaptador traduce `23P01` por nombre de restricción y el filtro global conserva el mensaje de negocio.
- `POST /api/citas/urgencias` usa el reloj inyectado. Registra `URGENCIA`, `EN_SALA` y el instante de llegada. Si se asigna veterinario, verifica la copia activa y su agenda en la sede. La consulta de horarios para bloquear incluye las urgencias activas en `[desde, hasta)`. El cambio de franjas recibe las programadas que quedan fuera.
- Las tres rutas exigen `X-Sede-Id` y usan la clínica del token. Las respuestas de disponibilidad y alta programada presentan la hora con el offset de la clínica. La cita conserva la zona, quién la creó y el momento de alta para los flujos posteriores.
- En `/agenda/nueva` se busca la mascota mediante Agenda, se elige un espacio o se registra una urgencia y se muestra el mensaje de la API si falla. Se recargan los espacios después de agendar o ante un conflicto de versión u horario. Un veterinario con ese único rol entra directamente a urgencias.

## Archivos por capa

Rutas relativas a `modulo-2-agenda/`.

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/citas/{cita,espacio-disponible,calculadora-disponibilidad,validador-espacio-cita}.ts`, `src/domain/model/horarios/cita-en-agenda.ts`, `src/domain/errors/citas.error.ts` | FR-001 a FR-004. Tipo y estado de las citas, paso de disponibilidad, franjas contiguas, ocupación, urgencias puntuales y errores literales. |
| Puertos y aplicación | `src/domain/ports/in/citas/agendar-cita.use-case.ts`, `src/domain/ports/out/citas/cita.repository.port.ts`, `src/domain/ports/out/horarios/horarios.repository.port.ts`, `src/application/services/citas/agendar-cita.service.ts`, `src/application/services/horarios/gestionar-horarios-de-veterinarios.service.ts` | FR-001 a FR-006. Orden de validación, transacción, horario y bloqueos con citas reales, auditoría. |
| HTTP entrante y configuración | `src/infrastructure/adapters/in/http/citas/agendar-cita.controller.ts`, `src/infrastructure/config/{citas,horarios}.module.ts` | Tres rutas, validaciones, sede, roles, ejemplos de OpenAPI y reemplazo de la inyección de `CitasEnRangoPort`. |
| HTTP saliente | `src/domain/ports/out/pacientes.port.ts`, `src/infrastructure/adapters/out/http/{contrato-pacientes,pacientes-http.client}.ts` | S-M1-01 y S-M1-02. Ficha, duración y validación de `agendable` en el detalle. |
| Persistencia | `src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository.ts`, `src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/20261210000100_agendar_cita/migration.sql` | FR-004 a FR-006 y NFR-001. Copia de M1 sin precios, filtro de clínica, lecturas transaccionales, exclusiones y consultas de intervalos. |
| Pantalla | `frontend/src/pages/citas/{AgendarCitaPage,BuscarMascota}.tsx`, `frontend/src/api/citas.ts`, `frontend/src/{App.tsx,lib/roles.ts}`, `frontend/.env.example` | Búsqueda paginada, navegación a M1, disponibilidad, confirmación e ingreso de urgencias. |
| Pruebas | `test/{unit,integration}/citas/`, `test/e2e/agendar-cita.e2e-spec.ts`, `test/support/citas.ts`, `test/contract/s-m1-02.client.contract.spec.ts`, `frontend/src/pages/citas/AgendarCitaPage.test.tsx` | Escenarios, límites, contrato, API, pantalla, persistencia y concurrencia. |

En la implementación inicial se ampliaron de forma aditiva cuatro archivos `// Feature BASE` propios del frontend de M2, cuya ampliación es específica de Agenda y no se replica en otros módulos. Son `frontend/src/App.tsx`, `frontend/src/lib/roles.ts`, `frontend/src/App.test.tsx` y `frontend/src/components/layout/SedeActiva.test.tsx`. Las pruebas de SedeActiva, App, horarios y jaulas se ajustaron porque `RECEPCIONISTA` y `VETERINARIO` ya tienen acceso a una pantalla de Agenda según su rol.

## Decisiones y contrato

- **Decisión de diseño (por confirmar con el equipo).** Para una urgencia, `inicio = fin = llegada_en` y las columnas de servicio quedan nulas. Cuenta como instante para bloqueos y queda fuera de la ocupación de citas programadas. Si se envía un veterinario sin agenda activa en la sede se devuelve `VETERINARIO_NO_ENCONTRADO`.
- **Decisión de diseño (por confirmar con el equipo).** Si el veterinario indicado carece de espacios ofertables en la fecha y sede, la lista queda vacía. Al consultar todos se ordena por inicio, nombre y, para resolver nombres iguales, identificador.
- **Decisión de diseño (por confirmar con el equipo).** Los enlaces de recepción y administración navegan a `/mascotas` y `/tutores` en el frontend de M1. Se configura el origen con `VITE_PACIENTES_FRONTEND_URL`, cuyo valor por defecto es `http://localhost:5171`.
- El contrato de detalle ya publica `agendable`. El adaptador lo conserva como booleano y el listado sigue proyectando solo identificador, código, nombre y duración.
- La ficha de M1 carece de la fecha de actualización del contacto. `contacto_actualizado_en` queda nulo hasta que M2-018 aplique un evento con `actualizadoEn`. El contrato deja pendiente distinguir un evento anterior a la copia del alta. [Ficha de Pacientes](../../../../docs/contratos-integracion.md#s-m1-01-consultar-paciente-y-tutor) · [Evento TUTOR_ACTUALIZADO](../../../../docs/contratos-integracion.md#tutor_actualizado-tutoractualizado)

## Cómo probar

En Agenda se ejecutan `npm run typecheck`, `npm run lint`, `npx prettier --check "src/**/*.ts" "test/**/*.ts"`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` y `npm run build`. El esquema se valida con una URL de PostgreSQL ficticia. El orquestador aplicó la migración en PostgreSQL y corrió la integración el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1`: 40 de 40, 8 de 8 de esta feature. También hizo la ruptura controlada de ambas exclusiones y de su traducción.

En `frontend/` se usan `npm run build` y `npm test -- --maxWorkers=2 --minWorkers=1`. En la corrida inicial esbuild quedó bloqueado por permisos al cargar `vite.config.ts`. TypeScript, la compilación con `build()` de Vite y las pruebas con `startVitest()` pasaron al suministrar directamente el plugin React y la configuración de pruebas del proyecto. Vitest usó hasta dos trabajadores.

## Correcciones de la vuelta 1

- La prueba que arranca `AppModule` y los cuatro casos de concurrencia de `test/integration/citas/agendar-cita.repository.spec.ts` tienen un límite de 30 segundos por caso. Las dos nuevas pruebas llaman en paralelo a `AgendarCitaService.agendar` con Prisma y `TransaccionPrisma` reales y respuestas simuladas de M1. Ambas solicitudes alcanzan la inserción tras validar el espacio. La primera escritura llega a PostgreSQL antes de enviar la segunda, que debe rechazar con `HorarioOcupadoError` o `MascotaConCitaEnEseHorarioError`, según la restricción, y dejar una sola fila.
- Las e2e cubren campos adicionales en ambos POST, un `inicio` numérico, `veterinarioId=` en disponibilidad y un motivo de urgencia vacío o de solo espacios. Resultan en 400 `DATOS_INVALIDOS` con el detalle del campo. La validación vigente cubre estos casos.
- Las integraciones se omiten sin `TEST_DATABASE_URL`. Orquestación ejecutará los casos reales nuevos y la ruptura controlada de las exclusiones. La medición de p95 requiere M1 real. La comprobación de la primera posición de la urgencia en sala corresponde a M2-009.
- Jest aprobó 374 de 415 pruebas en 36 suites y omitió 41 pruebas en 6 suites, incluidas las 8 de persistencia de M2-005. Jest e2e aprobó 164 de 164 pruebas en 7 suites. El último resultado de Vitest corresponde a la corrida inicial, con 70 de 70 pruebas aprobadas en 10 archivos.

## Rupturas controladas

En la implementación inicial cada cambio temporal se ejecutó por separado en Jest, produjo una prueba fallida y se restauró byte por byte. Para las exclusiones se retiró cada restricción del SQL y la prueba textual detectó la ausencia. En la vuelta 1 el controlador ya rechazaba los motivos vacíos y de solo espacios, por lo que se agregaron pruebas sin una ruptura adicional.

| Regla | Cambio temporal | Prueba que falló |
|---|---|---|
| Doble reserva del veterinario | Retirar de la migración la exclusión GiST del veterinario. | «Exclusión del veterinario en la migración y traducción de 23P01». |
| Mascota ocupada | Retirar de la migración la exclusión GiST de la mascota. | «Exclusión de la mascota en la migración y traducción de 23P01». |
| Fuera de horario | Omitir el rechazo del horario semanal. | «Fuera de horario: la veterinaria no atiende el sábado». |
| Bloqueo | Validar el espacio con la lista de bloqueos vacía. | «Bloqueo: la cita se rechaza y el espacio deja de ofrecerse». |
| La cita debe caber completa | Validar únicamente el primer minuto de la cita. | «La cita no cabe: el inicio es válido pero el fin rebasa la franja». |
| Franjas seguidas | Interrumpir la cobertura al pasar de la primera franja a la siguiente. | «Franjas seguidas: ofrece y agenda 11:45–12:15 al cruzar el límite de las dos franjas». |
| Cita en el pasado | Omitir las dos comparaciones de inicio con el reloj. | «En el pasado: son las 11:00 y no se agenda a las 10:00». |
| Servicio no agendable | Aceptar el detalle aunque indique agendable falso. | «Servicio no agendable: rechaza consultar y agendar». |
| Mascota fallecida | Omitir la llamada a MascotaAtendible. | «Mascota fallecida: rechaza la cita programada y la urgencia». |
| Urgencia fuera de horario | Aplicar el validador de espacio a la urgencia asignada. | «Urgencia asignada pasa fuera de horario y no ocupa espacios de citas programadas». |
| Urgencia y cita programada | Restar también las urgencias activas de los espacios programados. | «Solo las citas programadas activas quitan espacios, incluidas las EN_SALA y EN_ATENCION». |
| Urgencia al inicio del bloqueo | Excluir el instante que coincide con el inicio del bloqueo. | «CITAS_EN_BLOQUEO incluye una urgencia justo en el inicio del bloqueo». |
| Inicios cada 15 minutos | Ofrecer inicios en múltiplos de cinco minutos. | «Espacios cada 15 minutos, con la duración del servicio y sin ofrecer los pasados». |
| Evitar espacios pasados | Empezar a ofrecer espacios desde la medianoche aunque ya hayan transcurrido. | «Espacios cada 15 minutos, con la duración del servicio y sin ofrecer los pasados». |
| Aislamiento por clínica | Quitar clinicaId de la consulta Prisma de citas programadas. | «Aislamiento Prisma: las dos lecturas filtran la clínica aun con veterinarios compartidos». |
| Copia de M1 | Guardar una lista de alertas vacía en lugar de la lista de M1. | «La escritura copia alertas, contacto y servicio con parámetros y clínica explícitos». |

SHA-256 antes de alterar y después de restaurar los archivos.

- `prisma/migrations/20261210000100_agendar_cita/migration.sql` · `A7FC251F0CB07C0E2E4A3C5802DB2F2CB26AE653056A50969AB5D896DA2D136C`
- `src/domain/model/citas/validador-espacio-cita.ts` · `83A71598F9A084BFD1561EE017FDC76D1865997D33D288D648E5ACB73FEAAD59`
- `src/domain/model/horarios/agenda-veterinario.ts` · `166473F054F3E2A90938820EB03FF12B5256E1119FFBAA65127CCFEC21D7BDF6`
- `src/application/services/citas/agendar-cita.service.ts` · `883AAE224FEBCE55302D7FC3A3072E6738C4CF6BE92F2AF0EFE3DB3F31497301`
- `src/domain/model/horarios/cita-en-agenda.ts` · `FFBE4A6F8FC575708E42E69364AB59026EA8F56EBE33140F609CE03CA0C7B7E2`
- `src/domain/model/citas/calculadora-disponibilidad.ts` · `6443EBDBC262ED7FE016514420C6AAC76803631BBC578C35BA805A091A7E4894`
- `src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository.ts` · `B28171B629B973FA70D0642D19352A71FE45851BE3C327E11BAF536503480F2C`

## Corrección posterior (tramo M2-011)

`PrismaCitaRepository.insertar` serializa las altas `PROGRAMADA` con bloqueos de transacción. Usa el acceso compartido con M2-007 para tomar veterinario (20701) y después mascota (20702), antes del INSERT. Las urgencias conservan su recorrido. PostgreSQL puede devolver `40P01` si dos inserciones concurrentes llegan a las dos restricciones de exclusión sin ese orden.

La integración detuvo la transacción A tras insertar y comprobó en `pg_locks` y `pg_blocking_pids` que B esperaba en `advisory`. Al confirmar A, B devolvió `MASCOTA_CON_CITA_EN_ESE_HORARIO`. Veinte pares simultáneos con veterinarios de sedes distintas dejaron una sola cita por par.

Al quitar los dos bloqueos, el caso determinista obtuvo `transactionid` en lugar de `advisory` y falló. El SHA-256 de `prisma-cita.repository.ts` antes y después de restaurar fue `8AADA1D92B4BBA8CF96E6E8CCF63413C1C85B063C547C2A87FD3CFF898028B34`.

## Medición de NFR-002 (T039), 17-dic-2026

La medición se hizo con los 5 servicios reales y M1 real, usando `npm run medir` de la suite `integracion/` (`integracion/medicion/disponibilidad.test.mjs`). No cambió ningún archivo de `modulo-2-agenda`.

- **Qué mide:** `GET /api/disponibilidad` con la sesión de recepción, el servicio, el veterinario y la fecha local de hoy en la sede. Primero hace 20 peticiones de calentamiento y después 200 en serie, medidas desde el cliente hasta recibir el cuerpo completo.
- **Método:** el p95 se toma por rango más cercano: la posición 190 de 200 en los tiempos ordenados.
- **Consulta a M1:** cada consulta sin `citaId` llama a `S-M1-02` (`GET /api/servicios/{servicioId}`), sin caché. Un observador que solo se carga en M1 durante la medición registró 220 consultas de Agenda con correlaciones distintas: 20 de calentamiento y 200 medidas. La prueba exige las 200.
- **Resultado:**
  - primera corrida: p50 de 55,0 ms, p95 de 83,3 ms, p99 de 97,8 ms y máximo de 105,3 ms;
  - corridas siguientes: p95 de 19 a 20 ms.
  - El umbral es de 400 ms.
- **Rupturas:** las dos se detectaron y cada archivo se restauró con su SHA-256 original.
  - Con el umbral bajado a 1 ms, la medición falla.
    - SHA-256 de `disponibilidad.test.mjs`: `f2f83cb7a22f7b4ab64e3fbb552fff38efccb4dab6f0e9b5e3ccfbae9c86e163` el original y `81bb9c50709c8d01b9e0a6110a3683454d5591b8c6f39c9ec5a86a3c954e9b14` el alterado.
  - Con el observador de M1 filtrando otro cliente, falla con «M1 recibió 0 de 200 consultas medidas de S-M1-02».
    - SHA-256 de `registrar-consultas-m1.mjs`: `f629b70f29e8998049c60483283e1d3c37f5f10451a7b377981d91241923d40e` el original y `4cd6ba95243816160a8731496c88202dd684a8e79326d34ec90fe42dd86f4f7c` el alterado.
- **Límite:** es una medición local, en el equipo de desarrollo, con PostgreSQL y RabbitMQ en Docker y sin carga concurrente. No reemplaza una medición en el entorno desplegado.
