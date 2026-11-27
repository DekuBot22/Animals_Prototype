# Especificación de funcionalidad: Consultar catálogo de servicios

**Creado**: 2026-11-26  
**Feature**: M1-007 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 1  
**Caso de uso del diagrama**: «Consultar catálogo de servicios» · **Tipo**: Consulta que este módulo ofrece a otros módulos  
**Actores**: «módulo» M2 Agenda  
**Depende de**: [M1-002 Gestionar servicios y precio base](../../002-gestionar-servicios-y-precio-base/1-functional/gestionar_servicios_y_precio_base.md)  

## Resumen

Servicio de solo lectura con los servicios activos: M2 lo usa al agendar para conocer la duración de cada servicio; las pantallas de M1 lo usan al registrar servicios aplicados.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La agenda conoce los servicios y su duración (Prioridad: P1)

Como módulo de agenda, quiero consultar los servicios agendables con su duración, para reservar el tiempo correcto.

**Por qué esta prioridad**: Una cirugía no dura lo mismo que una consulta.

**Prueba independiente**: Se puede consultar agendables desde M2 y ver la duración de cada servicio.

**Escenarios de aceptación**:

1. **Escenario**: Agendables
   - **Dado** 10 servicios, 6 agendables y 1 archivado
   - **Cuando** M2 consulta agendables
   - **Entonces** recibe los 6 activos agendables

2. **Escenario**: Servicio archivado
   - **Dado** un servicio archivado
   - **Cuando** se consulta por id
   - **Entonces** responde «El servicio no existe o está archivado»

---

### Casos límite

- El precio que viaja aquí es informativo; el precio que se cobra es el congelado al finalizar la atención.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE ofrecer la consulta del catálogo de servicios de M1 con solo servicios activos.
- **FR-002**: El sistema DEBE permitir filtrar por agendable, categoría y texto.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Servicio (vista de consulta)**: Datos públicos del catálogo.

### Reglas de negocio

- **BR-001**: M2 no guarda el precio del servicio; solo su código, nombre y duración en la cita.

### Integración con otros módulos

- **Ofrece** la consulta del catálogo de servicios de M1 a M2-004 (Consultar catálogo de servicios (M1)) y a las pantallas de la app de M1.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: la consulta del catálogo se siente inmediata para la agenda y las pantallas de atención.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las respuestas cumple la consulta del catálogo de servicios de M1.
