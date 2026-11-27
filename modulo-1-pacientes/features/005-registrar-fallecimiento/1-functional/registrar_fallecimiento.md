# Especificación de funcionalidad: Registrar fallecimiento

**Creado**: 2026-11-26  
**Feature**: M1-005 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 1  
**Caso de uso del diagrama**: «Registrar fallecimiento» · **Tipo**: Extensión «extend» de otro caso de uso (solo cuando se cumple su condición)  
**Extiende «extend» a**: [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md)  
**Actores**: Recepcionista, Veterinario  
**Pantalla**: Ficha de la mascota · Registrar fallecimiento  
**Depende de**: [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md)  

## Resumen

Extiende "Gestionar mascotas" cuando la mascota fallece: la marca «Fallecida» de forma irreversible y envía el aviso de mascota inactivada para que M2 cancele sus citas y recordatorios.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Se registra el fallecimiento (Prioridad: P1)

Como recepcionista o veterinario, quiero registrar que una mascota falleció, para que no se le agenden citas ni se envíen recordatorios al tutor.

**Por qué esta prioridad**: Un recordatorio de vacuna a la familia de una mascota fallecida es un error muy doloroso.

**Prueba independiente**: Se puede registrar el fallecimiento y comprobar que M2 cancela las citas futuras.

**Escenarios de aceptación**:

1. **Escenario**: Registro
   - **Dada** una mascota «Activa» con una cita futura
   - **Cuando** se registra su fallecimiento con fecha de ayer
   - **Entonces** queda «Fallecida», se envía el aviso de mascota inactivada y M2 cancela la cita (M2-011)

2. **Escenario**: Fecha imposible
   - **Dada** una mascota nacida en 2024
   - **Cuando** se registra fallecimiento con fecha de 2023
   - **Entonces** se rechaza con el aviso «La fecha debe estar entre el nacimiento y hoy»

3. **Escenario**: Doble registro
   - **Dada** una mascota ya «Fallecida»
   - **Cuando** se intenta registrar otra vez
   - **Entonces** se rechaza con el aviso «La mascota está registrada como fallecida» y no se envía otro aviso

---

### Casos límite

- Una atención en borrador de la mascota (por ejemplo, una eutanasia) se puede finalizar después del registro; lo que se bloquea es iniciar atenciones nuevas.
- Si la mascota está hospitalizada, M2 la marca "requiere alta" y el veterinario debe registrar el alta con motivo fallecimiento para que se cobre la estancia.
- No hay "deshacer": un error se corrige con soporte (fuera de alcance de la versión 1).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir a recepcionista y veterinario registrar el fallecimiento con fecha (entre el nacimiento y hoy) y causa opcional.
- **FR-002**: El sistema DEBE cambiar el estado a «Fallecida» y enviar el aviso de mascota inactivada junto con el cambio.
- **FR-003**: El sistema DEBE rechazar un segundo registro sobre una mascota ya fallecida.
- **FR-004**: El sistema DEBE registrar quién y cuándo hizo el registro.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Fallecimiento**: Fecha, causa y responsable del registro.

### Reglas de negocio

- **BR-001**: El fallecimiento es irreversible en la versión 1.
- **BR-002**: Una mascota fallecida conserva su historia clínica completa y consultable.

### Integración con otros módulos

- **Avisa** a otros módulos (el aviso de mascota inactivada) cuando: Se registra el fallecimiento de una mascota. Lo reciben M2-011 (Cancelar citas de mascota inactiva).

## Requisitos no funcionales

- **NFR-001**: Confiabilidad: el aviso sale si y solo si el cambio se guardó.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los fallecimientos registrados envía exactamente un aviso de mascota inactivada.
- **SC-002**: El 0% de las mascotas fallecidas recibe citas nuevas.
