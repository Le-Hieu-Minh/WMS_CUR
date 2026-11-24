import { useQuery } from '@tanstack/react-query';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { inventoryApi } from '@/features/inventory/api/inventoryApi';
import { buildLotOptions } from '@/features/stock-adjustments/lib/lotOptions';

/** Chọn lô còn tồn của một sản phẩm trong kho, gồm cả lô đã hết hạn để hủy hàng. */
export function LotSelect({ warehouseId, productId, value, onChange }) {
  const enabled = Boolean(warehouseId && productId);
  const lotsQuery = useQuery({
    queryKey: ['inventories', 'lots', 'select', { warehouseId, productId }],
    queryFn: async () => {
      const { data } = await inventoryApi.listLots({
        warehouseId,
        productId,
        limit: 100,
        sortBy: 'expiryDate',
        sortOrder: 'asc',
      });
      return data.data || [];
    },
    enabled,
    staleTime: 0,
  });

  const options = buildLotOptions(lotsQuery.data || [], value);

  let placeholder = 'Chọn lô *';
  if (!warehouseId) placeholder = 'Chọn kho trước';
  else if (lotsQuery.isLoading) placeholder = 'Đang tải lô...';
  else if (lotsQuery.isError) placeholder = 'Không tải được lô';
  else if (enabled && options.length === 0) placeholder = 'Kho không còn lô nào';

  return (
    <Select value={value || ''} onValueChange={onChange} disabled={options.length === 0}>
      <SelectTrigger aria-label="Lô">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
