// Feature M2-014
import { useEffect, useState, type FormEvent } from 'react';
import {
  consultarDetalleHospitalizacion,
  listarJaulasDisponibles,
  registrarTraslado,
  type DetalleHospitalizacion,
  type JaulaDisponible,
  type MascotaHospitalizada,
} from '../../../api/hospitalizacion';
import { ErrorApi, mensajeDe } from '../../../api/http';
import { Button } from '../../../components/ui/Button';
import { Campo } from '../../../components/ui/Campo';
import { Cargando, ErrorDeCarga, Vacio } from '../../../components/ui/Estados';
import { Modal } from '../../../components/ui/Modal';
import { Notice } from '../../../components/ui/Notice';
import { AREAS, TAMANOS } from '../etiquetas-jaulas';

interface Props {
  sede: string;
  hospitalizacionId: string;
  mascota: MascotaHospitalizada;
  onCerrar(): void;
  onRecargar(): void;
}

export function TrasladarDeJaula({
  sede,
  hospitalizacionId,
  mascota,
  onCerrar,
  onRecargar,
}: Props) {
  const { nombre } = mascota;
  const [recarga, setRecarga] = useState(0);
  const [carga, setCarga] = useState<{
    recarga: number;
    sede: string;
    hospitalizacionId: string;
    detalle?: DetalleHospitalizacion;
    error?: string;
  }>();
  const [jaulas, setJaulas] = useState<{
    detalle: DetalleHospitalizacion;
    infeccioso: boolean;
    items?: JaulaDisponible[];
    error?: string;
  }>();
  const [marcado, setMarcado] = useState(false);
  const [jaulaId, setJaulaId] = useState('');
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string>();

  useEffect(() => {
    let vigente = true;
    void consultarDetalleHospitalizacion(hospitalizacionId).then(
      (detalle) => {
        if (vigente) setCarga({ recarga, sede, hospitalizacionId, detalle });
      },
      (error: unknown) => {
        if (vigente) setCarga({ recarga, sede, hospitalizacionId, error: mensajeDe(error) });
      },
    );
    return () => {
      vigente = false;
    };
  }, [hospitalizacionId, sede, recarga]);

  const actual =
    carga?.recarga === recarga &&
    carga.sede === sede &&
    carga.hospitalizacionId === hospitalizacionId
      ? carga
      : undefined;
  const detalle = actual?.detalle;
  const infeccioso = detalle?.infeccioso === true || marcado;

  useEffect(() => {
    if (detalle?.estado !== 'ACTIVA') return;
    let vigente = true;
    void listarJaulasDisponibles(sede, infeccioso ? 'AISLAMIENTO' : undefined).then(
      ({ items }) => {
        if (vigente) setJaulas({ detalle, infeccioso, items });
      },
      (error: unknown) => {
        if (vigente) setJaulas({ detalle, infeccioso, error: mensajeDe(error) });
      },
    );
    return () => {
      vigente = false;
    };
  }, [detalle, infeccioso, sede]);

  const disponibilidad =
    jaulas && jaulas.detalle === detalle && jaulas.infeccioso === infeccioso ? jaulas : undefined;
  const tramoAbierto = detalle?.tramos.find(({ hasta }) => hasta === null);
  const opciones =
    disponibilidad?.items?.filter(({ jaulaId }) => jaulaId !== tramoAbierto?.jaulaId) ?? [];
  const seleccion = opciones.find((jaula) => jaula.jaulaId === jaulaId);

  function recargar() {
    setJaulaId('');
    setRecarga((actual) => actual + 1);
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    const motivoLimpio = motivo.trim();
    if (!detalle || detalle.estado !== 'ACTIVA' || !seleccion || !motivoLimpio || guardando) return;
    setGuardando(true);
    setAviso(undefined);
    try {
      await registrarTraslado(sede, hospitalizacionId, {
        jaulaId: seleccion.jaulaId,
        motivo: motivoLimpio,
        infeccioso,
        version: detalle.version,
      });
      onRecargar();
      onCerrar();
    } catch (error) {
      setAviso(mensajeDe(error));
      if (
        error instanceof ErrorApi &&
        (error.esConflictoDeVersion || error.codigoError === 'JAULA_OCUPADA')
      ) {
        recargar();
        onRecargar();
      }
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      titulo={'Trasladar a ' + nombre}
      onCerrar={guardando ? undefined : onCerrar}
      acciones={
        <Button variant="secondary" onClick={onCerrar} disabled={guardando}>
          Cancelar
        </Button>
      }
    >
      {aviso ? <Notice variant="danger" title={aviso} /> : null}
      {!actual ? <Cargando texto="Cargando estancia…" /> : null}
      {actual?.error ? <ErrorDeCarga mensaje={actual.error} onReintentar={recargar} /> : null}
      {detalle?.estado === 'CERRADA' ? <Vacio titulo="La hospitalización ya tiene alta." /> : null}
      {detalle?.estado === 'ACTIVA' ? (
        <form onSubmit={enviar}>
          <Campo etiqueta="Caso infeccioso">
            {(props) => (
              <input
                {...props}
                type="checkbox"
                checked={infeccioso}
                disabled={detalle.infeccioso || guardando}
                onChange={(evento) => {
                  setMarcado(evento.target.checked);
                  setJaulaId('');
                }}
              />
            )}
          </Campo>
          {!disponibilidad ? <Cargando texto="Cargando jaulas disponibles…" /> : null}
          {disponibilidad?.error ? (
            <ErrorDeCarga mensaje={disponibilidad.error} onReintentar={recargar} />
          ) : null}
          {disponibilidad?.items && opciones.length === 0 ? (
            <Vacio titulo="No hay jaulas disponibles." />
          ) : null}
          <Campo etiqueta="Jaula destino" obligatorio>
            {(props) => (
              <select
                {...props}
                required
                value={seleccion?.jaulaId ?? ''}
                disabled={guardando || opciones.length === 0}
                onChange={(evento) => setJaulaId(evento.target.value)}
              >
                <option value="">Seleccione una jaula</option>
                {opciones.map((jaula) => (
                  <option key={jaula.jaulaId} value={jaula.jaulaId}>
                    {jaula.codigo} · {AREAS[jaula.area]} · Hasta {TAMANOS[jaula.tamanoMaximo]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Motivo" obligatorio>
            {(props) => (
              <textarea
                {...props}
                required
                maxLength={500}
                value={motivo}
                disabled={guardando}
                onChange={(evento) => setMotivo(evento.target.value)}
              />
            )}
          </Campo>
          <Button type="submit" disabled={guardando || !seleccion || !motivo.trim()}>
            {guardando ? 'Trasladando…' : 'Confirmar traslado'}
          </Button>
        </form>
      ) : null}
    </Modal>
  );
}
