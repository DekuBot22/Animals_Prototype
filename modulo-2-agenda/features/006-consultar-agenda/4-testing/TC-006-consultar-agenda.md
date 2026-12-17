<!-- Feature M2-006 -->
# Especificación de pruebas de Consultar agenda

**Caso** TC-006-ConsultarAgenda  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-10  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1  
**Estado** Pruebas locales ejecutadas. El orquestador verificó la integración original y p95 en PostgreSQL el 10-dic-2026 (42 de 42). Los dos casos nuevos de la vuelta de correcciones también pasaron en PostgreSQL (44 de 44).

[Especificación funcional](../1-functional/consultar_agenda.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar la lectura de citas, franjas y bloqueos de la sede activa y el detalle de una cita de la clínica. Supertest arranca la aplicación con tokens RS256, acceso a datos en memoria y un reloj fijo para el alta. Vitest monta el enrutamiento y la sesión de la aplicación en jsdom con respuestas HTTP simuladas. PostgreSQL requiere las migraciones existentes y `TEST_DATABASE_URL`.

## Escenarios de aceptación

| Escenario | Acción y resultado esperado | Prueba automática | Resultado real |
|---|---|---|---|
| US1 · Agenda del día | Abrir el día en recepción con tres veterinarios y tres estados. Cada cita aparece en su columna. Crear otras dos por la ruta de alta y comprobar que figuran en el día. | E2e «Agenda del día: trae los tres veterinarios, todas sus citas y sus estados» y «Dos citas agendadas por la ruta de alta aparecen en la consulta de ese día». Vitest «Agenda del día: muestra tres columnas con sus citas y estados, un inactivo y la columna Sin veterinario». | Pasa en e2e y Vitest. |
| US1 · Agenda propia | Entrar como veterinario. La solicitud inicial lleva el ID de sesión. Cambiar el filtro a «Todos» u otro veterinario y ver sus citas. | E2e «Agenda propia: con veterinarioId ve sus citas y puede consultar otro veterinario o todos». Vitest «Agenda propia: abre filtrada por el usuario veterinario y permite cambiar a Todos y a otro veterinario». | Pasa en e2e y Vitest. |
| US1 · Otra sede | Pedir la agenda de una sede ajena al token. El guard devuelve 403 `SEDE_NO_PERMITIDA`. Ausencia de cabecera y dos sedes permitidas también se comprueban. | E2e «Otra sede: la sede ajena al token y la cabecera ausente se rechazan» y «Filtra por la sede activa incluso si ambas sedes están permitidas». | Pasa en e2e. |
| US2 · Detalle | Abrir sin cabecera de sede una cita programada en la segunda sede del token. Se muestran mascota, especie, alertas, tutor, contacto, servicio, veterinario, horario y estado. La respuesta incluye tipo, motivo, notas, llegada y versión. | E2e «Detalle: entrega la copia de mascota, alertas, tutor, servicio, veterinario, horario y estado sin cabecera de sede». Vitest «Detalle: abre la cita al hacer clic, formatea horas en la zona de la clínica y cierra el diálogo». | Pasa en e2e y Vitest. |
| Límite · 31 días | Consultar 31 fechas locales y recibir las citas hasta el último día. Consultar 32 y recibir 400. Contar fechas de calendario aunque cambie el offset. | E2e «Máximo 31 días: 31 fechas locales incluidas pasan y 32 se rechazan». Unitaria «Máximo 31 días de calendario, aunque cambie el offset dentro del rango». | Pasa en e2e y Jest unitario. |
| Límite · Zona de la clínica | En Bogotá, las 20:00 locales caen en el día solicitado aunque el instante UTC tenga fecha posterior. En Tokio, el calendario pide y muestra el 22 de diciembre aunque en UTC siga siendo 21, y presenta el inicio a la 01:30 y el fin a las 02:00 en el detalle. | E2e «Horas en la zona de la clínica: incluye las 20:00 locales aunque en UTC ya sea el día siguiente». Vitest «Agenda del día…», «Detalle: abre la cita al hacer clic, formatea horas en la zona de la clínica y cierra el diálogo» y «Usa el día y las horas de Tokio aunque en UTC todavía sea el día anterior». | Pasa en e2e y Vitest. |

## Casos adicionales

| Regla | Prueba y resultado |
|---|---|
| Filtros y orden de citas | E2e «Filtra por estado y desempata por citaId cuando el inicio coincide» y Vitest «Con rol de recepción y veterinario, abre en Todos y filtra por estado» pasan. |
| Franjas y bloqueos | E2e «El fondo incluye solo franjas de la sede y bloqueos cruzados de sus veterinarios» pasa con un bloqueo que cruza el inicio y dos que tocan el rango desde fuera. |
| Urgencias e inactivos | E2e «Incluye urgencias sin veterinario y las excluye al filtrar por uno» y «Marca al veterinario inactivo en lista y detalle, aun sin franjas en la sede» pasan. Vitest valida columna sin asignación e indicador de inactividad. |
| Veterinario inactivo con franja y sin citas | Pasan la unitaria «Incluye al veterinario inactivo con franja de la sede aunque no tenga citas en el rango», la e2e «Incluye al veterinario inactivo con franja aunque no tenga citas en el rango» y Vitest «Muestra Inactivo en la columna de un veterinario con franja y sin citas». Verifican `activo: false` en `veterinarios` y la marca de la columna. |
| Fechas extremas | Pasan las unitarias de límites locales y de disponibilidad y alta. En Bogotá, agenda y disponibilidad aceptan 1800-01-01 con 200. Las e2e reciben 400 `DATOS_INVALIDOS` en `desde` para el día omitido 2011-12-30 en Pacific/Apia y en `hasta` o `fecha` para 9999-12-31. El alta con 1800-01-01T10:00:00-05:00 sigue recibiendo 400 en `inicio`. |
| Entradas inválidas y permisos | Pasan en e2e las consultas con fechas imposibles, rango invertido, UUID inválido o vacío, estado inválido o vacío, fechas requeridas ausentes y parámetros extra. También pasan los 404 de UUID inexistente, UUID mal formado y cita de otra clínica, así como la exclusión de `CAJERO`. Vitest verifica el bloqueo de la ruta y menú para ese rol. |
| Vista semanal, estados de carga y cambio de sede | Pasan en Vitest la semana de lunes a domingo, retorno al día, carga, error con el mensaje de la API, reintento, vacío y recarga por nueva sede. El cambio de sede cierra el detalle de la vista anterior. |
| Contrato publicado | E2e «OpenAPI documenta roles, filtros, sede obligatoria solo en lista, ejemplos y errores» pasa. |
| Aislamiento de datos | Pasan e2e con datos en memoria y pruebas unitarias del filtro Prisma. «Aísla la lista por clínica y sede y el detalle por clínica con ids repetidos» pasa en PostgreSQL; sin `clinicaId` en la consulta falla (ruptura controlada del orquestador). |
| Sede del detalle | E2e «Aislamiento del detalle: devuelve 404 para una cita de una sede fuera del token» pasa con una cita de la misma clínica en S2 y un token que solo permite S1. |
| PostgreSQL · Estado sin veterinario y fronteras de bloqueos | «Filtra por estado sin veterinario y conserva el aislamiento por sede y clínica» y «Listar bloqueos excluye los que solo tocan el rango e incluye el que cruza el inicio». Pasan en PostgreSQL (orquestador, 10-dic-2026, 44 de 44); sin el filtro de estado en el acceso a datos falla la primera (ruptura controlada del orquestador). |
| NFR-001 | «NFR-001: p95 menor de 300 ms para 300 citas de una semana» pasa en PostgreSQL. |
| SC-001 | E2e y Vitest verifican que las citas del juego de datos que comienzan en el rango y cumplen los filtros aparecen completas. |

## Rupturas controladas de la corrección

| Cambio temporal | Fallo observado |
|---|---|
| Dejar pasar `RangeError` | Fallaron tres unitarias y tres e2e. Agenda (`desde` en Apia y `hasta` en Bogotá) y disponibilidad (`fecha`) devolvieron 422 en vez de 400. Las consultas y el alta de 1800 conservaron sus resultados. |
| Quitar el filtro de sedes en el detalle | La e2e de sede fuera del token recibió 200 en vez del 404 esperado. |
| Fijar `activo: true` en el backend y luego en el frontend | La unitaria y la e2e recibieron `true` para el veterinario inactivo y Vitest dejó de encontrar la marca «Inactivo». |

Se restauró cada archivo y se verificó que su SHA-256 coincidiera con el de la copia previa a la ruptura.

## Comprobación manual

Con una sede activa, abrir `/agenda` con recepción, elegir un día con datos, cambiar a semana y filtrar por veterinario y estado. Abrir una cita y cerrar el detalle. Repetir con una sesión de veterinario y comprobar el filtro inicial y el cambio a «Todos». La comprobación de esta entrega se ejecutó con Supertest, Jest y Vitest.
