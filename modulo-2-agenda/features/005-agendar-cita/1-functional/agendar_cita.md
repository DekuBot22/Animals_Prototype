# Especificación de funcionalidad: Agendar cita

**Creado**: 2026-11-26  
**Feature**: M2-005 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 2  
**Caso de uso del diagrama**: «Agendar cita» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Recepcionista, Veterinario, Administrador de clínica  
**Pantalla**: Agendar cita  
**Depende de**: [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md), [M2-003 Consultar paciente y tutor (M1)](../../003-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md), [M2-004 Consultar catálogo de servicios (M1)](../../004-consultar-catalogo-de-servicios-m1/1-functional/consultar_catalogo_de_servicios_m1.md)  

## Resumen

La recepcionista agenda una cita para una mascota activa con un servicio agendable y un veterinario, en un espacio libre de su horario; la duración sale del catálogo de M1. Una urgencia es una cita inmediata que entra directo a la sala de espera sin validar horario; la registran la recepción, el veterinario o el administrador. «include» M2-003 y M2-004.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La recepcionista agenda en un espacio libre (Prioridad: P1)

Como recepcionista, quiero ver los espacios libres y agendar una cita, para que el tutor sepa cuándo venir.

**Por qué esta prioridad**: La agenda es la puerta de entrada de casi toda la operación.

**Prueba independiente**: Se puede consultar disponibilidad, agendar y ver la cita en la agenda (M2-006).

**Escenarios de aceptación**:

1. **Escenario**: Espacios
   - **Dada** la Dra. Gómez con franja 08:00–12:00 y una cita 09:00–09:30
   - **Cuando** se pide disponibilidad de una consulta de 30 minutos
   - **Entonces** se ofrecen inicios cada 15 minutos que no se cruzan con 09:00–09:30

2. **Escenario**: Agendar
   - **Dado** un espacio libre a las 10:00
   - **Cuando** agenda a Luna con la Dra. Gómez
   - **Entonces** la cita queda «Programada» de 10:00 a 10:30 con la copia de Luna, sus alertas y el contacto del tutor

3. **Escenario**: Doble reserva
   - **Dadas** dos recepcionistas que eligen el mismo espacio a la vez
   - **Cuando** ambas confirman
   - **Entonces** una queda agendada y la otra recibe «El veterinario ya tiene una cita que se cruza con ese espacio»

4. **Escenario**: Fuera de horario
   - **Dada** la Dra. Gómez, que no atiende los sábados
   - **Cuando** se agenda un sábado
   - **Entonces** se rechaza con el aviso «El espacio está fuera del horario del veterinario o dentro de un bloqueo»

5. **Escenario**: Mascota fallecida
   - **Dada** una mascota registrada como fallecida en M1
   - **Cuando** se intenta agendar
   - **Entonces** se rechaza con el aviso «La mascota está registrada como fallecida»

---

### Historia de usuario 2 - La recepcionista registra una urgencia (Prioridad: P1)

Como recepcionista o veterinario, quiero registrar una urgencia de inmediato, para que un veterinario la atienda primero.

**Por qué esta prioridad**: En urgencias cada minuto cuenta y no hay espacio que buscar.

**Prueba independiente**: Se puede registrar una urgencia y verla de primera en la sala de espera (M2-009).

**Escenarios de aceptación**:

1. **Escenario**: Urgencia
   - **Dada** una mascota que llega grave
   - **Cuando** la recepcionista registra la urgencia con el motivo
   - **Entonces** se crea una cita de urgencia que queda «En sala», sin veterinario obligatorio, de primera en la sala de espera

2. **Escenario**: M1 caído
   - **Dado** que M1 no responde
   - **Cuando** se registra la urgencia
   - **Entonces** se informa «Pacientes no respondió a tiempo. Intente de nuevo en unos segundos»; el veterinario atiende y la registra cuando M1 vuelva

---

### Historia de usuario 3 - Validaciones de la cita (Prioridad: P2)

Como recepcionista, quiero que el sistema me impida agendar citas imposibles, para no cometer errores.

**Por qué esta prioridad**: Una cita mal agendada se descubre cuando el tutor ya llegó.

**Prueba independiente**: Se puede intentar cada caso inválido y ver su rechazo.

**Escenarios de aceptación**:

1. **Escenario**: Servicio no agendable
   - **Dado** un servicio que no se puede agendar
   - **Cuando** se agenda
   - **Entonces** se rechaza con el aviso «El servicio no se puede agendar»

2. **Escenario**: En el pasado
   - **Dado** que son las 11:00
   - **Cuando** se agenda a las 10:00 de hoy
   - **Entonces** se rechaza con el aviso «No se agenda en una hora que ya pasó»

3. **Escenario**: Mascota ocupada
   - **Dado** Luna con cita a las 10:00 con otro veterinario
   - **Cuando** se agenda a Luna a las 10:15
   - **Entonces** se rechaza con el aviso «La mascota ya tiene una cita que se cruza con ese espacio»

4. **Escenario**: La cita no cabe
   - **Dada** la Dra. Gómez con franja 08:00–12:00
   - **Cuando** se agenda una consulta de 30 minutos a las 11:45
   - **Entonces** se rechaza con el aviso «El espacio está fuera del horario del veterinario o dentro de un bloqueo»: la cita debe caber completa en el horario

5. **Escenario**: Franjas seguidas
   - **Dada** la Dra. Gómez con franjas 08:00–12:00 y 12:00–14:00 en la misma sede
   - **Cuando** se agenda una consulta de 30 minutos a las 11:45
   - **Entonces** la cita queda «Programada» de 11:45 a 12:15, porque las dos franjas cuentan como una sola

---

### Casos límite

- Los espacios se ofrecen cada 15 minutos y duran lo que dice el servicio.
- Las urgencias no ocupan la agenda del veterinario: pueden coexistir con citas programadas.
- Una cita debe caber completa en el horario del veterinario: dos franjas seguidas de la misma sede (por ejemplo 08:00–12:00 y 12:00–14:00) cuentan como una sola.
- La copia de alertas y contacto se toma al agendar; M2-018 mantiene al día el contacto y la autorización.
- Desde esta pantalla se enlaza a M1 para registrar un tutor o una mascota nuevos (navegación, no llamada).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE calcular los espacios libres de un servicio en una fecha y sede (veterinario opcional) a partir del horario del veterinario, quitando los bloqueos y las citas activas (M2-001), sin ofrecer espacios pasados.
- **FR-002**: El sistema DEBE crear la cita «Programada» validando que la mascota esté activa (M2-003), que el servicio sea agendable y su duración (M2-004), que el veterinario tenga franja en la sede, que la cita quepa completa en su horario (dos franjas seguidas cuentan como una) y fuera de bloqueos, y que no se cruce con otras citas del veterinario ni de la mascota.
- **FR-003**: El sistema DEBE registrar las urgencias como citas inmediatas que quedan «En sala», con inicio en el momento del registro, sin validar horario, y permitirlo a la recepción, al veterinario y al administrador de clínica.
- **FR-004**: El sistema DEBE copiar en la cita mascota, alertas, tutor, contacto, autorización de recordatorios, servicio, duración y zona horaria de la clínica.
- **FR-005**: El sistema DEBE impedir dobles reservas aun cuando dos personas agenden a la vez.
- **FR-006**: El sistema DEBE auditar quién agendó.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Cita**: Reserva de tiempo de un veterinario para una mascota, o urgencia inmediata.
- **Espacio disponible**: Inicio y fin libres de un veterinario.

### Reglas de negocio

- **BR-001**: Una urgencia es una cita inmediata, distinta de las citas programadas.
- **BR-002**: No se agenda fuera del horario del veterinario ni en doble turno.
- **BR-003**: La duración de la cita sale del catálogo de servicios de M1; M2 no guarda precios.

## Requisitos no funcionales

- **NFR-001**: Concurrencia: el sistema garantiza que no haya cruces aun cuando dos personas agenden a la vez.
- **NFR-002**: Rendimiento: la consulta de espacios libres responde con rapidez, incluida la consulta a M1.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de los veterinarios tiene dos citas programadas que se cruzan.
- **SC-002**: El 100% de las urgencias aparece de primera en la sala de espera.
