// Feature M2-013
import { useEffect, useState } from 'react';
import {
  consultarHistorialHospitalizaciones,
  type ConsultaHistorial,
  type PaginaHistorial,
} from '../../api/hospitalizacion';
import { mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Paginacion } from '../../components/ui/Paginacion';
import estilos from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { AREAS } from './etiquetas-jaulas';

const ESTADOS = { ACTIVA: 'Activa', CERRADA: 'Cerrada' };
const MOTIVOS: Record<string, string> = {
  MEJORIA: 'Mejoría',
  REMISION: 'Remisión',
  VOLUNTARIA: 'Voluntaria',
  FALLECIMIENTO: 'Fallecimiento',
};

export function HistorialHospitalizaciones({ sede, zona }: { sede?: string; zona: string }) {
  const [consulta, setConsulta] = useState<ConsultaHistorial>({ pagina: 1 });
  const [resultado, setResultado] = useState<{
    consulta: ConsultaHistorial;
    datos?: PaginaHistorial;
    error?: string;
  }>();

  useEffect(() => {
    let vigente = true;
    void consultarHistorialHospitalizaciones(consulta, sede).then(
      (datos) => {
        if (vigente) setResultado({ consulta, datos });
      },
      (fallo: unknown) => {
        if (vigente) setResultado({ consulta, error: mensajeDe(fallo) });
      },
    );
    return () => {
      vigente = false;
    };
  }, [consulta, sede]);

  const actual = resultado?.consulta === consulta ? resultado : undefined;
  const datos = actual?.datos;
  return (
    <section className={estilos.bloque} aria-labelledby="historial-hospitalizaciones">
      <h2 id="historial-hospitalizaciones" className={estilos.subtitulo}>
        Historial de estancias
      </h2>
      <form
        className={estilos.filtros}
        onSubmit={(evento) => {
          evento.preventDefault();
          const campos = new FormData(evento.currentTarget);
          setConsulta({
            pagina: 1,
            estado: (campos.get('estado') || undefined) as ConsultaHistorial['estado'],
            desde: String(campos.get('desde') ?? ''),
            hasta: String(campos.get('hasta') ?? ''),
          });
        }}
      >
        <label>
          Estado
          <select name="estado" defaultValue="">
            <option value="">Todos</option>
            <option value="ACTIVA">Activa</option>
            <option value="CERRADA">Cerrada</option>
          </select>
        </label>
        <label>
          Desde
          <input type="date" name="desde" />
        </label>
        <label>
          Hasta
          <input type="date" name="hasta" />
        </label>
        <Button type="submit">Consultar historial</Button>
      </form>
      {!actual ? <Cargando texto="Cargando historial…" /> : null}
      {actual?.error ? (
        <ErrorDeCarga mensaje={actual.error} onReintentar={() => setConsulta({ ...consulta })} />
      ) : null}
      {datos?.items.length === 0 ? <Vacio titulo="No hay estancias para esta consulta." /> : null}
      {datos?.items.length ? (
        <div className={tabla.envoltura}>
          <table className={tabla.tabla} aria-label="Historial de hospitalizaciones">
            <thead>
              <tr>
                <th scope="col">Mascota</th>
                <th scope="col">Jaula</th>
                <th scope="col">Estado</th>
                <th scope="col">Ingreso</th>
                <th scope="col">Alta</th>
                <th scope="col">Motivo de alta</th>
                <th scope="col">Noches</th>
              </tr>
            </thead>
            <tbody>
              {datos.items.map((fila) => (
                <tr key={fila.hospitalizacionId}>
                  <th scope="row">
                    {fila.mascota.nombre} · {fila.mascota.especieNombre}
                  </th>
                  <td>{fila.jaula ? `${fila.jaula.codigo} · ${AREAS[fila.jaula.area]}` : '—'}</td>
                  <td>{ESTADOS[fila.estado]}</td>
                  <td>{formatearFechaHora(fila.ingresoEn, zona)}</td>
                  <td>{fila.altaEn ? formatearFechaHora(fila.altaEn, zona) : '—'}</td>
                  <td>{fila.motivoAlta ? (MOTIVOS[fila.motivoAlta] ?? fila.motivoAlta) : '—'}</td>
                  <td>{fila.noches}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {datos ? (
        <Paginacion {...datos} onCambiar={(pagina) => setConsulta({ ...consulta, pagina })} />
      ) : null}
    </section>
  );
}
