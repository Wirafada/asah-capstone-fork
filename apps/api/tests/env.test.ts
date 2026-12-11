import { describe, expect, it } from 'vitest';
import { parseEnvironment } from '../src/config/env.js';

describe('environment configuration', () => {
  it('provides local defaults and excludes unrelated environment values', () => {
    expect(parseEnvironment({ OTHER_VALUE: 'unrelated' })).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      CLIENT_ORIGIN: 'http://localhost:5173',
      ADMIN_ORIGIN: 'http://localhost:5173',
      TRUST_PROXY: false,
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

  it('supports distinct ADMIN_ORIGIN and TRUST_PROXY values', () => {
    expect(
      parseEnvironment({
        CLIENT_ORIGIN: 'https://usahagurame.example',
        ADMIN_ORIGIN: 'https://admin.usahagurame.example',
        DEVELOPER_ORIGIN: 'https://developer.usahagurame.example',
        DEVELOPER_ACCESS_KEY: 'dev-secret-key-1234',
        DS_API_KEY: 'ds-read-only-secret-key-1234',
        TRUST_PROXY: '1',
      }),
    ).toMatchObject({
      CLIENT_ORIGIN: 'https://usahagurame.example',
      ADMIN_ORIGIN: 'https://admin.usahagurame.example',
      DEVELOPER_ORIGIN: 'https://developer.usahagurame.example',
      DEVELOPER_ACCESS_KEY: 'dev-secret-key-1234',
      DS_API_KEY: 'ds-read-only-secret-key-1234',
      TRUST_PROXY: 1,
    });
    expect(parseEnvironment({ TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
    expect(parseEnvironment({ TRUST_PROXY: '' }).TRUST_PROXY).toBe(false);
  });

  it('rejects an invalid DEVELOPER_ORIGIN or short DEVELOPER_ACCESS_KEY', () => {
    expect(() =>
      parseEnvironment({ DEVELOPER_ORIGIN: 'https://developer.example/path' }),
    ).toThrow(/DEVELOPER_ORIGIN/);
    expect(() =>
      parseEnvironment({ DEVELOPER_ACCESS_KEY: 'too-short' }),
    ).toThrow(/DEVELOPER_ACCESS_KEY/);
    expect(() => parseEnvironment({ DS_API_KEY: 'too-short' })).toThrow(
      /DS_API_KEY/,
    );
    expect(() => parseEnvironment({ DS_API_KEY: '                ' })).toThrow(
      /DS_API_KEY/,
    );
    expect(() =>
      parseEnvironment({ DS_API_KEY: 'ds-key-with space-1234' }),
    ).toThrow(/DS_API_KEY/);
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
    expect(() => parseEnvironment({ ADMIN_ORIGIN: CLIENT_ORIGIN })).toThrow(
      /ADMIN_ORIGIN/,
    );
  });

  it.each(['-1', '11', '1.5', 'yes'])(
    'rejects an invalid TRUST_PROXY value: %s',
    (TRUST_PROXY) => {
      expect(() => parseEnvironment({ TRUST_PROXY })).toThrow(/TRUST_PROXY/);
    },
  );

  it('reports invalid configuration fields without exposing their values', () => {
    expect(() =>
      parseEnvironment({ NODE_ENV: 'secret-value', PORT: '-1' }),
    ).toThrow(/NODE_ENV, PORT/);
    expect(() => parseEnvironment({ NODE_ENV: 'secret-value' })).not.toThrow(
      /secret-value/,
    );
  });
});
