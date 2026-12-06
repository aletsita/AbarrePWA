import { describe, expect, it } from 'vitest';
import { DESCRIPTION_MAX, suggestedDescription } from './productLookup';

describe('descripción sugerida', () => {
  it('junta ingredientes, alérgenos, nutrición y calificaciones', () => {
    const text = suggestedDescription({
      name: 'Galletas',
      quantity: '109 g',
      ingredients: 'harina de trigo, azúcar, grasa vegetal',
      allergens: ['trigo', 'leche'],
      nutrition: { kcal: 480.4, fat: 22.25, sugars: 30, proteins: 6.04, sodiumMg: 400 },
      nutriScore: 'D',
      nova: 4,
    });
    expect(text).toBe(
      'Ingredientes: harina de trigo, azúcar, grasa vegetal. Contiene: trigo, leche. ' +
        'Por 100 g: 480 kcal, grasas 22 g, azúcares 30 g, proteínas 6 g, sodio 400 mg. Nutri-Score D, NOVA 4.',
    );
  });

  it('usa 100 ml en los líquidos', () => {
    expect(suggestedDescription({ name: 'Refresco', quantity: '600 ml', nutrition: { kcal: 42, sugars: 10.6 } })).toBe('Por 100 ml: 42 kcal, azúcares 11 g.');
  });

  it('recorta los ingredientes en una palabra completa y nunca pasa del máximo', () => {
    const ingredients = Array.from({ length: 80 }, (_, i) => `ingrediente${i}`).join(', ');
    const text = suggestedDescription({ name: 'X', ingredients, allergens: ['leche'], nutriScore: 'B' })!;
    expect(text.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(text).toMatch(/^Ingredientes: ingrediente0, .*ingrediente\d+… Contiene: leche\. Nutri-Score B\.$/);
  });

  it('no inventa nada si la fuente no trae esos datos', () => {
    expect(suggestedDescription({ name: 'Producto' })).toBeUndefined();
  });
});
