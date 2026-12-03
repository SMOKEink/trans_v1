import { describe, expect, it } from 'vitest';
import { normalizeSearchText } from '../src';

describe('normalizeSearchText', () => {
  it('lowercases and removes French accents', () => {
    expect(normalizeSearchText('Téléphone Ça Coûte')).toBe('telephone ca coute');
  });

  it('unifies Arabic alef variants and taa marbuta', () => {
    expect(normalizeSearchText('أحمد إبراهيم آلة')).toBe('احمد ابراهيم اله');
  });

  it('removes tashkeel and tatweel', () => {
    expect(normalizeSearchText('هَاتِفٌ')).toBe('هاتف');
    expect(normalizeSearchText('هـــاتف')).toBe('هاتف');
  });

  it('collapses and trims spaces', () => {
    expect(normalizeSearchText('  iPhone \n  13   Pro ')).toBe('iphone 13 pro');
  });

  it('gives the same result when applied twice', () => {
    const once = normalizeSearchText('Réfrigérateur ثلاجة جديدة');
    expect(normalizeSearchText(once)).toBe(once);
  });
});
