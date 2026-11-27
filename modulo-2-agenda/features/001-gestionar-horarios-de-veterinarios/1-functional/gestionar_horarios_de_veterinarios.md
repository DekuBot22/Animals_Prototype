# Especificación de funcionalidad: Gestionar horarios de veterinarios

**Creado**: 2026-11-26  
**Feature**: M2-001 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 1  
**Caso de uso del diagrama**: «Gestionar horarios de veterinarios» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Horarios de veterinarios  

## Resumen

El administrador define las franjas semanales de cada veterinario por sede y registra bloqueos (vacaciones, permisos). Los veterinarios y las sedes vienen de M0; M2 guarda una copia mínima para agendar sin llamar a M0 y para los mensajes de recordatorio, que no pueden consultar a otro módulo.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador define las franjas de cada veterinario (Prioridad: P1)

Como administrador de clínica, quiero definir en qué días, horas y sedes atiende cada veterinario, para que la recepción solo agende en espacios reales.

**Por qué esta prioridad**: Sin franjas no hay espacios para agendar (M2-005).

**Prueba independiente**: Se puede definir una franja y verla como disponibilidad en la pantalla de agendar.

**Escenarios de aceptación**:

1. **Escenario**: Franjas por sede
   - **Dada** la Dra. Gómez activa en M0 con las sedes A y B
   - **Cuando** define lunes a viernes 08:00–12:00 en A y 14:00–18:00 en B
   - **Entonces** quedan guardadas y la recepción ve sus espacios en cada sede

2. **Escenario**: Franja superpuesta
   - **Dada** una franja del lunes 08:00–12:00 en A
   - **Cuando** agrega el lunes 11:00–13:00 en B
   - **Entonces** se rechaza con el aviso «El veterinario ya tiene una franja que se cruza con esa (en esta u otra sede)»: un veterinario no está en dos sedes a la vez

3. **Escenario**: Veterinario retirado
   - **Dado** un veterinario con franjas que fue desactivado en M0
   - **Cuando** el administrador abre la pantalla
   - **Entonces** aparece marcado "inactivo en M0" para que elimine sus franjas

4. **Escenario**: M0 no responde
   - **Dado** que M0 está caído
   - **Cuando** el administrador abre la pantalla
   - **Entonces** se muestra la copia guardada con un aviso de que son datos guardados y no se pueden guardar cambios en las franjas hasta que M0 vuelva

---

### Historia de usuario 2 - El administrador bloquea la agenda (Prioridad: P2)

Como administrador, quiero bloquear la agenda de un veterinario por vacaciones o permisos, para que no se le asignen citas.

**Por qué esta prioridad**: Una cita con un veterinario ausente es una mala experiencia para el tutor.

**Prueba independiente**: Se puede bloquear un rango y comprobar que no se ofrecen espacios en él.

**Escenarios de aceptación**:

1. **Escenario**: Bloqueo
   - **Dado** el Dr. Ruiz sin citas del 20 al 27
   - **Cuando** se registran vacaciones en ese rango
   - **Entonces** no se ofrecen espacios suyos en esas fechas

2. **Escenario**: Citas en el rango
   - **Dadas** dos citas programadas del Dr. Ruiz el 21
   - **Cuando** se intenta bloquear del 20 al 27
   - **Entonces** se rechaza con el aviso «Hay citas activas en ese rango; reprográmelas antes de bloquear» y la lista de citas para reprogramarlas (M2-007)

3. **Escenario**: Quitar un bloqueo
   - **Dadas** unas vacaciones del Dr. Ruiz registradas del 20 al 27
   - **Cuando** el administrador elimina el bloqueo
   - **Entonces** vuelven a ofrecerse espacios suyos en esas fechas

---

### Historia de usuario 3 - M2 conserva los datos de la clínica y de las sedes (Prioridad: P2)

Como administrador, quiero que M2 tenga al día el nombre de la clínica y las sedes, para que los recordatorios digan a dónde ir.

**Por qué esta prioridad**: El proceso de recordatorios (M2-017) no puede llamar a M0.

**Prueba independiente**: Se puede cambiar el nombre comercial en M0, abrir esta pantalla y ver el nombre nuevo en un recordatorio.

**Escenarios de aceptación**:

1. **Escenario**: Sincronización
   - **Dado** que la clínica cambió su nombre comercial en M0
   - **Cuando** el administrador abre la pantalla de horarios
   - **Entonces** M2 actualiza su copia y los siguientes recordatorios usan el nombre nuevo

---

### Casos límite

- Las franjas van de 00:00 a 24:00 en múltiplos de 15 minutos y no cruzan la medianoche (una guardia nocturna son dos franjas).
- Cambiar las franjas no mueve citas: la respuesta lista las citas que quedaron fuera de horario para reprogramarlas.
- Las urgencias no dependen del horario (M2-005).
- El nombre del veterinario se actualiza en la copia cada vez que se sincroniza con M0.
- Si un veterinario queda inactivo en M0 y tiene citas programadas, esas citas no se cancelan solas: la agenda lo muestra como inactivo y la recepción reasigna o cancela cada cita (M2-007).
- Una cita activa es la que está «Programada», «En sala» o «En atención», incluidas las urgencias.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE listar al administrador de clínica los veterinarios activos de la plataforma (M0) con sus franjas, marcando los que tienen franjas pero ya no están activos en M0; si M0 no responde, DEBE mostrar la copia guardada indicando que es una copia.
- **FR-002**: El sistema DEBE reemplazar las franjas semanales de un veterinario (sede, día, hora de inicio y de fin), validando que esté activo en M0, que cada sede esté entre sus sedes en M0 y que sus franjas no se crucen, ni siquiera entre sedes; mientras M0 no responda, no se guardan cambios.
- **FR-003**: El sistema DEBE registrar y eliminar bloqueos con inicio menor que fin, rechazando un bloqueo que cubra citas activas.
- **FR-004**: El sistema DEBE sincronizar la copia de la clínica (nombre comercial, zona horaria) y de las sedes (nombre, dirección, teléfono, activa) desde la plataforma (M0).
- **FR-005**: El sistema DEBE ofrecer a recepción y veterinarios la lista de veterinarios con franjas en la sede activa, sin llamar a M0.
- **FR-006**: Después de reemplazar franjas, el sistema DEBE devolver las citas programadas que quedaron fuera de horario.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Agenda del veterinario**: Copia mínima del usuario de M0 más sus franjas.
- **Franja**: Día de la semana, horas y sede.
- **Bloqueo**: Rango sin atención con su motivo.
- **Datos de clínica y sede**: Copias de M0 para validar y para los mensajes.

### Reglas de negocio

- **BR-001**: M0 es el dueño de usuarios y sedes; M2 solo guarda la copia mínima que necesita.
- **BR-002**: Solo se agenda a un veterinario con franjas en la sede (M2-005).

### Integración con otros módulos

- **Consulta** a Plataforma (M0) los datos de la clínica, sus sedes y sus usuarios, que ofrece M0-005 (Consultar datos de plataforma), en nombre del usuario que está usando la pantalla.

## Requisitos no funcionales

- **NFR-001**: Resiliencia: si M0 no responde, la agenda sigue funcionando con la copia guardada; solo se bloquea la edición de franjas.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de los veterinarios queda con franjas que se cruzan.
- **SC-002**: El 100% de las citas nuevas cae dentro de una franja y fuera de los bloqueos.
