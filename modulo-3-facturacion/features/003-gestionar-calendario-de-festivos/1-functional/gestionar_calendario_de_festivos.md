# Especificación de funcionalidad: Gestionar calendario de festivos

**Creado**: 2026-11-26  
**Feature**: M3-003 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 1  
**Caso de uso del diagrama**: «Gestionar calendario de festivos» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Calendario de festivos  
**Depende de**: [M3-002 Configurar recargos](../../002-configurar-recargos/1-functional/configurar_recargos.md)  

## Resumen

El administrador mantiene los días festivos que activan el recargo festivo: carga los festivos de Colombia de un año (calculados por el sistema) y agrega o quita fechas propias.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador carga y ajusta los festivos (Prioridad: P1)

Como administrador de clínica, quiero tener el calendario de festivos del año, para que el recargo festivo se aplique solo.

**Por qué esta prioridad**: Sin festivos el recargo festivo nunca aplica.

**Prueba independiente**: Se puede cargar 2027 y ver los 18 festivos de Colombia, luego simular un recargo en uno de ellos.

**Escenarios de aceptación**:

1. **Escenario**: Cargar año
   - **Dado** 2027 sin festivos
   - **Cuando** se cargan los festivos de Colombia
   - **Entonces** se crean los 18 festivos del año, incluidos los que se trasladan al lunes

2. **Escenario**: Sin duplicados
   - **Dado** 2027 ya cargado
   - **Cuando** se carga otra vez
   - **Entonces** no se duplica ninguna fecha

3. **Escenario**: Festivo propio
   - **Dada** una fecha local de la clínica
   - **Cuando** se agrega a mano
   - **Entonces** queda como manual

4. **Escenario**: Fecha repetida
   - **Dado** un festivo el 20 de julio
   - **Cuando** se agrega otro ese día
   - **Entonces** se rechaza con el aviso «Ya existe un festivo en esa fecha»

5. **Escenario**: Quitar festivo
   - **Dado** un festivo cargado en el calendario
   - **Cuando** el administrador lo quita
   - **Entonces** deja de contar como festivo para los cargos nuevos y los ya registrados no cambian

---

### Casos límite

- Quitar un festivo no altera cargos ya registrados.
- El cálculo sigue la Ley 51 de 1983 (traslado al lunes) y las fechas que dependen de la Pascua.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE calcular los festivos de Colombia de un año (fijos, trasladables al lunes y dependientes de la Pascua) e insertar los que falten.
- **FR-002**: El sistema DEBE permitir agregar y quitar festivos con fecha única por clínica.
- **FR-003**: El sistema DEBE ofrecer a M3-002 si una fecha local es festiva.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Festivo**: Fecha que activa el recargo festivo.

### Reglas de negocio

- **BR-001**: Cada clínica tiene su propio calendario.

## Requisitos no funcionales

- **NFR-001**: Exactitud: pruebas con los festivos oficiales de 2026 y 2027.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los festivos calculados coincide con el calendario oficial del año.
