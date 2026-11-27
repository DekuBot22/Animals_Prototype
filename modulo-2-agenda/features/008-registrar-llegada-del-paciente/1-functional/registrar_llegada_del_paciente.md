# Especificación de funcionalidad: Registrar llegada del paciente

**Creado**: 2026-11-26  
**Feature**: M2-008 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 2  
**Caso de uso del diagrama**: «Registrar llegada del paciente» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Recepcionista  
**Pantalla**: Llegadas del día  
**Depende de**: [M2-007 Reprogramar o cancelar cita](../../007-reprogramar-o-cancelar-cita/1-functional/reprogramar_o_cancelar_cita.md)  

## Resumen

La recepcionista marca la llegada del paciente a una cita de hoy y la cita pasa a la sala de espera. También marca la inasistencia de quien no llegó.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La recepcionista registra la llegada (Prioridad: P1)

Como recepcionista, quiero marcar que el paciente llegó, para que el veterinario lo vea en la sala de espera.

**Por qué esta prioridad**: La sala de espera (M2-009) se alimenta de las llegadas.

**Prueba independiente**: Se puede marcar la llegada y ver al paciente en la sala de espera.

**Escenarios de aceptación**:

1. **Escenario**: Llegada
   - **Dada** una cita de hoy a las 10:00 «Programada»
   - **Cuando** el tutor llega a las 09:50 y se registra
   - **Entonces** queda «En sala» con la hora de llegada

2. **Escenario**: Otro día
   - **Dada** una cita de mañana
   - **Cuando** se intenta registrar la llegada
   - **Entonces** se rechaza con el aviso «Solo se registra la llegada de citas de hoy»

3. **Escenario**: Cancelada
   - **Dada** una cita «Cancelada»
   - **Cuando** se intenta registrar la llegada
   - **Entonces** se rechaza con el aviso «El estado actual de la cita no permite esta acción»

---

### Historia de usuario 2 - La recepcionista marca la inasistencia (Prioridad: P2)

Como recepcionista, quiero marcar que el paciente no vino, para medir inasistencias y liberar la agenda.

**Por qué esta prioridad**: Las inasistencias repetidas ayudan a decidir políticas de confirmación.

**Prueba independiente**: Se puede marcar la inasistencia y verla en el historial.

**Escenarios de aceptación**:

1. **Escenario**: Inasistencia
   - **Dada** una cita de las 10:00 sin llegada a las 10:20
   - **Cuando** se marca la inasistencia
   - **Entonces** queda «No asistió» y el historial lo registra

2. **Escenario**: Demasiado pronto
   - **Dada** una cita de las 10:00 y ahora son las 10:05
   - **Cuando** se intenta marcar la inasistencia
   - **Entonces** se rechaza con el aviso «El estado actual de la cita no permite esta acción» (hay 15 minutos de tolerancia)

---

### Casos límite

- La lista del día es la agenda de M2-006 filtrada a hoy; esta feature agrega las acciones.
- "Hoy" es la fecha local de la clínica.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE pasar una cita «Programada» de hoy, de la sede activa, a «En sala» con la hora de llegada.
- **FR-002**: El sistema DEBE pasar una cita «Programada» a «No asistió» desde 15 minutos después de su inicio y registrarlo en el historial.
- **FR-003**: El sistema DEBE rechazar cualquier otro cambio manual de estado desde esta pantalla: solo se permiten la llegada y la inasistencia. Lo que ya ocurrió en la realidad, como una atención finalizada (M2-010), se registra aparte y no pasa por esta regla.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Llegada**: Hora en que el paciente llegó.

### Reglas de negocio

- **BR-001**: Una cita «No asistió» no vuelve a «Programada» por un cambio manual; se agenda una nueva. La única forma de cerrarla después es que la atención ya haya ocurrido (M2-010).

## Requisitos no funcionales

- **NFR-001**: Rendimiento: marcar la llegada o la inasistencia responde de inmediato para la recepción.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las llegadas registradas aparece en la sala de espera en menos de 30 segundos.
