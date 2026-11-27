# Especificación de funcionalidad: Gestionar sedes y datos de la clínica

**Creado**: 2026-11-26  
**Feature**: M0-003 · **Módulo**: M0 · Plataforma (núcleo SaaS) · **Fase global**: 0  
**Caso de uso del diagrama**: «Gestionar sedes y datos de la clínica» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Mi clínica y sedes  
**Depende de**: [M0-002 Registrar clínica y suscripción](../../002-registrar-clinica-y-suscripcion/1-functional/registrar_clinica_y_suscripcion.md)  

## Resumen

El administrador de la clínica actualiza los datos de su clínica (incluida la zona horaria) y crea, edita, desactiva o reactiva sedes dentro de los límites de su plan.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador gestiona las sedes (Prioridad: P1)

Como administrador de clínica, quiero crear y mantener las sedes, para organizar agenda, jaulas, caja e inventario por lugar.

**Por qué esta prioridad**: Casi todo lo operativo de M2, M3 y M4 ocurre en una sede.

**Prueba independiente**: Se puede crear una sede y verla en la lista de sedes que consultan los demás módulos.

**Escenarios de aceptación**:

1. **Escenario**: Crear sede
   - **Dada** una clínica con cupo en su plan
   - **Cuando** crea una sede con nombre único
   - **Entonces** la sede queda activa y disponible para asignar usuarios

2. **Escenario**: Límite del plan
   - **Dada** una clínica con plan Básico y 2 sedes activas
   - **Cuando** crea una tercera
   - **Entonces** se rechaza con el aviso «El plan de la clínica no permite más sedes o usuarios»

3. **Escenario**: Desactivar sede
   - **Dada** una sede activa
   - **Cuando** la desactiva
   - **Entonces** deja de aparecer en las listas operativas; sus datos históricos se conservan

4. **Escenario**: Reactivar sede
   - **Dada** una sede desactivada y una clínica con cupo en su plan
   - **Cuando** la reactiva
   - **Entonces** vuelve a quedar activa y disponible para asignar usuarios

5. **Escenario**: Reactivar sin cupo
   - **Dada** una clínica con plan Básico, 2 sedes activas y una desactivada
   - **Cuando** intenta reactivar la desactivada
   - **Entonces** se rechaza con el aviso «El plan de la clínica no permite más sedes o usuarios»

---

### Historia de usuario 2 - El administrador actualiza los datos de la clínica (Prioridad: P2)

Como administrador, quiero actualizar el nombre comercial, el contacto y la zona horaria, para que todos los módulos usen la hora local correcta.

**Por qué esta prioridad**: La zona horaria define recargos nocturnos, festivos, noches de hospitalización y recordatorios.

**Prueba independiente**: Se puede cambiar la zona horaria y verla en la siguiente sesión.

**Escenarios de aceptación**:

1. **Escenario**: Cambio de zona horaria
   - **Dada** una clínica en la hora de Colombia
   - **Cuando** la cambia a otra zona válida
   - **Entonces** la siguiente sesión y los avisos usan la nueva zona

2. **Escenario**: NIT no editable
   - **Dado** un administrador de clínica
   - **Cuando** intenta cambiar el NIT
   - **Entonces** el campo no existe en su pantalla; solo el superadministrador lo corrige

---

### Casos límite

- Desactivar una sede no desactiva usuarios, pero un usuario no puede quedar sin ninguna sede activa.
- Los nombres de sede se comparan sin distinguir mayúsculas.
- El cambio de zona horaria no reescribe datos ya guardados (todo se guarda con offset).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al administrador de clínica crear, editar, desactivar y reactivar sedes de su clínica.
- **FR-002**: El sistema DEBE validar el límite de sedes activas del plan al crear o reactivar.
- **FR-003**: El sistema DEBE impedir desactivar una sede si algún usuario quedaría sin sedes activas.
- **FR-004**: El sistema DEBE permitir editar nombre comercial, contacto y zona horaria de la clínica; razón social y NIT solo los cambia el superadministrador.
- **FR-005**: Toda operación exitosa deja quién la hizo y cuándo (hora de la base de datos).

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Sede**: Lugar físico con nombre único en la clínica y estado activo.

### Reglas de negocio

- **BR-001**: Una clínica conserva siempre al menos una sede activa.
- **BR-002**: Una sede nunca se borra.

## Requisitos no funcionales

- **NFR-001**: Aislamiento: un administrador solo ve y edita su clínica.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las sedes creadas aparece en la lista de sedes de M0-005.
- **SC-002**: El 0% de las operaciones deja una clínica sin sedes activas.
