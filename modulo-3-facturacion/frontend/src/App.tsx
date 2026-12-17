// Feature BASE
// Feature M3-012
// Feature M3-001
// Feature M3-002
// Feature M3-003
// Feature M3-010
// Feature M3-011
// Feature M3-008
// Feature M3-013
// Feature M3-014
import { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { Notice } from './components/ui/Notice';
import {
  pantallasDe,
  puedeVer,
  RUTA_CUENTAS,
  RUTA_CAJA,
  RUTA_VENTA,
  RUTA_ARQUEOS,
  RUTA_TRANSMISIONES,
  RUTA_CONFIGURACION_FISCAL,
  RUTA_RECARGOS,
  RUTA_FESTIVOS,
} from './lib/roles';
import { GestionarCalendarioDeFestivosPage } from './pages/configuracion/GestionarCalendarioDeFestivosPage';
import { ConfigurarRecargosPage } from './pages/configuracion/ConfigurarRecargosPage';
import { ConfigurarImpuestosYFacturacionPage } from './pages/configuracion/ConfigurarImpuestosYFacturacionPage';
import { RegistrarPagoPage } from './pages/caja/RegistrarPagoPage';
import { AbrirYCerrarCajaPage } from './pages/caja/AbrirYCerrarCajaPage';
import { RegistrarVentaDeMostradorPage } from './pages/caja/RegistrarVentaDeMostradorPage';
import { ArqueosDeCajaPage } from './pages/caja/ArqueosDeCajaPage';
import { AnularFacturaPage } from './pages/facturas/AnularFacturaPage';
import { FacturarCuentaPage } from './pages/facturas/FacturarCuentaPage';
import { TransmisionesPage } from './pages/facturas/TransmisionesPage';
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
        <Route
          path={RUTA_CUENTAS}
          element={
            puedeVer(sesion?.roles ?? [], RUTA_CUENTAS) ? (
              <FacturarCuentaPage key={sesion?.clinicaId} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path={RUTA_CAJA}
          element={
            puedeVer(sesion?.roles ?? [], RUTA_CAJA) ? (
              <AbrirYCerrarCajaPage key={sesion?.clinicaId} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/caja/facturas/:id/pago"
          element={
            sesion?.roles.includes('CAJERO') ? (
              <RegistrarPagoPage key={sesion.clinicaId} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/caja/facturas/:id/anular"
          element={
            sesion?.roles.includes('ADMIN_CLINICA') ? (
              <AnularFacturaPage key={sesion.clinicaId} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path={RUTA_VENTA}
          element={
            puedeVer(sesion?.roles ?? [], RUTA_VENTA) ? (
              <RegistrarVentaDeMostradorPage key={sesion?.clinicaId} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path={RUTA_ARQUEOS}
          element={
            puedeVer(sesion?.roles ?? [], RUTA_ARQUEOS) ? (
              <ArqueosDeCajaPage key={sesion?.clinicaId} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path={RUTA_TRANSMISIONES}
          element={
            puedeVer(sesion?.roles ?? [], RUTA_TRANSMISIONES) ? (
              <TransmisionesPage key={sesion?.clinicaId} />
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
