import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { EntitySelect } from '../EntitySelect';

const ALL = Array.from({ length: 150 }, (_, i) => ({
  id: `id-${i + 1}`,
  code: `P${String(i + 1).padStart(3, '0')}`,
  name: `Sản phẩm ${i + 1}`,
}));

function makeApi() {
  return {
    list: vi.fn(async ({ search, limit }) => {
      const found = ALL.filter((item) => !search || `${item.code} ${item.name}`.includes(search));
      return { data: { data: found.slice(0, limit), pagination: { total: found.length } } };
    }),
  };
}

function renderSelect(props = {}) {
  const api = props.api || makeApi();
  const onSelect = vi.fn();
  const onSubmit = vi.fn((event) => event.preventDefault());
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <form onSubmit={onSubmit}>
        <EntitySelect kind="products" ariaLabel="Sản phẩm" onSelect={onSelect} {...props} api={api} />
      </form>
    </QueryClientProvider>
  );
  return { api, onSelect, onSubmit };
}

const openList = () => fireEvent.click(screen.getByRole('button', { name: 'Sản phẩm' }));

afterEach(cleanup);

describe('EntitySelect', () => {
  it('does not load anything until opened', () => {
    const { api } = renderSelect();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('finds a record beyond the first 100 by searching on the server', async () => {
    const { api, onSelect } = renderSelect();
    openList();
    await screen.findByText('P001 – Sản phẩm 1');
    expect(screen.getByText(/Còn 130 kết quả khác/)).toBeTruthy();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'P142' } });
    fireEvent.click(await screen.findByText('P142 – Sản phẩm 142'));

    expect(api.list).toHaveBeenLastCalledWith({ search: 'P142', status: 'ACTIVE', limit: 20 });
    expect(onSelect).toHaveBeenCalledWith(ALL[141]);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('supports the keyboard and does not submit the surrounding form', async () => {
    const { onSelect, onSubmit } = renderSelect();
    openList();
    await screen.findByText('P001 – Sản phẩm 1');
    const input = screen.getByRole('combobox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(ALL[1]);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('closes on Escape and on outside click', async () => {
    renderSelect();
    openList();
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();

    openList();
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
  });

  it('shows the selected label and lets the user clear it', async () => {
    const { onSelect } = renderSelect({ selected: ALL[4], clearLabel: 'Không chọn' });
    expect(screen.getByRole('button', { name: 'Sản phẩm' }).textContent).toContain('P005 – Sản phẩm 5');
    openList();
    fireEvent.click(await screen.findByText('Không chọn'));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('shows the server error', async () => {
    const api = { list: vi.fn().mockRejectedValue({ response: { data: { message: 'Không đủ quyền' } } }) };
    renderSelect({ api });
    openList();
    expect(await screen.findByText('Không đủ quyền')).toBeTruthy();
  });
});
