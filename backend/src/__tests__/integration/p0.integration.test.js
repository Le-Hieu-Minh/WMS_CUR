import { describeIntegration, integrationEnv, teardownIntegrationOnce } from '../helpers/integrationEnv.js';
import {
  authDelete,
  authGet,
  authPatch,
  authPost,
  authPut,
  http,
  loginAs,
  loginRequest,
  logoutRequest,
  publicPost,
  publicPut,
  rawRefreshCookie,
  refreshCookieFrom,
  refreshRequest,
} from '../helpers/httpClient.js';
import { addDays, todayDateOnly } from '../../utils/dateOnly.js';
import { mapPrismaError } from '../../utils/prismaError.js';

describeIntegration('P0 API (integration)', () => {
  let adminToken;
  let staffToken;
  let managerToken;
  let staffRoleId;

  function receiptPayload(overrides = {}) {
    const { warehouse, product, supplier } = integrationEnv.fixtures;
    return {
      warehouseId: warehouse.id,
      supplierId: supplier.id,
      receiptDate: '2026-01-15',
      note: 'Integration test receipt',
      items: [{ productId: product.id, quantity: 10, unitCost: 80000 }],
      ...overrides,
    };
  }

  function issuePayload(overrides = {}) {
    const { warehouse, product, customer } = integrationEnv.fixtures;
    return {
      warehouseId: warehouse.id,
      customerId: customer.id,
      issueDate: '2026-01-16',
      note: 'Integration test issue',
      items: [{ productId: product.id, quantity: 5, unitPrice: 100000 }],
      ...overrides,
    };
  }

  beforeAll(async () => {
    adminToken = (await loginAs('admin@wms.com', 'Admin@123')).accessToken;
    staffToken = (await loginAs('staff@wms.com', 'Staff@123')).accessToken;
    managerToken = (await loginAs('manager@wms.com', 'Manager@123')).accessToken;
    staffRoleId = integrationEnv.fixtures.roles.STAFF.id;

    const createRes = await authPost(managerToken, '/goods-receipts', {
      ...receiptPayload(),
      items: [{ productId: integrationEnv.fixtures.product.id, quantity: 100, unitCost: 80000 }],
    });
    await authPost(managerToken, `/goods-receipts/${createRes.body.data.id}/confirm`);
  });

  afterAll(async () => {
    await teardownIntegrationOnce();
  });

  describe('Health API', () => {
    it('reports ready when the database is reachable', async () => {
      const res = await http().get('/api/v1/health/ready');
      expect(res.status).toBe(200);
      expect(res.body.data.database).toBe('ok');
    });
  });

  describe('Auth API', () => {
    describe('POST /auth/login', () => {
      it('returns 200 with tokens for valid admin credentials', async () => {
        const res = await loginRequest('admin@wms.com', 'Admin@123');
        expect(res.status).toBe(200);
        expect(res.body.data.accessToken).toBeDefined();
      });

      it('sends the refresh token only as an httpOnly cookie', async () => {
        const res = await loginRequest('admin@wms.com', 'Admin@123');
        expect(res.body.data.refreshToken).toBeUndefined();
        const cookie = rawRefreshCookie(res);
        expect(cookie).toMatch(/HttpOnly/i);
        expect(cookie).toMatch(/SameSite=Strict/i);
        expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
        expect(refreshCookieFrom(res)).toBeTruthy();
      });

      it('returns 400 for invalid email format', async () => {
        const res = await loginRequest('not-an-email', 'Admin@123');
        expect(res.status).toBe(400);
      });

      it('returns 401 for wrong password', async () => {
        const res = await loginRequest('admin@wms.com', 'WrongPassword1');
        expect(res.status).toBe(401);
      });
    });

    describe('GET /auth/me', () => {
      it('returns 401 without token', async () => {
        const res = await authGet('', '/auth/me');
        expect(res.status).toBe(401);
      });

      it('returns 200 with current user profile', async () => {
        const res = await authGet(adminToken, '/auth/me');
        expect(res.status).toBe(200);
        expect(res.body.data.email).toBe('admin@wms.com');
      });
    });

    describe('POST /auth/refresh', () => {
      it('returns 200 with new access token', async () => {
        const { refreshToken } = await loginAs('admin@wms.com', 'Admin@123');
        const res = await refreshRequest(refreshToken);
        expect(res.status).toBe(200);
        expect(res.body.data.accessToken).toBeDefined();
        expect(res.body.data.refreshToken).toBeUndefined();
      });

      it('returns 401 for invalid refresh token', async () => {
        const res = await refreshRequest('invalid-token');
        expect(res.status).toBe(401);
      });

      it('returns 401 without the cookie, even if a token is in the body', async () => {
        const { refreshToken } = await loginAs('admin@wms.com', 'Admin@123');
        const res = await publicPost('/auth/refresh', { refreshToken });
        expect(res.status).toBe(401);
      });
    });

    describe('POST /auth/logout', () => {
      it('returns 200 and revokes refresh token', async () => {
        const { accessToken, refreshToken } = await loginAs('admin@wms.com', 'Admin@123');
        const logoutRes = await logoutRequest(accessToken, refreshToken);
        expect(logoutRes.status).toBe(200);
        expect(refreshCookieFrom(logoutRes)).toBe('');

        const refreshRes = await refreshRequest(refreshToken);
        expect(refreshRes.status).toBe(401);
      });
    });

    describe('PUT /auth/change-password', () => {
      it('returns 400 when confirm password mismatch', async () => {
        const res = await publicPut(staffToken, '/auth/change-password', {
          currentPassword: 'Staff@123',
          newPassword: 'Staff@4567',
          confirmPassword: 'Different@456',
        });
        expect(res.status).toBe(400);
      });
    });
  });

  describe('User API', () => {
    describe('GET /users', () => {
      it('returns 401 without token', async () => {
        const res = await authGet('', '/users');
        expect(res.status).toBe(401);
      });

      it('returns 403 for manager without user:read', async () => {
        const res = await authGet(managerToken, '/users');
        expect(res.status).toBe(403);
      });

      it('returns 200 paginated list for admin', async () => {
        const res = await authGet(adminToken, '/users');
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.data)).toBe(true);
      });
    });

    describe('POST /users', () => {
      it('returns 403 for staff without user:create', async () => {
        const res = await authPost(staffToken, '/users', {
          email: 'blocked@wms.com',
          fullName: 'Blocked User',
          password: 'Blocked@123',
          roleId: staffRoleId,
        });
        expect(res.status).toBe(403);
      });

      it('returns 400 for invalid payload', async () => {
        const res = await authPost(adminToken, '/users', {
          email: 'bad-email',
          fullName: 'X',
          password: 'weak',
          roleId: staffRoleId,
        });
        expect(res.status).toBe(400);
      });

      it('returns 201 when admin creates user', async () => {
        const email = `integration-${Date.now()}@wms.com`;
        const res = await authPost(adminToken, '/users', {
          email,
          fullName: 'Integration User',
          password: 'Integration@123',
          roleId: staffRoleId,
        });
        expect(res.status).toBe(201);
        expect(res.body.data.email).toBe(email);
      });

      it('returns 409 for duplicate email', async () => {
        const email = `dup-${Date.now()}@wms.com`;
        const payload = {
          email,
          fullName: 'Dup User',
          password: 'DupUser@123',
          roleId: staffRoleId,
        };
        await authPost(adminToken, '/users', payload);
        const res = await authPost(adminToken, '/users', payload);
        expect(res.status).toBe(409);
      });
    });

    describe('GET /users/:id', () => {
      it('returns 404 for unknown user', async () => {
        const res = await authGet(adminToken, '/users/550e8400-e29b-41d4-a716-446655440000');
        expect(res.status).toBe(404);
      });

      it('returns 200 for existing user', async () => {
        const res = await authGet(adminToken, `/users/${integrationEnv.fixtures.users.admin.id}`);
        expect(res.status).toBe(200);
      });
    });

    describe('PATCH /users/:id/status', () => {
      it('returns 400 when admin tries to deactivate self', async () => {
        const res = await authPatch(
          adminToken,
          `/users/${integrationEnv.fixtures.users.admin.id}/status`,
          { status: 'INACTIVE' }
        );
        expect(res.status).toBe(400);
      });
    });

    describe('DELETE /users/:id', () => {
      it('returns 400 when admin tries to delete self', async () => {
        const res = await authDelete(adminToken, `/users/${integrationEnv.fixtures.users.admin.id}`);
        expect(res.status).toBe(400);
      });
    });
  });

  describe('Goods Receipt API', () => {
    describe('GET /goods-receipts', () => {
      it('returns 401 without token', async () => {
        const res = await authGet('', '/goods-receipts');
        expect(res.status).toBe(401);
      });

      it('returns 200 for staff with read permission', async () => {
        const res = await authGet(staffToken, '/goods-receipts');
        expect(res.status).toBe(200);
      });
    });

    describe('POST /goods-receipts', () => {
      it('returns 201 when staff creates a draft', async () => {
        const res = await authPost(staffToken, '/goods-receipts', receiptPayload());
        expect(res.status).toBe(201);
        expect(res.body.data.status).toBe('DRAFT');
      });

      it('returns 400 for invalid payload', async () => {
        const res = await authPost(managerToken, '/goods-receipts', {
          warehouseId: integrationEnv.fixtures.warehouse.id,
          receiptDate: '2026-01-15',
          items: [],
        });
        expect(res.status).toBe(400);
      });

      it('returns 201 when manager creates draft receipt', async () => {
        const res = await authPost(managerToken, '/goods-receipts', receiptPayload());
        expect(res.status).toBe(201);
        expect(res.body.data.status).toBe('DRAFT');
      });
    });

    describe('GET /goods-receipts/:id', () => {
      it('returns 404 for unknown receipt', async () => {
        const res = await authGet(
          adminToken,
          '/goods-receipts/550e8400-e29b-41d4-a716-446655440000'
        );
        expect(res.status).toBe(404);
      });
    });

    describe('POST /goods-receipts/:id/confirm', () => {
      it('returns 200 and updates inventory on confirm', async () => {
        const createRes = await authPost(managerToken, '/goods-receipts', receiptPayload());
        const confirmRes = await authPost(
          managerToken,
          `/goods-receipts/${createRes.body.data.id}/confirm`
        );
        expect(confirmRes.status).toBe(200);
        expect(confirmRes.body.data.status).toBe('CONFIRMED');
      });

      it('returns 409 when confirming non-draft receipt', async () => {
        const createRes = await authPost(managerToken, '/goods-receipts', receiptPayload());
        const receiptId = createRes.body.data.id;
        await authPost(managerToken, `/goods-receipts/${receiptId}/confirm`);
        const res = await authPost(managerToken, `/goods-receipts/${receiptId}/confirm`);
        expect(res.status).toBe(409);
      });
    });

    describe('DELETE /goods-receipts/:id', () => {
      it('returns 200 when deleting draft receipt', async () => {
        const createRes = await authPost(managerToken, '/goods-receipts', receiptPayload());
        const res = await authDelete(managerToken, `/goods-receipts/${createRes.body.data.id}`);
        expect(res.status).toBe(200);
      });
    });
  });

  describe('Goods Issue API', () => {
    describe('GET /goods-issues', () => {
      it('returns 401 without token', async () => {
        const res = await authGet('', '/goods-issues');
        expect(res.status).toBe(401);
      });

      it('returns 200 for staff with read permission', async () => {
        const res = await authGet(staffToken, '/goods-issues');
        expect(res.status).toBe(200);
      });
    });

    describe('POST /goods-issues', () => {
      it('returns 201 when staff creates a draft', async () => {
        const res = await authPost(staffToken, '/goods-issues', issuePayload());
        expect(res.status).toBe(201);
        expect(res.body.data.status).toBe('DRAFT');
      });

      it('returns 400 for invalid payload', async () => {
        const res = await authPost(managerToken, '/goods-issues', {
          warehouseId: integrationEnv.fixtures.warehouse.id,
          issueDate: '2026-01-16',
          items: [],
        });
        expect(res.status).toBe(400);
      });

      it('returns 201 when manager creates draft issue', async () => {
        const res = await authPost(managerToken, '/goods-issues', issuePayload());
        expect(res.status).toBe(201);
        expect(res.body.data.status).toBe('DRAFT');
      });
    });

    describe('GET /goods-issues/:id', () => {
      it('returns 404 for unknown issue', async () => {
        const res = await authGet(
          adminToken,
          '/goods-issues/550e8400-e29b-41d4-a716-446655440000'
        );
        expect(res.status).toBe(404);
      });
    });

    describe('POST /goods-issues/:id/confirm', () => {
      it('returns 200 when sufficient stock', async () => {
        const createRes = await authPost(managerToken, '/goods-issues', issuePayload());
        const res = await authPost(managerToken, `/goods-issues/${createRes.body.data.id}/confirm`);
        expect(res.status).toBe(200);
        expect(res.body.data.status).toBe('CONFIRMED');
      });

      it('returns 409 when stock is insufficient', async () => {
        const createRes = await authPost(
          managerToken,
          '/goods-issues',
          issuePayload({
            items: [
              { productId: integrationEnv.fixtures.product.id, quantity: 99999, unitPrice: 1 },
            ],
          })
        );
        const res = await authPost(
          managerToken,
          `/goods-issues/${createRes.body.data.id}/confirm`
        );
        expect(res.status).toBe(409);
      });

      it('returns 409 when confirming non-draft issue', async () => {
        const createRes = await authPost(managerToken, '/goods-issues', issuePayload());
        const issueId = createRes.body.data.id;
        await authPost(managerToken, `/goods-issues/${issueId}/confirm`);
        const res = await authPost(managerToken, `/goods-issues/${issueId}/confirm`);
        expect(res.status).toBe(409);
      });
    });
  });

  describe('Stock Take API', () => {
    function stockTakePayload(overrides = {}) {
      const { warehouse, product } = integrationEnv.fixtures;
      return {
        warehouseId: warehouse.id,
        takeDate: '2026-01-20',
        note: 'Integration stock take',
        items: [{ productId: product.id, countedQty: 90 }],
        ...overrides,
      };
    }

    describe('GET /stock-takes', () => {
      it('returns 401 without token', async () => {
        const res = await authGet('', '/stock-takes');
        expect(res.status).toBe(401);
      });

      it('returns 200 for staff with read permission', async () => {
        const res = await authGet(staffToken, '/stock-takes');
        expect(res.status).toBe(200);
      });
    });

    describe('GET /stock-takes/meta/warehouse-products', () => {
      it('returns 200 with lot rows for active warehouse', async () => {
        const res = await authGet(
          managerToken,
          `/stock-takes/meta/warehouse-products?warehouseId=${integrationEnv.fixtures.warehouse.id}`
        );
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.data)).toBe(true);
        expect(res.body.data.length).toBeGreaterThan(0);
      });
    });

    describe('POST /stock-takes', () => {
      it('returns 201 when staff creates a draft', async () => {
        const res = await authPost(staffToken, '/stock-takes', stockTakePayload());
        expect(res.status).toBe(201);
        expect(res.body.data.status).toBe('DRAFT');
      });

      it('returns 400 for empty items', async () => {
        const res = await authPost(managerToken, '/stock-takes', {
          warehouseId: integrationEnv.fixtures.warehouse.id,
          takeDate: '2026-01-20',
          items: [],
        });
        expect(res.status).toBe(400);
      });

      it('returns 201 when manager creates draft stock take', async () => {
        const res = await authPost(managerToken, '/stock-takes', stockTakePayload());
        expect(res.status).toBe(201);
        expect(res.body.data.status).toBe('DRAFT');
        expect(res.body.data.items[0].systemQty).toBeGreaterThanOrEqual(0);
      });
    });

    describe('POST /stock-takes/:id/confirm', () => {
      it('returns 200 and sets inventory to counted qty', async () => {
        const createRes = await authPost(
          managerToken,
          '/stock-takes',
          stockTakePayload({ items: [{ productId: integrationEnv.fixtures.product.id, countedQty: 88 }] })
        );
        const confirmRes = await authPost(
          managerToken,
          `/stock-takes/${createRes.body.data.id}/confirm`
        );
        expect(confirmRes.status).toBe(200);
        expect(confirmRes.body.data.status).toBe('CONFIRMED');

        const invRes = await authGet(
          managerToken,
          `/inventories?warehouseId=${integrationEnv.fixtures.warehouse.id}&search=PRD-TEST`
        );
        expect(invRes.status).toBe(200);
        const row = invRes.body.data.find(
          (item) => item.productId === integrationEnv.fixtures.product.id
        );
        expect(row).toBeDefined();
        expect(Number(row.quantity)).toBe(88);
      });

      it('returns 409 when confirming non-draft stock take', async () => {
        const createRes = await authPost(managerToken, '/stock-takes', stockTakePayload());
        const id = createRes.body.data.id;
        await authPost(managerToken, `/stock-takes/${id}/confirm`);
        const res = await authPost(managerToken, `/stock-takes/${id}/confirm`);
        expect(res.status).toBe(409);
      });
    });

    describe('DELETE /stock-takes/:id', () => {
      it('returns 200 when deleting draft stock take', async () => {
        const createRes = await authPost(managerToken, '/stock-takes', stockTakePayload());
        const res = await authDelete(managerToken, `/stock-takes/${createRes.body.data.id}`);
        expect(res.status).toBe(200);
      });
    });
  });

  describe('Document integrity (code sequence, concurrent confirm, stale stock take)', () => {
    it('does not reuse a code after a draft is deleted', async () => {
      const first = await authPost(managerToken, '/goods-receipts', receiptPayload());
      const second = await authPost(managerToken, '/goods-receipts', receiptPayload());
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);

      await authDelete(managerToken, `/goods-receipts/${first.body.data.id}`);

      const third = await authPost(managerToken, '/goods-receipts', receiptPayload());
      expect(third.status).toBe(201);
      expect(third.body.data.code).not.toBe(second.body.data.code);
      expect(third.body.data.code).not.toBe(first.body.data.code);
    });

    it('creates unique codes when drafts are created in parallel', async () => {
      const results = await Promise.all(
        Array.from({ length: 5 }, () => authPost(managerToken, '/goods-issues', issuePayload()))
      );
      results.forEach((res) => expect(res.status).toBe(201));
      const codes = results.map((res) => res.body.data.code);
      expect(new Set(codes).size).toBe(codes.length);
    });

    it('confirms a goods issue only once under parallel confirm requests', async () => {
      const invPath = `/inventories?warehouseId=${integrationEnv.fixtures.warehouse.id}&search=PRD-TEST`;
      const findQty = (res) =>
        Number(
          res.body.data.find((row) => row.productId === integrationEnv.fixtures.product.id)?.quantity ?? 0
        );

      const beforeQty = findQty(await authGet(managerToken, invPath));
      const createRes = await authPost(
        managerToken,
        '/goods-issues',
        issuePayload({ items: [{ productId: integrationEnv.fixtures.product.id, quantity: 2, unitPrice: 1 }] })
      );
      const id = createRes.body.data.id;

      const responses = await Promise.all([
        authPost(managerToken, `/goods-issues/${id}/confirm`),
        authPost(managerToken, `/goods-issues/${id}/confirm`),
      ]);
      const statuses = responses.map((res) => res.status).sort();
      expect(statuses).toEqual([200, 409]);

      const afterQty = findQty(await authGet(managerToken, invPath));
      expect(afterQty).toBe(beforeQty - 2);
    });

    it('rejects a stock take whose snapshot is stale, and accepts it after re-saving', async () => {
      const { warehouse, product } = integrationEnv.fixtures;
      const stPayload = {
        warehouseId: warehouse.id,
        takeDate: '2026-01-21',
        note: 'Stale snapshot test',
        items: [{ productId: product.id, countedQty: 50 }],
      };

      const stRes = await authPost(managerToken, '/stock-takes', stPayload);
      expect(stRes.status).toBe(201);
      const stId = stRes.body.data.id;

      const grRes = await authPost(managerToken, '/goods-receipts', receiptPayload());
      await authPost(managerToken, `/goods-receipts/${grRes.body.data.id}/confirm`);

      const staleConfirm = await authPost(managerToken, `/stock-takes/${stId}/confirm`);
      expect(staleConfirm.status).toBe(409);

      const resaved = await authPut(managerToken, `/stock-takes/${stId}`, stPayload);
      expect(resaved.status).toBe(200);

      const confirmRes = await authPost(managerToken, `/stock-takes/${stId}/confirm`);
      expect(confirmRes.status).toBe(200);
    });
  });

  describe('Stock Adjustment API', () => {
    function stockAdjustmentPayload(overrides = {}) {
      const { warehouse, product } = integrationEnv.fixtures;
      return {
        warehouseId: warehouse.id,
        adjustDate: '2026-01-21',
        reason: 'Integration adjustment',
        note: 'SA smoke',
        items: [{ productId: product.id, type: 'INCREASE', quantity: 5 }],
        ...overrides,
      };
    }

    describe('GET /stock-adjustments', () => {
      it('returns 401 without token', async () => {
        const res = await authGet('', '/stock-adjustments');
        expect(res.status).toBe(401);
      });

      it('returns 200 for staff with read permission', async () => {
        const res = await authGet(staffToken, '/stock-adjustments');
        expect(res.status).toBe(200);
      });
    });

    describe('POST /stock-adjustments', () => {
      it('returns 403 for staff without create permission', async () => {
        const res = await authPost(staffToken, '/stock-adjustments', stockAdjustmentPayload());
        expect(res.status).toBe(403);
      });

      it('returns 400 for short reason', async () => {
        const res = await authPost(
          managerToken,
          '/stock-adjustments',
          stockAdjustmentPayload({ reason: 'ab' })
        );
        expect(res.status).toBe(400);
      });

      it('returns 201 when manager creates draft adjustment', async () => {
        const res = await authPost(managerToken, '/stock-adjustments', stockAdjustmentPayload());
        expect(res.status).toBe(201);
        expect(res.body.data.status).toBe('DRAFT');
      });
    });

    describe('POST /stock-adjustments/:id/confirm', () => {
      it('returns 200 for INCREASE and updates inventory', async () => {
        const beforeRes = await authGet(
          managerToken,
          `/inventories?warehouseId=${integrationEnv.fixtures.warehouse.id}&search=PRD-TEST`
        );
        const beforeQty = Number(
          beforeRes.body.data.find((item) => item.productId === integrationEnv.fixtures.product.id)
            ?.quantity ?? 0
        );

        const createRes = await authPost(
          managerToken,
          '/stock-adjustments',
          stockAdjustmentPayload({
            items: [
              {
                productId: integrationEnv.fixtures.product.id,
                type: 'INCREASE',
                quantity: 7,
              },
            ],
          })
        );
        const confirmRes = await authPost(
          managerToken,
          `/stock-adjustments/${createRes.body.data.id}/confirm`
        );
        expect(confirmRes.status).toBe(200);
        expect(confirmRes.body.data.status).toBe('CONFIRMED');

        const afterRes = await authGet(
          managerToken,
          `/inventories?warehouseId=${integrationEnv.fixtures.warehouse.id}&search=PRD-TEST`
        );
        const afterQty = Number(
          afterRes.body.data.find((item) => item.productId === integrationEnv.fixtures.product.id)
            .quantity
        );
        expect(afterQty).toBe(beforeQty + 7);
      });

      it('returns 409 when DECREASE exceeds available stock', async () => {
        const createRes = await authPost(
          managerToken,
          '/stock-adjustments',
          stockAdjustmentPayload({
            items: [
              {
                productId: integrationEnv.fixtures.product.id,
                type: 'DECREASE',
                quantity: 99999,
              },
            ],
          })
        );
        const res = await authPost(
          managerToken,
          `/stock-adjustments/${createRes.body.data.id}/confirm`
        );
        expect(res.status).toBe(409);
      });

      it('returns 409 when confirming non-draft adjustment', async () => {
        const createRes = await authPost(managerToken, '/stock-adjustments', stockAdjustmentPayload());
        const id = createRes.body.data.id;
        await authPost(managerToken, `/stock-adjustments/${id}/confirm`);
        const res = await authPost(managerToken, `/stock-adjustments/${id}/confirm`);
        expect(res.status).toBe(409);
      });
    });
  });

  describe('Report API', () => {
    describe('GET /reports/:type', () => {
      it('returns 401 without token', async () => {
        const res = await authGet('', '/reports/inventory');
        expect(res.status).toBe(401);
      });

      it('returns 200 inventory report for staff with report:read', async () => {
        const res = await authGet(staffToken, '/reports/inventory');
        expect(res.status).toBe(200);
        expect(res.body.data).toBeDefined();
      });

      it('returns 200 stock-takes report for manager', async () => {
        const res = await authGet(managerToken, '/reports/stock-takes');
        expect(res.status).toBe(200);
      });

      it('returns 200 stock-adjustments report for manager', async () => {
        const res = await authGet(managerToken, '/reports/stock-adjustments');
        expect(res.status).toBe(200);
      });
    });

    describe('GET /reports/:type/export', () => {
      it('returns 403 for staff without report:export', async () => {
        const res = await authGet(staffToken, '/reports/inventory/export?format=excel');
        expect(res.status).toBe(403);
      });

      it('returns 200 excel file for manager', async () => {
        const res = await authGet(managerToken, '/reports/inventory/export?format=excel');
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toContain(
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
      });

      it('returns 200 pdf file for manager', async () => {
        const res = await authGet(managerToken, '/reports/inventory/export?format=pdf');
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toContain('application/pdf');
      });
    });
  });

  describe('Audit Log API', () => {
    describe('GET /audit-logs', () => {
      it('returns 401 without token', async () => {
        const res = await authGet('', '/audit-logs');
        expect(res.status).toBe(401);
      });

      it('returns 403 for manager without audit-log:read', async () => {
        const res = await authGet(managerToken, '/audit-logs');
        expect(res.status).toBe(403);
      });

      it('returns 200 paginated list for admin', async () => {
        const res = await authGet(adminToken, '/audit-logs');
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.data)).toBe(true);
      });

      it('returns stock-take confirm events after ST confirm', async () => {
        const createRes = await authPost(managerToken, '/stock-takes', {
          warehouseId: integrationEnv.fixtures.warehouse.id,
          takeDate: '2026-01-22',
          note: 'Audit ST',
          items: [{ productId: integrationEnv.fixtures.product.id, countedQty: 80 }],
        });
        await authPost(managerToken, `/stock-takes/${createRes.body.data.id}/confirm`);

        const res = await authGet(adminToken, '/audit-logs?module=stock-take&search=STOCK_TAKE_CONFIRM');
        expect(res.status).toBe(200);
        expect(
          res.body.data.some(
            (log) => log.action === 'STOCK_TAKE_CONFIRM' || log.module === 'stock-take'
          )
        ).toBe(true);
      });

      it('returns stock-adjustment confirm events after SA confirm', async () => {
        const createRes = await authPost(managerToken, '/stock-adjustments', {
          warehouseId: integrationEnv.fixtures.warehouse.id,
          adjustDate: '2026-01-22',
          reason: 'Audit SA increase',
          items: [
            {
              productId: integrationEnv.fixtures.product.id,
              type: 'INCREASE',
              quantity: 1,
            },
          ],
        });
        await authPost(managerToken, `/stock-adjustments/${createRes.body.data.id}/confirm`);

        const res = await authGet(
          adminToken,
          '/audit-logs?module=stock-adjustment'
        );
        expect(res.status).toBe(200);
        expect(res.body.data.some((log) => log.action === 'STOCK_ADJUSTMENT_CONFIRM')).toBe(true);
      });
    });

    describe('GET /audit-logs/:id', () => {
      it('returns 404 for unknown audit log', async () => {
        const res = await authGet(
          adminToken,
          '/audit-logs/550e8400-e29b-41d4-a716-446655440000'
        );
        expect(res.status).toBe(404);
      });

      it('returns 200 for existing audit log', async () => {
        const listRes = await authGet(adminToken, '/audit-logs?limit=1');
        expect(listRes.status).toBe(200);
        expect(listRes.body.data.length).toBeGreaterThan(0);
        const id = listRes.body.data[0].id;
        const res = await authGet(adminToken, `/audit-logs/${id}`);
        expect(res.status).toBe(200);
        expect(res.body.data.id).toBe(id);
      });
    });
  });

  describe('Business dates', () => {
    const ymd = (date) => date.toISOString().slice(0, 10);
    const EXPIRY = '2035-02-28';
    let expiryProduct;

    beforeAll(async () => {
      const res = await authPost(managerToken, '/products', {
        code: 'PRD-EXPIRY',
        name: 'Sản phẩm có HSD',
        trackExpiry: true,
      });
      expiryProduct = res.body.data;
    });

    async function findLot(lotCode) {
      const res = await authGet(managerToken, `/inventories/lots?search=${lotCode}`);
      return res.body.data.find((lot) => lot.lotCode === lotCode);
    }

    async function confirmReceipt(overrides) {
      const created = await authPost(managerToken, '/goods-receipts', receiptPayload(overrides));
      expect(created.status).toBe(201);
      const confirmed = await authPost(managerToken, `/goods-receipts/${created.body.data.id}/confirm`);
      expect(confirmed.status).toBe(200);
      return created.body.data;
    }

    it('keeps the expiry date through receipt, confirm and stock take', async () => {
      const { warehouse } = integrationEnv.fixtures;
      const receipt = await confirmReceipt({
        items: [{ productId: expiryProduct.id, lotCode: 'LOT-DATE', expiryDate: EXPIRY, quantity: 10 }],
      });
      expect(receipt.items[0].expiryDate.slice(0, 10)).toBe(EXPIRY);
      expect((await findLot('LOT-DATE')).expiryDate.slice(0, 10)).toBe(EXPIRY);

      for (const countedQty of [9, 8]) {
        const take = await authPost(managerToken, '/stock-takes', {
          warehouseId: warehouse.id,
          takeDate: '2026-01-20',
          items: [{ productId: expiryProduct.id, lotCode: 'LOT-DATE', countedQty }],
        });
        const confirmed = await authPost(managerToken, `/stock-takes/${take.body.data.id}/confirm`);
        expect(confirmed.status).toBe(200);
      }

      const lot = await findLot('LOT-DATE');
      expect(lot.quantity).toBe(8);
      expect(lot.expiryDate.slice(0, 10)).toBe(EXPIRY);
    });

    it('keeps the expiry date of a lot created by a stock adjustment', async () => {
      const { warehouse } = integrationEnv.fixtures;
      const created = await authPost(managerToken, '/stock-adjustments', {
        warehouseId: warehouse.id,
        adjustDate: '2026-01-20',
        reason: 'Kiểm tra HSD',
        items: [
          { productId: expiryProduct.id, lotCode: 'LOT-ADJ', expiryDate: EXPIRY, type: 'INCREASE', quantity: 3 },
        ],
      });
      await authPost(managerToken, `/stock-adjustments/${created.body.data.id}/confirm`);
      expect((await findLot('LOT-ADJ')).expiryDate.slice(0, 10)).toBe(EXPIRY);
    });

    it('accepts goods that expire on the receipt date and rejects earlier ones', async () => {
      const item = { productId: expiryProduct.id, lotCode: 'LOT-EDGE', quantity: 1 };
      const sameDay = await authPost(
        managerToken,
        '/goods-receipts',
        receiptPayload({ receiptDate: EXPIRY, items: [{ ...item, expiryDate: EXPIRY }] })
      );
      expect(sameDay.status).toBe(201);

      const earlier = await authPost(
        managerToken,
        '/goods-receipts',
        receiptPayload({ receiptDate: EXPIRY, items: [{ ...item, expiryDate: '2035-02-27' }] })
      );
      expect(earlier.status).toBe(400);
    });

    it('stores the document date as entered and rejects impossible dates', async () => {
      const ok = await authPost(managerToken, '/goods-receipts', receiptPayload({ receiptDate: '2026-03-01' }));
      expect(ok.body.data.receiptDate.slice(0, 10)).toBe('2026-03-01');

      const bad = await authPost(managerToken, '/goods-receipts', receiptPayload({ receiptDate: '2026-02-30' }));
      expect(bad.status).toBe(400);
    });

    it('counts only documents dated today on the dashboard', async () => {
      const today = todayDateOnly();
      const countToday = async () =>
        (await authGet(managerToken, '/dashboard/overview')).body.data.summary.receiptsToday;
      const before = await countToday();

      await confirmReceipt({ receiptDate: ymd(addDays(today, -1)) });
      await confirmReceipt({ receiptDate: ymd(addDays(today, 1)) });
      expect(await countToday()).toBe(before);

      await confirmReceipt({ receiptDate: ymd(today) });
      expect(await countToday()).toBe(before + 1);
    });

    it('puts the first day of a month into that month on the chart', async () => {
      const today = todayDateOnly();
      const first = ymd(today).slice(0, 8) + '01';
      const currentMonth = async () =>
        (await authGet(managerToken, '/dashboard/overview')).body.data.monthlyChart.at(-1);
      const before = await currentMonth();
      expect(before.month).toBe(`${first.slice(5, 7)}/${first.slice(0, 4)}`);

      await confirmReceipt({ receiptDate: first });
      expect((await currentMonth()).receipts).toBe(before.receipts + 1);
    });
  });

  describe('Draft ownership and confirm permission', () => {
    const payloads = {
      '/goods-receipts': () => receiptPayload(),
      '/goods-issues': () => issuePayload({
        items: [{ productId: integrationEnv.fixtures.product.id, quantity: 1, unitPrice: 1 }],
      }),
      '/stock-takes': () => ({
        warehouseId: integrationEnv.fixtures.warehouse.id,
        takeDate: '2026-01-20',
        items: [{ productId: integrationEnv.fixtures.product.id, countedQty: 50 }],
      }),
    };

    async function createDraft(token, path) {
      const res = await authPost(token, path, payloads[path]());
      expect(res.status).toBe(201);
      return res.body.data.id;
    }

    describe.each(Object.keys(payloads))('%s', (path) => {
      it('lets staff edit their own draft only', async () => {
        const own = await createDraft(staffToken, path);
        expect((await authPut(staffToken, `${path}/${own}`, payloads[path]())).status).toBe(200);

        const others = await createDraft(managerToken, path);
        const res = await authPut(staffToken, `${path}/${others}`, payloads[path]());
        expect(res.status).toBe(403);
      });

      it('does not let staff confirm, cancel or delete, even their own draft', async () => {
        const id = await createDraft(staffToken, path);
        expect((await authPost(staffToken, `${path}/${id}/confirm`)).status).toBe(403);
        expect((await authPost(staffToken, `${path}/${id}/cancel`)).status).toBe(403);
        expect((await authDelete(staffToken, `${path}/${id}`)).status).toBe(403);
        expect((await authGet(staffToken, `${path}/${id}`)).body.data.status).toBe('DRAFT');
      });

      it('lets a manager edit, confirm and cancel drafts created by staff', async () => {
        await confirmStock();
        const id = await createDraft(staffToken, path);
        expect((await authPut(managerToken, `${path}/${id}`, payloads[path]())).status).toBe(200);
        expect((await authPost(managerToken, `${path}/${id}/confirm`)).status).toBe(200);

        const other = await createDraft(staffToken, path);
        expect((await authPost(managerToken, `${path}/${other}/cancel`)).status).toBe(200);
      });
    });

    async function confirmStock() {
      const id = await createDraft(managerToken, '/goods-receipts');
      await authPost(managerToken, `/goods-receipts/${id}/confirm`);
    }

    it('applies the same rules to a custom role on stock adjustments', async () => {
      const path = '/stock-adjustments';
      const payload = {
        warehouseId: integrationEnv.fixtures.warehouse.id,
        adjustDate: '2026-01-21',
        reason: 'Vai trò tùy chỉnh',
        items: [{ productId: integrationEnv.fixtures.product.id, type: 'INCREASE', quantity: 1 }],
      };
      const groups = (await authGet(adminToken, '/roles/meta/permissions')).body.data;
      const permissionIds = groups['stock-adjustment']
        .filter((p) => /:(read|create|update)$/.test(p.code))
        .map((p) => p.id);
      const role = await authPost(adminToken, '/roles', { name: 'Adjuster', permissionIds });
      await authPost(adminToken, '/users', {
        email: 'adjuster@wms.com',
        fullName: 'Adjuster',
        password: 'Adjuster@123',
        roleId: role.body.data.id,
      });
      const { accessToken } = await loginAs('adjuster@wms.com', 'Adjuster@123');

      const own = (await authPost(accessToken, path, payload)).body.data.id;
      const others = (await authPost(managerToken, path, payload)).body.data.id;
      expect((await authPut(accessToken, `${path}/${own}`, payload)).status).toBe(200);
      expect((await authPut(accessToken, `${path}/${others}`, payload)).status).toBe(403);
      expect((await authPost(accessToken, `${path}/${own}/confirm`)).status).toBe(403);
      expect((await authPost(managerToken, `${path}/${own}/confirm`)).status).toBe(200);
    });
  });

  describe('Audit log date filter', () => {
    it('covers the whole business day in Vietnam time', async () => {
      const times = ['2031-05-09T23:59:59.999', '2031-05-10T00:30:00', '2031-05-10T23:59:59.500', '2031-05-11T00:00:00'];
      await integrationEnv.prisma.auditLog.createMany({
        data: times.map((time) => ({ action: 'TEST', module: 'date-filter', description: time, createdAt: new Date(`${time}+07:00`) })),
      });

      const res = await authGet(adminToken, '/audit-logs?module=date-filter&dateFrom=2031-05-10&dateTo=2031-05-10');
      expect(res.body.data.map((row) => row.description).sort()).toEqual([times[1], times[2]]);
    });

    it('rejects an invalid date', async () => {
      expect((await authGet(adminToken, '/audit-logs?dateFrom=abc')).status).toBe(400);
    });
  });

  describe('Stock adjustment by lot', () => {
    let product;

    // Một lô đã hết hạn và một lô còn hạn, mỗi lô 10.
    beforeAll(async () => {
      const created = await authPost(managerToken, '/products', {
        code: 'PRD-ADJ-LOT',
        name: 'Sản phẩm điều chỉnh lô',
        trackExpiry: true,
      });
      product = created.body.data;

      const receipt = await authPost(
        managerToken,
        '/goods-receipts',
        receiptPayload({
          receiptDate: '2026-01-10',
          items: [
            { productId: product.id, lotCode: 'ADJ-OLD', expiryDate: '2026-01-15', quantity: 10 },
            { productId: product.id, lotCode: 'ADJ-NEW', expiryDate: '2035-01-15', quantity: 10 },
          ],
        })
      );
      const res = await authPost(managerToken, `/goods-receipts/${receipt.body.data.id}/confirm`);
      expect(res.status).toBe(200);
    });

    function payload(items) {
      return {
        warehouseId: integrationEnv.fixtures.warehouse.id,
        adjustDate: '2026-02-01',
        reason: 'Hủy hàng theo lô',
        items: items.map((item) => ({ productId: product.id, type: 'DECREASE', ...item })),
      };
    }

    const create = (items) => authPost(managerToken, '/stock-adjustments', payload(items));
    const confirm = (id) => authPost(managerToken, `/stock-adjustments/${id}/confirm`);

    async function lotQuantities() {
      const lots = await integrationEnv.prisma.inventoryLot.findMany({ where: { productId: product.id } });
      return Object.fromEntries(lots.map((lot) => [lot.lotCode, Number(lot.quantity)]));
    }

    it('requires a lot when decreasing a product with expiry tracking', async () => {
      expect((await create([{ quantity: 1 }])).status).toBe(400);
      expect((await create([{ quantity: 1, lotCode: '  ' }])).status).toBe(400);
    });

    it('rejects a lot that does not exist in the warehouse', async () => {
      const res = await create([{ quantity: 1, lotCode: 'KHONG-CO' }]);
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('KHONG-CO');
    });

    it('writes off an expired lot and leaves other lots untouched', async () => {
      const created = await create([{ quantity: 4, lotCode: 'adj-old' }]);
      expect(created.status).toBe(201);
      expect(created.body.data.items[0]).toMatchObject({ lotCode: 'ADJ-OLD' });
      expect(created.body.data.items[0].expiryDate.slice(0, 10)).toBe('2026-01-15');

      expect((await confirm(created.body.data.id)).status).toBe(200);
      expect(await lotQuantities()).toEqual({ 'ADJ-OLD': 6, 'ADJ-NEW': 10 });
    });

    it('decreases the chosen lot even when another lot expires first', async () => {
      const created = await create([{ quantity: 3, lotCode: 'ADJ-NEW' }]);
      expect((await confirm(created.body.data.id)).status).toBe(200);
      expect(await lotQuantities()).toEqual({ 'ADJ-OLD': 6, 'ADJ-NEW': 7 });
    });

    it('decreases several lots of one product in the same document', async () => {
      const created = await create([
        { quantity: 1, lotCode: 'ADJ-OLD' },
        { quantity: 2, lotCode: 'ADJ-NEW' },
      ]);
      expect((await confirm(created.body.data.id)).status).toBe(200);
      expect(await lotQuantities()).toEqual({ 'ADJ-OLD': 5, 'ADJ-NEW': 5 });

      const total = await integrationEnv.prisma.inventory.findFirst({ where: { productId: product.id } });
      expect(Number(total.quantity)).toBe(10);
    });

    it('returns 409 without touching stock when the chosen lot is short, even if other lots have enough', async () => {
      const created = await create([
        { quantity: 1, lotCode: 'ADJ-NEW' },
        { quantity: 8, lotCode: 'ADJ-OLD' },
      ]);
      const res = await confirm(created.body.data.id);
      expect(res.status).toBe(409);
      expect(res.body.message).toContain('ADJ-OLD');
      expect(await lotQuantities()).toEqual({ 'ADJ-OLD': 5, 'ADJ-NEW': 5 });
    });

    it('refuses to confirm an old draft without a chosen lot, and accepts it after editing', async () => {
      const created = await create([{ quantity: 1, lotCode: 'ADJ-NEW' }]);
      const id = created.body.data.id;
      await integrationEnv.prisma.stockAdjustmentItem.updateMany({
        where: { stockAdjustmentId: id },
        data: { lotCode: 'DEFAULT', expiryDate: null },
      });

      const res = await confirm(id);
      expect(res.status).toBe(409);
      expect(res.body.message).toContain('chọn lô');
      expect(await lotQuantities()).toEqual({ 'ADJ-OLD': 5, 'ADJ-NEW': 5 });

      const updated = await authPut(
        managerToken,
        `/stock-adjustments/${id}`,
        payload([{ quantity: 1, lotCode: 'ADJ-NEW' }])
      );
      expect(updated.status).toBe(200);
      expect((await confirm(id)).status).toBe(200);
      expect(await lotQuantities()).toEqual({ 'ADJ-OLD': 5, 'ADJ-NEW': 4 });
    });

    it('still blocks expired lots on goods issues', async () => {
      const created = await authPost(
        managerToken,
        '/goods-issues',
        issuePayload({ items: [{ productId: product.id, quantity: 5, unitPrice: 1 }] })
      );
      const res = await authPost(managerToken, `/goods-issues/${created.body.data.id}/confirm`);
      expect(res.status).toBe(409);
      expect(await lotQuantities()).toEqual({ 'ADJ-OLD': 5, 'ADJ-NEW': 4 });
    });
  });

  describe('Staff access to administration', () => {
    it.each(['/users', '/users/meta/roles', '/roles', '/roles/meta/permissions', '/audit-logs'])(
      'returns 403 for %s',
      async (path) => {
        expect((await authGet(staffToken, path)).status).toBe(403);
      }
    );
  });

  describe('Inventory correctness', () => {
    let product;

    beforeAll(async () => {
      product = await createProduct('PRD-INV7');
    });

    async function createProduct(code, overrides = {}) {
      const res = await authPost(managerToken, '/products', {
        code,
        name: `Sản phẩm ${code}`,
        trackExpiry: true,
        ...overrides,
      });
      expect(res.status).toBe(201);
      return res.body.data;
    }

    const draftReceipt = (items) =>
      authPost(managerToken, '/goods-receipts', receiptPayload({ receiptDate: '2026-01-10', items }));
    const confirmReceipt = (id) => authPost(managerToken, `/goods-receipts/${id}/confirm`);

    async function receive(items) {
      const created = await draftReceipt(items);
      expect(created.status).toBe(201);
      const res = await confirmReceipt(created.body.data.id);
      expect(res.status).toBe(200);
    }

    async function adjust(item) {
      const created = await authPost(managerToken, '/stock-adjustments', {
        warehouseId: integrationEnv.fixtures.warehouse.id,
        adjustDate: '2026-02-01',
        reason: 'Điều chỉnh kiểm tra',
        items: [item],
      });
      expect(created.status).toBe(201);
      return authPost(managerToken, `/stock-adjustments/${created.body.data.id}/confirm`);
    }

    const findLots = (productId) =>
      integrationEnv.prisma.inventoryLot.findMany({ where: { productId }, orderBy: { lotCode: 'asc' } });
    const ymd = (date) => date.toISOString().slice(0, 10);

    it('allocates an exact decimal quantity across lots', async () => {
      const decimal = await createProduct('PRD-DECIMAL');
      await receive([
        { productId: decimal.id, lotCode: 'D1', expiryDate: '2035-01-01', quantity: 0.7 },
        { productId: decimal.id, lotCode: 'D2', expiryDate: '2035-02-01', quantity: 0.1 },
      ]);
      const issue = await authPost(
        managerToken,
        '/goods-issues',
        issuePayload({ items: [{ productId: decimal.id, quantity: 0.8, unitPrice: 1 }] })
      );
      const preview = await authGet(managerToken, `/goods-issues/${issue.body.data.id}/fefo-preview`);
      expect(preview.body.data.canConfirm).toBe(true);
      expect(preview.body.data.items[0].availableQty).toBe(0.8);
      expect(preview.body.data.items[0].allocations.map((a) => a.quantity)).toEqual([0.7, 0.1]);

      const res = await authPost(managerToken, `/goods-issues/${issue.body.data.id}/confirm`);
      expect(res.status).toBe(200);
      expect((await findLots(decimal.id)).map((lot) => Number(lot.quantity))).toEqual([0, 0]);
    });

    it('snapshots 0 for a lot that does not exist yet, then counts it in', async () => {
      await receive([{ productId: product.id, lotCode: 'HAVE', expiryDate: '2035-01-01', quantity: 12 }]);
      const take = await authPost(managerToken, '/stock-takes', {
        warehouseId: integrationEnv.fixtures.warehouse.id,
        takeDate: '2026-02-02',
        items: [{ productId: product.id, lotCode: 'FOUND', expiryDate: '2035-03-01', countedQty: 3 }],
      });
      expect(take.body.data.items[0]).toMatchObject({ systemQty: 0, variance: 3 });

      expect((await authPost(managerToken, `/stock-takes/${take.body.data.id}/confirm`)).status).toBe(200);
      const total = await integrationEnv.prisma.inventory.findFirst({ where: { productId: product.id } });
      expect(Number(total.quantity)).toBe(15);
    });

    it('rejects a receipt that reuses a lot code with a different expiry date', async () => {
      const other = await createProduct('PRD-LOTEXP');
      const line = { productId: other.id, lotCode: 'L1', quantity: 5 };
      await receive([{ ...line, expiryDate: '2035-01-01' }]);

      const early = await draftReceipt([{ ...line, expiryDate: '2035-06-01' }]);
      expect(early.status).toBe(409);
      expect(early.body.message).toContain('L1');

      await receive([{ ...line, expiryDate: '2035-01-01' }]);
      const [lot] = await findLots(other.id);
      expect([ymd(lot.expiryDate), Number(lot.quantity)]).toEqual(['2035-01-01', 10]);
    });

    it('checks the lot expiry again on confirm, when two drafts disagree', async () => {
      const other = await createProduct('PRD-LOTRACE');
      const line = { productId: other.id, lotCode: 'L1', quantity: 5 };
      const a = await draftReceipt([{ ...line, expiryDate: '2035-01-01' }]);
      const b = await draftReceipt([{ ...line, expiryDate: '2035-06-01' }]);

      const results = await Promise.all([confirmReceipt(a.body.data.id), confirmReceipt(b.body.data.id)]);
      expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
      const [lot] = await findLots(other.id);
      expect(Number(lot.quantity)).toBe(5);
    });

    it('lets an INCREASE adjustment correct the expiry date of a lot', async () => {
      const other = await createProduct('PRD-LOTFIX');
      await receive([{ productId: other.id, lotCode: 'L1', expiryDate: '2035-01-01', quantity: 5 }]);
      const res = await adjust({
        productId: other.id,
        lotCode: 'L1',
        expiryDate: '2035-09-09',
        type: 'INCREASE',
        quantity: 1,
      });
      expect(res.status).toBe(200);
      const [lot] = await findLots(other.id);
      expect([ymd(lot.expiryDate), Number(lot.quantity)]).toEqual(['2035-09-09', 6]);
    });

    it('corrects only the expiry date with a zero-quantity INCREASE', async () => {
      const other = await createProduct('PRD-ZERO');
      await receive([{ productId: other.id, lotCode: 'L1', expiryDate: '2035-01-01', quantity: 5 }]);
      const line = { productId: other.id, lotCode: 'L1', expiryDate: '2035-08-08', type: 'INCREASE', quantity: 0 };
      expect((await adjust(line)).status).toBe(200);

      const [lot] = await findLots(other.id);
      expect([ymd(lot.expiryDate), Number(lot.quantity)]).toEqual(['2035-08-08', 5]);
    });

    it('rejects zero quantity anywhere else', async () => {
      const plain = await createProduct('PRD-ZERO-PLAIN', { trackExpiry: false });
      const post = (item) =>
        authPost(managerToken, '/stock-adjustments', {
          warehouseId: integrationEnv.fixtures.warehouse.id,
          adjustDate: '2026-02-01',
          reason: 'Số lượng 0',
          items: [{ quantity: 0, ...item }],
        });
      const lotLine = { productId: product.id, expiryDate: '2035-01-01' };
      expect((await post({ ...lotLine, lotCode: 'HAVE', type: 'DECREASE' })).status).toBe(400);
      expect((await post({ ...lotLine, lotCode: 'CHUA-CO', type: 'INCREASE' })).status).toBe(400);
      expect((await post({ productId: plain.id, type: 'INCREASE' })).status).toBe(400);
      expect((await post({ ...lotLine, lotCode: 'HAVE', type: 'INCREASE', quantity: -1 })).status).toBe(400);
    });

    it('requires an expiry date when a stock take adds a new lot', async () => {
      const take = (item) =>
        authPost(managerToken, '/stock-takes', {
          warehouseId: integrationEnv.fixtures.warehouse.id,
          takeDate: '2026-02-02',
          items: [{ productId: product.id, countedQty: 1, ...item }],
        });
      expect((await take({ lotCode: 'NO-DATE' })).status).toBe(400);
      expect((await take({ lotCode: 'NO-DATE', expiryDate: '2035-01-01' })).status).toBe(201);
      expect((await take({ lotCode: 'HAVE' })).status).toBe(201);
    });

    it('returns expiry tracking of stock take products, needed by the edit form', async () => {
      const list = await authGet(managerToken, '/stock-takes?limit=1');
      const detail = await authGet(managerToken, `/stock-takes/${list.body.data[0].id}`);
      expect(detail.body.data.items[0].product.trackExpiry).toBe(true);
    });

    it('rejects invalid expiry dates on every document', async () => {
      const { warehouse } = integrationEnv.fixtures;
      const line = { productId: product.id, lotCode: 'BAD', expiryDate: '2035-02-30' };
      const responses = [
        await draftReceipt([{ ...line, quantity: 1 }]),
        await authPost(managerToken, '/stock-takes', {
          warehouseId: warehouse.id,
          takeDate: '2026-02-02',
          items: [{ ...line, countedQty: 1 }],
        }),
        await authPost(managerToken, '/stock-adjustments', {
          warehouseId: warehouse.id,
          adjustDate: '2026-02-02',
          reason: 'HSD sai',
          items: [{ ...line, type: 'INCREASE', quantity: 1 }],
        }),
      ];
      for (const res of responses) {
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('Ngày hết hạn không hợp lệ');
      }
    });

    it('does not allow changing expiry tracking while the product has stock', async () => {
      const off = await authPut(managerToken, `/products/${product.id}`, { trackExpiry: false });
      expect(off.status).toBe(409);

      const same = await authPut(managerToken, `/products/${product.id}`, { trackExpiry: true, name: 'Đổi tên' });
      expect(same.status).toBe(200);

      const empty = await createProduct('PRD-EMPTY', { trackExpiry: false });
      const on = await authPut(managerToken, `/products/${empty.id}`, { trackExpiry: true });
      expect(on.status).toBe(200);
    });

    it('refuses a receipt drafted before expiry tracking was enabled', async () => {
      const late = await createProduct('PRD-LATE', { trackExpiry: false });
      const draft = await draftReceipt([{ productId: late.id, quantity: 5 }]);
      expect((await authPut(managerToken, `/products/${late.id}`, { trackExpiry: true })).status).toBe(200);

      const res = await confirmReceipt(draft.body.data.id);
      expect(res.status).toBe(409);
      expect(await findLots(late.id)).toHaveLength(0);
    });

    it('maps the non-negative stock constraint to 409', async () => {
      const [lot] = await findLots(product.id);
      const error = await integrationEnv.prisma.inventoryLot
        .update({ where: { id: lot.id }, data: { quantity: -1 } })
        .catch((e) => e);
      expect(mapPrismaError(error)).toMatchObject({ statusCode: 409 });
    });

    it('waits for a busy product longer than the 5s Prisma default', async () => {
      const { prisma, fixtures } = integrationEnv;
      const draft = await draftReceipt([
        { productId: product.id, lotCode: 'HAVE', expiryDate: '2035-01-01', quantity: 1 },
      ]);
      const blocker = prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${fixtures.warehouse.id}), hashtext(${product.id}))`;
          await new Promise((resolve) => setTimeout(resolve, 6500));
        },
        { timeout: 15000 }
      );
      await new Promise((resolve) => setTimeout(resolve, 300));

      const res = await confirmReceipt(draft.body.data.id);
      await blocker;
      expect(res.status).toBe(200);
    });
  });

  describe('Refresh token rotation', () => {
    const refresh = (refreshToken) => refreshRequest(refreshToken);
    const ageRevokedTokens = () =>
      integrationEnv.prisma.refreshToken.updateMany({
        where: { revokedAt: { not: null } },
        data: { revokedAt: new Date(Date.now() - 60 * 1000) },
      });

    it('issues a new refresh token and invalidates the old one', async () => {
      const { refreshToken } = await loginAs('staff@wms.com', 'Staff@123');
      const first = await refresh(refreshToken);
      expect(first.status).toBe(200);
      expect(refreshCookieFrom(first)).toBeTruthy();
      expect(refreshCookieFrom(first)).not.toBe(refreshToken);

      expect((await refresh(refreshToken)).status).toBe(401);
      expect((await refresh(refreshCookieFrom(first))).status).toBe(200);
    });

    it('lets only one of two simultaneous refreshes win, without ending the session', async () => {
      const { refreshToken } = await loginAs('staff@wms.com', 'Staff@123');
      const results = await Promise.all([refresh(refreshToken), refresh(refreshToken)]);
      expect(results.map((res) => res.status).sort()).toEqual([200, 401]);

      const winner = results.find((res) => res.status === 200);
      expect((await refresh(refreshCookieFrom(winner))).status).toBe(200);
    });

    it('ends the whole session when an old token is replayed, but not other sessions', async () => {
      const stolen = await loginAs('staff@wms.com', 'Staff@123');
      const otherDevice = await loginAs('staff@wms.com', 'Staff@123');
      const rotated = await refresh(stolen.refreshToken);
      await ageRevokedTokens();

      expect((await refresh(stolen.refreshToken)).status).toBe(401);
      expect((await refresh(refreshCookieFrom(rotated))).status).toBe(401);
      expect((await refresh(otherDevice.refreshToken)).status).toBe(200);

      const audit = await authGet(adminToken, '/audit-logs?action=REFRESH_TOKEN_REUSE');
      expect(audit.body.data.length).toBeGreaterThan(0);
    });

    it('does not affect other sessions when a logged-out token is replayed', async () => {
      const a = await loginAs('staff@wms.com', 'Staff@123');
      const b = await loginAs('staff@wms.com', 'Staff@123');
      await logoutRequest(a.accessToken, a.refreshToken);
      await ageRevokedTokens();
      expect((await refresh(a.refreshToken)).status).toBe(401);
      expect((await refresh(b.refreshToken)).status).toBe(200);
    });

    it('removes expired tokens of the user on login', async () => {
      const { prisma, fixtures } = integrationEnv;
      await prisma.refreshToken.create({
        data: { userId: fixtures.users.staff.id, tokenHash: 'expired-hash', expiresAt: new Date('2020-01-01') },
      });
      await loginAs('staff@wms.com', 'Staff@123');
      expect(await prisma.refreshToken.findUnique({ where: { tokenHash: 'expired-hash' } })).toBeNull();
    });
  });

  describe('Privilege escalation', () => {
    let hrToken;
    let hrUser;
    let hrRoleId;
    let codes;
    const idsOf = (...list) => list.map((code) => codes.get(code));

    beforeAll(async () => {
      const groups = (await authGet(adminToken, '/roles/meta/permissions')).body.data;
      codes = new Map(Object.values(groups).flat().map((p) => [p.code, p.id]));
      const role = await authPost(adminToken, '/roles', {
        name: 'HR',
        permissionIds: idsOf(
          'user:read', 'user:create', 'user:update', 'user:delete',
          'role:read', 'role:create', 'role:update', 'role:delete'
        ),
      });
      hrRoleId = role.body.data.id;
      const user = await authPost(adminToken, '/users', {
        email: 'hr@wms.com', fullName: 'HR User', password: 'HrUser@123', roleId: hrRoleId,
      });
      hrUser = user.body.data;
      hrToken = (await loginAs('hr@wms.com', 'HrUser@123')).accessToken;
    });

    const roleId = (key) => integrationEnv.fixtures.roles[key].id;
    const userId = (key) => integrationEnv.fixtures.users[key].id;

    it('cannot assign a role with more permissions, to itself or to others', async () => {
      expect((await authPut(hrToken, `/users/${hrUser.id}`, { roleId: roleId('ADMIN') })).status).toBe(403);
      const res = await authPost(hrToken, '/users', {
        email: 'evil@wms.com', fullName: 'Evil', password: 'Evil@1234', roleId: roleId('ADMIN'),
      });
      expect(res.status).toBe(403);
    });

    it('cannot take over or disable a more privileged account', async () => {
      const admin = `/users/${userId('admin')}`;
      const password = { newPassword: 'Hacked@123', confirmPassword: 'Hacked@123' };
      expect((await authPost(hrToken, `${admin}/reset-password`, password)).status).toBe(403);
      expect((await authPatch(hrToken, `${admin}/status`, { status: 'INACTIVE' })).status).toBe(403);
      expect((await authPost(hrToken, `${admin}/unlock`)).status).toBe(403);
      expect((await authPut(hrToken, admin, { fullName: 'Hacked' })).status).toBe(403);
      expect((await authPut(hrToken, admin, { roleId: hrRoleId })).status).toBe(403);
      expect((await authDelete(hrToken, admin)).status).toBe(403);
      expect((await loginRequest('admin@wms.com', 'Admin@123')).status).toBe(200);
    });

    it('cannot grant permissions it does not have, or edit stronger roles', async () => {
      const grant = { permissionIds: idsOf('user:read', 'user:update', 'role:update', 'goods-receipt:confirm') };
      expect((await authPut(hrToken, `/roles/${hrRoleId}`, grant)).status).toBe(403);
      expect((await authPost(hrToken, '/roles', { name: 'Sneaky', ...grant })).status).toBe(403);
      expect((await authPut(hrToken, `/roles/${roleId('MANAGER')}`, { permissionIds: idsOf('user:read') })).status).toBe(403);
    });

    it('can still manage users and roles within its own permissions', async () => {
      const role = await authPost(hrToken, '/roles', { name: 'Viewer', permissionIds: idsOf('user:read') });
      expect(role.status).toBe(201);
      const user = await authPost(hrToken, '/users', {
        email: 'viewer@wms.com', fullName: 'Viewer', password: 'Viewer@123', roleId: role.body.data.id,
      });
      expect(user.status).toBe(201);
      expect((await authPatch(hrToken, `/users/${user.body.data.id}/status`, { status: 'INACTIVE' })).status).toBe(200);
    });

    it('uses current permissions, not the ones in an old token', async () => {
      const { prisma } = integrationEnv;
      const permissionId = codes.get('user:read');
      await prisma.rolePermission.delete({ where: { roleId_permissionId: { roleId: hrRoleId, permissionId } } });
      const res = await authPost(hrToken, '/roles', { name: 'Stale', permissionIds: idsOf('user:read') });
      await prisma.rolePermission.create({ data: { roleId: hrRoleId, permissionId } });
      expect(res.status).toBe(403);
    });

    it('never lets the Admin role lose permissions', async () => {
      const path = `/roles/${roleId('ADMIN')}`;
      expect((await authPut(adminToken, path, { permissionIds: idsOf('user:read') })).status).toBe(409);
      expect((await authPut(adminToken, path, { permissionIds: [...codes.values()] })).status).toBe(200);
    });
  });

  describe('Upload validation', () => {
    const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const send = (folder, buffer, contentType, name = 'a.png') =>
      http()
        .post(`/api/v1/uploads?folder=${folder}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('file', buffer, { filename: name, contentType });

    it('accepts a real image (503 because storage is off in tests)', async () => {
      expect((await send('avatars', PNG, 'image/png')).status).toBe(503);
    });

    it('rejects content that does not match the declared type', async () => {
      const html = Buffer.from('<script>alert(1)</script>');
      expect((await send('avatars', html, 'image/png')).status).toBe(400);
      expect((await send('products', html, 'image/jpeg')).status).toBe(400);
    });

    it('accepts only images for products', async () => {
      expect((await send('products', Buffer.from('%PDF-1.7 test'), 'application/pdf', 'a.pdf')).status).toBe(400);
    });

    it('returns 400 for an oversized file', async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
      const res = await send('uploads', big, 'image/png');
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('quá lớn');
    });
  });
});
