# Especificación de funcionalidad: Marcar cita como atendida

**Creado**: 2026-11-26  
**Feature**: M2-010 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 2  
**Caso de uso del diagrama**: «Marcar cita como atendida» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M1 Pacientes  
**Depende de**: [M2-009 Consultar sala de espera](../../009-consultar-sala-de-espera/1-functional/consultar_sala_de_espera.md)  

## Resumen

Al recibir el aviso de atención finalizada con la cita, marca la cita «Atendida» con la referencia a la atención. Es el registro de un hecho (la atención ya ocurrió), por eso puede cerrar también una cita «Cancelada» o «No asistió», a diferencia de los cambios manuales de M2-008. Los avisos sin cita (evoluciones de hospitalizados, atenciones directas) se registran como procesados sin efecto.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La cita se cierra sola al finalizar la atención (Prioridad: P1)

Como recepcionista, quiero que la cita quede atendida cuando el veterinario finaliza la atención, para no cerrarla a mano.

**Por qué esta prioridad**: La agenda refleja lo que pasó sin trabajo extra.

**Prueba independiente**: Se puede enviar un aviso de atención finalizada de ejemplo y ver la cita «Atendida».

**Escenarios de aceptación**:

1. **Escenario**: Cierre
   - **Dada** una cita «En atención»
   - **Cuando** llega el aviso de atención finalizada con su cita
   - **Entonces** queda «Atendida» con la referencia a la atención y la hora en que finalizó

2. **Escenario**: Sin cita
   - **Dada** una evolución sin cita
   - **Cuando** llega el aviso
   - **Entonces** se registra como procesado sin efecto

3. **Escenario**: Reenvío
   - **Dado** un aviso ya procesado
   - **Cuando** llega otra vez
   - **Entonces** no cambia nada

4. **Escenario**: Cita cancelada
   - **Dada** una cita cancelada mientras se atendía
   - **Cuando** llega el aviso
   - **Entonces** queda «Atendida»: el hecho ocurrió

5. **Escenario**: Cita que no asistió
   - **Dada** una cita «No asistió» cuyo paciente llegó tarde y se atendió igual
   - **Cuando** llega el aviso
   - **Entonces** queda «Atendida»: el hecho ocurrió

6. **Escenario**: Cita inexistente
   - **Dada** una cita que no existe en la clínica
   - **Cuando** llega el aviso
   - **Entonces** el aviso queda para revisión manual porque la cita no existe en la clínica

---

### Casos límite

- Una cita ya «Atendida» con la misma atención se ignora; si llega con otra atención, el aviso queda para revisión manual.
- A diferencia de los cambios manuales de M2-008 (que rechazan las demás transiciones), este aviso registra un hecho: por eso puede cerrar una cita «Cancelada» o «No asistió».

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de atención finalizada.
- **FR-002**: Si trae la cita, el sistema DEBE pasarla a «Atendida» desde cualquier otro estado, incluidos «Cancelada» y «No asistió», guardando la referencia a la atención y la hora en que se atendió.
- **FR-003**: Si no trae la cita, el sistema DEBE registrar el aviso como procesado sin efecto.
- **FR-004**: Si la cita no existe en la clínica indicada en el aviso, el sistema DEBE dejar el aviso para revisión manual.
- **FR-005**: Si el mismo aviso llega más de una vez, el resultado DEBE ser el mismo que si hubiera llegado una sola vez.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Cita atendida**: Cita cerrada con la referencia a la atención de M1.

### Reglas de negocio

- **BR-001**: Los hechos no se rechazan: una cita cancelada o que figuraba como no asistida y que igual se atendió queda «Atendida».

### Integración con otros módulos

- **Reacciona** al aviso de atención finalizada, que envía M1-009 (Registrar atención clínica).

## Requisitos no funcionales

- **NFR-001**: El aviso se atiende en pocos segundos en condiciones normales.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las atenciones con cita deja la cita «Atendida».
- **SC-002**: El 0% de los reenvíos cambia algo.
