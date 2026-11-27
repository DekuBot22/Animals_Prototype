# Especificación de funcionalidad: Actualizar contacto del tutor

**Creado**: 2026-11-26  
**Feature**: M2-018 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 3  
**Caso de uso del diagrama**: «Actualizar contacto del tutor» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M1 Pacientes  
**Depende de**: [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md), [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md)  

## Resumen

Al recibir el aviso de tutor actualizado, actualiza el contacto y la autorización copiados en las citas futuras y en los avisos de vacuna pendientes: los de ese tutor o los de la mascota que cambió de tutor. Retirar la autorización detiene los envíos pendientes y darla activa los avisos guardados.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Los recordatorios respetan la autorización y el contacto vigentes (Prioridad: P1)

Como tutor, quiero que si retiro mi autorización o cambio mi correo, la clínica lo respete en todos los avisos pendientes, para que mis datos se usen como yo decidí.

**Por qué esta prioridad**: Es una obligación de protección de datos personales y evita mensajes a correos viejos.

**Prueba independiente**: Se puede enviar un aviso de tutor actualizado de ejemplo y ver las copias actualizadas.

**Escenarios de aceptación**:

1. **Escenario**: Retiro de autorización
   - **Dado** un tutor con una cita futura y un aviso «Programado»
   - **Cuando** llega el aviso sin autorización de recordatorios
   - **Entonces** la cita queda sin recordatorio y el aviso pasa a «Sin autorización»

2. **Escenario**: Nueva autorización
   - **Dado** un aviso «Sin autorización» con fecha futura
   - **Cuando** llega el aviso con autorización de recordatorios
   - **Entonces** el aviso pasa a «Programado»

3. **Escenario**: Cambio de correo
   - **Dadas** dos citas futuras del tutor
   - **Cuando** llega el aviso con un correo nuevo
   - **Entonces** ambas citas guardan el correo nuevo

4. **Escenario**: Cambio de tutor
   - **Dado** Luna con una cita futura y un aviso del tutor Ana
   - **Cuando** llega el aviso cambio de tutor de Luna con el tutor Carlos
   - **Entonces** la cita y el aviso de Luna quedan con los datos de Carlos

5. **Escenario**: Evento viejo
   - **Dado** copias actualizadas con un aviso de las 10:00
   - **Cuando** llega un aviso de las 09:00
   - **Entonces** se ignora

6. **Escenario**: Reenvío
   - **Dado** un aviso de tutor actualizado ya procesado
   - **Cuando** llega otra vez
   - **Entonces** no cambia nada

---

### Casos límite

- No cambia citas pasadas, atendidas o canceladas ni avisos enviados, reemplazados o cancelados.
- No cambia la estancia en curso: se cobra al tutor que la ingresó (M2-012).
- Dos avisos distintos pueden llegar en un orden diferente al que se generaron: si un aviso de vacuna aplicada generado antes del cambio se atiende después de este aviso, su aviso de vacuna queda con el contacto anterior hasta el siguiente cambio. La ventana es de segundos y se acepta en la versión 1.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de tutor actualizado.
- **FR-002**: Con datos de contacto, el sistema DEBE actualizar nombre, correo, teléfono y autorización en las citas futuras activas y los avisos pendientes de ese tutor.
- **FR-003**: Con cambio de tutor, el sistema DEBE poner el tutor nuevo y su contacto en las citas futuras activas y los avisos pendientes de esa mascota.
- **FR-004**: El sistema DEBE pasar los avisos «Programado» a «Sin autorización» si se retiró la autorización, y los «Sin autorización» con fecha futura a «Programado» si se dio.
- **FR-005**: El sistema DEBE ignorar un aviso con la hora del cambio anterior al último aplicado en cada copia.
- **FR-006**: Si el mismo aviso llega más de una vez, el resultado DEBE ser el mismo que si hubiera llegado una sola vez.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Contacto copiado**: Datos del tutor guardados en citas y avisos para enviar recordatorios.

### Reglas de negocio

- **BR-001**: M1 es el dueño del contacto y de la autorización; M2 solo mantiene sus copias.

### Integración con otros módulos

- **Reacciona** al aviso de tutor actualizado, que envía M1-003 (Gestionar tutores), M1-004 (Gestionar mascotas).

## Requisitos no funcionales

- **NFR-001**: El aviso se atiende en pocos segundos.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de los recordatorios se envía a un tutor que retiró su autorización antes del envío.
