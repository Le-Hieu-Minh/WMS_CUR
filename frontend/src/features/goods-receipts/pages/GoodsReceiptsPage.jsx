import { useEffect, useState } from 'react';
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
import { EntitySelect, productLabel } from '@/components/shared/EntitySelect';
import { useEntityMap } from '@/hooks/useEntityMap';
import { usePermissions } from '@/hooks/usePermissions';
import { getErrorMessage } from '@/lib/errors';
import { todayISO } from '@/lib/date';
import { productApi, supplierApi, warehouseApi } from '@/features/master-data/api/masterDataApi';
import { goodsReceiptApi } from '@/features/goods-receipts/api/goodsReceiptApi';
import { goodsReceiptSchema } from '@/features/goods-receipts/schemas/goodsReceiptSchema';

function emptyForm() {
  return {
    warehouseId: '',
    supplierId: '',
    receiptDate: todayISO(),
    note: '',
    items: [{ productId: '', lotCode: '', expiryDate: '', quantity: 1, unitCost: 0, note: '' }],
  };
}

export default function GoodsReceiptsPage() {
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
  const [actionError, setActionError] = useState('');
  const entities = useEntityMap();

  const listQuery = useQuery({
    queryKey: ['goods-receipts', { page, search, status: statusFilter }],
    queryFn: async () => {
      const { data } = await goodsReceiptApi.list({
        page,
        limit: 10,
        search: search || undefined,
        status: statusFilter || undefined,
      });
      return data;
    },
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
    resolver: zodResolver(goodsReceiptSchema),
    defaultValues: emptyForm(),
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const warehouseId = watch('warehouseId');
  const supplierId = watch('supplierId');

  useEffect(() => {
    if (!dialogOpen) return;
    if (editing) {
      reset({
        warehouseId: editing.warehouseId,
        supplierId: editing.supplierId || '',
        receiptDate: editing.receiptDate?.slice?.(0, 10) || todayISO(),
        note: editing.note || '',
        items: editing.items?.map((item) => ({
          productId: item.productId,
          lotCode: item.lotCode || '',
          expiryDate: item.expiryDate?.slice?.(0, 10) || '',
          quantity: item.quantity,
          unitCost: item.unitCost,
          note: item.note || '',
        })) || emptyForm().items,
      });
    } else {
      reset(emptyForm());
    }
  }, [dialogOpen, editing, reset]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['goods-receipts'] });
    queryClient.invalidateQueries({ queryKey: ['inventories'] });
  };

  const createMutation = useMutation({
    mutationFn: goodsReceiptApi.create,
    onSuccess: () => {
      invalidate();
      closeDialog();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => goodsReceiptApi.update(id, data),
    onSuccess: () => {
      invalidate();
      closeDialog();
    },
  });

  const confirmMutation = useMutation({
    mutationFn: goodsReceiptApi.confirm,
    onSuccess: () => {
      invalidate();
      setConfirmTarget(null);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: goodsReceiptApi.cancel,
    onSuccess: () => {
      invalidate();
      setCancelTarget(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: goodsReceiptApi.remove,
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
    },
  });

  const openCreate = () => {
    setEditing(null);
    setFormError('');
    setDialogOpen(true);
  };

  const fetchDetail = async (row) => {
    setActionError('');
    try {
      const { data } = await goodsReceiptApi.getById(row.id);
      entities.remember(data.data.warehouse, data.data.supplier, ...data.data.items.map((item) => item.product));
      return data.data;
    } catch (error) {
      setActionError(getErrorMessage(error));
      return null;
    }
  };

  const openEdit = async (row) => {
    setFormError('');
    const detail = await fetchDetail(row);
    if (!detail) return;
    setEditing(detail);
    setDialogOpen(true);
  };

  const openView = async (row) => {
    setViewing(await fetchDetail(row));
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditing(null);
    setFormError('');
  };

  const onSubmit = async (values) => {
    setFormError('');
    const payload = {
      ...values,
      supplierId: values.supplierId || null,
      note: values.note || null,
      items: values.items.map((item) => ({
        ...item,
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

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Phiếu nhập kho</h2>
          <p className="text-muted-foreground">Tạo, xác nhận và theo dõi phiếu nhập hàng</p>
        </div>
        {hasPermission('goods-receipt:create') && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Tạo phiếu nhập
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

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {actionError}
        </div>
      )}

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mã phiếu</TableHead>
              <TableHead>Kho</TableHead>
              <TableHead>NCC</TableHead>
              <TableHead>Ngày nhập</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {listQuery.isLoading && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            )}
            {listQuery.isError && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-destructive">
                  {getErrorMessage(listQuery.error)}
                </TableCell>
              </TableRow>
            )}
            {listQuery.isSuccess && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  Chưa có phiếu nhập
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  <button type="button" className="font-medium text-primary hover:underline" onClick={() => openView(row)}>
                    {row.code}
                  </button>
                </TableCell>
                <TableCell>{row.warehouse?.name}</TableCell>
                <TableCell>{row.supplier?.name || '—'}</TableCell>
                <TableCell>{row.receiptDate?.slice?.(0, 10) || '—'}</TableCell>
                <TableCell>
                  <StatusBadge status={row.status} />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    {draftActions('goods-receipt', row).canEdit && (
                      <Button variant="ghost" size="icon" title="Sửa" aria-label="Sửa" onClick={() => openEdit(row)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                    {draftActions('goods-receipt', row).canConfirm && (
                      <>
                        <Button variant="ghost" size="icon" title="Xác nhận" aria-label="Xác nhận" onClick={() => setConfirmTarget(row)}>
                          <CheckCircle2 className="h-4 w-4 text-green-600" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Hủy phiếu" aria-label="Hủy phiếu" onClick={() => setCancelTarget(row)}>
                          <XCircle className="h-4 w-4 text-amber-600" />
                        </Button>
                      </>
                    )}
                    {draftActions('goods-receipt', row).canDelete && (
                      <Button variant="ghost" size="icon" title="Xóa" aria-label="Xóa" onClick={() => setDeleteTarget(row)}>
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
        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          onPageChange={setPage}
        />
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => (!open ? closeDialog() : setDialogOpen(open))}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Sửa phiếu nhập' : 'Tạo phiếu nhập'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Kho *</Label>
                <EntitySelect
                  kind="warehouses"
                  api={warehouseApi}
                  ariaLabel="Kho"
                  placeholder="Chọn kho"
                  selected={entities.get(warehouseId)}
                  onSelect={(warehouse) => {
                    entities.remember(warehouse);
                    setValue('warehouseId', warehouse.id, { shouldValidate: true });
                  }}
                />
                {errors.warehouseId && <p className="text-sm text-destructive">{errors.warehouseId.message}</p>}
              </div>

              <div className="space-y-2">
                <Label>Nhà cung cấp</Label>
                <EntitySelect
                  kind="suppliers"
                  api={supplierApi}
                  ariaLabel="Nhà cung cấp"
                  placeholder="Chọn NCC"
                  clearLabel="Không chọn"
                  selected={entities.get(supplierId)}
                  onSelect={(supplier) => {
                    entities.remember(supplier);
                    setValue('supplierId', supplier?.id || '');
                  }}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="receiptDate">Ngày nhập *</Label>
                <Input id="receiptDate" type="date" {...register('receiptDate')} />
                {errors.receiptDate && <p className="text-sm text-destructive">{errors.receiptDate.message}</p>}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Dòng hàng *</Label>
                <Button type="button" variant="outline" size="sm" onClick={() => append({ productId: '', lotCode: '', expiryDate: '', quantity: 1, unitCost: 0, note: '' })}>
                  <Plus className="h-4 w-4" />
                  Thêm dòng
                </Button>
              </div>
              {errors.items?.message && <p className="text-sm text-destructive">{errors.items.message}</p>}
              <div className="space-y-3">
                {fields.map((field, index) => {
                  const selectedProductId = watch(`items.${index}.productId`);
                  const selectedProduct = entities.get(selectedProductId);
                  const trackExpiry = selectedProduct?.trackExpiry;

                  return (
                  <div key={field.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                      <EntitySelect
                        kind="products"
                        api={productApi}
                        ariaLabel={`Sản phẩm dòng ${index + 1}`}
                        placeholder="Sản phẩm"
                        renderLabel={productLabel}
                        selected={entities.get(selectedProductId)}
                        onSelect={(product) => {
                          entities.remember(product);
                          setValue(`items.${index}.productId`, product.id, { shouldValidate: true });
                          setValue(`items.${index}.unitCost`, Number(product.costPrice) || 0);
                          if (!product.trackExpiry) {
                            setValue(`items.${index}.lotCode`, '');
                            setValue(`items.${index}.expiryDate`, '');
                          }
                        }}
                      />
                      {errors.items?.[index]?.productId && (
                        <p className="text-sm text-destructive">{errors.items[index].productId.message}</p>
                      )}
                    </div>
                    {trackExpiry && (
                      <>
                        <div className="sm:col-span-2">
                          <Input placeholder="Mã lô *" {...register(`items.${index}.lotCode`)} />
                        </div>
                        <div className="sm:col-span-3">
                          <Input type="date" {...register(`items.${index}.expiryDate`)} />
                        </div>
                      </>
                    )}
                    <div className={trackExpiry ? 'sm:col-span-3' : 'sm:col-span-2'}>
                      <Input type="number" step="0.001" placeholder="SL" {...register(`items.${index}.quantity`)} />
                    </div>
                    <div className={trackExpiry ? 'sm:col-span-3' : 'sm:col-span-2'}>
                      <Input type="number" step="0.01" placeholder="Đơn giá" {...register(`items.${index}.unitCost`)} />
                    </div>
                    <div className={trackExpiry ? 'sm:col-span-8' : 'sm:col-span-3'}>
                      <Input placeholder="Ghi chú" {...register(`items.${index}.note`)} />
                    </div>
                    <div className="sm:col-span-1">
                      <Button type="button" variant="ghost" size="icon" disabled={fields.length === 1} onClick={() => remove(index)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  );
                })}
              </div>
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
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Chi tiết {viewing?.code}</DialogTitle>
          </DialogHeader>
          {viewing && (
            <div className="space-y-3 text-sm">
              <div className="grid gap-2 sm:grid-cols-2">
                <p><span className="text-muted-foreground">Kho:</span> {viewing.warehouse?.name}</p>
                <p><span className="text-muted-foreground">NCC:</span> {viewing.supplier?.name || '—'}</p>
                <p><span className="text-muted-foreground">Ngày:</span> {viewing.receiptDate?.slice?.(0, 10)}</p>
                <p><span className="text-muted-foreground">Trạng thái:</span> <StatusBadge status={viewing.status} /></p>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SP</TableHead>
                    <TableHead>Lô</TableHead>
                    <TableHead>HSD</TableHead>
                    <TableHead>SL</TableHead>
                    <TableHead>Đơn giá</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {viewing.items?.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.product?.code} – {item.product?.name}</TableCell>
                      <TableCell>{item.lotCode || '—'}</TableCell>
                      <TableCell>{item.expiryDate?.slice?.(0, 10) || '—'}</TableCell>
                      <TableCell>{item.quantity}</TableCell>
                      <TableCell>{Number(item.unitCost).toLocaleString('vi-VN')}</TableCell>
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
        title="Xác nhận phiếu nhập"
        description={`Xác nhận ${confirmTarget?.code}? Tồn kho sẽ được cộng theo các dòng hàng.`}
        confirmLabel="Xác nhận"
        mutation={confirmMutation}
        onConfirm={() => confirmMutation.mutate(confirmTarget.id)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title="Hủy phiếu nhập"
        description={`Hủy phiếu nháp ${cancelTarget?.code}?`}
        confirmLabel="Hủy phiếu"
        mutation={cancelMutation}
        onConfirm={() => cancelMutation.mutate(cancelTarget.id)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Xóa phiếu nhập"
        description={`Xóa vĩnh viễn phiếu nháp ${deleteTarget?.code}?`}
        confirmLabel="Xóa"
        mutation={deleteMutation}
        onConfirm={() => deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
}
