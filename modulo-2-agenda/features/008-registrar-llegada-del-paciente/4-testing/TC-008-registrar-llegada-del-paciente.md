<!-- Feature M2-008 -->
# Especificación de pruebas de Registrar llegada del paciente

**Caso** TC-008-RegistrarLlegadaDelPaciente  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-10  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1 para llegada y P2 para inasistencia  
**Estado** Verificación local. Integración con PostgreSQL verificada por el orquestador el 10-dic-2026 (59 de 59). Medición de sala de espera pendiente de M2-009.

[Especificación funcional](../1-functional/registrar_llegada_del_paciente.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar las dos acciones manuales de recepción, su efecto en la agenda y el historial y sus límites por sede, versión, estado, día y tiempo transcurrido. Supertest monta la aplicación completa con adaptadores en memoria, reloj fijo y tokens RS256. Jest prueba las invariantes, el caso de uso y el SQL con dobles. Vitest simula HTTP y controla el reloj de la pantalla. Las pruebas de persistencia requieren PostgreSQL con las migraciones y `TEST_DATABASE_URL`.

## Escenarios de aceptación

| Escenario | Acción y resultado esperado | Prueba automática | Resultado |
|---|---|---|---|
| US1 · Llegada | Registrar a las 09:50 la cita de las 10:00. Pasa a `EN_SALA`, guarda la marca y sube de versión. | E2e «Llegada: a las 09:50 cambia la cita de las 10:00 y la agenda devuelve EN_SALA con llegadaEn». Unitaria «Llegada: a las 09:50 registra la cita de las 10:00 con auditoría y sin historial». | Pasa. |
| US1 · Otro día | Intentar registrar la cita programada de mañana o de ayer. Recibe 409 con «Solo se registra la llegada de citas de hoy.». | E2e «Otro día: llega para una cita de %s» y unitaria «Otro día: una cita de %s se rechaza sin actualizar». | Pasa para ambas fechas. |
| US1 · Cancelada | Registrar llegada de una cita cancelada de mañana. Recibe 409 `TRANSICION_NO_PERMITIDA`. | E2e «Cancelada: el aviso de transición se devuelve incluso si la cita es de mañana» y unitaria «Cancelada de mañana: la transición se comprueba antes del día local». | Pasa. |
| US2 · Inasistencia | Marcar a las 10:20 la cita de las 10:00. Pasa a `NO_ASISTIO` y el historial registra autor, hora, inicio y veterinario previos. | E2e «Inasistencia: a las 10:20 cambia la cita de las 10:00 y aparece en el historial» y unitaria «Inasistencia: a las 10:20 guarda el estado y el historial con la misma transacción». | Pasa. |
| US2 · Demasiado pronto | Marcar a las 10:05 la cita de las 10:00. Recibe 409 `TRANSICION_NO_PERMITIDA`. Se permite a las 10:15 exactas. | E2e «Demasiado pronto: rechaza a las 10:05 y admite a las 10:15 exactas» y unitarias «Demasiado pronto: a las 10:05 se rechaza sin actualizar ni guardar historial» y «Tolerancia: rechaza un milisegundo antes y permite exactamente a las 10:15». | Pasa. |

## Casos límite y adicionales

| Caso | Prueba y resultado |
|---|---|
| Fecha local, medianoche y cita anterior | Pasan la e2e de 20:00 locales y 00:30 de mañana, la unitaria de ambas medianoches y la e2e de inasistencia de ayer. Vitest valida el filtro del día y la hora en la zona de la clínica. |
| Lista de M2-006 | La e2e de llegada verifica la lectura posterior y el filtro de sede y día. Vitest verifica el orden de agenda y la consulta al cambiar de sede. |
| Transiciones, urgencia y BR-001 | Pasan las matrices e2e y unitarias de los seis estados en ambas acciones. Las e2e rechazan la urgencia ya en sala y comprueban que `NO_ASISTIO` impide llegar, reprogramar o cancelar. El registro de atención ocurrida corresponde a M2-010. |
| Sede y clínica | Pasan las e2e de otra sede de la misma clínica, otra clínica, cabecera faltante y sede ajena al token. Las unitarias verifican el orden de validación y los filtros de clínica en SQL. Pasa en PostgreSQL (orquestador, 59 de 59). |
| Validación y roles | Pasan las e2e de UUID inválido, versión ausente, decimal o textual, cuerpo y parámetro extra, y permisos de `RECEPCIONISTA`, `ADMIN_CLINICA`, `VETERINARIO` y `CAJERO`. Vitest comprueba la ruta y el enlace para los cuatro roles. |
| Conflicto de versión y OpenAPI | Pasan las e2e de orden de comprobaciones y de OpenAPI. Vitest conserva el mensaje de conflicto y verifica la recarga. |
| Pantalla | Vitest comprueba carga inicial y al cambiar de sede, vacío, mensaje de la API, los botones por estado y tolerancia, sus nombres accesibles y las dos escrituras con refresco. |
| Recarga en segundo plano | Pasa Vitest «Conserva la tabla y la confirmación de llegada mientras recarga la agenda». Verifica la tabla con la consulta pendiente y la confirmación antes y después de que la cita pase a «En sala». |
| Historial de inasistencia | Pasa Vitest «La fila de inasistencia muestra el autor, el registro y la hora de la cita». Comprueba el texto completo con la etiqueta, el autor, el momento del registro y «Hora de la cita». |
| Concurrencia y transacción | La suite de PostgreSQL incluye dos llegadas simultáneas, una llegada contra una inasistencia y reversión ante fallo en historial con reintento. Pasa en PostgreSQL (orquestador, 59 de 59). |
| NFR-001 | La suite de PostgreSQL mide por separado el p95 de llegada e inasistencia sobre 30 citas distintas por acción. Umbral de 200 ms. Pasa en PostgreSQL (orquestador, 59 de 59). |
| SC-001 | Pasa la lectura de `EN_SALA` con `llegadaEn` en M2-006. En M2-009 pasó la prueba del peor caso de espera hasta el refresco. La llegada se registra inmediatamente después de cargar la sala y aparece a los 25 segundos, antes del límite de 30 segundos. |

## Resultado de la corrida

- Jest aprobó 433 pruebas en 42 suites y omitió 60 pruebas en 9 suites, incluidas las seis de integración de M2-008.
- Jest e2e aprobó 284 de 284 pruebas en 10 suites. La suite de M2-008 aportó 32 pruebas.
- Vitest aprobó 110 de 110 pruebas en 13 archivos, con un máximo de dos trabajadores. La página de recepción aportó 15 pruebas y el archivo de M2-007 aportó 14. Se usó la API de Vitest por un permiso de esbuild al cargar la configuración de la CLI.
- En esta vuelta, volver a ocultar la tabla durante la recarga y volver a mostrar «Hora anterior» en una inasistencia hicieron fallar las dos pruebas nuevas. Se verificó el SHA-256 tras restaurar cada archivo. [Rupturas controladas](../3-implementation/implementacion.md#rupturas-controladas)

## Comprobación manual

Abrir «Llegadas del día» con una sesión de recepción, elegir la sede y registrar la llegada de una cita de hoy. Comprobar el estado «En sala». Marcar «No asistió» en otra cita cuyo inicio pasó hace 15 minutos y comprobar «Inasistencia» en su historial desde Agenda. La verificación de la interfaz de esta entrega se automatizó con Vitest.
