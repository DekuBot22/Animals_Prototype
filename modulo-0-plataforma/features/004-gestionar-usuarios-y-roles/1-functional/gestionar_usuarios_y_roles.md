# Especificación de funcionalidad: Gestionar usuarios y roles

**Creado**: 2026-11-26  
**Feature**: M0-004 · **Módulo**: M0 · Plataforma (núcleo SaaS) · **Fase global**: 0  
**Caso de uso del diagrama**: «Gestionar usuarios y roles» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Usuarios y roles  
**Depende de**: [M0-003 Gestionar sedes y datos de la clínica](../../003-gestionar-sedes-y-datos-de-la-clinica/1-functional/gestionar_sedes_y_datos_de_la_clinica.md)  

## Resumen

El administrador crea los usuarios de su clínica, les asigna roles y sedes, los desactiva o reactiva y restablece su contraseña.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador crea y edita usuarios (Prioridad: P1)

Como administrador de clínica, quiero crear usuarios con sus roles y sedes, para que cada persona vea solo lo que le corresponde.

**Por qué esta prioridad**: Los roles deciden qué puede hacer cada persona en M1–M4.

**Prueba independiente**: Se puede crear un veterinario y comprobar que inicia sesión y su sesión trae el rol y la tarjeta profesional.

**Escenarios de aceptación**:

1. **Escenario**: Crear veterinario
   - **Dada** una clínica con cupo de usuarios
   - **Cuando** crea un usuario con rol veterinario, tarjeta profesional y una sede
   - **Entonces** el usuario queda activo con contraseña temporal y aparece en la lista de veterinarios que consultan los demás módulos

2. **Escenario**: Límite de usuarios del plan
   - **Dada** una clínica con plan Básico y 10 usuarios activos
   - **Cuando** crea un usuario más
   - **Entonces** se rechaza con el aviso «El plan de la clínica no permite más sedes o usuarios»

3. **Escenario**: Veterinario sin tarjeta
   - **Dado** un formulario con rol veterinario
   - **Cuando** se envía sin tarjeta profesional
   - **Entonces** se rechaza con el aviso «Un veterinario necesita tarjeta profesional»

4. **Escenario**: Varios roles
   - **Dada** una clínica pequeña
   - **Cuando** asigna recepcionista y cajero a la misma persona
   - **Entonces** su sesión trae ambos roles

---

### Historia de usuario 2 - El administrador desactiva usuarios y restablece contraseñas (Prioridad: P2)

Como administrador, quiero desactivar a quien ya no trabaja y restablecer contraseñas olvidadas, para mantener la clínica segura.

**Por qué esta prioridad**: Un exempleado no debe seguir entrando.

**Prueba independiente**: Se puede desactivar un usuario y comprobar que su siguiente inicio de sesión falla.

**Escenarios de aceptación**:

1. **Escenario**: Desactivar
   - **Dado** un usuario activo
   - **Cuando** el administrador lo desactiva
   - **Entonces** su siguiente inicio de sesión responde «El usuario está desactivado»

2. **Escenario**: Último administrador
   - **Dada** una clínica con un solo administrador activo
   - **Cuando** se le quita el rol o se desactiva
   - **Entonces** se rechaza con el aviso «La clínica debe conservar al menos un administrador activo»

3. **Escenario**: Restablecer contraseña
   - **Dado** un usuario activo que olvidó su contraseña
   - **Cuando** el administrador la restablece
   - **Entonces** el usuario queda con una contraseña temporal, que se muestra una sola vez, y debe cambiarla al entrar

---

### Casos límite

- El correo es único en toda la plataforma (un usuario pertenece a una sola clínica).
- Un usuario necesita al menos un rol y al menos una sede activa.
- Reactivar un usuario cuenta contra el límite del plan.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al administrador de clínica crear, editar, desactivar y reactivar usuarios de su clínica.
- **FR-002**: El sistema DEBE exigir al menos un rol de administrador de clínica, recepcionista, veterinario, cajero o auxiliar de farmacia (nunca superadministrador) y al menos una sede activa.
- **FR-003**: El sistema DEBE exigir tarjeta profesional a los usuarios con rol veterinario.
- **FR-004**: El sistema DEBE impedir que la clínica se quede sin administradores activos.
- **FR-005**: El sistema DEBE validar el límite de usuarios activos del plan al crear o reactivar.
- **FR-006**: El sistema DEBE restablecer la contraseña generando una temporal que se muestra una sola vez y obliga a cambiarla.
- **FR-007**: Toda operación exitosa deja quién la hizo y cuándo (hora de la base de datos).

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Usuario**: Persona con roles, sedes, estado y, si es veterinario, tarjeta profesional.

### Reglas de negocio

- **BR-001**: Los cambios de roles y sedes aplican desde la siguiente sesión (máximo 60 minutos).
- **BR-002**: Un usuario nunca se borra; se desactiva.

## Requisitos no funcionales

- **NFR-001**: Seguridad: ninguna respuesta incluye el hash de la contraseña.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los usuarios creados inicia sesión con su contraseña temporal.
- **SC-002**: El 0% de las operaciones deja una clínica sin administrador activo.
