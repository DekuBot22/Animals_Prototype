<!-- Feature M2-001 -->
# Especificación de pruebas de Gestionar horarios de veterinarios

**Caso** TC-001-GestionarHorariosDeVeterinarios  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-09  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1  
**Estado** Pruebas locales ejecutadas. El orquestador aprobó los cinco casos de integración en PostgreSQL (26 de 26 pruebas de integración del módulo).

[Especificación funcional](../1-functional/gestionar_horarios_de_veterinarios.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar la edición de franjas, su consulta desde recepción, los bloqueos y la copia de Plataforma. Supertest arranca `AppModule` con tokens RS256 de ambas clínicas, adaptadores en memoria y reloj fijo. El contrato saliente usa el cliente real ante un stub HTTP. Vitest ejecuta la pantalla con jsdom y `fetch` simulado.

El orquestador aplicó la migración de M2-001 el 9 de diciembre de 2026 (T002) y aprobó 3 de 3 casos originales en PostgreSQL (T009 y T016). Retiró el filtro por `clinica_id` de Prisma y comprobó que la prueba de aislamiento fallaba. Para ejecutar la suite se requiere la migración aplicada y `TEST_DATABASE_URL`. Las pruebas locales ejercitan el puerto de citas con dobles. La disponibilidad en la pantalla de citas y los recordatorios dependen de M2-005 y M2-017.

## Flujo y resultados

| Escenario | Acción y resultado esperado | Prueba automática | Resultado real |
|---|---|---|---|
| US1 · Franjas por sede | Guardar cinco mañanas en Centro y cinco tardes en Norte. Recepción lista a la veterinaria en ambas sedes. El dominio confirma disponibilidad en Centro por la mañana y en Norte por la tarde. | E2e «Franjas por sede» | Pasa con API y dominio. |
| US1 · Franja superpuesta | Con lunes 08:00–12:00 en Centro, agregar 11:00–13:00 en Norte. Devuelve `FRANJA_SUPERPUESTA` y conserva la versión. | E2e «Franja superpuesta entre sedes» | Pasa. |
| US1 · Veterinario retirado | Si M0 lo retira, administración muestra sus franjas en solo lectura y recepción deja de listarlo. Quitar todas las franjas envía la lista vacía con la versión, conserva el estado inactivo e informa las citas fuera de horario. | E2e «Veterinario retirado queda visible como inactivo y permite quitar sus franjas» y «Quitar las franjas del veterinario retirado conserva la copia inactiva», unitaria «permite quitar las franjas de un retirado con la versión vigente y conserva su copia», Vitest «muestra al retirado en solo lectura y permite quitar todas sus franjas». | Pasan. |
| US1 · M0 no responde | Fallar M0 después de guardar. Mostrar copia fechada con los nombres guardados de las sedes, ocultar las acciones de edición y rechazar un PUT con 424 sin persistir. | E2e «M0 no responde» y «GET /admin/veterinarios devuelve los nombres y estados de las sedes de la copia local», Vitest «usa la copia local, informa su fecha y permite registrar un bloqueo aunque M0 esté caído» y «oculta Quitar todas las franjas para un retirado cuando muestra la copia local». | Pasan. |
| US2 · Bloqueo | Guardar vacaciones del 20 al 27. El dominio deja de ofrecer el espacio del día 21 y la API devuelve `inicio`, `fin` y `creadoEn` con el offset de la clínica. | E2e «Bloqueo impide ofrecer un espacio con horario durante las vacaciones» | Pasa con dominio y API de bloqueos. |
| US2 · Citas en el rango | Intentar bloquear el mismo rango con dos citas programadas el 21. Devuelve 409 con ambas y no guarda el bloqueo. | E2e «Citas en el rango», Vitest «muestra citas que impiden bloquear y el mensaje legible de la API» | Pasa con doble del puerto. |
| US2 · Quitar un bloqueo | Borrar el bloqueo. La comprobación del espacio del día 21 pasa de bloqueado a libre. | E2e «Quitar un bloqueo vuelve a ofrecer espacios de ese rango» | Pasa con dominio y API de bloqueos. |
| US3 · Sincronización | Abrir la pantalla. La copia cambia al nuevo nombre de M0 y el acceso a datos local devuelve ese nombre. | E2e «Sincronización actualiza el nombre que leerán los recordatorios y la copia de sedes», Vitest «carga horarios y sincroniza con Agenda al abrir la pantalla» | Pasa la actualización. El envío real queda en M2-017. |

## Límites y regresiones

| Caso | Prueba automática | Resultado real |
|---|---|---|
| 00:00 y 24:00, intervalo inválido y múltiplos de 15 | Unitarias de horarios y e2e `FRANJA_INVALIDA` | Pasan. |
| Una cita programada queda fuera y conserva sus datos de origen | E2e «Reemplazar las franjas lista las citas programadas fuera de horario y no mueve citas» | Pasa con doble. |
| Urgencia fuera de horario | La e2e de reemplazo comprueba que la urgencia queda fuera del informe de citas programadas. | Alta real en M2-005 pendiente. |
| Nombre de veterinario actualizado | E2e «Actualiza el nombre del veterinario con cada consulta de Plataforma» | Pasa. |
| Retiro con citas programadas | La e2e de retiro comprueba que listar al retirado conserva sus franjas. Al quitarlas, el PUT devuelve la cita programada del doble en `citasFueraDeHorario`. | Pasa con doble. Vista de agenda y reasignación real pendientes de M2-006 y M2-007. |
| Cita activa en tres estados para ambos tipos | Unitarias «Cita activa en estado …, incluidas las urgencias» | Pasan. |
| Dos PUT con la misma versión, aislamiento y cruces entre sedes | E2e «Dos PUT simultáneos» y «Aislamiento». Los tres casos originales de `test/integration/horarios/` comprueban aislamiento, concurrencia y exclusión SQL. | Pasan con memoria. Los tres casos originales pasaron en PostgreSQL con el orquestador. |
| Borrado en PostgreSQL y sincronización anterior | Integración «Quitar franjas respeta clínica y versión y conserva la copia inactiva» y «Una sincronización con datos más viejos conserva la copia más reciente de veterinarios». | Pasan en PostgreSQL con el orquestador (9-dic-2026). |
| Sedes con M0 disponible | E2e «GET /admin/veterinarios devuelve los nombres y estados de las sedes de M0». | Pasa. |
| Validaciones de bloqueos | E2e «POST /admin/bloqueos rechaza un veterinario %s» para inexistente, inactivo o sin franjas. E2e «GET /admin/bloqueos rechaza hasta igual o anterior a desde (%s)». | Pasan. |
| Campos estándar de ErrorApi | Unitaria «incluye los extras de dominio y reserva todos los campos estándar». E2e «Citas en el rango» conserva el contrato HTTP. | Pasan. |
| Roles, sede válida, contrato y OpenAPI | E2e de roles y OpenAPI, Vitest de recepción, suite `s-m0-01.client.contract.spec.ts`. | Pasan. |
| Conflicto de versión en pantalla | Vitest «recarga las franjas al recibir VERSION_EN_CONFLICTO y conserva el mensaje de la API». | Pasa. |

El cierre local de la vuelta 1 registró 307 pruebas de backend aprobadas y 27 omitidas, 80 e2e aprobadas y 44 de frontend aprobadas mediante la API de Vitest. La e2e de conservación de la copia inactiva falló al reintroducir la reactivación y pasó tras restaurar el servicio. El detalle de las rupturas y el SHA-256 están en la [implementación](../3-implementation/implementacion.md).
