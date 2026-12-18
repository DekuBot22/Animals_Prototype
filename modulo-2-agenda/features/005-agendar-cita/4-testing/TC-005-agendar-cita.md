<!-- Feature M2-005 -->
<!-- Feature M2-011 -->
# Especificación de pruebas de Agendar cita

**Caso** TC-005-AgendarCita  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-10  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1  
**Estado** Pruebas locales ejecutadas. Integración en PostgreSQL verificada por el orquestador el 10-dic-2026: 40 de 40 (8 de 8 de esta feature).

[Especificación funcional](../1-functional/agendar_cita.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar que los usuarios de Agenda puedan consultar espacios, programar una cita y registrar una urgencia con los permisos y la sede del token. Supertest arranca la aplicación completa con tokens RS256, un reloj fijo, respuestas simuladas de M1 y acceso a datos en memoria. Vitest prueba la pantalla con jsdom y `fetch` simulado. La suite de integración usa la migración aplicada y `TEST_DATABASE_URL`.

## Escenarios de aceptación

Las pruebas e2e están en `test/e2e/agendar-cita.e2e-spec.ts`.

| Escenario | Acción y resultado esperado | Prueba automática | Resultado real |
|---|---|---|---|
| US1 · Espacios | La Dra. Gómez atiende de 08:00 a 12:00, tiene cita de 09:00 a 09:30 y son las 08:05. Se ofrecen inicios futuros cada 15 minutos que permiten completar los 30 minutos de consulta. | «Espacios cada 15 minutos, con la duración del servicio y sin ofrecer los pasados». | Pasa en e2e. |
| US1 · Agendar | Reservar a Luna a las 10:00. La cita queda programada hasta las 10:30 con el contacto, la autorización y las alertas de M1. | «Agendar guarda la copia de M1, la zona, el instante y la auditoría». | Pasa en e2e. |
| US1 · Doble reserva | Enviar dos solicitudes simultáneas por el espacio de las 10:00. Una crea la cita y la otra obtiene `HORARIO_OCUPADO`. | «Doble reserva» e integraciones «Doble reserva del veterinario entre sedes» y «El mismo espacio y veterinario en dos llamadas concurrentes a AgendarCitaService genera una sola cita». | Pasa en memoria y en PostgreSQL. El nuevo caso verifica `HorarioOcupadoError` y una sola fila. |
| US1 · Fuera de horario | Reservar el sábado para una veterinaria que atiende el lunes. Se recibe `FUERA_DE_HORARIO`. | «Fuera de horario: la veterinaria no atiende el sábado». | Pasa en e2e. |
| US1 · Mascota fallecida | M1 indica que Luna falleció. La programada y la urgencia responden `MASCOTA_FALLECIDA`. | «Mascota fallecida: rechaza la cita programada y la urgencia». | Pasa en e2e. |
| US2 · Urgencia | Sin veterinario, registrar el motivo incluso un sábado. La cita queda `URGENCIA`, `EN_SALA`, con el instante de llegada. | «Urgencia: %s puede registrar sin veterinario en un sábado». | Pasa el alta. El primer lugar en sala de espera (SC-002) corresponde a M2-009. |
| US2 · M1 caído | El primer intento devuelve 424 con el mensaje literal de Pacientes y se registra la urgencia al volver el servicio. | «M1 caído: responde 424 y la urgencia se registra después de recuperarse». | Pasa en e2e. |
| US3 · Servicio no agendable | M1 entrega `agendable: false`. La disponibilidad y el alta responden `SERVICIO_NO_AGENDABLE`. | «Servicio no agendable: rechaza consultar y agendar». | Pasa en e2e. |
| US3 · En el pasado | Consultar el reloj a las 11:00 y solicitar la cita de las 10:00. Se recibe `CITA_EN_EL_PASADO`. | «En el pasado: son las 11:00 y no se agenda a las 10:00». | Pasa en e2e. |
| US3 · Mascota ocupada | Una cita de Luna a las 10:00 impide otra que se cruza con un veterinario distinto. | «Mascota ocupada» e integraciones «Mascota ocupada con veterinarios de sedes distintas» y «La misma mascota con dos veterinarios en dos llamadas concurrentes a AgendarCitaService genera una sola cita». | Pasa en memoria y en PostgreSQL. El nuevo caso verifica `MascotaConCitaEnEseHorarioError` y una sola fila. |
| US3 · La cita no cabe | Pedir una cita de 30 minutos a las 11:45 en la franja que termina a las 12:00. Se recibe `FUERA_DE_HORARIO`. | «La cita no cabe: el inicio es válido pero el fin rebasa la franja». | Pasa en e2e. |
| US3 · Franjas seguidas | Agregar 12:00–14:00 en la misma sede. La disponibilidad y el alta admiten 11:45–12:15. | «Franjas seguidas: ofrece y agenda 11:45–12:15 al cruzar el límite de las dos franjas». | Pasa en e2e. |

## Casos límite y regresiones

| Caso | Prueba automática | Resultado real |
|---|---|---|
| El paso de 15 minutos es independiente de la duración. Una cita puede terminar a las 24:00. | Unitaria «La duración puede diferir del paso y la última cita puede terminar a medianoche local». | Pasa. |
| Una urgencia puede coexistir con una programada. Una urgencia activa justo al principio de un bloqueo sí impide crearlo. | E2e «Urgencia asignada pasa fuera de horario», «CITAS_EN_BLOQUEO incluye una urgencia justo en el inicio del bloqueo» e integración «Urgencia 10:05». | Pasan con memoria y en PostgreSQL, incluido el caso de 10:05 con el bloqueo de 10:00–12:00. |
| Solo las programadas activas ocupan espacios. Un hueco entre franjas o una franja de otra sede deja la cita fuera de horario. | Unitarias «Solo las citas programadas activas quitan espacios» y «Nunca cubre un hueco entre franjas ni une dos franjas de sedes distintas». | Pasan. |
| La copia persiste aunque M1 actualice los datos. La cita guarda auditoría y zona del token. | E2e «Agendar guarda la copia de M1» y unitaria «La escritura copia alertas, contacto y servicio con parámetros y clínica explícitos». | Pasan. La actualización posterior del contacto corresponde a M2-018. |
| El enlace de registro abre M1 en `/mascotas` o `/tutores`. | Vitest «Presenta la carga de servicios, el estado vacío y los enlaces de registro a Pacientes». | Pasa. |
| Disponibilidad sin veterinario, con varios veterinarios, sede y fecha local. | E2e «Disponibilidad sin veterinario ordena por inicio y nombre y filtra sede, actividad y día». | Pasa. |
| Un bloqueo quita espacios y rechaza el alta. Un cambio de horario devuelve las citas que quedaron fuera. | E2e «Bloqueo: la cita se rechaza y el espacio deja de ofrecerse» y «El cambio de franjas informa la cita programada que deja fuera». | Pasan. |
| Roles y `X-Sede-Id` obligatorios. Los mismos identificadores pueden existir en dos clínicas. | E2e «Valida sede y rol» y «Aislamiento por clínica». Integraciones «X-Sede-Id y clínica» y «Aislamiento de lecturas». | Pasan con memoria y en PostgreSQL. |
| UUID, fecha y offset inválidos, segundos y milisegundos, texto de 500 y 501 caracteres. | E2e «Valida la entrada de la cita» y «Valida la consulta y la urgencia y acepta el límite de 500 caracteres». | Pasan. |
| Campo adicional en `POST /api/citas` y en `POST /api/citas/urgencias`. | E2e «Valida la entrada de la cita» y «Rechaza la entrada de urgencia» con `campoAdicional`. | Ambas rutas devuelven 400 `DATOS_INVALIDOS` e identifican el campo. |
| `inicio` numérico en la cita programada. | E2e «Valida la entrada de la cita» con `inicio` igual a 123. | Devuelve 400 `DATOS_INVALIDOS` e identifica `inicio`. |
| `veterinarioId=` al consultar disponibilidad. | E2e «Rechaza un veterinarioId vacío en la consulta de disponibilidad». | Devuelve 400 `DATOS_INVALIDOS` e identifica `veterinarioId`. |
| Motivo de urgencia vacío o de solo espacios. | E2e «Rechaza la entrada de urgencia» con `motivo` vacío o de cinco espacios. | Ambos casos devuelven 400 `DATOS_INVALIDOS` e identifican `motivo`. |
| Errores de M1 y documentación de las tres rutas. | E2e «Conserva los mensajes de mascota inexistente y servicio archivado» y «OpenAPI». Contrato en `test/contract/s-m1-02.client.contract.spec.ts`. | Pasan. |
| Carga, vacío, mensaje de error, cita, urgencia, zona horaria, roles y recarga por conflicto. | `frontend/src/pages/citas/AgendarCitaPage.test.tsx`. | Pasan 11 pruebas de la pantalla. |
| Traducción de la exclusión del veterinario y de la mascota, límites semiabiertos y citas inactivas. | `test/unit/citas/prisma-cita.repository.spec.ts` y `test/integration/citas/agendar-cita.repository.spec.ts`. | Pasan las comprobaciones locales de SQL, la traducción simulada de `23P01` y la integración en PostgreSQL. |
| Corrección posterior M2-011. Pausar A tras el INSERT y arrancar B para la misma mascota con otro veterinario. Repetir veinte pares simultáneos. | «Agendar concurrente espera en advisory» y «Mascota ocupada con veterinarios de sedes distintas». | Pasaron en PostgreSQL 16.15. B esperó en `advisory` y recibió `MASCOTA_CON_CITA_EN_ESE_HORARIO` tras confirmar A. Cada par dejó una sola cita. Sin los bloqueos, PostgreSQL reportó `transactionid` y la aserción falló. |

## Criterios de éxito

SC-001 y NFR-001 tienen pruebas concurrentes en memoria y casos de PostgreSQL que ejercitan el acceso a datos y el caso de uso. La prueba que arranca `AppModule` y las cuatro pruebas concurrentes de PostgreSQL tienen un límite de 30 segundos por caso. El orquestador verificó en PostgreSQL ambas exclusiones, también a través del caso de uso, con ruptura controlada: sin las exclusiones fallan las 4 pruebas concurrentes, y al romper la traducción por nombre de restricción fallan las dos del veterinario o las dos de la mascota (archivos restaurados con el mismo SHA-256). SC-002 verifica aquí el alta en `EN_SALA` con el instante de llegada. M2-009 comprobará la posición en sala. NFR-002 queda pendiente de medir con el servicio real de Pacientes.

## Resultados de la vuelta 1

- Jest aprobó 374 pruebas en 36 suites. Omitió 41 pruebas en 6 suites, incluidas las 8 de persistencia de M2-005. Total de 415 pruebas en 42 suites.
- Jest e2e aprobó 164 de 164 pruebas en 7 suites.
- Vitest aprobó 70 de 70 pruebas en 10 archivos en la corrida inicial. La configuración se cargó mediante `startVitest()` tras el bloqueo de permisos al cargar `vite.config.ts` desde el CLI. La vuelta 1 solo requirió el cierre del backend.
- La implementación registra las 16 rupturas previas y la restauración con SHA-256. En la vuelta 1 bastó comprobar la validación existente del motivo y la ruptura de las exclusiones reales queda a cargo de Orquestación. [Implementación](../3-implementation/implementacion.md#rupturas-controladas)

## NFR-002 con M1 real (T039), 17-dic-2026

- [x] La disponibilidad, incluida la consulta a M1, da un p95 menor de 400 ms. Se midió con `npm run medir` en `integracion/`, con los 5 servicios reales.
  - Sobre 200 consultas en serie, después de 20 de calentamiento, el p95 fue de 83,3 ms en la primera corrida y de 19 a 20 ms en las siguientes.
  - M1 registró una consulta de `S-M1-02` por cada petición medida.
  - Las rupturas del umbral y del registro en M1 fallan. Están en `implementacion.md`.
