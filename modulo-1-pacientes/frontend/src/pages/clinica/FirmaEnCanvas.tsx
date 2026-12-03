// Feature M1-012
// Firma en pantalla (T017): un lienzo donde el tutor firma con el dedo, el lápiz o el ratón. Exporta la
// firma como PNG en base64 (sin el prefijo `data:`) cada vez que termina un trazo; «Borrar firma» deja
// el lienzo en blanco y avisa que ya no hay firma. Sin librerías: solo el `canvas` del navegador.
import { PointerEvent, useEffect, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import styles from './RegistrarAtencionClinica.module.css';

interface Props {
  /** El PNG en base64, o `null` si el lienzo está vacío. */
  alCambiar: (firmaPng: string | null) => void;
  /** Cambia para vaciar el lienzo desde afuera (por ejemplo, después de registrar). */
  reinicio?: number;
}

export function FirmaEnCanvas({ alCambiar, reinicio = 0 }: Props) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const hayTrazo = useRef(false);

  const contexto = () => lienzo.current?.getContext('2d') ?? null;

  const limpiar = () => {
    const c = lienzo.current;
    const ctx = contexto();
    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
    hayTrazo.current = false;
    alCambiar(null);
  };

  useEffect(() => {
    const c = lienzo.current;
    const ctx = contexto();
    if (c && ctx) {
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#111';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar
  }, []);
  useEffect(() => {
    if (reinicio > 0) limpiar();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia `reinicio`
  }, [reinicio]);

  const punto = (e: PointerEvent<HTMLCanvasElement>) => {
    const c = lienzo.current!;
    const r = c.getBoundingClientRect();
    const ancho = r.width || c.width;
    const alto = r.height || c.height;
    return {
      x: ((e.clientX - r.left) * c.width) / ancho,
      y: ((e.clientY - r.top) * c.height) / alto,
    };
  };

  const empezar = (e: PointerEvent<HTMLCanvasElement>) => {
    dibujando.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const { x, y } = punto(e);
    const ctx = contexto();
    ctx?.beginPath();
    ctx?.moveTo(x, y);
    // Un toque sin movimiento también deja un punto.
    ctx?.lineTo(x + 0.1, y + 0.1);
    ctx?.stroke();
    hayTrazo.current = true;
  };
  const mover = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando.current) return;
    const { x, y } = punto(e);
    const ctx = contexto();
    ctx?.lineTo(x, y);
    ctx?.stroke();
  };
  const terminar = () => {
    if (!dibujando.current) return;
    dibujando.current = false;
    const c = lienzo.current;
    if (!c || !hayTrazo.current) return;
    alCambiar(c.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''));
  };

  return (
    <div>
      <canvas
        ref={lienzo}
        width={600}
        height={200}
        aria-label="Lienzo de la firma"
        role="img"
        style={{
          border: '1px solid #8a94a3',
          borderRadius: 6,
          width: '100%',
          maxWidth: 600,
          touchAction: 'none',
          background: '#fff',
        }}
        onPointerDown={empezar}
        onPointerMove={mover}
        onPointerUp={terminar}
        onPointerLeave={terminar}
      />
      <div className={styles.acciones}>
        <Button variant="secondary" onClick={limpiar}>
          Borrar firma
        </Button>
      </div>
    </div>
  );
}
