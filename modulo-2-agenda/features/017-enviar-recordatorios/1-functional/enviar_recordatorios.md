# Especificación de funcionalidad: Enviar recordatorios (citas y vacunas)

**Creado**: 2026-11-26  
**Feature**: M2-017 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 3  
**Caso de uso del diagrama**: «Enviar recordatorios» · **Tipo**: Proceso automático que dispara el reloj del sistema  
**Actores**: Reloj del sistema, «sistema externo» Servicio de mensajería  
**Depende de**: [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md), [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md), [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md)  

## Resumen

Proceso cada 15 minutos que envía por correo los recordatorios de cita (24 horas antes) y los avisos de vacuna cuya fecha de envío es hoy o cayó en los últimos 30 días, solo entre las 08:00 y las 20:00 de la hora local de la clínica (la zona guardada en cada cita o aviso), a tutores que autorizaron. Si al crearse o reprogramarse una cita faltan menos de 3 horas, no se le envía recordatorio. Cada mensaje se registra una sola vez; un envío fallido se reintenta hasta 3 veces en las ejecuciones siguientes.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El tutor recibe el recordatorio de su cita (Prioridad: P1)

Como tutor, quiero un recordatorio el día antes de la cita, para no olvidarla.

**Por qué esta prioridad**: Los recordatorios bajan las inasistencias.

**Prueba independiente**: Se puede agendar una cita para mañana y ver el correo en la siguiente ejecución.

**Escenarios de aceptación**:

1. **Escenario**: Recordatorio
   - **Dada** una cita para mañana a las 10:00 cuyo tutor autorizó y tiene correo
   - **Cuando** corre el proceso hoy a las 10:00
   - **Entonces** se envía un correo con mascota, fecha y hora local, servicio, veterinario, sede y dirección

2. **Escenario**: Sin correo
   - **Dada** una cita de mañana cuyo tutor autorizó pero no tiene correo
   - **Cuando** corre el proceso
   - **Entonces** el envío queda «Sin canal» y no se manda nada

3. **Escenario**: Sin autorización
   - **Dado** un tutor que no autorizó
   - **Cuando** corre el proceso
   - **Entonces** no se envía nada

4. **Escenario**: Cancelada
   - **Dada** una cita cancelada
   - **Cuando** corre el proceso
   - **Entonces** no se envía nada

5. **Escenario**: Agendada sobre la hora
   - **Dada** una cita agendada con menos de 3 horas de anticipación
   - **Cuando** corre el proceso
   - **Entonces** no se envía recordatorio

6. **Escenario**: Horario permitido
   - **Dada** una cita para mañana a las 21:00
   - **Cuando** corre el proceso hoy a las 21:00
   - **Entonces** no se envía de noche; se envía mañana desde las 08:00

---

### Historia de usuario 2 - El tutor recibe el aviso de vacuna (Prioridad: P1)

Como tutor, quiero un aviso antes de la próxima dosis, para agendarla a tiempo.

**Por qué esta prioridad**: Cierra el ciclo de M1-010 y M2-016.

**Prueba independiente**: Se puede crear un aviso con fecha de hoy y ver el correo.

**Escenarios de aceptación**:

1. **Escenario**: Aviso
   - **Dado** un aviso «Programado» para hoy
   - **Cuando** corre el proceso a las 08:00
   - **Entonces** se envía y queda «Enviado»

2. **Escenario**: Falla
   - **Dado** que el servidor de correo rechaza el envío
   - **Cuando** corre el proceso
   - **Entonces** se hace un primer intento y hasta 3 reintentos en las ejecuciones siguientes; si el último falla, el envío queda «Fallido» y el aviso «No enviado»

3. **Escenario**: Sin correo
   - **Dado** un tutor sin correo
   - **Cuando** corre el proceso
   - **Entonces** el envío queda «Sin canal» y el aviso «No enviado»

4. **Escenario**: Aviso muy atrasado
   - **Dado** un aviso «Programado» con fecha de envío de hace 31 días
   - **Cuando** corre el proceso
   - **Entonces** no se envía y el aviso queda «No enviado»

---

### Historia de usuario 3 - Una cita reprogramada recibe un recordatorio nuevo (Prioridad: P3)

Como tutor, quiero que el recordatorio tenga la hora correcta aunque la cita cambie, para no llegar a otra hora.

**Por qué esta prioridad**: Un recordatorio viejo confunde.

**Prueba independiente**: Se puede reprogramar una cita ya recordada y ver un segundo correo con la hora nueva.

**Escenarios de aceptación**:

1. **Escenario**: Reprogramada
   - **Dada** una cita recordada para mañana a las 10:00
   - **Cuando** se reprograma para pasado mañana
   - **Entonces** se envía otro recordatorio con la hora corregida, el día anterior a esa hora

---

### Casos límite

- El canal es correo electrónico; WhatsApp o SMS quedan para la fase 2 del módulo con otro canal.
- Se envían los avisos de vacuna cuya fecha de envío es hoy o cayó en los últimos 30 días; si pasaron más de 30 días, ya no se envía (queda «No enviado»).
- Si al crearse o reprogramarse la cita faltan menos de 3 horas, no se envía recordatorio. Si faltan menos de 24 horas pero al menos 3, el recordatorio sale en cuanto el proceso corre dentro del horario de envío, mientras la cita no haya empezado.
- Si el tutor no tiene correo, el envío queda «Sin canal», igual que en los avisos de vacuna.
- Si nunca se sincronizaron los datos de la clínica (M2-001), el mensaje dice "su clínica veterinaria" en lugar del nombre.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE ejecutar el proceso cada 15 minutos.
- **FR-002**: El sistema DEBE enviar un recordatorio por cita «Programada» cuando falten 24 horas o menos, si el tutor autorizó y la cita se agendó al menos 3 horas antes de su inicio; si el tutor no tiene correo, el envío queda «Sin canal».
- **FR-003**: El sistema DEBE enviar los avisos de vacuna «Programado» cuya fecha de envío sea hoy o haya caído en los últimos 30 días.
- **FR-004**: El sistema DEBE enviar solo entre las 08:00 y las 20:00 de la hora local de la clínica, usando la zona guardada en cada cita o aviso.
- **FR-005**: El sistema DEBE registrar cada envío una sola vez para cada fecha y hora programada del mensaje, y ante una falla hacer un primer intento y hasta 3 reintentos en las ejecuciones siguientes; si el último falla, el envío queda «Fallido» y, si era un aviso de vacuna, el aviso queda «No enviado».
- **FR-006**: El sistema NO DEBE llamar a otros módulos: usa las copias de citas, avisos, clínica y sedes.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Envío de recordatorio**: Intento de mensaje con su resultado.

### Reglas de negocio

- **BR-001**: Solo se contacta a tutores que autorizaron (dato de M1 mantenido por M2-018).
- **BR-002**: Un mensaje nunca se envía dos veces.

## Requisitos no funcionales

- **NFR-001**: Aunque haya varias instancias del servicio corriendo el proceso, no se duplican envíos.
- **NFR-002**: Los correos de cita llevan mascota, fecha y hora local, servicio, veterinario, sede y dirección, y nunca datos clínicos (motivo de consulta, diagnóstico, tratamiento).
- **NFR-003**: El correo del aviso de vacuna lleva mascota, vacuna, fecha sugerida, sede, dirección y teléfono de la sede, y nunca datos clínicos.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las citas que cumplen las condiciones recibe un recordatorio.
- **SC-002**: El 0% de los mensajes se duplica.
