# Especificación de funcionalidad: Registrar clínica y suscripción

**Creado**: 2026-11-26  
**Feature**: M0-002 · **Módulo**: M0 · Plataforma (núcleo SaaS) · **Fase global**: 0  
**Caso de uso del diagrama**: «Registrar clínica y suscripción» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Superadministrador SaaS  
**Pantalla**: Clínicas suscritas  
**Depende de**: [M0-001 Iniciar sesión](../../001-iniciar-sesion/1-functional/iniciar_sesion.md)  

## Resumen

El superadministrador da de alta una clínica con su plan, su primera sede y su primer administrador, y puede suspenderla, reactivarla o cambiarle el plan.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El superadministrador registra una clínica (Prioridad: P1)

Como superadministrador, quiero registrar una clínica con su plan, su primera sede y su primer administrador, para que pueda empezar a usar la plataforma.

**Por qué esta prioridad**: Sin clínica no hay tenant donde guardar ningún dato.

**Prueba independiente**: Se puede registrar una clínica y comprobar que su administrador inicia sesión con la contraseña temporal entregada.

**Escenarios de aceptación**:

1. **Escenario**: Registro completo
   - **Dado** un NIT que no existe
   - **Cuando** el superadministrador registra la clínica con su sede y su administrador
   - **Entonces** se crean la clínica, su primera sede y su administrador a la vez (si algo falla no se crea nada) y se entrega la contraseña temporal una única vez

2. **Escenario**: Registro sin zona horaria
   - **Dado** un NIT que no existe
   - **Cuando** el superadministrador registra la clínica sin indicar zona horaria
   - **Entonces** la clínica queda con la hora de Colombia

3. **Escenario**: NIT repetido
   - **Dada** una clínica con el mismo NIT
   - **Cuando** se intenta registrar otra
   - **Entonces** se rechaza con el aviso «Ya existe una clínica con ese NIT» sin crear nada

4. **Escenario**: Correo del administrador repetido
   - **Dado** un usuario con ese correo
   - **Cuando** se registra la clínica
   - **Entonces** se rechaza con el aviso «Ya existe un usuario con ese correo» sin crear nada

---

### Historia de usuario 2 - El superadministrador suspende, reactiva o cambia el plan (Prioridad: P2)

Como superadministrador, quiero suspender o reactivar una clínica y cambiar su plan, para gestionar la suscripción.

**Por qué esta prioridad**: Una clínica que no paga debe dejar de entrar sin perder sus datos.

**Prueba independiente**: Se puede suspender una clínica y verificar que sus usuarios ya no inician sesión.

**Escenarios de aceptación**:

1. **Escenario**: Suspensión
   - **Dada** una clínica activa
   - **Cuando** se suspende con un motivo
   - **Entonces** sus usuarios no inician sesión y sus datos se conservan

2. **Escenario**: Reactivación
   - **Dada** una clínica suspendida
   - **Cuando** el superadministrador la reactiva
   - **Entonces** sus usuarios vuelven a iniciar sesión y sus datos siguen como estaban

3. **Escenario**: Bajar de plan con exceso de sedes
   - **Dada** una clínica con plan Pro y 4 sedes
   - **Cuando** se cambia al plan Básico (máximo 2 sedes)
   - **Entonces** se rechaza con el aviso «El plan de la clínica no permite más sedes o usuarios»

4. **Escenario**: Bajar de plan con exceso de usuarios
   - **Dada** una clínica con plan Pro y 12 usuarios activos
   - **Cuando** se cambia al plan Básico (máximo 10 usuarios activos)
   - **Entonces** se rechaza con el aviso «El plan de la clínica no permite más sedes o usuarios»

---

### Casos límite

- El NIT se normaliza (sin puntos, espacios ni guion del dígito de verificación) antes de comparar.
- Suspender no invalida las sesiones vigentes; dejan de emitirse nuevas.
- Una clínica nunca se borra.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir solo al superadministrador registrar clínicas, con razón social, nombre comercial, NIT, plan, primera sede y primer administrador. La zona horaria es opcional: si no se indica, queda la hora de Colombia.
- **FR-002**: El sistema DEBE crear clínica, sede y administrador de forma atómica y entregar la contraseña temporal una sola vez en la respuesta.
- **FR-003**: El sistema DEBE rechazar un NIT o un correo ya registrados.
- **FR-004**: El sistema DEBE permitir suspender (con motivo) y reactivar una clínica.
- **FR-005**: El sistema DEBE permitir cambiar el plan validando que la clínica no supere los límites del plan nuevo (Básico: 2 sedes y 10 usuarios activos; Pro: 10 sedes y 50 usuarios activos).
- **FR-006**: El sistema DEBE validar que la zona horaria indicada exista.
- **FR-007**: Toda operación exitosa deja quién la hizo y cuándo (hora de la base de datos).

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Clínica**: Cliente del servicio, con datos legales, zona horaria, plan y estado.
- **Plan de suscripción**: Límites de sedes y usuarios activos.

### Reglas de negocio

- **BR-001**: Toda clínica nace «Activa», con al menos una sede y un administrador.
- **BR-002**: Los límites del plan se validan al crear sedes o usuarios (M0-003, M0-004).

## Requisitos no funcionales

- **NFR-001**: Atomicidad: el registro crea todo o nada.
- **NFR-002**: Seguridad: la contraseña temporal no se guarda en texto plano ni se vuelve a mostrar.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los registros válidos deja una clínica cuyo administrador inicia sesión.
- **SC-002**: El 0% de los registros con NIT o correo duplicado deja datos a medias.
- **SC-003**: El 100% de los usuarios de una clínica suspendida es rechazado al iniciar sesión.
