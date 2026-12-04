// Feature BASE
// Feature M4-001
// Feature M4-002
// Feature M4-003
// Feature M4-004
import { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { Notice } from './components/ui/Notice';
import { pantallasDe, puedeVer } from './lib/roles';
import { GestionarProductosPage } from './pages/catalogo/GestionarProductosPage';
import { GestionarProveedoresPage } from './pages/catalogo/GestionarProveedoresPage';
import { ConsultarExistenciasYKardexPage } from './pages/inventario/ConsultarExistenciasYKardexPage';
import { RegistrarEntradaDeMercanciaPage } from './pages/inventario/RegistrarEntradaDeMercanciaPage';
import { AccesoPage } from './pages/identidad/AccesoPage';

// Sin sesión todo lleva al acceso, que manda al usuario al inicio de sesión único de M0.
function RequiereSesion({ children }: { children: ReactNode }) {
  const { sesion } = useAuth();
  const location = useLocation();
  if (!sesion) {
    return <Navigate to="/acceso" replace state={{ desde: location.pathname + location.search }} />;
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
      title="Sin pantallas en Farmacia"
      description="Su rol no tiene pantallas en M4 Farmacia por ahora. Use la aplicación de su módulo."
    />
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/acceso" element={<AccesoPage />} />
      <Route
        element={
          <RequiereSesion>
            <AppLayout />
          </RequiereSesion>
        }
      >
        {/* Feature M4-001 */}
        <Route
          path="/configuracion/proveedores"
          element={
            <RequiereRol ruta="/configuracion/proveedores">
              <GestionarProveedoresPage />
            </RequiereRol>
          }
        />
        {/* Feature M4-002 */}
        <Route
          path="/configuracion/productos"
          element={
            <RequiereRol ruta="/configuracion/productos">
              <GestionarProductosPage />
            </RequiereRol>
          }
        />
        {/* Feature M4-003 */}
        <Route
          path="/inventario/entradas"
          element={
            <RequiereRol ruta="/inventario/entradas">
              <RegistrarEntradaDeMercanciaPage />
            </RequiereRol>
          }
        />
        {/* Feature M4-004 */}
        <Route
          path="/inventario"
          element={
            <RequiereRol ruta="/inventario">
              <ConsultarExistenciasYKardexPage />
            </RequiereRol>
          }
        />
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  );
}
