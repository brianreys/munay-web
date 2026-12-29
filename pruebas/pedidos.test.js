/** Pestaña Pedidos: el recorrido según la entrega y qué estados se avisan. */

import { expect, it } from 'vitest';
import { seAvisa, vecinos } from '../src/admin/vistas/pedidos.js';

it('cada entrega tiene su recorrido', () => {
  expect(vecinos({ estado: 'preparado', entrega: 'envio' })).toEqual({ siguiente: 'enviado', anterior: 'pagado' });
  expect(vecinos({ estado: 'preparado', entrega: 'retiro' })).toEqual({ siguiente: 'entregado', anterior: 'pagado' });
  expect(vecinos({ estado: 'entregado', entrega: 'tandil' }).siguiente).toBeNull();
  expect(vecinos({ estado: 'pendiente', entrega: 'envio' })).toEqual({ siguiente: null, anterior: null });
});

it('«preparado» solo se avisa a quien retira', () => {
  expect(seAvisa('preparado', 'retiro')).toBe(true);
  expect(seAvisa('preparado', 'envio')).toBe(false);
});
