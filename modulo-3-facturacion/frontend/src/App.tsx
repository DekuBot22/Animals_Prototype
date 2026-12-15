// Feature BASE
// Feature M3-001
// Feature M3-002
// Feature M3-003
import { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { Notice } from './components/ui/Notice';
import {
  pantallasDe,
  puedeVer,
  RUTA_CONFIGURACION_FISCAL,
  RUTA_RECARGOS,
  RUTA_FESTIVOS,
} from './lib/roles';
import { GestionarCalendarioDeFestivosPage } from './pages/configuracion/GestionarCalendarioDeFestivosPage';
import { ConfigurarRecargosPage } from './pages/configuracion/ConfigurarRecargosPage';
import { ConfigurarImpuestosYFacturacionPage } from './pages/configuracion/ConfigurarImpuestosYFacturacionPage';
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

function Inicio() {
  const { sesion } = useAuth();
  const primera = sesion ? pantallasDe(sesion.roles)[0] : undefined;
  if (primera) return <Navigate to={primera.ruta} replace />;
  return <Notice variant="info" title="Sin pantallas en Facturación" />;
}

export function App() {
  const { sesion } = useAuth();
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
        <Route
          path={RUTA_CONFIGURACION_FISCAL}
          element={
            puedeVer(sesion?.roles ?? [], RUTA_CONFIGURACION_FISCAL) ? (
              <ConfigurarImpuestosYFacturacionPage key={sesion?.clinicaId} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path={RUTA_RECARGOS}
          element={
            puedeVer(sesion?.roles ?? [], RUTA_RECARGOS) ? (
              <ConfigurarRecargosPage key={sesion?.clinicaId} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path={RUTA_FESTIVOS}
          element={
            puedeVer(sesion?.roles ?? [], RUTA_FESTIVOS) ? (
              <GestionarCalendarioDeFestivosPage key={sesion?.clinicaId} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  );
}
