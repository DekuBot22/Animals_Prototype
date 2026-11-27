# Especificación de funcionalidad: Consultar paciente y tutor (M1)

**Creado**: 2026-11-26  
**Feature**: M3-009 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 2  
**Caso de uso del diagrama**: «Consultar paciente y tutor (M1)» · **Tipo**: Consulta que este módulo le hace a otro módulo  
**Actores**: «módulo» M1 Pacientes  

## Resumen

Consulta que hace M3 a M1 (la consulta de paciente y tutor de M1) para traer los datos vigentes del tutor (documento, dirección, ciudad y correo) en el momento de facturar a su nombre.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La factura usa los datos vigentes del tutor (Prioridad: P1)

Como cajero, quiero que la factura tome los datos actuales del tutor, para no facturar con una dirección o un correo viejos.

**Por qué esta prioridad**: Los cargos traen el documento del momento; la dirección y el correo se toman al facturar.

**Prueba independiente**: Se puede facturar con un stub de M1 y ver sus datos en la factura.

**Escenarios de aceptación**:

1. **Escenario**: Datos
   - **Dado** M1 responde el tutor con correo y dirección
   - **Cuando** se factura a nombre del tutor
   - **Entonces** la factura copia esos datos

2. **Escenario**: No existe
   - **Dado** M1 responde «El tutor no existe en la clínica»
   - **Cuando** se factura
   - **Entonces** se rechaza con el aviso «El tutor no existe en la clínica»

3. **Escenario**: M1 caído
   - **Dado** M1 no responde
   - **Cuando** se factura
   - **Entonces** responde «Pacientes no respondió a tiempo. Intente de nuevo en unos segundos» y no se emite nada

---

### Casos límite

- No se usan datos supuestos si M1 no responde; el cajero reintenta.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE consultar a M1 (la consulta de paciente y tutor de M1) los datos del tutor en nombre del usuario, con espera limitada y protección ante caídas repetidas.
- **FR-002**: El sistema DEBE ofrecer a la pantalla de facturación los datos del tutor.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Datos del adquiriente**: Tutor según la consulta de paciente y tutor de M1.

### Reglas de negocio

- **BR-001**: M1 es el dueño de los datos del tutor; la factura guarda una copia al emitirse.

### Integración con otros módulos

- **Consulta** a Pacientes (M1) los datos de la mascota y de su tutor, que ofrece M1-006 (Consultar paciente y tutor), en nombre del usuario que está usando la pantalla.

## Requisitos no funcionales

- **NFR-001**: Resiliencia: si M1 no responde, el cajero no queda esperando.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las respuestas de M1 se traduce según el contrato.
