import { describe, expect, it } from 'vitest';
import { enlacesARegenerar } from '../src/admin/vistas/lista.js';

describe('enlacesARegenerar', () => {
  it('propone el enlace desde el nombre y no repite enlaces', () => {
    const cambios = enlacesARegenerar([
      { id: '1', nombre: 'Collar Cordón Ágata Negra', slug: 'iii' },
      { id: '2', nombre: 'Aros Obsidiana', slug: 'aros-obsidiana' },
      { id: '3', nombre: 'Aros Obsidiana', slug: 'k' },
      { id: '4', nombre: 'Gorra', slug: 'gorra-2' },
    ]);
    expect(cambios).toEqual([
      { id: '1', nombre: 'Collar Cordón Ágata Negra', slugViejo: 'iii', slugNuevo: 'collar-cordon-agata-negra' },
      { id: '3', nombre: 'Aros Obsidiana', slugViejo: 'k', slugNuevo: 'aros-obsidiana-2' },
    ]);
  });
});
