# Especificación de funcionalidad: Registrar atención clínica

**Creado**: 2026-11-26  
**Feature**: M1-009 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 2  
**Caso de uso del diagrama**: «Registrar atención clínica» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Veterinario  
**Pantalla**: Atención clínica  
**Depende de**: [M1-002 Gestionar servicios y precio base](../../002-gestionar-servicios-y-precio-base/1-functional/gestionar_servicios_y_precio_base.md), [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md)  

## Resumen

El veterinario abre una atención (desde la sala de espera de M2, que incluye las urgencias registradas como cita inmediata, o desde la evolución de un hospitalizado), registra anamnesis, examen físico, diagnóstico y plan, y la finaliza. Al finalizar la atención queda inmutable, congela el precio de cada servicio y envía el aviso de atención finalizada para que M2 cierre la cita, M3 cobre y M4 descuente insumos. «include» M1-010; la extienden M1-011 y M1-012.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario registra y finaliza una atención (Prioridad: P1)

Como veterinario, quiero registrar la atención de una mascota y finalizarla, para que quede en su historia y los demás módulos reaccionen.

**Por qué esta prioridad**: Es el corazón clínico: alimenta historia, cobro e inventario.

**Prueba independiente**: Se puede crear una atención, agregar un servicio (M1-010), finalizarla y comprobar que M3 recibe el aviso de atención finalizada.

**Escenarios de aceptación**:

1. **Escenario**: Desde la sala de espera
   - **Dada** una cita «En atención» en M2
   - **Cuando** el veterinario abre una atención nueva desde la cita de la mascota
   - **Entonces** se crea la atención en estado «Borrador» con la cita, la sede activa y el veterinario que la abrió

2. **Escenario**: Finalizar
   - **Dada** una atención en borrador con un servicio
   - **Cuando** el autor la finaliza
   - **Entonces** queda «Finalizada», el precio de cada servicio se congela según el tamaño de la mascota y se envía el aviso de atención finalizada

3. **Escenario**: Sin servicios
   - **Dada** una atención sin servicios
   - **Cuando** se intenta finalizar
   - **Entonces** se rechaza con el aviso «La atención necesita al menos un servicio para finalizarse»

4. **Escenario**: Peso actualizado
   - **Dado** un examen físico con 12,4 kg
   - **Cuando** se finaliza
   - **Entonces** la ficha de la mascota queda con 12,4 kg

---

### Historia de usuario 2 - Solo el autor edita un borrador y nada cambia después de finalizar (Prioridad: P1)

Como veterinario, quiero que mi borrador solo lo edite yo y que lo finalizado no cambie, para que la historia sea confiable.

**Por qué esta prioridad**: La historia clínica es un registro con responsabilidad profesional.

**Prueba independiente**: Se puede intentar editar con otro veterinario y después de finalizar, comprobando los rechazos.

**Escenarios de aceptación**:

1. **Escenario**: Otro veterinario
   - **Dado** un borrador de la Dra. Gómez
   - **Cuando** otro veterinario intenta editarlo
   - **Entonces** se rechaza con el aviso «Solo el veterinario que inició la atención puede editarla o finalizarla»

2. **Escenario**: Finalizada
   - **Dada** una atención «Finalizada»
   - **Cuando** se intenta editar
   - **Entonces** se rechaza con el aviso «La atención ya está finalizada; use una adenda» y se sugiere una adenda (M1-014)

3. **Escenario**: Descartar borrador
   - **Dado** un borrador abierto por error
   - **Cuando** el autor lo descarta
   - **Entonces** se elimina sin enviar ningún aviso

4. **Escenario**: Listar mis borradores
   - **Dado** un veterinario con dos borradores abiertos y un borrador de otro colega
   - **Cuando** abre «Mis borradores»
   - **Entonces** ve solo sus dos borradores, no el de su colega

---

### Historia de usuario 3 - Urgencias y evolución de hospitalizados (Prioridad: P2)

Como veterinario, quiero registrar urgencias sin cita y evoluciones de pacientes hospitalizados, para que también se cobren y descuenten.

**Por qué esta prioridad**: La hospitalización genera cargos diarios de medicamentos y procedimientos.

**Prueba independiente**: Se puede registrar una evolución con la hospitalización y ver el cargo en M3 agrupado por hospitalización.

**Escenarios de aceptación**:

1. **Escenario**: Urgencia
   - **Dada** una urgencia registrada por recepción como cita inmediata en M2 (M2-005)
   - **Cuando** el veterinario la atiende desde la sala de espera
   - **Entonces** la atención de urgencia lleva la cita y Facturación aplica el recargo nocturno o de festivo con sus propias reglas (M3-002)

2. **Escenario**: Evolución sin hospitalización
   - **Dada** una atención de tipo evolución
   - **Cuando** se crea sin indicar la hospitalización
   - **Entonces** se rechaza con el aviso «Una evolución debe indicar la hospitalización a la que pertenece, y las demás atenciones no pueden indicarla»

3. **Escenario**: Mascota fallecida
   - **Dada** una mascota «Fallecida»
   - **Cuando** se intenta crear una atención
   - **Entonces** se rechaza con el aviso «La mascota está registrada como fallecida»

---

### Casos límite

- Una cita solo puede tener una atención.
- Los borradores no vencen; la pantalla "Mis borradores" los lista para no olvidarlos.
- El examen físico valida rangos: temperatura 30–45 °C, FC 20–300, FR 5–150, condición corporal 1–9, peso 0,01–999,99 kg.
- M1 no valida la cita ni la hospitalización contra M2 (no hay llamada en ese sentido): los recibe de la navegación y los informa en el aviso.
- Una atención sin cita (por ejemplo, un control que el veterinario hace directamente) es válida; en ese caso M2 no tiene nada que cerrar.
- Las extensiones agregan sus reglas de finalización con sus propios errores: «La receta necesita al menos un medicamento» (M1-011) y «Un servicio de la atención requiere consentimiento firmado» (M1-012); la atención base solo los propaga.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir solo al veterinario crear atenciones de tipo consulta, control, vacunación, urgencia o evolución para mascotas «Activa», en la sede activa.
- **FR-002**: El sistema DEBE exigir que una evolución indique la hospitalización a la que pertenece y rechazarla en los demás tipos de atención.
- **FR-003**: El sistema DEBE guardar motivo, anamnesis, examen físico, diagnósticos, plan y observaciones mientras la atención esté en «Borrador», solo por su autor y con control de versión.
- **FR-004**: El sistema DEBE finalizar solo si hay al menos un servicio y se cumplen las reglas de finalización registradas por M1-010, M1-011 y M1-012.
- **FR-005**: Al finalizar, el sistema DEBE congelar el precio base de cada servicio (por tamaño), fijar la hora de finalización, actualizar el peso de la ficha y enviar el aviso de atención finalizada junto con el cambio.
- **FR-006**: El sistema NO DEBE permitir modificar ni descartar una atención finalizada.
- **FR-007**: El sistema DEBE permitir al autor descartar un borrador.
- **FR-008**: El sistema DEBE listar los borradores del veterinario autenticado.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Atención**: Registro clínico de un momento (atención clínica), en borrador o finalizado.
- **Examen físico**: Signos vitales y hallazgos con rangos válidos.
- **Línea de servicio / insumo**: Lo aplicado, con un identificador estable (M1-010).

### Reglas de negocio

- **BR-001**: Una atención finalizada es inmutable; las correcciones son adendas (M1-014).
- **BR-002**: El precio de un servicio se congela al finalizar, no al agregarlo.
- **BR-003**: La finalización ejecuta las reglas y los efectos que le aportan las funciones que la extienden (receta, consentimiento, vacunas), sin que la atención base las conozca.
- **BR-004**: El aviso que se envía al finalizar la atención trae todo lo que M2, M3 y M4 necesitan; ninguno vuelve a consultar a M1.

### Integración con otros módulos

- **Avisa** a otros módulos (el aviso de atención finalizada) cuando: El veterinario finaliza una atención (consulta, control, vacunación, urgencia o evolución de un hospitalizado). Lo reciben M2-010 (Marcar cita como atendida), M3-004 (Registrar cargos de la atención), M4-007 (Descontar insumos aplicados).

## Requisitos no funcionales

- **NFR-001**: Confiabilidad: el aviso sale si y solo si la atención quedó finalizada.
- **NFR-002**: Rendimiento: guardar un borrador y finalizar una atención se sienten inmediatos para el veterinario.
- **NFR-003**: Integridad: cada línea de servicio o insumo lleva un identificador propio y estable, para que M3 y M4 no procesen dos veces la misma línea.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las atenciones finalizadas envía exactamente un aviso de atención finalizada.
- **SC-002**: El 0% de las atenciones finalizadas cambia después.
- **SC-003**: El 100% de los servicios finalizados lleva el precio vigente al finalizar según el tamaño.
