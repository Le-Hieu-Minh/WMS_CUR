import api from '@/lib/axios';

export const authApi = {
  login(data) {
    return api.post('/auth/login', data);
  },

  // Refresh token nằm trong cookie httpOnly, trình duyệt tự gửi kèm
  refresh() {
    return api.post('/auth/refresh');
  },

  logout() {
    return api.post('/auth/logout');
  },

  me() {
    return api.get('/auth/me');
  },

  changePassword(data) {
    return api.put('/auth/change-password', data);
  },

  updateProfile(data) {
    return api.put('/auth/profile', data);
  },
};
