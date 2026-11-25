import { useEffect, useId, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 20;
const DEBOUNCE_MS = 250;

export function entityLabel(entity) {
  if (!entity) return '';
  return entity.code ? `${entity.code} – ${entity.name}` : entity.name;
}

export function productLabel(product) {
  return product ? `${entityLabel(product)}${product.trackExpiry ? ' (HSD)' : ''}` : '';
}

function useDebounced(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * Ô chọn có tìm kiếm phía server, không giới hạn số bản ghi.
 * - `kind`: tên để cache (vd "products"), `api`: object có `list(params)`.
 * - `selected`: bản ghi đang chọn (để hiện nhãn), `onSelect(entity | null)`.
 * - `clearLabel`: có giá trị thì thêm dòng bỏ chọn.
 */
export function EntitySelect({
  kind,
  api,
  selected,
  onSelect,
  placeholder = 'Chọn...',
  clearLabel,
  renderLabel = entityLabel,
  ariaLabel,
  className,
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const listId = useId();
  const search = useDebounced(text.trim(), DEBOUNCE_MS);

  const query = useQuery({
    queryKey: ['entity-select', kind, search],
    queryFn: async () => {
      const { data } = await api.list({ search: search || undefined, status: 'ACTIVE', limit: PAGE_SIZE });
      return { items: data.data || [], total: data.pagination?.total ?? 0 };
    },
    enabled: open,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });

  const items = query.data?.items || [];
  const options = clearLabel && !text ? [null, ...items] : items;
  const hiddenCount = Math.max(0, (query.data?.total ?? 0) - items.length);

  useEffect(() => {
    setActive(0);
  }, [search, open]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutside = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    return () => document.removeEventListener('pointerdown', closeOnOutside);
  }, [open]);

  const close = () => {
    setOpen(false);
    setText('');
    triggerRef.current?.focus();
  };

  const choose = (entity) => {
    onSelect(entity);
    close();
  };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      // Không để Enter gửi form chứa ô chọn
      event.preventDefault();
      if (active < options.length) choose(options[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-left text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
      >
        <span className={cn('truncate', !selected && 'text-muted-foreground')}>
          {selected ? renderLabel(selected) : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1 w-full min-w-[260px] rounded-md border bg-background shadow-md">
          <input
            autoFocus
            role="combobox"
            data-entity-search=""
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={`${listId}-${active}`}
            aria-label={`Tìm ${ariaLabel || placeholder}`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Gõ mã hoặc tên để tìm..."
            className="w-full border-b bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground"
          />
          <ul id={listId} role="listbox" className="max-h-56 overflow-y-auto p-1 text-sm">
            {options.map((entity, index) => {
              const isSelected = entity ? entity.id === selected?.id : !selected;
              return (
                <li
                  key={entity?.id ?? 'clear'}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(entity)}
                  className={cn(
                    'flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5',
                    index === active && 'bg-accent text-accent-foreground'
                  )}
                >
                  <span className="truncate">{entity ? renderLabel(entity) : clearLabel}</span>
                  {isSelected && <Check className="h-4 w-4 shrink-0" />}
                </li>
              );
            })}
            {query.isLoading && (
              <li className="flex justify-center py-3">
                <Loader2 className="h-4 w-4 animate-spin" />
              </li>
            )}
            {query.isError && (
              <li className="px-2 py-2 text-destructive">
                {query.error?.response?.data?.message || 'Không tải được danh sách'}
              </li>
            )}
            {!query.isLoading && !query.isError && items.length === 0 && (
              <li className="px-2 py-2 text-muted-foreground">Không tìm thấy</li>
            )}
          </ul>
          {hiddenCount > 0 && (
            <p className="border-t px-3 py-1.5 text-xs text-muted-foreground">
              Còn {hiddenCount} kết quả khác, gõ thêm để thu hẹp
            </p>
          )}
        </div>
      )}
    </div>
  );
}
