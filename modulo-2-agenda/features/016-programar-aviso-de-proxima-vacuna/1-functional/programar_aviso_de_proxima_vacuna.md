# Especificación de funcionalidad: Programar aviso de próxima vacuna

**Creado**: 2026-11-26  
**Feature**: M2-016 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 3  
**Caso de uso del diagrama**: «Programar aviso de próxima vacuna» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M1 Pacientes  

## Resumen

Al recibir el aviso de vacuna aplicada con próxima dosis, programa un aviso al tutor para 7 días antes de la próxima dosis (si esa fecha ya pasó, para hoy). Si el tutor no autorizó recordatorios, el aviso se guarda como «Sin autorización» y solo se activa si después autoriza (M2-018). Una aplicación nueva de la misma vacuna (la misma mascota y el mismo código de dosis del esquema de vacunación) reemplaza el aviso pendiente, aunque no traiga próxima dosis.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El tutor recibe el aviso de la próxima dosis (Prioridad: P1)

Como clínica, quiero avisar al tutor antes de la próxima dosis, para que la mascota siga protegida y vuelva a la clínica.

**Por qué esta prioridad**: Las vacunas al día son salud para el paciente e ingresos para la clínica.

**Prueba independiente**: Se puede enviar un aviso de vacuna aplicada de ejemplo y ver el aviso programado.

**Escenarios de aceptación**:

1. **Escenario**: Programar
   - **Dada** una próxima dosis el 2 de diciembre de 2027 y tutor que autorizó
   - **Cuando** llega el aviso
   - **Entonces** queda un aviso «Programado» para el 25 de noviembre de 2027

2. **Escenario**: Sin próxima dosis
   - **Dada** una aplicación sin próxima dosis
   - **Cuando** llega el aviso
   - **Entonces** no se crea aviso

3. **Escenario**: Sin autorización
   - **Dado** un tutor que no autorizó recordatorios
   - **Cuando** llega el aviso
   - **Entonces** el aviso queda «Sin autorización» y no se envía

4. **Escenario**: Próxima dosis muy cercana
   - **Dada** una próxima dosis dentro de 3 días y tutor que autorizó
   - **Cuando** llega el aviso
   - **Entonces** queda un aviso «Programado» para hoy, porque la fecha de 7 días antes ya pasó

5. **Escenario**: Reemplazo
   - **Dado** un aviso pendiente de la vacuna de rabia de Luna
   - **Cuando** llega otra aplicación de la misma vacuna
   - **Entonces** el anterior queda «Reemplazado» y se programa el nuevo

6. **Escenario**: Reemplazo sin nueva dosis
   - **Dado** un aviso pendiente de la vacuna de rabia de Luna
   - **Cuando** llega otra aplicación de la misma vacuna sin próxima dosis
   - **Entonces** el aviso pendiente queda «Reemplazado» aunque no se cree uno nuevo

7. **Escenario**: Reenvío
   - **Dada** una aplicación ya procesada
   - **Cuando** llega el mismo aviso otra vez
   - **Entonces** no cambia nada

---

### Casos límite

- La fecha de envío es la de la próxima dosis menos 7 días; si esa fecha ya pasó, es hoy (fecha local de la clínica, con la zona que trae el aviso).
- «La misma vacuna» significa la misma mascota y el mismo código de dosis del esquema de vacunación.
- Un aviso pendiente es uno «Programado» o «Sin autorización».

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de vacuna aplicada.
- **FR-002**: Si hay próxima dosis, el sistema DEBE crear un aviso con su fecha de envío, el contacto del tutor y la zona horaria de la clínica, para que el envío use esa zona: «Programado» si el tutor autorizó, «Sin autorización» si no.
- **FR-003**: El sistema DEBE marcar «Reemplazado» el aviso pendiente de la misma mascota y la misma vacuna (el mismo código de dosis del esquema de vacunación) cada vez que se aplica de nuevo, aunque la nueva aplicación no traiga próxima dosis y no se cree un aviso nuevo.
- **FR-004**: Si llega otra vez el aviso de la misma aplicación, el sistema DEBE dejar todo como estaba.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Aviso de vacuna**: Mensaje futuro para el tutor con la próxima dosis.

### Reglas de negocio

- **BR-001**: M2 no envía nada a quien no autorizó; guarda el aviso para activarlo si autoriza.

### Integración con otros módulos

- **Reacciona** al aviso de vacuna aplicada, que envía M1-010 (Registrar servicios e insumos aplicados).

## Requisitos no funcionales

- **NFR-001**: El aviso se atiende en pocos segundos.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las vacunas con próxima dosis deja un aviso.
- **SC-002**: El 0% de los avisos «Sin autorización» se envía.
