import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../ConfirmDialog';

afterEach(cleanup);

function renderDialog(mutation) {
  const onOpenChange = vi.fn();
  render(
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title="Xác nhận"
      description="Mô tả"
      confirmLabel="Đồng ý"
      onConfirm={() => {}}
      mutation={mutation}
    />
  );
  return onOpenChange;
}

describe('ConfirmDialog', () => {
  it('shows the server message when the action fails', () => {
    renderDialog({
      isPending: false,
      isError: true,
      error: { response: { data: { message: 'Không đủ tồn kho' } } },
      reset: vi.fn(),
    });
    expect(screen.getByRole('alert').textContent).toBe('Không đủ tồn kho');
  });

  it('reports a network failure', () => {
    renderDialog({ isPending: false, isError: true, error: { request: {} }, reset: vi.fn() });
    expect(screen.getByRole('alert').textContent).toBe('Không kết nối được máy chủ');
  });

  it('clears the error when closed so it does not leak to the next document', () => {
    const reset = vi.fn();
    const onOpenChange = renderDialog({ isPending: false, isError: false, reset });
    fireEvent.click(screen.getByText('Hủy'));
    expect(reset).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('disables the buttons while processing', () => {
    renderDialog({ isPending: true, isError: false, reset: vi.fn() });
    expect(screen.getByText('Đang xử lý...').disabled).toBe(true);
  });
});
