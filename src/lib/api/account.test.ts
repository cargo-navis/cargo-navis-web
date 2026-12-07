import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getDriverAccount } from './driver';
import { getCurrentUser } from './user';

const { backendGet, driverBackendGet } = vi.hoisted(() => ({ backendGet: vi.fn(), driverBackendGet: vi.fn() }));

vi.mock('@/lib/services/backendService', () => ({ backend: { get: backendGet } }));
vi.mock('@/lib/services/driverBackendService', () => ({ driverBackend: { get: driverBackendGet } }));

// /api/account sends first and last name only.
const ACCOUNT = { id: 'employee-1', firstName: 'Ivan', lastName: 'Horvat', positions: ['DRIVER'] };

describe('signed-in account', () => {
  beforeEach(() => {
    backendGet.mockResolvedValue(ACCOUNT);
    driverBackendGet.mockResolvedValue(ACCOUNT);
  });

  it('builds the dispatcher full name', async () => {
    await expect(getCurrentUser()).resolves.toMatchObject({ ...ACCOUNT, fullName: 'Ivan Horvat' });
    expect(backendGet).toHaveBeenCalledWith('/api/account');
  });

  it('builds the driver full name', async () => {
    await expect(getDriverAccount()).resolves.toMatchObject({ ...ACCOUNT, fullName: 'Ivan Horvat' });
    expect(driverBackendGet).toHaveBeenCalledWith('/api/account');
  });
});
