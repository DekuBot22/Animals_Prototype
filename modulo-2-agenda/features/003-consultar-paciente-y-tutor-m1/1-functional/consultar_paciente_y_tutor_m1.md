# Especificación de funcionalidad: Consultar paciente y tutor (M1)

**Creado**: 2026-11-26  
**Feature**: M2-003 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 1  
**Caso de uso del diagrama**: «Consultar paciente y tutor (M1)» · **Tipo**: Consulta que este módulo le hace a otro módulo  
**Actores**: «módulo» M1 Pacientes  

## Resumen

La agenda consulta a M1 para buscar pacientes y traer su ficha con alertas y los datos de contacto y documento del tutor, al agendar (M2-005) y al hospitalizar (M2-012), siempre en nombre del usuario que está usando la pantalla.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - M2 consulta pacientes a M1 (Prioridad: P1)

Como módulo de agenda, quiero buscar pacientes y traer su ficha desde M1, para agendar y hospitalizar sin duplicar datos.

**Por qué esta prioridad**: M1 es el dueño de mascotas y tutores.

**Prueba independiente**: Se puede buscar con una simulación de M1 y verificar cómo se interpreta cada respuesta.

**Escenarios de aceptación**:

1. **Escenario**: Búsqueda
   - **Dado** M1 responde dos mascotas para la búsqueda «lun»
   - **Cuando** la recepción busca
   - **Entonces** recibe las dos con su tutor y su estado

2. **Escenario**: Ficha
   - **Dado** Luna con alergia a penicilina
   - **Cuando** se trae la ficha
   - **Entonces** llegan la alerta, el tutor, su contacto y la autorización de recordatorios

3. **Escenario**: No existe
   - **Dado** M1 responde «La mascota no existe en la clínica»
   - **Cuando** se trae la ficha
   - **Entonces** se informa «La mascota no existe en la clínica» sin reintentar

4. **Escenario**: M1 caído
   - **Dado** M1 no responde a tiempo
   - **Cuando** se busca
   - **Entonces** se informa «Pacientes no respondió a tiempo. Intente de nuevo en unos segundos»

---

### Casos límite

- Una respuesta de M1 con datos mal formados se trata como «Pacientes no respondió a tiempo. Intente de nuevo en unos segundos».
- M2 no guarda la ficha: solo copia en la cita o la hospitalización lo que muestra.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE consultar a M1 en nombre del usuario, identificando que la consulta viene de la agenda y dejando un número de seguimiento.
- **FR-002**: El sistema DEBE dejar de esperar a M1 si tarda demasiado y, si M1 falla varias veces seguidas, dejar de consultarlo por un momento.
- **FR-003**: El sistema DEBE ofrecer a sus pantallas la búsqueda y la ficha con los mismos datos que entrega M1.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Ficha del paciente**: Mascota, alertas y tutor según la consulta de paciente y tutor de M1.

### Reglas de negocio

- **BR-001**: M2 decide no agendar ni hospitalizar mascotas fallecidas.

### Integración con otros módulos

- **Consulta** a Pacientes (M1) los datos de la mascota y de su tutor, que ofrece M1-006 (Consultar paciente y tutor), en nombre del usuario que está usando la pantalla.

## Requisitos no funcionales

- **NFR-001**: Resiliencia: si M1 falla varias veces seguidas, la agenda deja de consultarlo un momento y vuelve a intentarlo después.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las respuestas de M1 se interpreta según lo acordado (prueba con una simulación de M1).
