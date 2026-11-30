import { describe, expect, it } from 'vitest';
import { getRoleDefinition, resolveDatabaseSsl } from '../src/index.js';

describe('DB Package', () => {
  it('only shd_migrator has canRunDdl = true', () => {
    expect(getRoleDefinition('shd_migrator').canRunDdl).toBe(true);
    expect(getRoleDefinition('shd_app').canRunDdl).toBe(false);
    expect(getRoleDefinition('shd_grader').canRunDdl).toBe(false);
  });

  it('enables SSL automatically for Neon and sslmode=require URLs', () => {
    expect(resolveDatabaseSsl('postgresql://shd_app:pass@127.0.0.1:5432/shd_tuhoctiengduc')).toBeUndefined();
    expect(resolveDatabaseSsl('postgresql://shd_app:pass@localhost:5432/shd_tuhoctiengduc?sslmode=disable')).toBeUndefined();
    expect(resolveDatabaseSsl('postgresql://user:pass@ep-demo.ap-southeast-1.aws.neon.tech/neondb?sslmode=require')).toEqual({
      rejectUnauthorized: false,
    });
    expect(resolveDatabaseSsl('postgresql://user:pass@ep-demo.aws.neon.tech/neondb?sslmode=verify-full')).toEqual({
      rejectUnauthorized: true,
    });
  });
});

