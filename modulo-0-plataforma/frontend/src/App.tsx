// Feature M0-001
import { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { Notice } from './components/ui/Notice';
import { pantallasDe, puedeVer } from './lib/roles';
import { RegistrarClinicaYSuscripcionPage } from './pages/clinicas/RegistrarClinicaYSuscripcionPage';
import { GestionarSedesYDatosDeLaClinicaPage } from './pages/clinicas/GestionarSedesYDatosDeLaClinicaPage';
import { CambiarContrasenaPage } from './pages/identidad/CambiarContrasenaPage';
import { IniciarSesionPage } from './pages/identidad/IniciarSesionPage';
import { GestionarUsuariosYRolesPage } from './pages/usuarios/GestionarUsuariosYRolesPage';

// Sin sesión (o con cambio de contraseña pendiente) todo lleva al login.
function RequiereSesion({ children }: { children: ReactNode }) {
  const { sesion } = useAuth();
  const location = useLocation();
  if (!sesion || sesion.debeCambiarContrasena) {
    return <Navigate to="/login" replace state={{ desde: location.pathname }} />;
  }
  return <>{children}</>;
}

function RequiereRol({ ruta, children }: { ruta: string; children: ReactNode }) {
  const { sesion } = useAuth();
  if (!sesion || !puedeVer(sesion.roles, ruta)) {
    return (
      <Notice
        variant="danger"
        title="Sin permiso"
        description="El rol de su sesión no permite abrir esta pantalla."
      />
    );
  }
  return <>{children}</>;
}

function Inicio() {
  const { sesion } = useAuth();
  const primera = sesion ? pantallasDe(sesion.roles)[0] : undefined;
  if (primera) return <Navigate to={primera.ruta} replace />;
  return (
    <Notice
      variant="info"
      title="Sin pantallas en la plataforma"
      description="Su rol no tiene pantallas en M0 Plataforma. Use la aplicación de su módulo."
    />
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<IniciarSesionPage />} />
      <Route
        element={
          <RequiereSesion>
            <AppLayout />
          </RequiereSesion>
        }
      >
        <Route
          path="/admin/clinicas"
          element={
            <RequiereRol ruta="/admin/clinicas">
              <RegistrarClinicaYSuscripcionPage />
            </RequiereRol>
          }
        />
        <Route
          path="/clinica"
          element={
            <RequiereRol ruta="/clinica">
              <GestionarSedesYDatosDeLaClinicaPage />
            </RequiereRol>
          }
        />
        <Route
          path="/usuarios"
          element={
            <RequiereRol ruta="/usuarios">
              <GestionarUsuariosYRolesPage />
            </RequiereRol>
          }
        />
        <Route path="/cambiar-contrasena" element={<CambiarContrasenaPage />} />
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  );
}
