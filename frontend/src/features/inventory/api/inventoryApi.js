import api from '@/lib/axios';

export const inventoryApi = {
  list: (params) => api.get('/inventories', { params }),
  listLots: (params) => api.get('/inventories/lots', { params }),
};
