# Especificación de funcionalidad: Consultar agenda

**Creado**: 2026-11-26  
**Feature**: M2-006 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 2  
**Caso de uso del diagrama**: «Consultar agenda» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Recepcionista, Veterinario, Administrador de clínica  
**Pantalla**: Agenda  
**Depende de**: [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md)  

## Resumen

Vista por día o por semana de las citas de la sede activa, por veterinario y estado, con las franjas y los bloqueos de fondo. El veterinario ve por defecto su propia agenda. Desde aquí se reprograma o cancela (M2-007).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Recepción y veterinarios consultan la agenda (Prioridad: P1)

Como recepcionista o veterinario, quiero ver la agenda del día o de la semana, para organizar la atención.

**Por qué esta prioridad**: Es la herramienta de trabajo diaria de recepción.

**Prueba independiente**: Se puede agendar dos citas y verlas en la agenda del día.

**Escenarios de aceptación**:

1. **Escenario**: Agenda del día
   - **Dados** tres veterinarios con citas hoy en la sede
   - **Cuando** la recepcionista abre la agenda
   - **Entonces** ve una columna por veterinario con sus citas y estados

2. **Escenario**: Agenda propia
   - **Dado** un veterinario
   - **Cuando** abre la agenda
   - **Entonces** ve por defecto solo sus citas; puede ver las de otros

3. **Escenario**: Otra sede
   - **Dada** una sede que no está entre las sedes del usuario
   - **Cuando** se pide su agenda
   - **Entonces** se rechaza porque la sede no está entre las sedes del usuario

---

### Historia de usuario 2 - Detalle de una cita (Prioridad: P2)

Como recepcionista, quiero ver el detalle de una cita, para responder al tutor.

**Por qué esta prioridad**: El tutor llama a preguntar por su cita.

**Prueba independiente**: Se puede abrir una cita y ver sus datos.

**Escenarios de aceptación**:

1. **Escenario**: Detalle
   - **Dada** una cita programada
   - **Cuando** se abre
   - **Entonces** se ven mascota, alertas, tutor, servicio, veterinario, horario y estado

---

### Casos límite

- Una consulta abarca como máximo 31 días.
- Las horas se muestran en la zona horaria de la clínica.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE listar las citas de la sede activa en un rango de hasta 31 días, filtrables por veterinario y estado.
- **FR-002**: El sistema DEBE incluir las franjas y los bloqueos del rango para dibujarlos de fondo.
- **FR-003**: El sistema DEBE mostrar el detalle de una cita.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Agenda**: Proyección de citas, franjas y bloqueos de un rango.

### Reglas de negocio

- **BR-001**: La agenda es de solo lectura; los cambios se hacen en M2-007, M2-008 y M2-009.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: una semana con unas 300 citas se abre con fluidez.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las citas activas del rango aparece en la agenda.
