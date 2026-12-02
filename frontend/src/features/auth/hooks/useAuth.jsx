import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/features/auth/api/authApi';
import { clearSession, getAccessToken, saveSession } from '@/lib/authSession';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [hasToken, setHasToken] = useState(() => Boolean(getAccessToken()));

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      const { data } = await authApi.me();
      return data.data;
    },
    enabled: hasToken,
    retry: false,
  });

  useEffect(() => {
    if (meQuery.isError) {
      clearSession();
      setHasToken(false);
    }
  }, [meQuery.isError]);

  const loginMutation = useMutation({
    mutationFn: async (credentials) => {
      const { data } = await authApi.login(credentials);
      return data.data;
    },
    onSuccess: (data) => {
      saveSession(data.accessToken);
      setHasToken(true);
      queryClient.setQueryData(['auth', 'me'], data.user);
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      // Backend thu hồi refresh token trong cookie và xóa cookie
      await authApi.logout();
    },
    onSettled: () => {
      clearSession();
      setHasToken(false);
      // Người đăng nhập sau trên cùng trình duyệt không được thấy dữ liệu của người trước
      queryClient.clear();
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: async (payload) => {
      await authApi.changePassword(payload);
    },
    onSuccess: async () => {
      await logoutMutation.mutateAsync();
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: async (payload) => {
      const { data } = await authApi.updateProfile(payload);
      return data.data;
    },
    onSuccess: (user) => {
      queryClient.setQueryData(['auth', 'me'], user);
    },
  });

  const login = useCallback(
    (credentials) => loginMutation.mutateAsync(credentials),
    [loginMutation]
  );

  const logout = useCallback(() => logoutMutation.mutateAsync(), [logoutMutation]);

  const changePassword = useCallback(
    (payload) => changePasswordMutation.mutateAsync(payload),
    [changePasswordMutation]
  );

  const updateProfile = useCallback(
    (payload) => updateProfileMutation.mutateAsync(payload),
    [updateProfileMutation]
  );

  const value = useMemo(
    () => ({
      user: meQuery.data || null,
      isAuthenticated: hasToken && Boolean(meQuery.data),
      isLoading: hasToken && meQuery.isLoading,
      isLoggingIn: loginMutation.isPending,
      isLoggingOut: logoutMutation.isPending,
      isUpdatingProfile: updateProfileMutation.isPending,
      login,
      logout,
      changePassword,
      updateProfile,
      loginError: loginMutation.error,
    }),
    [
      meQuery.data,
      meQuery.isLoading,
      hasToken,
      loginMutation.isPending,
      loginMutation.error,
      logoutMutation.isPending,
      updateProfileMutation.isPending,
      login,
      logout,
      changePassword,
      updateProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
