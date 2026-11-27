// Feature M0-001
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { consultarClinicaActual } from '../../api/plataforma';
import { useAuth } from '../../auth/AuthContext';
import { formatearHora } from '../../lib/fechas';
import { etiquetaRol, pantallasDe } from '../../lib/roles';
import styles from './AppLayout.module.css';

export function AppLayout() {
  const { sesion, cerrarSesion } = useAuth();
  const [clinica, setClinica] = useState<string | null>(null);
  const clinicaId = sesion?.clinicaId ?? null;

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
              <p className={styles.marcaModulo}>M0 · Plataforma</p>
            </div>
          </div>
          {clinica && <p className={styles.clinica}>{clinica}</p>}

          <nav aria-label="Secciones">
            {pantallas.length === 0 ? (
              <p className={styles.sinMenu}>Sin pantallas de plataforma para su rol.</p>
            ) : (
              pantallas.map((pantalla) => (
                <NavLink
                  key={pantalla.ruta}
                  to={pantalla.ruta}
                  className={({ isActive }) => `${styles.enlace} ${isActive ? styles.activo : ''}`}
                >
                  {pantalla.titulo}
                </NavLink>
              ))
            )}
          </nav>
        </div>

        <div className={styles.usuario}>
          <p className={styles.usuarioNombre}>{sesion.nombre}</p>
          <p className={styles.usuarioRol}>{sesion.roles.map(etiquetaRol).join(', ')}</p>
          <p className={styles.usuarioRol}>
            Sesión hasta las {formatearHora(sesion.expiraEn, sesion.zonaHoraria)} ({sesion.zonaHoraria})
          </p>
          <Link to="/cambiar-contrasena" className={styles.accion}>
            Cambiar contraseña
          </Link>
          <button type="button" className={styles.accion} onClick={() => void cerrarSesion()}>
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className={styles.contenido}>
        <Outlet />
      </main>
    </div>
  );
}
