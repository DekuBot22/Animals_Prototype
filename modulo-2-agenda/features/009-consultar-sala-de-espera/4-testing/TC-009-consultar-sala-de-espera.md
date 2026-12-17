<!-- Feature M2-009 -->
# Especificación de pruebas de Consultar sala de espera

**Caso** TC-009-ConsultarSalaDeEspera  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-12  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1 para consulta y toma, P2 para devolución  
**Estado** Verificado con adaptadores en memoria, dobles de persistencia y Vitest. Orquestación verificó los cuatro casos originales en PostgreSQL. La carrera entre tomar y cancelar pasó en PostgreSQL el 12-dic. Queda pendiente la apertura real de M1.

[Especificación funcional](../1-functional/consultar_sala_de_espera.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar la consulta del día local, el orden, los datos de cada paciente y las dos escrituras. Supertest inicia la aplicación completa con tokens RS256, reloj fijo y adaptadores en memoria. Jest verifica el dominio, el caso de uso, los filtros de Prisma y las variantes de SQL. Vitest usa la pantalla real y un servidor HTTP simulado. Las pruebas de integración requieren PostgreSQL con las migraciones existentes y `TEST_DATABASE_URL`.

## Escenarios de aceptación

| Escenario | Acción y resultado esperado | Prueba automática | Resultado |
|---|---|---|---|
| US1 · Orden | Abrir la sala con una urgencia de las 10:05 y una cita de las 10:00 que llegó a las 09:50. La urgencia aparece primero. | E2e «Orden: urgencia de las 10:05 antes que la programada a las 10:00 con llegada a las 09:50». Unitaria «Orden: urgencias por llegada, programadas por inicio y desempate por citaId». Vitest «Conserva el orden, con urgencia, alertas, minutos de espera y quién atiende». | Pasa. |
| US1 · Atender | Tomar una cita en sala. Guarda al veterinario del token, pasa a `EN_ATENCION` y devuelve el enlace a la mascota y cita correctas. | E2e «Atender: abre la URL de la mascota y cita y registra a quien la tomó, aunque esté asignada a otro». Unitaria «Atender: escribe al veterinario del token aunque la cita esté asignada a otro y devuelve el enlace». Vitest «Atender envía la versión y navega a urlAtencion en la misma pestaña». | Pasan el cambio, el enlace y la navegación simulada. Apertura de M1 pendiente. |
| US1 · Ya tomada | Un segundo veterinario toma la cita con la versión anterior. Recibe el mensaje de transición no permitida. | E2e «Ya tomada: rechaza al segundo veterinario con el mensaje de transición y versión anterior» y unitaria «Ya tomada: la transición se comprueba antes de la versión». | Pasa. Orquestación verificó también la carrera simultánea en PostgreSQL. |
| US2 · Devolver | El autor devuelve una programada o una urgencia. Regresa a `EN_SALA`, conserva la llegada y elimina los datos de atención. | E2e «Devolver: conserva la llegada de una cita %s y limpia la atención». Unitarias «Devolver: usa la variante que conserva la llegada» y «El UPDATE de devolver conserva llegada_en y limpia los tres campos de atención». Vitest «Devolver usa la versión de la atención y recarga la cita en sala». | Pasa. |
| US2 · De otro | Un veterinario intenta devolver la cita que tomó otro. Recibe 403 y la cita queda en atención. | E2e «De otro: rechaza el intento de devolver con el mensaje de autor y conserva la cita» y unitaria «De otro: comprueba al responsable antes de la versión». | Pasa. |

## Casos límite y adicionales

| Caso | Prueba y resultado |
|---|---|
| Refresco y SC-001 de M2-008 | Pasa «SC-001 de M2-008: muestra a los 25 segundos una llegada registrada justo después de cargar». La prueba registra la llegada sin avanzar el reloj. A los 24.999 ms sigue pendiente el segundo GET. A los 25.000 ms el GET se realiza y Luna aparece antes del límite de 30.000 ms. También pasa «Al cambiar de sede pide la lista nueva y muestra solo sus pacientes». |
| Cita asignada a otro | La e2e «Atender» y la unitaria de toma verifican que se conserva el asignado y se usa el veterinario del token para la atención. Pasan. |
| Cita en atención | Pasa «En atención permanece visible y rechaza llegada, inasistencia, reprogramación, cancelación y otra toma». Pasan las unitarias «Una cita en atención rechaza %s» y las matrices de seis estados en Jest y e2e. El cierre por evento corresponde a M2-010. |
| Alertas copiadas y espera | Pasan «Alertas copiadas: se muestran las de la cita aunque cambie la ficha», la unitaria «Pide solo hoy local de la sede activa y proyecta alertas y minutos de espera» y la prueba Vitest del contenido de la tabla. Se verifican los minutos enteros y la espera congelada al iniciar atención. |
| T020 · Ficha con alertas | Cambiar la ficha después de agendar y abrir la atención. Verificar el tipo y texto actuales. En M1, `IngresoYAlertasDeAtencion.test.tsx` comprueba alergia, condición crónica y comportamiento. Vitest pendiente del orquestador. |
| T020 · Ficha sin alertas | Devolver una lista vacía y comprobar que al terminar la consulta no queda ningún aviso de alertas. Mismo archivo de M1, Vitest pendiente. |
| T020 · Ficha no disponible | Simular un 404 de la ficha. Se informa que no se pudieron consultar las alertas y se conserva el motivo de consulta editable en el borrador propio. Mismo archivo de M1, Vitest pendiente. |
| Día, zona, sede y clínica | Pasan la e2e de medianoches semiabiertas, la unitaria de rango y la prueba de los filtros de Prisma. Vitest «La llegada usa la zona de la clínica y puede caer el día siguiente» verifica que `2026-12-21T21:05:00Z` se muestra como «22 dic 2026 · 11:05» en `Pacific/Kiritimati` y que los nombres accesibles de Atender y Devolver incluyen «llegó 11:05». Pasa. |
| Validación y roles | Pasan las e2e de UUID inválido, versión ausente, textual o decimal, extras en el cuerpo y la consulta, sede ausente o ajena, cita de otra sede o clínica y roles de lectura y escritura. Vitest verifica ruta, menú y botones, incluida la relación entre el autor y la cita. |
| Conflictos y estados de pantalla | Vitest verifica los mensajes y el refresco por estado, versión y autor. Pasan carga, vacío, error legible y reintento. |
| Versión enorme | Las e2e «Rechaza la versión enorme %s sin cambiar la cita» envían `1e20` y `9007199254740993` como números JSON a atender y devolver. Los cuatro casos devuelven HTTP 409 con `VERSION_EN_CONFLICTO` y conservan el estado y la versión. |
| Desmontaje | Vitest «Al desmontar limpia el intervalo y deja de consultar la sala» verifica que cesan las consultas automáticas. |
| Recarga sin parpadeo | Vitest «Conserva la tabla durante la recarga %s» verifica que la tabla sigue visible hasta recibir la lista, tanto al refrescar cada 25 segundos como después de devolver. |
| Dos mascotas llamadas Luna | Vitest «%s distingue en cada fila a dos mascotas llamadas Luna por su hora local» verifica los nombres accesibles de los botones de tomar y devolver. |
| Minutos no negativos | La unitaria «La espera es cero si la llegada es posterior al reloj de la consulta» fija el reloj antes de la llegada y espera cero minutos. |
| URL de Pacientes | La unitaria «Valida PACIENTES_FRONT_URL y aplica el valor de desarrollo si falta» cubre la ausencia y el valor en blanco, una URL HTTPS con barra final y el rechazo de FTP, consulta y fragmento. |
| Base de M1 con ruta y barra final | Pasa la unitaria «Atender conserva la ruta de la base de M1 con barra final». Con `https://pacientes.test/m1/`, el enlace es `https://pacientes.test/m1/atenciones?mascotaId=…&citaId=…`. |
| OpenAPI | Pasa la e2e «OpenAPI declara los tres endpoints con roles, cabecera, ejemplos y errores». |
| Aislamiento físico | PostgreSQL aprobó «Aísla la lista, la toma y la devolución cuando dos clínicas comparten el UUID» en la corrida de orquestación. |
| Dos tomas simultáneas | PostgreSQL aprobó «Dos veterinarios intentan tomar la misma versión, uno gana y el otro recibe el error de transición» en la corrida de orquestación. |
| Devolver contra tomar | PostgreSQL aprobó «Devolver contra tomar: la toma con la versión anterior pierde después de la devolución» en la corrida de orquestación. |
| NFR-001 | PostgreSQL aprobó «NFR-001: p95 < 200 ms para 30 listas de 50 citas y 30 tomas distintas» en la corrida de orquestación. El p95 quedó debajo de 200 ms en cada grupo. |
| Tomar contra cancelar | «Tomar contra cancelar la misma versión en sala: solo se aplica la acción ganadora» comprueba que una sola escritura cambia el estado y aumenta la versión una vez. Pasó en PostgreSQL el 12-dic. |
| SC-001 de M2-009 | E2e verifica ruta, `mascotaId` y `citaId`. Vitest verifica navegación a esa URL. Pendiente abrir M1 con ambas aplicaciones en ejecución. |

## Resultado de la corrida

- En el tramo de pendientes pasaron las 21 pruebas de pantalla de M2-009. La corrida completa de Vitest mediante su API aprobó 132 pruebas en 15 archivos.
- En la vuelta 2 pasaron las 21 pruebas del archivo unitario del servicio, la suite e2e de la feature y las 21 pruebas de pantalla de M2-009. Sus cinco casos de PostgreSQL se omitieron sin `TEST_DATABASE_URL`.
- Jest aprobó 458 pruebas en 44 suites y omitió 65 pruebas en 10 suites. Jest e2e aprobó las 310 pruebas en 11 suites.
- Vitest aprobó 131 pruebas en 14 archivos vía su API, con la configuración del proyecto y dos trabajadores como máximo. La CLI de Vitest recibió un error de acceso de esbuild al cargar `vite.config.ts`.
- Orquestación registró 63 de 63 pruebas de integración aprobadas en la corrida previa, incluidos los cuatro casos de M2-009 registrados arriba. El 12-dic pasaron 64 de 64, incluida la carrera nueva entre tomar y cancelar.
- La tabla documenta las reglas cuyas rupturas controladas hicieron fallar las pruebas señaladas. En la vuelta 2 se repitió la ruptura de orden y se agregó la de zona clínica en los botones. En el tramo de pendientes se volvió a 30 segundos y falló la prueba de SC-001 de M2-008. Cada archivo se restauró con el mismo SHA-256. Orquestación también registró una ruptura en PostgreSQL que hizo fallar la prueba de dos tomas simultáneas. [Rupturas controladas](../3-implementation/implementacion.md#rupturas-controladas)

## Comprobación manual

Abrir «Sala de espera» con una sesión de la sede. Registrar una llegada en Recepción y verificar que aparece al siguiente refresco. Como veterinario, tomar una cita y comprobar que Pacientes abre el formulario con esa mascota y cita. Volver a la sala, devolverla y verificar la hora de llegada original. La apertura real de Pacientes queda pendiente.
