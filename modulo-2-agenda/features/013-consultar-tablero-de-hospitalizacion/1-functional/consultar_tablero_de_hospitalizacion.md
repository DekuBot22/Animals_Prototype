# Especificación de funcionalidad: Consultar tablero de hospitalización

**Creado**: 2026-11-26  
**Feature**: M2-013 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 3  
**Caso de uso del diagrama**: «Consultar tablero de hospitalización» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Veterinario  
**Pantalla**: Tablero de hospitalización  
**Depende de**: [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md)  

## Resumen

Mapa de jaulas de la sede por área con el paciente de cada una, sus noches, alertas, si es infeccioso y si requiere alta. Desde cada paciente se registra una evolución en M1, se traslada (M2-014) o se da de alta (M2-015).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario ve a sus hospitalizados (Prioridad: P1)

Como veterinario, quiero ver de un vistazo quién está en cada jaula, para organizar las rondas.

**Por qué esta prioridad**: Las evoluciones y las altas se hacen desde aquí.

**Prueba independiente**: Se puede ingresar un paciente y verlo en su jaula con sus datos.

**Escenarios de aceptación**:

1. **Escenario**: Ocupación
   - **Dado** 8 jaulas con 3 pacientes
   - **Cuando** se abre el tablero
   - **Entonces** se ven las 8 por área, 3 ocupadas con mascota, noches, infeccioso y alertas

2. **Escenario**: Requiere alta
   - **Dado** un paciente cuya mascota fue registrada como fallecida
   - **Cuando** se abre el tablero
   - **Entonces** aparece destacado "requiere alta"

3. **Escenario**: Evolución
   - **Dado** un paciente hospitalizado
   - **Cuando** el veterinario elige registrar evolución
   - **Entonces** la app abre en M1 la pantalla de nueva atención, de tipo evolución, para esa mascota y esa hospitalización

---

### Historia de usuario 2 - Historial de estancias (Prioridad: P3)

Como administrador, quiero consultar las estancias cerradas, para revisar ocupación.

**Por qué esta prioridad**: Ayuda a decidir cuántas jaulas se necesitan.

**Prueba independiente**: Se puede consultar estancias cerradas por rango de fechas.

**Escenarios de aceptación**:

1. **Escenario**: Historial
   - **Dado** estancias cerradas en noviembre
   - **Cuando** se consulta noviembre
   - **Entonces** se listan con ingreso, alta, motivo y noches

---

### Casos límite

- El tablero se actualiza cada 60 segundos.
- Las noches mostradas son las transcurridas hasta ahora (la liquidación final se calcula al alta).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE mostrar las jaulas de la sede activa por área con su estado y, si están ocupadas, mascota, alertas, tutor, ingreso, noches, infeccioso, veterinario y "requiere alta".
- **FR-002**: El sistema DEBE ofrecer el enlace de evolución a M1 con la mascota y la hospitalización.
- **FR-003**: El sistema DEBE mostrar el detalle de una estancia con sus tramos.
- **FR-004**: El sistema DEBE listar estancias por estado y rango de fechas.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Tablero**: Proyección de jaulas y estancias activas de una sede.

### Reglas de negocio

- **BR-001**: Los medicamentos y procedimientos de un hospitalizado se registran como evoluciones en M1, no en M2.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: el tablero se abre con fluidez aun con 60 jaulas.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las estancias activas aparece en el tablero.
