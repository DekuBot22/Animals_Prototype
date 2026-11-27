# Especificación de funcionalidad: Reprogramar o cancelar cita

**Creado**: 2026-11-26  
**Feature**: M2-007 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 2  
**Caso de uso del diagrama**: «Reprogramar o cancelar cita» · **Tipo**: Extensión «extend» de otro caso de uso (solo cuando se cumple su condición)  
**Extiende «extend» a**: [M2-006 Consultar agenda](../../006-consultar-agenda/1-functional/consultar_agenda.md)  
**Actores**: Recepcionista  
**Pantalla**: Agenda · Reprogramar o cancelar  
**Depende de**: [M2-006 Consultar agenda](../../006-consultar-agenda/1-functional/consultar_agenda.md)  

## Resumen

Extiende la agenda cuando el tutor pide otra hora o no podrá venir: reprograma la cita (nueva hora y, si se quiere, otro veterinario, con las mismas validaciones de agendar) o la cancela con motivo. Cada cambio queda en el historial de la cita.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La recepcionista reprograma una cita (Prioridad: P1)

Como recepcionista, quiero mover una cita a otra hora, para atender el pedido del tutor sin perder el registro.

**Por qué esta prioridad**: Cambiar de hora es lo más común después de agendar.

**Prueba independiente**: Se puede reprogramar y ver el cambio en el historial.

**Escenarios de aceptación**:

1. **Escenario**: Reprogramar
   - **Dada** una cita «Programada» a las 10:00
   - **Cuando** se mueve a las 15:00 del mismo veterinario
   - **Entonces** queda a las 15:00 y el historial guarda la hora anterior

2. **Escenario**: Espacio ocupado
   - **Dado** otra cita a las 15:00
   - **Cuando** se intenta mover allí
   - **Entonces** se rechaza con el aviso «El veterinario ya tiene una cita que se cruza con ese espacio»

3. **Escenario**: Ya en sala
   - **Dada** una cita «En sala»
   - **Cuando** se intenta reprogramar
   - **Entonces** se rechaza con el aviso «El estado actual de la cita no permite esta acción»

4. **Escenario**: Historial
   - **Dada** una cita reprogramada de las 10:00 a las 15:00 y luego cancelada por solicitud del tutor
   - **Cuando** se consulta su historial
   - **Entonces** se ven la reprogramación, con la hora anterior, y la cancelación, con su motivo, cada una con quién la hizo y cuándo

---

### Historia de usuario 2 - La recepcionista cancela una cita (Prioridad: P1)

Como recepcionista, quiero cancelar una cita con su motivo, para liberar el espacio.

**Por qué esta prioridad**: Un espacio cancelado puede usarlo otro paciente.

**Prueba independiente**: Se puede cancelar y ver el espacio libre en la disponibilidad.

**Escenarios de aceptación**:

1. **Escenario**: Cancelar
   - **Dada** una cita «Programada»
   - **Cuando** se cancela por solicitud del tutor
   - **Entonces** queda «Cancelada», el espacio se libera y no se envía recordatorio

2. **Escenario**: Atendida
   - **Dada** una cita «Atendida»
   - **Cuando** se intenta cancelar
   - **Entonces** se rechaza con el aviso «El estado actual de la cita no permite esta acción»

---

### Casos límite

- Solo se reprograma una cita «Programada»; se cancela una «Programada» o «En sala».
- Si ya se había enviado el recordatorio y la cita se reprograma, M2-017 envía uno nuevo para la nueva hora.
- Quien cancela a mano elige entre solicitud del tutor, decisión de la clínica u otro (con una observación). El motivo «mascota inactivada» lo pone solo el sistema cuando cancela por el fallecimiento de la mascota (M2-011) y no se puede elegir aquí.
- Estos son cambios manuales: reprogramar solo desde «Programada» y cancelar solo desde «Programada» o «En sala». Cerrar una cita porque la atención ya ocurrió es otra cosa (M2-010).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE reprogramar una cita «Programada» a otro inicio (y opcionalmente otro veterinario) con las mismas validaciones de M2-005.
- **FR-002**: El sistema DEBE cancelar una cita «Programada» o «En sala» con motivo solicitud del tutor, decisión de la clínica u otro; el motivo «mascota inactivada» lo registra solo el sistema (M2-011) y no se acepta al cancelar a mano.
- **FR-003**: El sistema DEBE registrar cada reprogramación y cancelación en el historial de la cita con quién y cuándo.
- **FR-004**: El sistema DEBE mostrar el historial de cambios de una cita.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Cambio de cita**: Reprogramación, cancelación o inasistencia con sus datos.

### Reglas de negocio

- **BR-001**: Una cita no se borra nunca.

## Requisitos no funcionales

- **NFR-001**: Concurrencia: si dos personas cambian la misma cita a la vez, la segunda recibe un aviso y no se crean cruces.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los cambios queda en el historial.
