import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Pagination } from '@/components/shared/Pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { warehouseApi } from '@/features/master-data/api/masterDataApi';
import { inventoryApi } from '@/features/inventory/api/inventoryApi';

function expiryBadge(status) {
  if (status === 'EXPIRED') return <Badge variant="destructive">Hết hạn</Badge>;
  if (status === 'NEAR_EXPIRY') return <Badge variant="warning">Sắp hết hạn</Badge>;
  return <Badge variant="success">OK</Badge>;
}

export default function InventoryPage() {
  const [view, setView] = useState('summary');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [expiryStatus, setExpiryStatus] = useState('');

  const warehousesQuery = useQuery({
    queryKey: ['warehouses', 'options'],
    queryFn: async () => {
      const { data } = await warehouseApi.list({ limit: 100, status: 'ACTIVE' });
      return data.data || [];
    },
  });

  const listQuery = useQuery({
    queryKey: ['inventories', { page, search, warehouseId, lowStock, view, expiryStatus }],
    queryFn: async () => {
      const params = {
        page,
        limit: 10,
        search: search || undefined,
        warehouseId: warehouseId || undefined,
      };

      if (view === 'lots') {
        if (expiryStatus) params.expiryStatus = expiryStatus;
        const { data } = await inventoryApi.listLots(params);
        return data;
      }

      const { data } = await inventoryApi.list({
        ...params,
        lowStock: lowStock ? 'true' : undefined,
      });
      return data;
    },
  });

  const rows = listQuery.data?.data || [];
  const pagination = listQuery.data?.pagination;
  const warehouses = warehousesQuery.data || [];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Tồn kho</h2>
        <p className="text-muted-foreground">Theo dõi tồn tổng hoặc chi tiết theo lô / hạn sử dụng</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant={view === 'summary' ? 'default' : 'outline'} onClick={() => { setView('summary'); setPage(1); }}>
          Tổng hợp
        </Button>
        <Button variant={view === 'lots' ? 'default' : 'outline'} onClick={() => { setView('lots'); setPage(1); }}>
          Theo lô
        </Button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          placeholder="Tìm SP / kho / lô..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="sm:max-w-xs"
        />
        <Select
          value={warehouseId || 'ALL'}
          onValueChange={(value) => {
            setWarehouseId(value === 'ALL' ? '' : value);
            setPage(1);
          }}
        >
          <SelectTrigger className="sm:w-56">
            <SelectValue placeholder="Kho" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Tất cả kho</SelectItem>
            {warehouses.map((wh) => (
              <SelectItem key={wh.id} value={wh.id}>
                {wh.code} – {wh.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {view === 'summary' ? (
          <Select
            value={lowStock ? 'LOW' : 'ALL'}
            onValueChange={(value) => {
              setLowStock(value === 'LOW');
              setPage(1);
            }}
          >
            <SelectTrigger className="sm:w-48">
              <SelectValue placeholder="Tồn kho" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tất cả</SelectItem>
              <SelectItem value="LOW">Sắp hết</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <Select
            value={expiryStatus || 'ALL'}
            onValueChange={(value) => {
              setExpiryStatus(value === 'ALL' ? '' : value);
              setPage(1);
            }}
          >
            <SelectTrigger className="sm:w-48">
              <SelectValue placeholder="HSD" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tất cả HSD</SelectItem>
              <SelectItem value="NEAR_EXPIRY">Sắp hết hạn</SelectItem>
              <SelectItem value="EXPIRED">Đã hết hạn</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            {view === 'summary' ? (
              <TableRow>
                <TableHead>Kho</TableHead>
                <TableHead>Sản phẩm</TableHead>
                <TableHead>ĐVT</TableHead>
                <TableHead className="text-right">Tồn</TableHead>
                <TableHead className="text-right">Min</TableHead>
                <TableHead className="text-right">Giá trị</TableHead>
                <TableHead>Trạng thái</TableHead>
              </TableRow>
            ) : (
              <TableRow>
                <TableHead>Kho</TableHead>
                <TableHead>Sản phẩm</TableHead>
                <TableHead>Mã lô</TableHead>
                <TableHead>HSD</TableHead>
                <TableHead className="text-right">SL</TableHead>
                <TableHead className="text-right">Giá trị</TableHead>
                <TableHead>HSD</TableHead>
              </TableRow>
            )}
          </TableHeader>
          <TableBody>
            {listQuery.isLoading && (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            )}
            {!listQuery.isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  Chưa có dữ liệu tồn kho
                </TableCell>
              </TableRow>
            )}
            {view === 'summary' &&
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.warehouse?.code}</TableCell>
                  <TableCell>
                    <div className="font-medium">{row.product?.code}</div>
                    <div className="text-xs text-muted-foreground">{row.product?.name}</div>
                  </TableCell>
                  <TableCell>{row.product?.unit}</TableCell>
                  <TableCell className="text-right font-medium">{row.quantity}</TableCell>
                  <TableCell className="text-right">{row.minStock}</TableCell>
                  <TableCell className="text-right">
                    {Number(row.stockValue || 0).toLocaleString('vi-VN')}
                  </TableCell>
                  <TableCell>
                    {row.isLowStock ? (
                      <Badge variant="destructive">Sắp hết</Badge>
                    ) : (
                      <Badge variant="success">Đủ hàng</Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            {view === 'lots' &&
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.warehouse?.code}</TableCell>
                  <TableCell>
                    <div className="font-medium">{row.product?.code}</div>
                    <div className="text-xs text-muted-foreground">{row.product?.name}</div>
                  </TableCell>
                  <TableCell>{row.lotCode}</TableCell>
                  <TableCell>{row.expiryDate?.slice?.(0, 10) || '—'}</TableCell>
                  <TableCell className="text-right font-medium">{row.quantity}</TableCell>
                  <TableCell className="text-right">
                    {Number(row.stockValue || 0).toLocaleString('vi-VN')}
                  </TableCell>
                  <TableCell>{expiryBadge(row.expiryStatus)}</TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>

      {pagination && (
        <Pagination page={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} />
      )}
    </div>
  );
}
