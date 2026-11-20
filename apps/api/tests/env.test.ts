import { describe, expect, it } from 'vitest';
import { parseEnvironment } from '../src/config/env.js';

describe('environment configuration', () => {
  it('provides local defaults and excludes unrelated environment values', () => {
    expect(parseEnvironment({ OTHER_VALUE: 'unrelated' })).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      CLIENT_ORIGIN: 'http://localhost:5173',
    });
  });

  it('converts the configured port to a number', () => {
    expect(
      parseEnvironment({ PORT: '4000', NODE_ENV: 'production' }),
    ).toMatchObject({
      PORT: 4000,
      NODE_ENV: 'production',
    });
  });

  it.each(['0', '65536', '3000.5', 'abc', ''])(
    'rejects an invalid port: %s',
    (PORT) => {
      expect(() => parseEnvironment({ PORT })).toThrow(/PORT/);
    },
  );

  it.each([
    '*',
    'ftp://example.com',
    'http://localhost:5173/',
    'https://example.com/path',
  ])('rejects an invalid frontend origin: %s', (CLIENT_ORIGIN) => {
    expect(() => parseEnvironment({ CLIENT_ORIGIN })).toThrow(/CLIENT_ORIGIN/);
  });

  it('reports invalid configuration fields without exposing their values', () => {
    expect(() =>
      parseEnvironment({ NODE_ENV: 'secret-value', PORT: '-1' }),
    ).toThrow(/NODE_ENV, PORT/);
    expect(() => parseEnvironment({ NODE_ENV: 'secret-value' })).not.toThrow(
      /secret-value/,
    );
  });
});
