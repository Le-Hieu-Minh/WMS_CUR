const STATUS_LABELS = { EXPIRED: ' · Đã hết hạn', NEAR_EXPIRY: ' · Sắp hết hạn' };

export function formatLotLabel(lot) {
  const expiry = lot.expiryDate ? `HSD ${String(lot.expiryDate).slice(0, 10)}` : 'Không HSD';
  return `${lot.lotCode} · ${expiry} · Tồn ${lot.quantity}${STATUS_LABELS[lot.expiryStatus] || ''}`;
}

/** Danh sách lựa chọn; giữ lại lô đang chọn của phiếu nháp dù lô đó không còn tồn. */
export function buildLotOptions(lots, selectedLotCode) {
  const options = lots.map((lot) => ({ value: lot.lotCode, label: formatLotLabel(lot) }));
  if (selectedLotCode && !options.some((option) => option.value === selectedLotCode)) {
    options.unshift({ value: selectedLotCode, label: `${selectedLotCode} · Không còn tồn` });
  }
  return options;
}
