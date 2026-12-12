<!-- Feature M2-011 -->
<!-- Feature M2-007 -->
# Implementación de Reprogramar o cancelar cita

La agenda permite mover una cita programada, cancelar una programada o en sala y consultar su historial. Cada escritura conserva la cita y devuelve su detalle con la versión nueva.

## Archivos por capa

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `domain/model/citas/cambio-cita.ts`, `transiciones-cita.ts`, `inicio-cita.ts` y `agenda.ts`. Error `domain/errors/transicion-no-permitida.error.ts`. | FR-001/002. Transiciones, motivos, observación, inicio en hora local y autorización de sede. |
| Puertos | `reprogramar-o-cancelar-cita.use-case.ts`, `cita-cambio.repository.port.ts` y extensiones de `cita.repository.port.ts` y `agendar-cita.use-case.ts`. | FR-001/004, NFR-001. Cambios, historial, lecturas de detalle en transacción y disponibilidad al editar. |
| Aplicación | `application/services/citas/reprogramar-o-cancelar-cita.service.ts`, `agendar-cita.service.ts` y `consultar-agenda.service.ts`. | FR-001/004. Conserva la duración guardada, valida el espacio y aplica la regla de acceso de M2-006. |
| Persistencia | `prisma-cita-cambio.repository.ts`, `prisma-cita.repository.ts`, `error-espacio-cita.ts`, `schema.prisma` y migración `20261210000200_reprogramar_o_cancelar_cita`. | BR-001, NFR-001, SC-001. Claves por clínica, fila bloqueada, exclusiones existentes y auditoría en la misma transacción. |
| HTTP y configuración | `reprogramar-o-cancelar-cita.controller.ts`, `cita-id.http.ts`, `agendar-cita.controller.ts`, `consultar-agenda.controller.ts` y `citas.module.ts`. | FR-001/004, T026. Roles, DTO, UUID, OpenAPI y registro de los puertos. |
| Frontend | `api/cambios-cita.ts`, `api/citas.ts`, `ConsultarAgendaPage.tsx` y `components/ReprogramarOCancelarCita.tsx`. | FR-001/004. Acciones dentro de Detalle, disponibilidad, historial y recarga. |
| Pruebas | `test/unit/citas/`, `test/e2e/`, `test/integration/citas/` y Vitest junto al componente. | Reglas de dominio, flujo HTTP, acceso a datos, permisos y experiencia de la agenda. [TC-007](../4-testing/TC-007-reprogramar-o-cancelar-cita.md) |

## Recorrido

1. El controlador valida el cuerpo y el UUID, y el guard valida el rol. El caso de uso comprueba clínica y sedes del token, seguido de versión y transición sobre la fila bloqueada.
2. Reprogramar calcula el fin con la duración original y valida inicio, franjas, bloqueos, veterinario y ocupación con las reglas de M2-005. El reloj marca `agendada_en`. Cancelar aplica el motivo y fija la hora de cancelación. Las exclusiones de PostgreSQL siguen cubriendo cruces por veterinario y mascota.
3. En la misma transacción se actualiza la cita, se guarda el cambio y se obtiene la proyección de detalle. El historial se ordena por fecha e ID. El nombre de usuario viene del token y los nombres de veterinarios vienen de la copia local por clínica.
4. La vista usa el detalle devuelto y recarga la agenda y el historial. Una versión vencida conserva el mensaje de la API y recarga el detalle. Al elegir un espacio, la disponibilidad recibe el servicio y el ID de la cita para ofrecer también los desplazamientos parciales válidos. `AgendarCitaService` exige el método `obtenerDetalleAgenda` de su acceso a datos y lo usa al recibir `citaId`.

## Decisiones de implementación por confirmar

- El parámetro opcional `citaId` en `GET /api/disponibilidad` comprueba que la cita esté programada y que su clínica, sede y servicio coincidan. Con ese parámetro usa el intervalo guardado como duración. El cálculo busca el día en la zona del token y muestra las horas con su offset. El cálculo de espacios y la escritura aplican franjas y bloqueos con la zona guardada.
- Para movimientos con un recurso compartido, el adaptador toma primero el bloqueo de fila y después bloqueos consultivos transaccionales por veterinario de destino y mascota, en ese orden. Cancelar usa el bloqueo de fila. El alta de M2-005 hace lecturas y un `INSERT` con las exclusiones GiST. Puede quedar una carrera de exclusión entre un alta y un movimiento, porque el alta usa un orden de acceso distinto y no adquiere los bloqueos consultivos del movimiento. M2-001 lee citas al crear un bloqueo y escribe en `bloqueo_agenda`. Ese recorrido no toma un bloqueo de fila de cita, por lo que la carrera de validación de horario con un bloqueo nuevo sigue siendo posible y no se aprecia un ciclo de bloqueos de filas entre ambos flujos.
- M2-007 actualiza `agendada_en` y libera la cita del conjunto de activas al cancelar. El comportamiento de entrega y reenvío queda pendiente de M2-017.
- Se añadió la marca M2-007 a `prisma/schema.prisma`, archivo compartido marcado `Feature BASE`, para modelar el historial y la relación de la cita. El filtro global existente reconoce los errores de dominio por su estado HTTP.

## Cómo probar

En el módulo, ejecutar `npm run prisma:generate`, `npm run typecheck`, `npm run lint`, `npx prettier --check "src/**/*.ts" "test/**/*.ts"`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` y `npm run build`. La validación de Prisma usa una URL ficticia en el proceso.

En `frontend/`, ejecutar `npm run build` y `npm test -- --maxWorkers=2 --minWorkers=1`. Este entorno denegó a esbuild el acceso a un directorio superior al cargar la configuración desde ambas CLI. Se usó TypeScript y se suministró la configuración en línea a `build` de Vite y `startVitest`, con React, jsdom, el archivo de inicialización y el mismo límite de trabajadores.

El orquestador aplicó en limpio la migración `20261210000200` el 10 de diciembre de 2026 y obtuvo 50 de 50 pruebas de integración con `_orquestacion/pruebas-reales.ps1`. Pasaron las seis pruebas de M2-007, que cubren el aislamiento físico entre clínicas, la traducción de ambas exclusiones PostgreSQL, la reversión por fallo en la escritura del historial o en la lectura final y las carreras por versión, veterinario y mascota.

En esta vuelta pasaron las pruebas e2e de disponibilidad para otra sede de la misma clínica, estados `CANCELADA` y `EN_SALA`, servicio distinto y UUID inválido. Jest también comprobó en el caso de uso los rechazos de sede, estado y servicio.

Las tres pruebas de PostgreSQL de la vuelta de correcciones también pasaron con el orquestador el 10 de diciembre de 2026 (integración 53 de 53). Cubren la reasignación al veterinario activo con los dos nombres en el historial, la liberación del espacio para el mismo veterinario y la misma mascota y las restricciones `CHECK` de `cita_cambio`. Para ejecutarlas con las seis anteriores, aplicar las migraciones y correr `npm test -- --runInBand --runTestsByPath test/integration/citas/reprogramar-o-cancelar-cita.repository.spec.ts` con `TEST_DATABASE_URL`. Al dejar sin cambio `veterinario_id` y `veterinario_nombre` en el `UPDATE` falló «Reasigna al veterinario activo sin mover el inicio y conserva ambos nombres en el historial»; el archivo se restauró con el mismo SHA-256.

## Rupturas controladas

Cada cambio temporal hizo fallar una aserción de la prueba indicada. Se restauraron los bytes originales y se verificó el SHA-256 de la copia restaurada antes de continuar.

| Regla alterada | Prueba que falló | SHA-256 restaurado |
|---|---|---|
| Transición reprogramar | Ya en sala y Atendida se rechazan antes de escribir | `d2edaef32abfc44a6f06e2917d3a9627155c91578574277cae2c6a791ad1fa13` |
| Transición cancelar | Ya en sala y Atendida se rechazan antes de escribir | `d2edaef32abfc44a6f06e2917d3a9627155c91578574277cae2c6a791ad1fa13` |
| Rechazo MASCOTA_INACTIVADA | Cancelación manual rechaza MASCOTA_INACTIVADA y requiere observación con OTRO | `1feea3cc17efdc9ea1daf0be1b1486f869e75bc43d24aa1252859666aeb25cd4` |
| Observación de OTRO | Cancelación manual rechaza MASCOTA_INACTIVADA y requiere observación con OTRO | `1feea3cc17efdc9ea1daf0be1b1486f869e75bc43d24aa1252859666aeb25cd4` |
| Excluir cita propia | Excluye su propio espacio y comprueba la versión antes de evaluar la transición | `a127f812fc89608642b8d407d936d2e6781eea979e7f7c1aa52e06127b4a26ac` |
| HORARIO_OCUPADO | Espacio ocupado, fuera de horario y en el pasado se distinguen | `83a71598f9a084bfd1561ee017fdc76d1865997d33d288d648e5acb73feaad59` |
| VETERINARIO_NO_ENCONTRADO | Otro veterinario se valida en la sede de la cita y se comprueba el cruce por mascota | `83a71598f9a084bfd1561ee017fdc76d1865997d33d288d648e5acb73feaad59` |
| CITA_EN_EL_PASADO | Espacio ocupado, fuera de horario y en el pasado se distinguen | `a127f812fc89608642b8d407d936d2e6781eea979e7f7c1aa52e06127b4a26ac` |
| Versión de cita | Excluye su propio espacio y comprueba la versión antes de evaluar la transición | `a127f812fc89608642b8d407d936d2e6781eea979e7f7c1aa52e06127b4a26ac` |
| Clínica del UPDATE | Bloqueo y UPDATE filtran por clínica y el UPDATE usa la versión esperada | `ba51d4a0447987fd7178d8f29d55eecc1dd81356dc487370d06b58ca75fc766b` |
| Clínica del detalle | Prisma busca el detalle por la clave compuesta de clínica y cita | `ee7b9e9e57939bf6d80045d53f3cdb9d088ce127a73b0e72cdcf5da0ef06ca82` |
| Clínica del historial | Historial ordena por fecha e ID y filtra la cita y los nombres de veterinarios por clínica | `ba51d4a0447987fd7178d8f29d55eecc1dd81356dc487370d06b58ca75fc766b` |
| Historial dentro de transacción | Inserta el historial con el cliente de la transacción y la clínica del cambio | `ba51d4a0447987fd7178d8f29d55eecc1dd81356dc487370d06b58ca75fc766b` |
| Actualizar agendada_en | Bloqueo y UPDATE filtran por clínica y el UPDATE usa la versión esperada | `ba51d4a0447987fd7178d8f29d55eecc1dd81356dc487370d06b58ca75fc766b` |
| Traducción de 23P01 en UPDATE | El UPDATE traduce 23P01 de cita_veterinario_sin_cruce a HORARIO_OCUPADO y El UPDATE traduce 23P01 de cita_mascota_sin_cruce a MASCOTA_CON_CITA_EN_ESE_HORARIO | `ba51d4a0447987fd7178d8f29d55eecc1dd81356dc487370d06b58ca75fc766b` |
| FUERA_DE_HORARIO | Espacio ocupado, fuera de horario y en el pasado se distinguen | `83a71598f9a084bfd1561ee017fdc76d1865997d33d288d648e5acb73feaad59` |
| Versión del UPDATE | Bloqueo y UPDATE filtran por clínica y el UPDATE usa la versión esperada | `ba51d4a0447987fd7178d8f29d55eecc1dd81356dc487370d06b58ca75fc766b` |
| Clínica del bloqueo de fila | Bloqueo y UPDATE filtran por clínica y el UPDATE usa la versión esperada | `ba51d4a0447987fd7178d8f29d55eecc1dd81356dc487370d06b58ca75fc766b` |
| Sede activa en disponibilidad (`exigirCitaEnSede` en `agenda.ts`) | La disponibilidad para mover rechaza una cita de otra sede de la misma clínica | `d9d5d2727ebf12998a0831089e1ab96dd1a23945a6d955dede0b55bb5e448eba` |
| Estado `PROGRAMADA` en disponibilidad (`agendar-cita.service.ts`) | La disponibilidad para mover rechaza una cita CANCELADA y La disponibilidad para mover rechaza una cita EN_SALA | `a99b0c6c40d2a5be9e4ccd04df3ddb17d2c95be18e4ce4ec1cd53c1109f8affb` |
| Coincidencia de servicio en disponibilidad (`agendar-cita.service.ts`) | La disponibilidad para mover rechaza un servicio distinto al de la cita | `a99b0c6c40d2a5be9e4ccd04df3ddb17d2c95be18e4ce4ec1cd53c1109f8affb` |

El 10 de diciembre de 2026 el orquestador también comprobó estas rupturas en PostgreSQL sobre `prisma-cita-cambio.repository.ts`. Restauró el SHA-256 original después de cada una.

| Regla alterada | Prueba de PostgreSQL que falló |
|---|---|
| Filtro `clinica_id` del `UPDATE` | Aísla bloqueo, UPDATE, detalle, historial y nombres cuando las clínicas comparten el UUID |
| `FOR UPDATE` y condición de versión del `UPDATE`, retirados juntos | Dos cambios simultáneos en la misma cita dan exactamente un VERSION_EN_CONFLICTO |

`bloquearDestino` usa el adaptador compartido `prisma-bloqueos-agenda.ts` con las mismas claves y el mismo orden de adquisición.
