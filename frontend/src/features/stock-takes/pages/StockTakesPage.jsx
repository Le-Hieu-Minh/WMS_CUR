import { useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Pencil, Plus, Trash2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Pagination } from '@/components/shared/Pagination';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { usePermissions } from '@/hooks/usePermissions';
import { todayISO } from '@/lib/date';
import { productApi, warehouseApi } from '@/features/master-data/api/masterDataApi';
import { stockTakeApi } from '@/features/stock-takes/api/stockTakeApi';
import { stockTakeSchema } from '@/features/stock-takes/schemas/stockTakeSchema';

const DEFAULT_LOT_CODE = 'DEFAULT';

function getErrorMessage(error) {
  return error?.response?.data?.message || 'Có lỗi xảy ra';
}

function formatExpiry(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

function emptyItem() {
  return { productId: '', lotCode: '', expiryDate: '', systemQty: 0, countedQty: 0, note: '' };
}

function emptyForm() {
  return {
    warehouseId: '',
    takeDate: todayISO(),
    note: '',
    items: [emptyItem()],
  };
}

function mapItemForForm(item) {
  return {
    productId: item.productId,
    lotCode: item.lotCode && item.lotCode !== DEFAULT_LOT_CODE ? item.lotCode : item.lotCode || '',
    expiryDate: formatExpiry(item.expiryDate),
    systemQty: item.systemQty ?? 0,
    countedQty: item.countedQty ?? 0,
    note: item.note || '',
  };
}

export default function StockTakesPage() {
  const queryClient = useQueryClient();
  const { hasPermission, draftActions } = usePermissions();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [formError, setFormError] = useState('');
  const [loadingProducts, setLoadingProducts] = useState(false);

  const listQuery = useQuery({
    queryKey: ['stock-takes', { page, search, status: statusFilter }],
    queryFn: async () => {
      const { data } = await stockTakeApi.list({
        page,
        limit: 10,
        search: search || undefined,
        status: statusFilter || undefined,
      });
      return data;
    },
  });

  const optionsQuery = useQuery({
    queryKey: ['stock-takes', 'options'],
    queryFn: async () => {
      const [warehouses, products] = await Promise.all([
        warehouseApi.list({ limit: 100, status: 'ACTIVE' }),
        productApi.list({ limit: 100, status: 'ACTIVE' }),
      ]);
      return {
        warehouses: warehouses.data.data || [],
        products: products.data.data || [],
      };
    },
    enabled: dialogOpen,
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(stockTakeSchema),
    defaultValues: emptyForm(),
  });

  const { fields, append, remove, replace } = useFieldArray({ control, name: 'items' });
  const warehouseId = watch('warehouseId');
  const watchedItems = watch('items');

  const productMap = useMemo(() => {
    const map = new Map();
    (optionsQuery.data?.products || []).forEach((product) => map.set(product.id, product));
    return map;
  }, [optionsQuery.data?.products]);

  useEffect(() => {
    if (!dialogOpen) return;
    if (editing) {
      reset({
        warehouseId: editing.warehouseId,
        takeDate: editing.takeDate?.slice?.(0, 10) || todayISO(),
        note: editing.note || '',
        items: editing.items?.map(mapItemForForm) || [emptyItem()],
      });
    } else {
      reset(emptyForm());
    }
  }, [dialogOpen, editing, reset]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['stock-takes'] });
    queryClient.invalidateQueries({ queryKey: ['inventories'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createMutation = useMutation({
    mutationFn: stockTakeApi.create,
    onSuccess: () => {
      invalidate();
      closeDialog();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => stockTakeApi.update(id, data),
    onSuccess: () => {
      invalidate();
      closeDialog();
    },
  });

  const confirmMutation = useMutation({
    mutationFn: stockTakeApi.confirm,
    onSuccess: () => {
      invalidate();
      setConfirmTarget(null);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: stockTakeApi.cancel,
    onSuccess: () => {
      invalidate();
      setCancelTarget(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: stockTakeApi.remove,
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
    },
  });

  const loadWarehouseStock = async (whId) => {
    if (!whId) return;
    setLoadingProducts(true);
    setFormError('');
    try {
      const { data } = await stockTakeApi.getWarehouseProducts(whId);
      const rows = data.data || [];
      if (rows.length === 0) {
        replace([emptyItem()]);
        setFormError('Kho này chưa có tồn kho. Thêm sản phẩm thủ công hoặc nhập kho trước.');
      } else {
        replace(rows.map(mapItemForForm));
      }
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setLoadingProducts(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setFormError('');
    setDialogOpen(true);
  };

  const openEdit = async (row) => {
    setFormError('');
    const { data } = await stockTakeApi.getById(row.id);
    setEditing(data.data);
    setDialogOpen(true);
  };

  const openView = async (row) => {
    const { data } = await stockTakeApi.getById(row.id);
    setViewing(data.data);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditing(null);
    setFormError('');
  };

  const onSubmit = async (values) => {
    setFormError('');
    const payload = {
      warehouseId: values.warehouseId,
      takeDate: values.takeDate,
      note: values.note || null,
      items: values.items.map((item) => ({
        productId: item.productId,
        lotCode: item.lotCode || null,
        expiryDate: item.expiryDate || null,
        countedQty: item.countedQty,
        note: item.note || null,
      })),
    };

    try {
      if (editing) {
        await updateMutation.mutateAsync({ id: editing.id, data: payload });
      } else {
        await createMutation.mutateAsync(payload);
      }
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  };

  const rows = listQuery.data?.data || [];
  const pagination = listQuery.data?.pagination;
  const options = optionsQuery.data || { warehouses: [], products: [] };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Kiểm kê kho</h2>
          <p className="text-muted-foreground">Đối chiếu tồn hệ thống với số lượng thực tế theo sản phẩm / lô</p>
        </div>
        {hasPermission('stock-take:create') && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Tạo phiếu kiểm kê
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          placeholder="Tìm mã phiếu, ghi chú..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="sm:max-w-xs"
        />
        <Select
          value={statusFilter || 'ALL'}
          onValueChange={(value) => {
            setStatusFilter(value === 'ALL' ? '' : value);
            setPage(1);
          }}
        >
          <SelectTrigger className="sm:w-48">
            <SelectValue placeholder="Trạng thái" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Tất cả trạng thái</SelectItem>
            <SelectItem value="DRAFT">Nháp</SelectItem>
            <SelectItem value="CONFIRMED">Đã xác nhận</SelectItem>
            <SelectItem value="CANCELLED">Đã hủy</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mã phiếu</TableHead>
              <TableHead>Kho</TableHead>
              <TableHead>Ngày KK</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {listQuery.isLoading && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            )}
            {!listQuery.isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  Chưa có phiếu kiểm kê
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  <button
                    type="button"
                    className="font-medium text-primary hover:underline"
                    onClick={() => openView(row)}
                  >
                    {row.code}
                  </button>
                </TableCell>
                <TableCell>{row.warehouse?.name}</TableCell>
                <TableCell>{row.takeDate?.slice?.(0, 10) || '—'}</TableCell>
                <TableCell>
                  <StatusBadge status={row.status} />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    {draftActions('stock-take', row).canEdit && (
                      <Button variant="ghost" size="icon" onClick={() => openEdit(row)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                    {draftActions('stock-take', row).canConfirm && (
                      <>
                        <Button variant="ghost" size="icon" onClick={() => setConfirmTarget(row)}>
                          <CheckCircle2 className="h-4 w-4 text-green-600" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setCancelTarget(row)}>
                          <XCircle className="h-4 w-4 text-amber-600" />
                        </Button>
                      </>
                    )}
                    {draftActions('stock-take', row).canDelete && (
                      <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(row)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {pagination && (
        <Pagination page={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} />
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => (!open ? closeDialog() : setDialogOpen(open))}>
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Sửa phiếu kiểm kê' : 'Tạo phiếu kiểm kê'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Kho *</Label>
                <Select
                  value={warehouseId || undefined}
                  onValueChange={(v) => {
                    setValue('warehouseId', v, { shouldValidate: true });
                    if (!editing) loadWarehouseStock(v);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Chọn kho" />
                  </SelectTrigger>
                  <SelectContent>
                    {options.warehouses.map((wh) => (
                      <SelectItem key={wh.id} value={wh.id}>
                        {wh.code} – {wh.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.warehouseId && <p className="text-sm text-destructive">{errors.warehouseId.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="takeDate">Ngày kiểm kê *</Label>
                <Input id="takeDate" type="date" {...register('takeDate')} />
                {errors.takeDate && <p className="text-sm text-destructive">{errors.takeDate.message}</p>}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Dòng kiểm kê *</Label>
                <div className="flex gap-2">
                  {warehouseId && !editing && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => loadWarehouseStock(warehouseId)}
                      disabled={loadingProducts}
                    >
                      {loadingProducts ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Tải tồn kho
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" onClick={() => append(emptyItem())}>
                    <Plus className="h-4 w-4" />
                    Thêm dòng
                  </Button>
                </div>
              </div>
              {errors.items?.message && <p className="text-sm text-destructive">{errors.items.message}</p>}

              <div className="space-y-2">
                {fields.map((field, index) => {
                  const selectedProductId = watchedItems?.[index]?.productId;
                  const selectedProduct = productMap.get(selectedProductId);
                  const trackExpiry = Boolean(selectedProduct?.trackExpiry);
                  const systemQty = Number(watchedItems?.[index]?.systemQty || 0);
                  const countedQty = Number(watchedItems?.[index]?.countedQty || 0);
                  const variance = countedQty - systemQty;

                  return (
                    <div key={field.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-12">
                      <div className={trackExpiry ? 'sm:col-span-3' : 'sm:col-span-4'}>
                        <Select
                          value={selectedProductId || undefined}
                          onValueChange={(v) => {
                            setValue(`items.${index}.productId`, v, { shouldValidate: true });
                            const product = productMap.get(v);
                            if (!product?.trackExpiry) {
                              setValue(`items.${index}.lotCode`, '');
                              setValue(`items.${index}.expiryDate`, '');
                            }
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Sản phẩm" />
                          </SelectTrigger>
                          <SelectContent>
                            {options.products.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.code} – {p.name}
                                {p.trackExpiry ? ' (HSD)' : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {trackExpiry && (
                        <>
                          <div className="sm:col-span-2">
                            <Input placeholder="Mã lô *" {...register(`items.${index}.lotCode`)} />
                          </div>
                          <div className="sm:col-span-2">
                            <Input type="date" title="HSD" {...register(`items.${index}.expiryDate`)} />
                          </div>
                        </>
                      )}
                      <div className="sm:col-span-1">
                        <Input type="number" readOnly className="bg-muted" value={systemQty} title="Tồn hệ thống" />
                      </div>
                      <div className="sm:col-span-1">
                        <Input
                          type="number"
                          step="0.001"
                          placeholder="Đếm"
                          {...register(`items.${index}.countedQty`)}
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <Input
                          readOnly
                          className={variance === 0 ? 'bg-muted' : variance > 0 ? 'bg-green-50' : 'bg-red-50'}
                          value={variance}
                          title="Chênh lệch"
                        />
                      </div>
                      <div className={trackExpiry ? 'sm:col-span-1' : 'sm:col-span-2'}>
                        <Input placeholder="Note" {...register(`items.${index}.note`)} />
                      </div>
                      <div className="sm:col-span-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={fields.length === 1}
                          onClick={() => remove(index)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <input type="hidden" {...register(`items.${index}.systemQty`)} />
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                SP quản lý HSD: bắt buộc mã lô. Tải tồn kho sẽ tách từng dòng theo lô.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="note">Ghi chú</Label>
              <Textarea id="note" {...register('note')} />
            </div>

            {formError && (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Lưu nháp
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(viewing)} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Chi tiết {viewing?.code}</DialogTitle>
          </DialogHeader>
          {viewing && (
            <div className="space-y-3 text-sm">
              <div className="grid gap-2 sm:grid-cols-2">
                <p>
                  <span className="text-muted-foreground">Kho:</span> {viewing.warehouse?.name}
                </p>
                <p>
                  <span className="text-muted-foreground">Ngày:</span> {viewing.takeDate?.slice?.(0, 10)}
                </p>
                <p>
                  <span className="text-muted-foreground">Trạng thái:</span>{' '}
                  <StatusBadge status={viewing.status} />
                </p>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SP</TableHead>
                    <TableHead>Lô</TableHead>
                    <TableHead>HSD</TableHead>
                    <TableHead className="text-right">Hệ thống</TableHead>
                    <TableHead className="text-right">Đếm</TableHead>
                    <TableHead className="text-right">Chênh</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {viewing.items?.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        {item.product?.code} – {item.product?.name}
                      </TableCell>
                      <TableCell>
                        {!item.lotCode || item.lotCode === DEFAULT_LOT_CODE ? '—' : item.lotCode}
                      </TableCell>
                      <TableCell>{formatExpiry(item.expiryDate) || '—'}</TableCell>
                      <TableCell className="text-right">{item.systemQty}</TableCell>
                      <TableCell className="text-right">{item.countedQty}</TableCell>
                      <TableCell className="text-right">{item.variance}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onOpenChange={(open) => !open && setConfirmTarget(null)}
        title="Xác nhận kiểm kê"
        description={`Xác nhận ${confirmTarget?.code}? Tồn kho (theo lô nếu có) sẽ được cập nhật theo số đếm thực tế.`}
        confirmLabel="Xác nhận"
        loading={confirmMutation.isPending}
        onConfirm={() => confirmMutation.mutate(confirmTarget.id)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title="Hủy phiếu kiểm kê"
        description={`Hủy phiếu nháp ${cancelTarget?.code}?`}
        confirmLabel="Hủy phiếu"
        loading={cancelMutation.isPending}
        onConfirm={() => cancelMutation.mutate(cancelTarget.id)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Xóa phiếu kiểm kê"
        description={`Xóa vĩnh viễn phiếu nháp ${deleteTarget?.code}?`}
        confirmLabel="Xóa"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
}
