# Especificación de funcionalidad: Consultar datos de plataforma

**Creado**: 2026-11-26  
**Feature**: M0-005 · **Módulo**: M0 · Plataforma (núcleo SaaS) · **Fase global**: 0  
**Caso de uso del diagrama**: «Consultar datos de plataforma» · **Tipo**: Consulta que este módulo ofrece a otros módulos  
**Actores**: Módulo M2 Agenda (consulta en nombre del administrador de clínica que está usando su pantalla; no tiene acceso propio), Pantallas de las apps de M1 a M4  
**Depende de**: [M0-004 Gestionar usuarios y roles](../../004-gestionar-usuarios-y-roles/1-functional/gestionar_usuarios_y_roles.md)  

## Resumen

Servicio de solo lectura que usan los demás módulos: la lista de usuarios por rol (M2 la usa para asignar horarios a los veterinarios), las sedes y los datos básicos de la clínica para mostrar en las apps.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Los módulos consultan el personal y las sedes (Prioridad: P1)

Como módulo de la plataforma, quiero consultar los usuarios por rol y las sedes de la clínica, para no duplicar esos datos.

**Por qué esta prioridad**: M2 necesita saber quiénes son los veterinarios para asignarles horario; las apps muestran el nombre de la sede activa.

**Prueba independiente**: Se puede consultar la lista de veterinarios como administrador de clínica y compararla con los usuarios creados.

**Escenarios de aceptación**:

1. **Escenario**: Veterinarios de una sede
   - **Dada** una clínica con tres veterinarios, dos en la sede A
   - **Cuando** M2, en nombre del administrador que usa su pantalla, pide los veterinarios de la sede A
   - **Entonces** recibe los dos veterinarios activos de la sede A

2. **Escenario**: Otra clínica
   - **Dado** un usuario de la clínica X
   - **Cuando** consulta usuarios
   - **Entonces** nunca recibe usuarios de otra clínica

3. **Escenario**: Datos de la clínica
   - **Dado** cualquier usuario autenticado
   - **Cuando** consulta los datos de la clínica
   - **Entonces** recibe nombre, NIT, zona horaria y plan

---

### Casos límite

- Si no se indica el rol, la consulta de usuarios se rechaza porque los datos no cumplen las reglas: no se entrega la lista completa por error.
- Los usuarios inactivos solo aparecen si se pide expresamente.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE ofrecer la lista de usuarios filtrada por rol (obligatorio), sede y estado, solo para el administrador de clínica. M2 la consulta con la sesión del administrador que está usando su pantalla; no tiene acceso propio.
- **FR-002**: El sistema DEBE ofrecer la lista de sedes, con su nombre, ciudad, dirección y teléfono (si lo tienen), y los datos de la clínica a cualquier usuario autenticado de la clínica.
- **FR-003**: El sistema NO DEBE incluir contraseñas, intentos fallidos ni datos de bloqueo en las respuestas.
- **FR-004**: El sistema DEBE entregar los datos con la forma acordada con los demás módulos.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Resumen de usuario**: Identidad, nombre, roles, sedes y tarjeta profesional.

### Reglas de negocio

- **BR-001**: Este servicio es de solo lectura; los datos se editan en M0-003 y M0-004.

### Integración con otros módulos

- **Ofrece** la consulta de datos de plataforma de M0 a M2-001 (Gestionar horarios de veterinarios) y a las pantallas de las apps de M1 a M4 (nombre de la clínica y lista de sedes).

## Requisitos no funcionales

- **NFR-001**: Rendimiento: la consulta responde de forma inmediata para quien la usa.
- **NFR-002**: Aislamiento por clínica: cada clínica solo ve sus propios datos.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las respuestas cumple lo acordado con los demás módulos.
- **SC-002**: El 0% de las consultas devuelve datos de otra clínica.
