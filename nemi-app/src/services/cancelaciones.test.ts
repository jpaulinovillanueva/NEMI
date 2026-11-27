import { describe, it, expect } from 'vitest';

describe('Regla de Cancelaciones', () => {
  describe('Contador de cancelaciones en 30 días móviles', () => {
    const ahora = new Date();
    const hace30Dias = new Date(ahora.getTime() - 30 * 24 * 60 * 60 * 1000);
    const hace31Dias = new Date(ahora.getTime() - 31 * 24 * 60 * 60 * 1000);

    const cancelacionesEnVentana = [
      { fecha: new Date(ahora.getTime() - 1 * 24 * 60 * 60 * 1000) }, // Hace 1 día
      { fecha: new Date(ahora.getTime() - 5 * 24 * 60 * 60 * 1000) }, // Hace 5 días
      { fecha: new Date(ahora.getTime() - 15 * 24 * 60 * 60 * 1000) }, // Hace 15 días
      { fecha: new Date(ahora.getTime() - 29 * 24 * 60 * 60 * 1000) }, // Hace 29 días
    ];

    const cancelacionesFueraVentana = [
      { fecha: hace31Dias }, // Fuera de ventana
      { fecha: new Date(ahora.getTime() - 40 * 24 * 60 * 60 * 1000) }, // Fuera de ventana
    ];

    it('debe contar 4 cancelaciones en ventana de 30 días', () => {
      const conteo = cancelacionesEnVentana.filter(
        (c) => c.fecha >= hace30Dias && c.fecha <= ahora
      ).length;
      expect(conteo).toBe(4);
    });

    it('debe ignorar cancelaciones fuera de la ventana de 30 días', () => {
      const conteo = cancelacionesFueraVentana.filter(
        (c) => c.fecha >= hace30Dias && c.fecha <= ahora
      ).length;
      expect(conteo).toBe(0);
    });
  });

  describe('Reglas de Bloqueo por Cancelación', () => {
    const aplicarRegla = (numCancelaciones: number) => {
      if (numCancelaciones <= 3) return { accion: 'aviso', bloqueado: false };
      if (numCancelaciones === 4) return { accion: 'advertencia', bloqueado: false };
      if (numCancelaciones >= 5) return { accion: 'pausa_24h', bloqueado: true };
      return { accion: 'ninguna', bloqueado: false };
    };

    it('1ª cancelación = aviso', () => {
      const resultado = aplicarRegla(1);
      expect(resultado.accion).toBe('aviso');
      expect(resultado.bloqueado).toBe(false);
    });

    it('2ª cancelación = aviso', () => {
      const resultado = aplicarRegla(2);
      expect(resultado.accion).toBe('aviso');
      expect(resultado.bloqueado).toBe(false);
    });

    it('3ª cancelación = aviso', () => {
      const resultado = aplicarRegla(3);
      expect(resultado.accion).toBe('aviso');
      expect(resultado.bloqueado).toBe(false);
    });

    it('4ª cancelación = advertencia sin bloqueo', () => {
      const resultado = aplicarRegla(4);
      expect(resultado.accion).toBe('advertencia');
      expect(resultado.bloqueado).toBe(false);
    });

    it('5ª cancelación = pausa de 24 horas', () => {
      const resultado = aplicarRegla(5);
      expect(resultado.accion).toBe('pausa_24h');
      expect(resultado.bloqueado).toBe(true);
    });

    it('6ª cancelación = pausa de 24 horas', () => {
      const resultado = aplicarRegla(6);
      expect(resultado.accion).toBe('pausa_24h');
      expect(resultado.bloqueado).toBe(true);
    });
  });

  describe('Validación de Pausa de 24 horas', () => {
    const ahora = new Date();
    const pausaHasta = new Date(ahora.getTime() + 24 * 60 * 60 * 1000);

    it('debe bloquear operaciones durante pausa', () => {
      const puedeOperar = ahora >= pausaHasta;
      expect(puedeOperar).toBe(false);
    });

    it('debe permitir operaciones después de pausa', () => {
      const despuesDePausa = new Date(pausaHasta.getTime() + 1000);
      const puedeOperar = despuesDePausa >= pausaHasta;
      expect(puedeOperar).toBe(true);
    });

    it('debe rechazar creación de viaje si está en pausa', () => {
      const usuarioEnPausa = {
        pausado_hasta: pausaHasta,
      };

      const ahora = new Date();
      const puedeCrearViaje = ahora >= usuarioEnPausa.pausado_hasta;
      expect(puedeCrearViaje).toBe(false);
    });
  });

  describe('Motivos de Cancelación', () => {
    const motivosValidos = [
      'cambio_de_planes',
      'chofer_no_disponible',
      'vehiculo_problema',
      'espera_larga',
      'otro',
    ];

    it('debe registrar motivo al cancelar', () => {
      const cancelacion = {
        motivo: 'chofer_no_disponible',
        timestamp: new Date(),
      };

      expect(motivosValidos).toContain(cancelacion.motivo);
    });

    it('debe rechazar motivo inválido', () => {
      const motivo = 'motivo-invalido';
      expect(motivosValidos).not.toContain(motivo);
    });
  });
});
