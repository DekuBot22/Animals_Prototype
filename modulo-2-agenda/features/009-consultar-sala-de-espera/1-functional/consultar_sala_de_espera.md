# Especificación de funcionalidad: Consultar sala de espera

**Creado**: 2026-11-26  
**Feature**: M2-009 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 2  
**Caso de uso del diagrama**: «Consultar sala de espera» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Veterinario  
**Pantalla**: Sala de espera  
**Depende de**: [M2-008 Registrar llegada del paciente](../../008-registrar-llegada-del-paciente/1-functional/registrar_llegada_del_paciente.md)  

## Resumen

El veterinario ve los pacientes que esperan en su sede (urgencias primero) con sus alertas, toma uno y la app lo lleva a la atención en M1 con la mascota y la cita. Si no lo atiende, lo devuelve a la sala.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario toma al siguiente paciente (Prioridad: P1)

Como veterinario, quiero ver quién espera y en qué orden, y abrir la atención con un clic, para atender sin perder tiempo.

**Por qué esta prioridad**: Une la agenda (M2) con la atención clínica (M1).

**Prueba independiente**: Se puede tomar una cita de la sala y llegar a la pantalla de atención de M1 con la mascota y la cita.

**Escenarios de aceptación**:

1. **Escenario**: Orden
   - **Dada** una urgencia que llegó a las 10:05 y una cita de las 10:00 que llegó a las 09:50
   - **Cuando** se abre la sala de espera
   - **Entonces** la urgencia aparece primero

2. **Escenario**: Atender
   - **Dada** una cita «En sala»
   - **Cuando** el veterinario la toma
   - **Entonces** queda «En atención» con su nombre y la app abre en M1 la pantalla de nueva atención para esa mascota y esa cita

3. **Escenario**: Ya tomada
   - **Dado** que otro veterinario la tomó un segundo antes
   - **Cuando** se intenta tomar
   - **Entonces** se rechaza con el aviso «El estado actual de la cita no permite esta acción»

---

### Historia de usuario 2 - El veterinario devuelve un paciente a la sala (Prioridad: P2)

Como veterinario, quiero devolver a la sala un paciente que tomé por error, para que otro lo atienda.

**Por qué esta prioridad**: Evita que una cita quede bloqueada en atención.

**Prueba independiente**: Se puede devolver una cita y verla otra vez en espera.

**Escenarios de aceptación**:

1. **Escenario**: Devolver
   - **Dada** una cita «En atención» tomada por mí
   - **Cuando** la devuelvo
   - **Entonces** vuelve a «En sala» conservando su hora de llegada

2. **Escenario**: De otro
   - **Dada** una cita tomada por otro veterinario
   - **Cuando** intento devolverla
   - **Entonces** se rechaza con el aviso «Solo el veterinario que tomó la cita puede devolverla a la sala»

---

### Casos límite

- La lista se actualiza cada 30 segundos.
- Cualquier veterinario de la sede puede tomar una cita asignada a otro; queda registrado quién la atiende.
- Una cita «En atención» sigue así hasta que llega el aviso de atención finalizada (M2-010) o se devuelve a la sala.
- Las alertas que se muestran son las copiadas al agendar; la atención en M1 muestra las vigentes.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE listar las citas «En sala» y «En atención» de hoy en la sede activa: urgencias primero por hora de llegada y luego programadas por hora de cita.
- **FR-002**: El sistema DEBE mostrar alertas, minutos de espera y quién atiende cada cita.
- **FR-003**: El sistema DEBE pasar una cita «En sala» a «En atención» con el veterinario que la toma y llevarlo a la atención en M1.
- **FR-004**: El sistema DEBE permitir devolver a «En sala» solo al veterinario que tomó la cita.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Sala de espera**: Proyección ordenada de las citas presentes en la sede.

### Reglas de negocio

- **BR-001**: Las urgencias se atienden antes que las citas programadas.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: la sala de espera y la toma de una cita responden de inmediato.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las citas tomadas abre la atención de M1 con su cita.
