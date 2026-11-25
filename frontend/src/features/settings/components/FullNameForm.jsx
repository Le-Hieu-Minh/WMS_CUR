import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors';

export function FullNameForm({ fullName = '', onSave }) {
  const [value, setValue] = useState(fullName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const trimmed = value.trim();

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (trimmed.length < 2) {
      setError('Họ tên tối thiểu 2 ký tự');
      return;
    }
    setSaving(true);
    try {
      await onSave({ fullName: trimmed });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <Label htmlFor="fullName">Họ tên</Label>
      <div className="flex gap-2">
        <Input id="fullName" value={value} maxLength={255} onChange={(event) => setValue(event.target.value)} />
        <Button type="submit" disabled={saving || trimmed === fullName}>
          {saving ? 'Đang lưu...' : 'Lưu'}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
