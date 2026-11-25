/** Mô tả các lô đã xuất của một dòng phiếu xuất; hàng không quản lý lô thì không liệt kê. */
export function formatAllocations(allocations = []) {
  const lines = allocations
    .filter((row) => row.inventoryLot && row.inventoryLot.lotCode !== 'DEFAULT')
    .map(({ inventoryLot, quantity }) => {
      const expiry = inventoryLot.expiryDate ? ` (HSD ${String(inventoryLot.expiryDate).slice(0, 10)})` : '';
      return `${inventoryLot.lotCode}${expiry}: ${quantity}`;
    });
  return lines.length > 0 ? lines : ['—'];
}
