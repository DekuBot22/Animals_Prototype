# Especificación de funcionalidad: Consultar carnet de vacunación

**Creado**: 2026-11-26  
**Feature**: M1-015 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 3  
**Caso de uso del diagrama**: «Consultar carnet de vacunación» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Recepcionista, Veterinario  
**Pantalla**: Carnet de vacunación  
**Depende de**: [M1-010 Registrar servicios e insumos aplicados](../../010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md), [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md)  

## Resumen

Muestra las vacunas aplicadas de una mascota con lote y próxima dosis, y las dosis pendientes según el esquema de su especie. Se puede imprimir para el tutor.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La recepción entrega el carnet al día (Prioridad: P1)

Como recepcionista, quiero ver e imprimir el carnet de vacunación, para entregárselo al tutor y saber qué le toca.

**Por qué esta prioridad**: Los tutores lo piden para viajes, guarderías y peluquerías.

**Prueba independiente**: Se puede aplicar una vacuna y ver el carnet con la próxima dosis y los pendientes.

**Escenarios de aceptación**:

1. **Escenario**: Carnet
   - **Dada** una mascota con Múltiple y Rabia aplicadas
   - **Cuando** se abre el carnet
   - **Entonces** se ven fecha, vacuna, dosis, lote, veterinario y próxima dosis de cada una

2. **Escenario**: Pendientes
   - **Dado** un esquema de tres dosis del que se aplicaron dos
   - **Cuando** se abre el carnet
   - **Entonces** la tercera aparece como pendiente con su fecha sugerida y estado «Próxima» o «Vencida»

3. **Escenario**: Al día
   - **Dada** una mascota cuya única dosis pendiente tiene una fecha sugerida a más de 30 días
   - **Cuando** se abre el carnet
   - **Entonces** esa dosis aparece como «Al día» y el carnet no muestra dosis próximas ni vencidas

4. **Escenario**: Impresión
   - **Dado** un carnet
   - **Cuando** se imprime
   - **Entonces** sale con los datos de la clínica, la mascota y el tutor

---

### Casos límite

- Una mascota sin esquema para su especie muestra solo lo aplicado.
- El estado de cada dosis se calcula con la fecha local de la clínica.
- Si la mascota no tiene fecha de nacimiento, la primera dosis aparece pendiente sin fecha sugerida y con estado «Próxima», para que el veterinario la revise.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE mostrar a recepcionista, veterinario y administrador de clínica las vacunas aplicadas con fecha, dosis, lote, veterinario y próxima dosis.
- **FR-002**: El sistema DEBE calcular las dosis pendientes del esquema de la especie con su fecha sugerida y su estado: «Vencida» si la fecha sugerida ya pasó, «Próxima» si cae dentro de los próximos 30 días y «Al día» si aún falta más de 30 días. El carnet está al día cuando no tiene dosis próximas ni vencidas.
- **FR-003**: El sistema DEBE ofrecer una vista de impresión.
- **FR-004**: El sistema DEBE sugerir la fecha de cada dosis pendiente así: la primera dosis, en la fecha de nacimiento de la mascota más la edad mínima que fija el esquema; cada dosis siguiente, en la fecha de la dosis anterior más su intervalo.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Carnet**: Proyección de vacunas aplicadas y pendientes.

### Reglas de negocio

- **BR-001**: El carnet no muestra diagnósticos ni datos clínicos fuera de las vacunas.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: el carnet se abre de forma inmediata para la recepción.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las vacunas aplicadas aparece en el carnet.
