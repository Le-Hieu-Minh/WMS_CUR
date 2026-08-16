import api from '@/lib/axios';

export const uploadApi = {
  upload(file, folder = 'avatars') {
    const formData = new FormData();
    formData.append('file', file);
    return api.post(`/uploads?folder=${folder}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};
