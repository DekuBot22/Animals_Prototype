# Especificación de funcionalidad: Cancelar citas de mascota inactiva

**Creado**: 2026-11-26  
**Feature**: M2-011 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 3  
**Caso de uso del diagrama**: «Cancelar citas de mascota inactiva» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M1 Pacientes  
**Depende de**: [M2-007 Reprogramar o cancelar cita](../../007-reprogramar-o-cancelar-cita/1-functional/reprogramar_o_cancelar_cita.md), [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md), [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md)  

## Resumen

Al recibir el aviso de mascota inactivada (fallecimiento), cancela las citas futuras de la mascota, cancela sus avisos de vacuna pendientes y, si está hospitalizada, marca la estancia como "requiere alta" para que el veterinario la cierre.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Nada más se agenda ni se avisa para una mascota fallecida (Prioridad: P1)

Como clínica, quiero que al registrar un fallecimiento se cancele todo lo pendiente, para no causar dolor a la familia con avisos.

**Por qué esta prioridad**: Un recordatorio a la familia de una mascota fallecida es un error grave.

**Prueba independiente**: Se puede enviar un aviso de mascota inactivada de ejemplo y ver citas y avisos cancelados.

**Escenarios de aceptación**:

1. **Escenario**: Citas futuras
   - **Dadas** dos citas «Programada» de Luna
   - **Cuando** llega el aviso
   - **Entonces** ambas quedan «Cancelada» con motivo «mascota inactivada» y no se envían recordatorios

2. **Escenario**: Cita en sala
   - **Dada** una cita «En sala» de Luna
   - **Cuando** llega el aviso
   - **Entonces** queda «Cancelada» con motivo «mascota inactivada»

3. **Escenario**: Avisos
   - **Dado** un aviso de vacuna «Programado»
   - **Cuando** llega el aviso
   - **Entonces** queda «Cancelado»

4. **Escenario**: Aviso sin autorización
   - **Dado** un aviso de vacuna «Sin autorización»
   - **Cuando** llega el aviso
   - **Entonces** queda «Cancelado»

5. **Escenario**: Hospitalizada
   - **Dado** Luna hospitalizada
   - **Cuando** llega el aviso
   - **Entonces** la estancia queda con "requiere alta" destacado en el tablero (M2-013)

6. **Escenario**: Reenvío
   - **Dado** el aviso ya procesado
   - **Cuando** llega otra vez
   - **Entonces** no cambia nada

---

### Casos límite

- Se cancelan citas «Programada» y «En sala»; una «En atención» se deja para que la atención en curso (por ejemplo, una eutanasia) se finalice.
- El alta de la estancia la registra el veterinario (M2-015) para que se cobre.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de mascota inactivada.
- **FR-002**: El sistema DEBE cancelar las citas «Programada» y «En sala» de la mascota con motivo «mascota inactivada» y registrarlo en el historial.
- **FR-003**: El sistema DEBE cancelar los avisos de vacuna «Programado» o «Sin autorización» de la mascota.
- **FR-004**: El sistema DEBE marcar "requiere alta" la hospitalización activa de la mascota, si existe.
- **FR-005**: Si el mismo aviso llega más de una vez, el resultado DEBE ser el mismo que si hubiera llegado una sola vez.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Cancelación por inactivación**: Efecto del fallecimiento en agenda, avisos y estancias.

### Reglas de negocio

- **BR-001**: M2 nunca reactiva lo que canceló por este aviso.

### Integración con otros módulos

- **Reacciona** al aviso de mascota inactivada, que envía M1-005 (Registrar fallecimiento).

## Requisitos no funcionales

- **NFR-001**: El aviso se atiende en pocos segundos.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de las mascotas fallecidas recibe recordatorios después de procesado el aviso.
