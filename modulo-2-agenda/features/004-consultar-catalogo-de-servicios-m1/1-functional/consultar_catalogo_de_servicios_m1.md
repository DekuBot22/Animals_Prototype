# Especificación de funcionalidad: Consultar catálogo de servicios (M1)

**Creado**: 2026-11-26  
**Feature**: M2-004 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 1  
**Caso de uso del diagrama**: «Consultar catálogo de servicios (M1)» · **Tipo**: Consulta que este módulo le hace a otro módulo  
**Actores**: «módulo» M1 Pacientes  

## Resumen

La agenda consulta a M1 el catálogo de servicios para conocer los servicios agendables y su duración al consultar disponibilidad y al agendar.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - M2 conoce los servicios y su duración (Prioridad: P1)

Como módulo de agenda, quiero consultar los servicios agendables con su duración, para reservar el tiempo correcto.

**Por qué esta prioridad**: La duración de la cita sale del catálogo de M1.

**Prueba independiente**: Se puede consultar con una simulación de M1 y ver la duración en la disponibilidad.

**Escenarios de aceptación**:

1. **Escenario**: Agendables
   - **Dado** M1 responde 6 servicios agendables
   - **Cuando** la recepción abre la pantalla de agendar
   - **Entonces** ve los 6 con su duración

2. **Escenario**: Archivado
   - **Dado** M1 responde «El servicio no existe o está archivado»
   - **Cuando** se agenda con ese servicio
   - **Entonces** se rechaza con el aviso «El servicio no existe o está archivado»

3. **Escenario**: M1 caído
   - **Dado** M1 no responde
   - **Cuando** se consulta disponibilidad
   - **Entonces** responde «Pacientes no respondió a tiempo. Intente de nuevo en unos segundos»

---

### Casos límite

- M2 no guarda precios de servicios: solo código, nombre y duración en la cita.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE consultar a M1 el catálogo de servicios en nombre del usuario, con las mismas protecciones ante fallas que la consulta de pacientes (M2-003).
- **FR-002**: El sistema DEBE ofrecer a sus pantallas la lista de servicios agendables.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Servicio agendable**: Código, nombre y duración según la consulta del catálogo de servicios de M1.

### Reglas de negocio

- **BR-001**: La duración de la cita es la del servicio en el momento de agendar.

### Integración con otros módulos

- **Consulta** a Pacientes (M1) el catálogo de servicios, que ofrece M1-007 (Consultar catálogo de servicios), en nombre del usuario que está usando la pantalla.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: la consulta del catálogo a M1 responde con rapidez.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las respuestas de M1 se interpreta según lo acordado.
