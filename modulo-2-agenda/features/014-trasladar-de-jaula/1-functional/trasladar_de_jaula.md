# Especificación de funcionalidad: Trasladar de jaula

**Creado**: 2026-11-26  
**Feature**: M2-014 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 3  
**Caso de uso del diagrama**: «Trasladar de jaula» · **Tipo**: Extensión «extend» de otro caso de uso (solo cuando se cumple su condición)  
**Extiende «extend» a**: [M2-013 Consultar tablero de hospitalización](../../013-consultar-tablero-de-hospitalizacion/1-functional/consultar_tablero_de_hospitalizacion.md)  
**Actores**: Veterinario  
**Pantalla**: Tablero · Trasladar  
**Depende de**: [M2-013 Consultar tablero de hospitalización](../../013-consultar-tablero-de-hospitalizacion/1-functional/consultar_tablero_de_hospitalizacion.md)  

## Resumen

Extiende el tablero cuando el paciente debe cambiar de jaula (por ejemplo, a UCI o a aislamiento): cierra el tramo actual y abre uno nuevo con la tarifa vigente de la nueva jaula.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario traslada a un paciente (Prioridad: P1)

Como veterinario, quiero mover a un paciente a otra jaula, para darle el cuidado que necesita y cobrar la tarifa correcta.

**Por qué esta prioridad**: Un paciente que empeora pasa a UCI, que cuesta más.

**Prueba independiente**: Se puede trasladar y ver dos tramos en el detalle de la estancia.

**Escenarios de aceptación**:

1. **Escenario**: Traslado
   - **Dado** Luna en G-03 desde ayer
   - **Cuando** se traslada a UCI-01 a 150.000
   - **Entonces** el tramo de G-03 se cierra ahora y se abre uno en UCI-01 a 150.000

2. **Escenario**: Pasa a infeccioso
   - **Dado** un paciente en una jaula de área general
   - **Cuando** se marca infeccioso y se elige otra jaula de área general
   - **Entonces** se rechaza con el aviso «Un caso infeccioso solo va a jaulas de aislamiento»

3. **Escenario**: Misma jaula
   - **Dado** Luna en G-03
   - **Cuando** se elige G-03
   - **Entonces** se rechaza con el aviso «El paciente ya está en esa jaula»

4. **Escenario**: Con alta
   - **Dada** una estancia cerrada
   - **Cuando** se intenta trasladar
   - **Entonces** se rechaza con el aviso «La hospitalización ya tiene alta»

---

### Casos límite

- Las mismas reglas de jaula del ingreso: activa, libre, de la sede, tamaño compatible y aislamiento si es infeccioso.
- Un caso marcado infeccioso no vuelve a no infeccioso en un traslado (se corrige en una versión futura).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE cerrar el tramo abierto con la hora actual y abrir uno nuevo con la tarifa y la categoría de impuesto vigentes de la jaula destino, las dos cosas a la vez, de modo que la estancia nunca quede sin tramo ni con dos.
- **FR-002**: El sistema DEBE validar la jaula destino con las reglas del ingreso (M2-012).
- **FR-003**: El sistema DEBE permitir marcar la estancia como infecciosa en el mismo traslado.
- **FR-004**: El sistema DEBE registrar el motivo del traslado.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Traslado**: Cierre de un tramo y apertura de otro.

### Reglas de negocio

- **BR-001**: Cada noche se cobra con la tarifa de la jaula donde durmió el paciente (M2-015).

## Requisitos no funcionales

- **NFR-001**: Atomicidad: nunca quedan dos tramos abiertos ni ninguno.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las estancias activas tiene exactamente un tramo abierto.
