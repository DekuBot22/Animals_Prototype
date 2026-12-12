// Feature BASE
// Feature M4-012
// Feature M4-011 (el enlace «Alertas» del menú lleva el indicador con el total de alertas de la sede)
import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  consultarClinicaActual,
  consultarSedesActivas,
  type SedePlataforma,
} from '../../api/plataforma';
import { useAuth } from '../../auth/AuthContext';
import {
  guardarSedeActiva,
  leerSedeActiva,
  sedeInicial,
  sedesElegibles,
} from '../../auth/sedeActiva';
import { formatearHora } from '../../lib/fechas';
import { etiquetaRol, pantallasDe } from '../../lib/roles';
import styles from './AppLayout.module.css';
import { IndicadorDeAlertas } from './IndicadorDeAlertas';
import { SedeActiva } from './SedeActiva';

// Feature M4-011
const RUTA_DE_ALERTAS = '/inventario/alertas';

export function AppLayout() {
  const { sesion, cerrarSesion } = useAuth();
  const [clinica, setClinica] = useState<string | null>(null);
  const clinicaId = sesion?.clinicaId ?? null;
  const sedesDelUsuario = sesion?.sedes;
  const [sedes, setSedes] = useState<SedePlataforma[]>([]);
  const [sedeId, setSedeId] = useState<string | null>(null);

  // Nombre de la clínica para la barra lateral; si no responde, la barra sigue funcionando.
  useEffect(() => {
    if (!clinicaId) return;
    let activo = true;
    consultarClinicaActual()
      .then((datos) => activo && setClinica(datos.nombreComercial))
      .catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [clinicaId]);

  // Barra de sede (GET /api/sedes): las sedes activas de la clínica que son del usuario. La elegida
  // se recuerda en la sesión del navegador; si ya no es elegible, se toma la primera.
  useEffect(() => {
    if (!clinicaId || !sedesDelUsuario) return;
    let activo = true;
    consultarSedesActivas()
      .then(({ items }) => {
        if (!activo) return;
        const elegibles = sedesElegibles(items, sedesDelUsuario);
        const elegida = sedeInicial(elegibles, leerSedeActiva());
        guardarSedeActiva(elegida);
        setSedes(elegibles);
        setSedeId(elegida);
      })
      .catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [clinicaId, sedesDelUsuario]);

  if (!sesion) return null;
  const pantallas = pantallasDe(sesion.roles);

  return (
    <div className={styles.marco}>
      <aside className={styles.lateral}>
        <div className={styles.superior}>
          <div className={styles.marca}>
            <span className={styles.logo} aria-hidden="true">
              V
            </span>
            <div>
              <p className={styles.marcaNombre}>Veterinaria SaaS</p>
              <p className={styles.marcaModulo}>M4 · Farmacia</p>
            </div>
          </div>
          {clinica && <p className={styles.clinica}>{clinica}</p>}
          <SedeActiva
            sedes={sedes}
            sedeId={sedeId}
            alElegir={(id) => {
              guardarSedeActiva(id);
              setSedeId(id);
            }}
          />

          <nav aria-label="Secciones">
            {pantallas.length === 0 ? (
              <p className={styles.sinMenu}>Sin pantallas de Farmacia para su rol.</p>
            ) : (
              pantallas.map((pantalla) => (
                <NavLink
                  key={pantalla.ruta}
                  to={pantalla.ruta}
                  end={pantalla.exacta}
                  className={({ isActive }) =>
                    `${styles.enlace} ${isActive ? styles.activo : ''} ${pantalla.ruta === RUTA_DE_ALERTAS ? styles.conIndicador : ''}`
                  }
                >
                  {pantalla.titulo}
                  {pantalla.ruta === RUTA_DE_ALERTAS && <IndicadorDeAlertas />}
                </NavLink>
              ))
            )}
          </nav>
        </div>

        <div className={styles.usuario}>
          <p className={styles.usuarioNombre}>{sesion.nombre}</p>
          <p className={styles.usuarioRol}>{sesion.roles.map(etiquetaRol).join(', ')}</p>
          <p className={styles.usuarioRol}>
            Sesión hasta las {formatearHora(sesion.expiraEn, sesion.zonaHoraria)} (
            {sesion.zonaHoraria})
          </p>
          <button type="button" className={styles.accion} onClick={() => void cerrarSesion()}>
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className={styles.contenido}>
        <Outlet context={sedes} />
      </main>
    </div>
  );
}
