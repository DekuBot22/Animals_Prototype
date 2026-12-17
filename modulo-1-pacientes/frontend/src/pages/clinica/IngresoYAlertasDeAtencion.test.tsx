// Feature M2-012
// Feature M2-009
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthContext';
import { guardarSesion } from '../../auth/session';
import { navegador } from '../../lib/sso';
import { error, instalarFetch, sesionDePrueba, type RespuestaFalsa } from '../../test/helpers';
import { AtencionClinicaEditor } from './RegistrarAtencionClinicaPage';

const urlIngresoHospitalizacion =
  'https://agenda.test/m2/hospitalizacion/ingreso?mascotaId=m-1&atencionId=a-1';
const sinAlertas = { status: 200, body: { mascota: { mascotaId: 'm-1', alertas: [] } } };

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

// Montar el editor sin la guarda de ruta permite comprobar el permiso del botón por sí solo.
function abrir(ficha: RespuestaFalsa, estado = 'BORRADOR', rol = 'VETERINARIO') {
  guardarSesion(sesionDePrueba({ roles: [rol] }));
  const llamadas = instalarFetch({
    'GET /api/atenciones/a-1': {
      status: 200,
      body: {
        atencionId: 'a-1',
        urlIngresoHospitalizacion,
        tipo: 'CONSULTA',
        estado,
        mascota: { mascotaId: 'm-1', nombre: 'Luna' },
        veterinario: { usuarioId: 'u-1', nombre: 'Dra. Gómez' },
        iniciadaEn: '2026-12-01T10:00:00-05:00',
        finalizadaEn: estado === 'FINALIZADA' ? '2026-12-01T10:30:00-05:00' : null,
        servicios: [],
        insumos: [],
        consentimientos: [],
        receta: null,
        version: 1,
      },
    },
    'GET /api/pacientes/m-1': ficha,
  });
  render(
    <MemoryRouter initialEntries={['/atenciones/a-1']}>
      <AuthProvider>
        <Routes>
          <Route path="/atenciones/:atencionId" element={<AtencionClinicaEditor />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  return llamadas;
}

it.each(['BORRADOR', 'FINALIZADA'])(
  'Hospitalizar lleva al veterinario al ingreso en %s',
  async (estado) => {
    const ir = vi.spyOn(navegador, 'ir').mockImplementation(() => undefined);
    abrir(sinAlertas, estado);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Hospitalizar' }));
    expect(ir).toHaveBeenCalledWith(urlIngresoHospitalizacion);
  },
);

it('oculta Hospitalizar a administración aunque vea el detalle', async () => {
  abrir(sinAlertas, 'FINALIZADA', 'ADMIN_CLINICA');
  expect(await screen.findByRole('heading', { name: /Atención de Luna/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Hospitalizar' })).toBeNull();
});

// Feature M2-009
it('muestra el tipo y el texto de las alertas vigentes de la ficha', async () => {
  abrir({
    status: 200,
    body: {
      mascota: {
        mascotaId: 'm-1',
        alertas: [
          { tipo: 'ALERGIA', texto: 'Penicilina' },
          { tipo: 'CONDICION_CRONICA', texto: 'Diabetes' },
          { tipo: 'COMPORTAMIENTO', texto: 'Muerde' },
        ],
      },
    },
  });
  const aviso = await screen.findByRole('alert');
  expect(aviso).toHaveTextContent('Alergia · Penicilina');
  expect(aviso).toHaveTextContent('Condición crónica · Diabetes');
  expect(aviso).toHaveTextContent('Comportamiento · Muerde');
});

it('no muestra un aviso cuando la ficha no tiene alertas', async () => {
  const llamadas = abrir(sinAlertas);
  await screen.findByRole('heading', { name: /Atención de Luna/ });
  await waitFor(() => {
    expect(llamadas.some((p) => p.path === '/api/pacientes/m-1')).toBe(true);
    expect(screen.queryByText(/Consultando las alertas/)).toBeNull();
  });
  expect(screen.queryByText(/alertas/i)).toBeNull();
});

it('avisa si falla la ficha y mantiene la atención visible y editable', async () => {
  abrir(error(404, 'MASCOTA_NO_ENCONTRADA', 'La mascota no existe en la clínica.'));
  expect(
    await screen.findByText('No se pudieron consultar las alertas de la mascota'),
  ).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Atención de Luna/ })).toBeInTheDocument();
  expect(screen.getByLabelText(/Motivo de consulta/)).toBeEnabled();
});
