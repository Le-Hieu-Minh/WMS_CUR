import { useAuth } from '@/features/auth/hooks/useAuth';
import { getDraftActions } from '@/lib/documentPermissions';

export function usePermissions() {
  const { user } = useAuth();
  const permissions = user?.role?.permissions ?? [];

  const hasPermission = (permission) => permissions.includes(permission);
  const hasAnyPermission = (required) => required.some((p) => permissions.includes(p));

  const draftActions = (module, row) => getDraftActions(user, module, row);

  return { permissions, hasPermission, hasAnyPermission, draftActions };
}
