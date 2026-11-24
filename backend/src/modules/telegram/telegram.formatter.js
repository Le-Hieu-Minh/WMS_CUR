import { env } from '../../config/env.js';
import { formatDate, formatDateTime, formatMoney, formatNumber } from './telegram.datetime.js';

export const DOCUMENT_META = {
  'goods-receipt': { label: 'phiếu nhập', partnerKey: 'supplier', partnerLabel: 'NCC' },
  'goods-issue': { label: 'phiếu xuất', partnerKey: 'customer', partnerLabel: 'KH' },
  'stock-take': { label: 'phiếu kiểm kê' },
  'stock-adjustment': { label: 'phiếu điều chỉnh' },
};

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function line(label, value) {
  return `${escapeHtml(label)}: ${escapeHtml(value)}`;
}

function warehouseLabel(doc) {
  const warehouse = doc.warehouse;
  if (!warehouse) return '—';
  if (warehouse.code) return `${warehouse.name} (${warehouse.code})`;
  return warehouse.name || '—';
}

function partnerLabel(doc, type) {
  const meta = DOCUMENT_META[type];
  if (!meta?.partnerKey) return null;
  const partner = doc[meta.partnerKey];
  if (!partner) return null;
  const name = partner.name || '—';
  return { label: meta.partnerLabel, value: partner.code ? `${name} (${partner.code})` : name };
}

function actorName(doc) {
  return doc.confirmedBy?.fullName || doc.createdBy?.fullName || '—';
}

function documentTime(doc) {
  return formatDateTime(doc.confirmedAt || doc.updatedAt || doc.createdAt, env.TELEGRAM_TIMEZONE);
}

function sumQty(items, pick = (item) => item.quantity) {
  return (items || []).reduce((total, item) => total + Number(pick(item) || 0), 0);
}

function extraLines(type, doc) {
  const items = doc.items || [];
  const itemCount = doc.itemCount ?? items.length;

  if (type === 'stock-take') {
    const variance = sumQty(items, (item) => item.variance);
    const changed = items.filter((item) => Number(item.variance) !== 0).length;
    return [
      line('Dòng', `${itemCount} | Lệch: ${changed}`),
      line('Tổng lệch', formatNumber(variance)),
    ];
  }

  if (type === 'stock-adjustment') {
    const increase = sumQty(
      items.filter((item) => item.type === 'INCREASE'),
      (item) => item.quantity
    );
    const decrease = sumQty(
      items.filter((item) => item.type === 'DECREASE'),
      (item) => item.quantity
    );
    return [
      line('Dòng', String(itemCount)),
      line('Tăng / Giảm', `${formatNumber(increase)} / ${formatNumber(decrease)}`),
    ];
  }

  return [line('Dòng', `${itemCount} | SL: ${formatNumber(sumQty(items))}`)];
}

export function formatConfirmed(type, doc) {
  const meta = DOCUMENT_META[type] || { label: 'phiếu' };
  const partner = partnerLabel(doc, type);
  const lines = [
    `<b>✅ Xác nhận ${escapeHtml(meta.label)}</b>`,
    line('Mã', doc.code || '—'),
    line('Kho', warehouseLabel(doc)),
  ];

  if (partner) {
    lines.push(line(partner.label, partner.value));
  }

  if (type === 'stock-adjustment' && doc.reason) {
    lines.push(line('Lý do', doc.reason));
  }

  lines.push(...extraLines(type, doc));
  lines.push(line('Người xác nhận', actorName(doc)));
  lines.push(escapeHtml(documentTime(doc)));

  return lines.join('\n');
}

export function formatCancelled(type, doc) {
  const meta = DOCUMENT_META[type] || { label: 'phiếu' };
  return [
    `<b>🗑 Hủy ${escapeHtml(meta.label)} nháp</b>`,
    line('Mã', doc.code || '—'),
    line('Kho', warehouseLabel(doc)),
    escapeHtml(formatDateTime(doc.updatedAt || doc.createdAt, env.TELEGRAM_TIMEZONE)),
  ].join('\n');
}

export function formatLowStock(items, warehouse) {
  const warehouseName = warehouse
    ? warehouse.code
      ? `${warehouse.name} (${warehouse.code})`
      : warehouse.name
    : '—';

  const rows = items.map((item) => {
    const product = item.product || {};
    const name = product.code ? `${product.code} — ${product.name}` : product.name || '—';
    return `• ${escapeHtml(name)}: ${escapeHtml(formatNumber(item.quantity))} / min ${escapeHtml(
      formatNumber(item.minStock)
    )}`;
  });

  return [
    '<b>⚠️ Tồn thấp sau xuất</b>',
    line('Kho', warehouseName),
    ...rows,
  ].join('\n');
}

export function formatDailyDigest({ date, summary, yesterday, lowStock }) {
  const lowStockLines = (lowStock || []).slice(0, 10).map((item) => {
    const product = item.product || {};
    const warehouse = item.warehouse || {};
    const name = product.code ? `${product.code} — ${product.name}` : product.name || '—';
    const warehouseName = warehouse.code || warehouse.name || '—';
    return `• ${escapeHtml(name)} (${escapeHtml(warehouseName)}): ${escapeHtml(
      formatNumber(item.quantity)
    )} / min ${escapeHtml(formatNumber(item.minStock))}`;
  });

  return [
    `<b>📊 Báo cáo kho ${escapeHtml(date)}</b>`,
    line('Sản phẩm / Kho', `${formatNumber(summary.totalProducts)} / ${formatNumber(summary.totalWarehouses)}`),
    line('Tồn', `${formatNumber(summary.totalStockQty)} | ${formatMoney(summary.totalStockValue)}`),
    line(
      'Phiếu hôm qua',
      `Nhập ${formatNumber(yesterday.receipts)} · Xuất ${formatNumber(yesterday.issues)} · KK ${formatNumber(
        yesterday.stockTakes
      )} · ĐC ${formatNumber(yesterday.adjustments)}`
    ),
    line(
      'HSD',
      `Sắp hết ${formatNumber(summary.nearExpiryLots)} · Đã hết ${formatNumber(summary.expiredLots)}`
    ),
    '',
    '<b>Tồn thấp (top 10)</b>',
    ...(lowStockLines.length ? lowStockLines : [escapeHtml('Không có')]),
  ].join('\n');
}

export function formatDigestDate(now, timeZone) {
  return formatDate(now, timeZone);
}
