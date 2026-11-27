# Especificación de funcionalidad: Configurar recargos

**Creado**: 2026-11-26  
**Feature**: M3-002 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 1  
**Caso de uso del diagrama**: «Configurar recargos» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Recargos nocturno y festivo  
**Depende de**: [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md)  

## Resumen

El administrador define el recargo nocturno (porcentaje y horario) y el recargo festivo (porcentaje y si incluye domingos), y a qué categorías de servicio aplican. Se calculan sobre el precio base de los servicios clínicos según la hora local de inicio de la atención; si aplican los dos, se toma el mayor.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador configura los recargos (Prioridad: P1)

Como administrador de clínica, quiero cobrar un recargo por atender de noche o en festivo, para reflejar el costo de esos turnos.

**Por qué esta prioridad**: Es el mismo patrón de HOSPITUA M3: tarifa base del dueño más reglas configurables.

**Prueba independiente**: Se puede configurar el recargo nocturno y verificar el cargo de una urgencia de las 23:00.

**Escenarios de aceptación**:

1. **Escenario**: Nocturno
   - **Dado** recargo nocturno de 30 % de 19:00 a 07:00 para consulta y urgencia
   - **Cuando** se registra una urgencia iniciada a las 22:55
   - **Entonces** el cargo del servicio lleva 30 % de recargo

2. **Escenario**: Ambos
   - **Dado** nocturno 30 % y festivo 25 %
   - **Cuando** llega una urgencia de las 23:00 de un festivo
   - **Entonces** se aplica 30 % (el mayor), no 55 %

3. **Escenario**: Categoría excluida
   - **Dado** recargo solo para urgencia
   - **Cuando** llega una vacunación de noche
   - **Entonces** no lleva recargo

4. **Escenario**: Horas inválidas
   - **Dado** un horario de 19:00 a 19:00
   - **Cuando** se guarda
   - **Entonces** se rechaza con el aviso «La regla de recargo no es válida (horas, porcentaje o categorías)»

5. **Escenario**: Desactivar
   - **Dado** un recargo nocturno activo
   - **Cuando** el administrador lo desactiva
   - **Entonces** deja de aplicarse a los cargos nuevos y los ya registrados no cambian

---

### Historia de usuario 2 - El administrador simula un recargo (Prioridad: P3)

Como administrador, quiero probar qué recargo aplicaría a una fecha y hora, para verificar la configuración antes de usarla.

**Por qué esta prioridad**: Evita sorpresas en caja.

**Prueba independiente**: Se puede simular una fecha y hora y ver el recargo que aplicaría.

**Escenarios de aceptación**:

1. **Escenario**: Simulación
   - **Dado** nocturno de 19:00 a 07:00
   - **Cuando** se simula el martes a las 06:30 para consulta
   - **Entonces** responde nocturno 30 %

---

### Casos límite

- Los recargos no aplican a productos ni a estancias.
- Un horario nocturno puede cruzar la medianoche (19:00 a 07:00).
- Cambiar o desactivar una regla no altera cargos ya registrados.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al administrador de clínica configurar una regla nocturno (porcentaje, hora de inicio y de fin, categorías) y una festivo (porcentaje, incluye domingos, categorías), y activarlas o desactivarlas.
- **FR-002**: El sistema DEBE validar porcentaje entre 0 y 100, horas distintas y al menos una categoría de servicio de M1.
- **FR-003**: El sistema DEBE ofrecer a M3-004 el recargo de un servicio dado su categoría y su fecha y hora local: el mayor entre las reglas activas que apliquen, o ninguno.
- **FR-004**: El sistema DEBE ofrecer una simulación sin efectos.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Regla de recargo**: Porcentaje y condición (horario o festivo) con sus categorías.

### Reglas de negocio

- **BR-001**: Los recargos no se suman: se aplica el mayor.
- **BR-002**: El recargo se fija al registrar el cargo y no cambia después.

## Requisitos no funcionales

- **NFR-001**: Exactitud: el cálculo usa la zona horaria de la clínica que trae el aviso, nunca la del servidor.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los cargos de servicio de noche o festivo lleva el recargo configurado.
- **SC-002**: El 0% lleva recargos sumados.
