import { useRef, useState } from 'react';
import { Camera, ImageIcon, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { uploadApi } from '@/features/upload/api/uploadApi';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const IMAGE_MAX_SIZE = 2 * 1024 * 1024;

function getErrorMessage(error) {
  return error?.response?.data?.message || 'Upload thất bại';
}

function ImagePreview({ name, url, className }) {
  if (url) {
    return (
      <img
        src={url}
        alt={name || 'Ảnh'}
        className={cn('rounded-md object-cover bg-muted', className)}
      />
    );
  }

  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-md bg-muted text-muted-foreground',
        className
      )}
    >
      <ImageIcon className="h-6 w-6" />
    </div>
  );
}

export function ImageUpload({
  name,
  value,
  onChange,
  folder = 'uploads',
  disabled = false,
  className,
}) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleSelect = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');

    if (!IMAGE_TYPES.includes(file.type)) {
      setError('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP');
      return;
    }

    if (file.size > IMAGE_MAX_SIZE) {
      setError('Ảnh không được lớn hơn 2MB');
      return;
    }

    setUploading(true);
    try {
      const { data } = await uploadApi.upload(file, folder);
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
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-center', className)}>
      <ImagePreview name={name} url={value} className="h-20 w-20" />

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={IMAGE_TYPES.join(',')}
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

export { ImagePreview };
