<!-- Feature M2-007 -->
# Especificación de pruebas de Reprogramar o cancelar cita

**Caso** TC-007-ReprogramarOCancelarCita  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-10  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1  
**Estado** Pruebas locales ejecutadas. Orquestación verificó los seis casos originales en PostgreSQL. Los tres casos añadidos en la vuelta de correcciones también pasaron (integración 53 de 53, 10-dic-2026).

[Especificación funcional](../1-functional/reprogramar_o_cancelar_cita.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar que recepción pueda mover y cancelar citas según su estado, supervisar los cambios en el historial y liberar el espacio. Supertest usa la aplicación completa, datos en memoria, tokens RS256 y reloj fijo. Jest prueba el dominio, los casos de uso y los límites del adaptador. Vitest monta `/agenda` con la sesión, las rutas y HTTP simulado. PostgreSQL requiere las migraciones y `TEST_DATABASE_URL`.

## Escenarios de aceptación

| Escenario | Acción y resultado esperado | Prueba automática | Resultado |
|---|---|---|---|
| US1 · Reprogramar | Mover 10:00 → 15:00. La cita conserva duración, aumenta su versión y el historial guarda la hora anterior. | E2e «Reprogramar conserva la duración y el historial guarda la hora anterior», unitaria «Reprogramar escribe hora y veterinario anteriores en la misma transacción y usa el offset del token» y Vitest «Reprogramar consulta el servicio y la sede, usa la respuesta y refresca agenda e historial». | Pasa. |
| US1 · Espacio ocupado | Mover a un espacio con otra cita del veterinario. Devuelve el mensaje de `HORARIO_OCUPADO`. | E2e «Espacio ocupado por otra mascota rechaza la reprogramación», unitaria «Espacio ocupado, fuera de horario y en el pasado se distinguen» y Vitest «Muestra el mensaje de HORARIO_OCUPADO al reprogramar». | Pasa. |
| US1 · Ya en sala | Intentar reprogramar una cita en sala. Devuelve el mensaje de `TRANSICION_NO_PERMITIDA`. | E2e «Reprogramar desde EN_SALA (Ya en sala se rechaza)» y unitaria «Ya en sala y Atendida se rechazan antes de escribir». | Pasa. |
| US1 · Historial | Reprogramar y cancelar por solicitud del tutor. Consultar ambos cambios con autor, marca temporal, hora anterior y motivo. | E2e «Historial de reprogramación y cancelación muestra quién, cuándo, hora anterior y motivo», unitaria «Cancelar conserva el historial y libera el espacio; Historial muestra autor, fecha y motivo» y Vitest «El veterinario lee el historial con autores, fechas, hora anterior y motivo». | Pasa. |
| US2 · Cancelar | Cancelar por solicitud del tutor. Quita la cita de activas, libera el espacio y permite agendar otra. | E2e «Cancelar libera el espacio, lo excluye de las activas y permite agendar otra cita» y unitaria de cancelación e historial. | Pasa la liberación. La comprobación del recordatorio depende de M2-017. |
| US2 · Atendida | Intentar cancelar una cita atendida. Devuelve el mensaje de `TRANSICION_NO_PERMITIDA`. | E2e «Cancelar desde ATENDIDA (Atendida se rechaza)» y unitaria «Ya en sala y Atendida se rechazan antes de escribir». | Pasa. |

## Casos límite y adicionales

| Caso | Prueba y resultado |
|---|---|
| Transiciones manuales y cierre de atención | Pasan las dos matrices e2e de seis estados y «Transiciones manuales desde %s». La e2e de urgencia confirma rechazo al mover y cancelación tras la llegada. M2-010 implementará el registro de atención. |
| Nuevo recordatorio al reprogramar | La nueva marca `agendada_en` pasa en la e2e de reprogramación y en la unitaria del `UPDATE`. Falta el envío de M2-017. |
| Motivos manuales | Pasan las e2e parametrizadas «Cancelar valida %s» y «Acepta el motivo manual %s con observación». La unitaria rechaza `MASCOTA_INACTIVADA` y `OTRO` sin observación. Vitest comprueba las opciones y evita enviar el formulario inválido. |
| Veterinario y sede | Pasan las e2e «Permite reasignar a un veterinario activo en la sede aunque el anterior esté inactivo» y «Veterinario %s no se puede elegir» con inactivo y otra sede. La unitaria comprueba el veterinario inactivo. |
| Límites del espacio | Pasan las e2e de franja, bloqueo, pasado y cruce por mascota. La cita puede desplazarse dentro de su espacio. El mismo inicio y veterinario se rechazan. |
| Disponibilidad al mover | Pasa la e2e «La disponibilidad para mover muestra el espacio propio parcial y usa la duración guardada». También prueba el aislamiento por clínica y la cita siguiente. Pasa la e2e de horario guardado con la fecha presentada en el offset del token. |
| Otra sede de la misma clínica | Pasan la e2e «La disponibilidad para mover rechaza una cita de otra sede de la misma clínica» y la unitaria «La disponibilidad con citaId rechaza otra sede». Resultado 404 `CITA_NO_ENCONTRADA` aunque ambas sedes figuren en el token. |
| Cita cancelada o en sala | Pasan las dos e2e «La disponibilidad para mover rechaza una cita %s» y las dos unitarias «La disponibilidad con citaId rechaza estado %s» para `CANCELADA` y `EN_SALA`. Resultado 404 `CITA_NO_ENCONTRADA`. |
| Servicio distinto | Pasan la e2e «La disponibilidad para mover rechaza un servicio distinto al de la cita» y la unitaria «La disponibilidad con citaId rechaza otro servicio». Resultado 404 `CITA_NO_ENCONTRADA`. |
| `citaId` inválido en disponibilidad | Pasa la e2e «La disponibilidad para mover rechaza un citaId que no es UUID». Resultado 400 `DATOS_INVALIDOS` con detalle del campo `citaId`. |
| Entradas inválidas | Pasan e2e de inicio sin offset y fuera de múltiplo, UUID inválido, versión ausente, decimal o textual, motivo desconocido, campo extra y observación de más de 500 caracteres. El UUID inválido de la ruta devuelve 404. También pasan los rechazos de parámetros extra en las tres URLs. |
| Permisos y aislamiento | Pasa la e2e «Aplica roles, clínica, sedes del token y UUID en las tres operaciones». En Vitest las acciones se muestran por estado y rol. Las unitarias verifican los filtros SQL y Prisma y el historial con datos de consumidor. El orquestador verificó el aislamiento físico con el mismo UUID en dos clínicas. |
| Versión y OpenAPI | Pasa la e2e del orden de comprobaciones y la de OpenAPI. Pasa Vitest «VERSION_EN_CONFLICTO muestra el mensaje y vuelve a cargar el detalle». |
| NFR-001 | El orquestador verificó en PostgreSQL que las carreras por versión, veterinario y mascota dejan un solo éxito, devuelven el error correspondiente y conservan las citas sin cruces. También verificó la traducción de ambas exclusiones `23P01` del `UPDATE`. |
| SC-001 | Pasan las e2e de registro por acción y la unitaria «Inserta el historial con el cliente de la transacción y la clínica del cambio». El orquestador verificó que el fallo de historial revierte el `UPDATE` y que el fallo de lectura final revierte ambas escrituras. |
| Reasignación en PostgreSQL (M2-001 T040) | «Reasigna al veterinario activo sin mover el inicio y conserva ambos nombres en el historial». Comprueba inicio, identificador y nombre del veterinario nuevo, versión e historial. Pasa en PostgreSQL (orquestador, 53 de 53); sin el veterinario nuevo en el `UPDATE` falla (ruptura controlada del orquestador). |
| Liberación del espacio en PostgreSQL | «Cancelar permite insertar otra cita del mismo veterinario y mascota en el mismo espacio». Verifica que la inserción con el acceso a datos de M2-005 supera ambas exclusiones. Pasa en PostgreSQL (orquestador, 53 de 53). |
| Restricciones de historial en PostgreSQL | «Los CHECK de cita_cambio exigen motivo, observación de OTRO y ambos inicios». Cuatro inserciones SQL comprueban `23514` y el nombre de la restricción esperada. Pasa en PostgreSQL (orquestador, 53 de 53). |

## Resultado de la corrida

- Jest aprobó 409 pruebas en 40 suites y omitió 54 pruebas en 8 suites en la corrida local.
- Jest e2e aprobó 252 de 252 pruebas en 9 suites.
- Vitest aprobó 94 de 94 pruebas en 12 archivos con un máximo de dos trabajadores. La CLI se detuvo al cargar la configuración por un permiso de esbuild. La corrida usó la API de Vitest con configuración en línea y un proceso separado de la compilación.
- El orquestador obtuvo 50 de 50 pruebas de integración el 10 de diciembre de 2026 con `_orquestacion/pruebas-reales.ps1`. Aplicó en limpio la migración `20261210000200` y verificó los seis casos originales de M2-007.
- Además de las 18 rupturas originales, en esta vuelta se quitaron por separado las condiciones de sede activa, estado y servicio. Las cuatro e2e correspondientes recibieron 200 donde esperaban 404. El orquestador comprobó en PostgreSQL las rupturas del filtro de clínica del `UPDATE` y de retirar a la vez el bloqueo de fila y la condición de versión. Cada restauración conservó su SHA-256. [Implementación](../3-implementation/implementacion.md#rupturas-controladas)

## Comprobación manual

Con una sesión de recepción, abrir una cita programada en `/agenda`, elegir una fecha y probar un espacio libre. Abrir su historial y, después de cancelar, comprobar la versión, el estado y el motivo. Con una sesión de veterinario, abrir la misma cita para leer el historial. La verificación de la interfaz de esta entrega se ejecutó en Vitest con el flujo de la aplicación.
