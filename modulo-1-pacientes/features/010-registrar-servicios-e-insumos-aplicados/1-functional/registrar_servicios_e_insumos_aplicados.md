# Especificación de funcionalidad: Registrar servicios e insumos aplicados

**Creado**: 2026-11-26  
**Feature**: M1-010 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 2  
**Caso de uso del diagrama**: «Registrar servicios e insumos aplicados» · **Tipo**: Inclusión «include» en otro caso de uso (siempre ocurre dentro de él)  
**Se incluye «include» en**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md)  
**Actores**: Veterinario  
**Pantalla**: Atención clínica · Servicios e insumos  
**Depende de**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md), [M1-008 Consultar productos y existencias (M4)](../../008-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md), [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md), [M1-007 Consultar catálogo de servicios](../../007-consultar-catalogo-de-servicios/1-functional/consultar_catalogo_de_servicios.md)  

## Resumen

Incluida en toda atención: el veterinario agrega los servicios del catálogo y los insumos usados (producto y lote consultados a M4 por M1-008). Si el insumo es una vacuna, pide la dosis del esquema y propone la próxima. Al finalizar la atención crea las vacunas aplicadas y envía el aviso de vacuna aplicada por cada una.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario agrega servicios e insumos (Prioridad: P1)

Como veterinario, quiero registrar los servicios realizados y los insumos usados con su lote, para que se cobren y se descuenten del inventario.

**Por qué esta prioridad**: Lo que no se registra no se cobra ni se descuenta.

**Prueba independiente**: Se puede agregar un servicio y un insumo con lote y ver ambas líneas en el aviso de atención finalizada.

**Escenarios de aceptación**:

1. **Escenario**: Agregar servicio
   - **Dada** una atención en borrador
   - **Cuando** agrega "Consulta general" cantidad 1
   - **Entonces** aparece la línea con su línea; el precio se congelará al finalizar

2. **Escenario**: Agregar insumo
   - **Dado** M4 informa el lote L2309A vigente
   - **Cuando** agrega 1 ampolla de meloxicam de ese lote
   - **Entonces** la línea copia nombre, lote, unidad, si es facturable, precio base y categoría de impuesto de M4

3. **Escenario**: Lote vencido
   - **Dado** un lote vencido ayer
   - **Cuando** se intenta usar
   - **Entonces** se rechaza con el aviso «El lote no pertenece al producto, no está en la sede o está vencido»

4. **Escenario**: Existencia insuficiente
   - **Dado** M4 informa existencia 0 del lote
   - **Cuando** el veterinario lo registra igual
   - **Entonces** se acepta con advertencia: el hecho físico ocurrió y M4 generará la alerta

---

### Historia de usuario 2 - Las vacunas quedan registradas con su próxima dosis (Prioridad: P1)

Como veterinario, quiero registrar la dosis del esquema que apliqué, para que el sistema calcule la próxima y avise al tutor.

**Por qué esta prioridad**: Los recordatorios de vacunas son clave para la salud del paciente y los ingresos de la clínica.

**Prueba independiente**: Se puede aplicar una vacuna con dosis y verificar el aviso de vacuna aplicada con la próxima fecha.

**Escenarios de aceptación**:

1. **Escenario**: Vacuna con dosis
   - **Dada** la dosis Rabia con intervalo 365 días
   - **Cuando** aplica la vacuna hoy
   - **Entonces** la próxima dosis propuesta es dentro de 365 días y el veterinario puede ajustarla

2. **Escenario**: Vacuna sin dosis
   - **Dado** un producto de categoría vacuna
   - **Cuando** se agrega sin dosis
   - **Entonces** se rechaza con el aviso «Una vacuna necesita la dosis del esquema que se aplica»

3. **Escenario**: Dosis de otra especie
   - **Dada** una dosis del esquema felino
   - **Cuando** se aplica a un perro
   - **Entonces** se rechaza con el aviso «La dosis no pertenece al esquema de la especie de la mascota»

4. **Escenario**: Al finalizar
   - **Dada** una atención con dos vacunas
   - **Cuando** se finaliza
   - **Entonces** se crean dos vacunas aplicadas y se envían dos avisos de vacuna aplicada

---

### Casos límite

- Si M4 (farmacia) no responde, el veterinario puede seguir agregando servicios y estos se guardan igual; mientras la atención siga en borrador puede volver a agregar los insumos cuando la farmacia responda.
- El precio de un insumo es el que informó M4 al agregarlo (M4 es su dueño); el de un servicio se congela al finalizar (M1 es su dueño).
- Un insumo no facturable viaja igual en el aviso (M4 lo descuenta), pero M3 no lo cobra.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al autor agregar y quitar servicios activos del catálogo (cantidad entera >= 1) en una atención en borrador.
- **FR-002**: El sistema DEBE permitir agregar insumos consultando a M4 (M1-008): producto existente, lote del producto en la sede, no vencido, cantidad > 0 con máximo 2 decimales.
- **FR-003**: El sistema DEBE copiar en la línea de insumo nombre, código de lote, unidad, categoría, facturable, precio base y categoría de impuesto informados por M4.
- **FR-004**: Para productos de categoría vacuna, el sistema DEBE exigir una dosis del esquema de la especie y proponer la próxima dosis como fecha de aplicación + intervalo, editable a una fecha posterior a hoy.
- **FR-005**: Al finalizar la atención, el sistema DEBE crear una vacuna aplicada por cada línea de vacuna y enviar el aviso de vacuna aplicada con el contacto del tutor y su autorización de recordatorios.
- **FR-006**: El sistema NO DEBE bloquear un insumo por existencia insuficiente informada por M4; DEBE mostrar una advertencia.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Línea de servicio**: Servicio aplicado con cantidad.
- **Línea de insumo**: Producto y lote usados, con copia de datos de M4.
- **Vacuna aplicada**: Aplicación con dosis y próxima fecha.

### Reglas de negocio

- **BR-001**: El identificador de cada línea es la clave con la que M3 y M4 evitan procesar dos veces la misma línea.
- **BR-002**: La próxima dosis registrada no cambia si después se modifica el esquema (M1-001).

### Integración con otros módulos

- **Avisa** a otros módulos (el aviso de vacuna aplicada) cuando: Al finalizar una atención que incluye la aplicación de una vacuna; se envía un aviso por vacuna. Lo reciben M2-016 (Programar aviso de próxima vacuna).

## Requisitos no funcionales

- **NFR-001**: Trazabilidad: toda vacuna aplicada tiene lote.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las vacunas aplicadas tiene lote y dosis.
- **SC-002**: El 100% de las vacunas aplicadas envía un aviso de vacuna aplicada.
