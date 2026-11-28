import { describe, expect, it } from 'vitest';
import { parseBold, stripBold } from './noteMarkup';

/** Texto de cada trecho em negrito, para os testes ficarem legíveis. */
function texts(source: string): string[] {
  return parseBold(source).map((span) => source.slice(span.from, span.to));
}

describe('parseBold', () => {
  it('acha o trecho e os marcadores', () => {
    const [span] = parseBold('**Alô** mundo');
    expect(span).toEqual({
      from: 2,
      to: 5,
      openFrom: 0,
      openTo: 2,
      closeFrom: 5,
      closeTo: 7,
    });
    expect('**Alô** mundo'.slice(span.from, span.to)).toBe('Alô');
  });

  it('acha vários na mesma linha', () => {
    expect(texts('**um** e **dois**')).toEqual(['um', 'dois']);
  });

  it('não pega multiplicação nem marcador solto', () => {
    expect(texts('2 ** 3 ** 4')).toEqual([]);
    expect(texts('** sem fechar')).toEqual([]);
    expect(texts('um ** solto ** aqui')).toEqual([]);
    expect(texts('****')).toEqual([]);
  });

  it('não atravessa linha', () => {
    expect(texts('**primeira\nsegunda**')).toEqual([]);
  });

  it('ignora o que está dentro de um embutido', () => {
    expect(texts('![[card:abc|**Nome**]]')).toEqual([]);
    expect(texts('![[card:abc|Nome]] e **este**')).toEqual(['este']);
  });
});

describe('stripBold', () => {
  it('tira só os marcadores', () => {
    expect(stripBold('**um** e **dois**')).toBe('um e dois');
    expect(stripBold('2 ** 3')).toBe('2 ** 3');
    expect(stripBold('sem marcador')).toBe('sem marcador');
  });
});
