import { backend } from '@/lib/services/backendService';
import { decorateFullName } from '@/lib/utils/employees';

import type { User } from './user.d';

export async function getCurrentUser(): Promise<User> {
  const user = await backend.get<User>('/api/account');
  return decorateFullName(user);
}

export async function updatePassword(password: string) {
  return backend.post<void>('/api/account/password', { password });
}
