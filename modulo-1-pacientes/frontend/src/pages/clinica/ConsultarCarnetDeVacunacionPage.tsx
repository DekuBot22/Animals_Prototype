// Feature M1-015
// Pantalla «Carnet de vacunación» (/mascotas/:mascotaId/carnet): las vacunas aplicadas de una mascota
// (fecha, vacuna, dosis, lote, veterinario y próxima dosis) y las dosis pendientes del esquema de su
// especie con su fecha sugerida y su estado («Al día», «Próxima», «Vencida»). Es de solo lectura y se
// imprime para el tutor (`window.print`, con los datos de la clínica, la mascota y el tutor). La pueden
// abrir recepción, veterinario y administrador de la clínica. Las fechas-hora se muestran en la zona
// horaria de la clínica de la sesión; los días de calendario, tal cual. «Recarga ante
// `VERSION_EN_CONFLICTO`» del plan no aplica: no escribe ni maneja versiones; un error de carga se
// resuelve con «Reintentar».
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { carnetDeVacunacion, type CarnetApi, type EstadoDeDosisApi } from '../../api/carnet';
import { mensajeDe } from '../../api/http';
import { consultarClinicaActual, type DatosClinica } from '../../api/plataforma';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFecha } from '../../lib/fechas';
import { formatearFechaDeCalendario } from '../registro/etiquetasDeMascotas';
import styles from './ConsultarCarnetDeVacunacionPage.module.css';

const ETIQUETA_DE_ESTADO: Record<EstadoDeDosisApi, string> = {
  AL_DIA: 'Al día',
  PROXIMA: 'Próxima',
  VENCIDA: 'Vencida',
};
const ETIQUETA_DE_SEXO = { MACHO: 'Macho', HEMBRA: 'Hembra', DESCONOCIDO: 'Sin dato' } as const;

function EstadoDeDosis({ estado }: { estado: EstadoDeDosisApi }) {
  if (estado === 'VENCIDA')
    return <span className={styles.vencida}>{ETIQUETA_DE_ESTADO[estado]}</span>;
  return (
    <Pill
      label={ETIQUETA_DE_ESTADO[estado]}
      variant={estado === 'AL_DIA' ? 'success' : 'warning'}
    />
  );
}

export function ConsultarCarnetDeVacunacionPage() {
  const { mascotaId = '' } = useParams();
  const { sesion } = useAuth();
  const zona = sesion?.zonaHoraria;
  const [carnet, setCarnet] = useState<CarnetApi | null>(null);
  const [clinica, setClinica] = useState<DatosClinica | null>(null);
  const [errorDeCarga, setErrorDeCarga] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setErrorDeCarga(null);
    try {
      setCarnet(await carnetDeVacunacion(mascotaId));
    } catch (causa) {
      setCarnet(null);
      setErrorDeCarga(mensajeDe(causa));
    }
  }, [mascotaId]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Los datos de la clínica son del membrete impreso: si M0 no responde, el carnet se muestra igual.
  useEffect(() => {
    let vigente = true;
    consultarClinicaActual()
      .then((c) => vigente && setClinica(c))
      .catch(() => vigente && setClinica(null));
    return () => {
      vigente = false;
    };
  }, []);

  if (errorDeCarga) return <ErrorDeCarga mensaje={errorDeCarga} onReintentar={cargar} />;
  if (!carnet) return <Cargando texto="Cargando el carnet…" />;

  const { mascota, tutor } = carnet;
  return (
    <div className={pantalla.pagina}>
      <div className={`${pantalla.cabecera} ${styles.noImprimir}`}>
        <h1 className={pantalla.titulo}>Carnet de vacunación de {mascota.nombre}</h1>
        <div className={styles.acciones}>
          <Link to="/mascotas">Volver a mascotas</Link>
          <Button onClick={() => window.print()}>Imprimir</Button>
        </div>
      </div>

      <div className={styles.hoja}>
        <div className={styles.membrete}>
          <span className={styles.clinica}>
            {clinica?.nombreComercial ?? 'Clínica veterinaria'}
          </span>
          {clinica && (
            <span>
              {clinica.razonSocial} · NIT {clinica.nit}
            </span>
          )}
          <h2 className={styles.seccion}>Carnet de vacunación</h2>
        </div>

        <Card>
          <dl className={styles.datos} aria-label="Datos de la mascota y del tutor">
            <dt>Mascota</dt>
            <dd>
              {mascota.nombre} · historia {mascota.numeroHistoria}
              {mascota.estado === 'FALLECIDA' ? ' · fallecida' : ''}
            </dd>
            <dt>Especie</dt>
            <dd>{[mascota.especie, mascota.raza].filter(Boolean).join(' · ') || '—'}</dd>
            <dt>Sexo</dt>
            <dd>{ETIQUETA_DE_SEXO[mascota.sexo]}</dd>
            <dt>Nacimiento</dt>
            <dd>
              {mascota.fechaNacimiento
                ? `${formatearFechaDeCalendario(mascota.fechaNacimiento)}${mascota.fechaNacimientoEstimada ? ' (estimada)' : ''}`
                : 'Sin fecha de nacimiento'}
            </dd>
            <dt>Tutor</dt>
            <dd>
              {tutor.nombre}
              {tutor.telefono ? ` · ${tutor.telefono}` : ''}
            </dd>
          </dl>
        </Card>

        <div>
          {carnet.alDia ? (
            <Pill label="Carnet al día" variant="success" />
          ) : (
            <Pill label="Tiene dosis próximas o vencidas" variant="warning" />
          )}
        </div>

        <h2 className={styles.seccion}>Vacunas aplicadas</h2>
        {carnet.aplicadas.length === 0 ? (
          <Vacio
            titulo="Aún no hay vacunas aplicadas"
            descripcion="Se agregan cuando el veterinario finaliza una atención con una vacuna."
          />
        ) : (
          <Card>
            <div className={tabla.envoltura}>
              <table className={tabla.tabla} aria-label="Vacunas aplicadas">
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col">Vacuna</th>
                    <th scope="col">Dosis</th>
                    <th scope="col">Lote</th>
                    <th scope="col">Veterinario</th>
                    <th scope="col">Próxima dosis</th>
                  </tr>
                </thead>
                <tbody>
                  {carnet.aplicadas.map((v) => (
                    <tr key={v.aplicacionId}>
                      <td>{formatearFecha(v.fecha, zona)}</td>
                      <td>{v.vacuna}</td>
                      <td>{v.dosisNombre}</td>
                      <td>{v.codigoLote}</td>
                      <td>{v.veterinario}</td>
                      <td>
                        {v.proximaDosisFecha
                          ? formatearFechaDeCalendario(v.proximaDosisFecha)
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        <h2 className={styles.seccion}>Dosis pendientes</h2>
        {carnet.pendientes.length === 0 ? (
          <Vacio
            titulo="No hay dosis pendientes"
            descripcion="La especie no tiene un esquema de vacunación o ya tiene todas las dosis aplicadas."
          />
        ) : (
          <>
            {carnet.pendientes.some((p) => p.fechaSugerida === null) && (
              <Notice
                variant="warning"
                title="Falta la fecha de nacimiento"
                description="Sin la fecha de nacimiento no se puede sugerir la fecha de la primera dosis: el veterinario debe revisarla."
              />
            )}
            <Card>
              <div className={tabla.envoltura}>
                <table className={tabla.tabla} aria-label="Dosis pendientes">
                  <thead>
                    <tr>
                      <th scope="col">Dosis</th>
                      <th scope="col">Fecha sugerida</th>
                      <th scope="col">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {carnet.pendientes.map((p) => (
                      <tr key={p.dosisCodigo}>
                        <td>{p.dosisNombre}</td>
                        <td>
                          {p.fechaSugerida
                            ? formatearFechaDeCalendario(p.fechaSugerida)
                            : 'Sin fecha'}
                        </td>
                        <td>
                          <EstadoDeDosis estado={p.estado} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
