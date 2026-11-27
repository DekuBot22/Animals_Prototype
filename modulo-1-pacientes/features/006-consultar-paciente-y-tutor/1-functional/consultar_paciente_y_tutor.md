# Especificación de funcionalidad: Consultar paciente y tutor

**Creado**: 2026-11-26  
**Feature**: M1-006 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 1  
**Caso de uso del diagrama**: «Consultar paciente y tutor» · **Tipo**: Consulta que este módulo ofrece a otros módulos  
**Actores**: «módulo» M2 Agenda, «módulo» M3 Facturación  
**Depende de**: [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md)  

## Resumen

Servicio de solo lectura con el que M2 (agendar, llegada, hospitalizar) y M3 (facturar) obtienen los datos del paciente, sus alertas y los datos de contacto y facturación del tutor. También lo usan las pantallas de M1.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Otros módulos buscan y consultan pacientes (Prioridad: P1)

Como módulo de la plataforma, quiero buscar pacientes y consultar su ficha y su tutor, para no copiar datos clínicos ni personales.

**Por qué esta prioridad**: M2 y M3 necesitan el paciente en el momento, con su estado y sus alertas al día.

**Prueba independiente**: Se puede buscar una mascota por documento del tutor desde M2 y obtener su ficha con alertas.

**Escenarios de aceptación**:

1. **Escenario**: Búsqueda
   - **Dado** Luna (tutor Ana Pérez, CC 1082345678)
   - **Cuando** M2 busca «10823»
   - **Entonces** recibe Luna con su tutor

2. **Escenario**: Ficha con alertas
   - **Dado** Luna tiene alergia a penicilina
   - **Cuando** M2 consulta la ficha de la mascota
   - **Entonces** la respuesta incluye la alerta

3. **Escenario**: Mascota de otra clínica
   - **Dada** una mascota de otra clínica
   - **Cuando** se consulta
   - **Entonces** responde «La mascota no existe en la clínica», como si no existiera

4. **Escenario**: Datos de facturación
   - **Dado** M3 va a facturar
   - **Cuando** consulta los datos del tutor
   - **Entonces** recibe documento, dirección y correo vigentes

---

### Casos límite

- Las mascotas «Fallecida» aparecen en la búsqueda con su estado (M2 decide no agendarlas).
- La búsqueda devuelve como máximo 100 resultados por página.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE ofrecer la consulta de paciente y tutor de M1 a recepcionista, veterinario, cajero y administrador de clínica.
- **FR-002**: El sistema DEBE buscar por nombre de mascota, nombre o documento del tutor, microchip o número de historia, sin distinguir tildes ni mayúsculas.
- **FR-003**: El sistema DEBE incluir estado y alertas de la mascota en la ficha.
- **FR-004**: El sistema NO DEBE exponer datos clínicos (atenciones, diagnósticos) en este servicio.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Ficha resumida del paciente**: Mascota + tutor + alertas, de solo lectura.

### Reglas de negocio

- **BR-001**: Los demás módulos guardan solo una copia mínima (nombre, documento) en el momento de usarla; la fuente de verdad sigue en M1.

### Integración con otros módulos

- **Ofrece** la consulta de paciente y tutor de M1 a M2-003 (Consultar paciente y tutor (M1)), M3-009 (Consultar paciente y tutor (M1)) y a las pantallas de la app de M1.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: las consultas de paciente y tutor se sienten inmediatas para quien las usa.
- **NFR-002**: Compatibilidad: agregar información a la consulta no afecta a los módulos que ya la usan; quitarla exige una versión nueva del servicio.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las respuestas cumple la consulta de paciente y tutor de M1.
- **SC-002**: El 0% de las consultas expone datos de otra clínica.
