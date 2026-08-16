import { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { uploadApi } from '@/features/upload/api/uploadApi';

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const AVATAR_MAX_SIZE = 2 * 1024 * 1024;

function getErrorMessage(error) {
  return error?.response?.data?.message || 'Upload thất bại';
}

export function AvatarUpload({ name, value, onChange, disabled = false }) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleSelect = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');

    if (!AVATAR_TYPES.includes(file.type)) {
      setError('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP');
      return;
    }

    if (file.size > AVATAR_MAX_SIZE) {
      setError('Ảnh không được lớn hơn 2MB');
      return;
    }

    setUploading(true);
    try {
      const { data } = await uploadApi.upload(file, 'avatars');
      onChange(data.data.url);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = () => {
    setError('');
    onChange(null);
  };

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <UserAvatar name={name} url={value} className="h-20 w-20" />

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={AVATAR_TYPES.join(',')}
            className="hidden"
            disabled={disabled || uploading}
            onChange={handleSelect}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            {uploading ? 'Đang tải...' : 'Chọn ảnh'}
          </Button>
          {value && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || uploading}
              onClick={handleRemove}
            >
              <Trash2 className="h-4 w-4" />
              Xóa ảnh
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">JPEG, PNG, WebP — tối đa 2MB</p>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
