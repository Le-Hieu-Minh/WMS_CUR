import { ImagePreview } from '@/components/shared/ImageUpload';
import { MasterDataListPage } from '@/features/master-data/components/MasterDataListPage';
import { productApi } from '@/features/master-data/api/masterDataApi';
import { productSchema } from '@/features/master-data/schemas/masterDataSchema';

const fields = [
  { name: 'imageUrl', label: 'Ảnh sản phẩm', type: 'image', folder: 'products', previewName: 'name' },
  { name: 'code', label: 'Mã SP', placeholder: 'PRD-001' },
  { name: 'name', label: 'Tên sản phẩm', placeholder: 'Laptop Dell' },
  { name: 'category', label: 'Danh mục' },
  { name: 'unit', label: 'Đơn vị', placeholder: 'pcs' },
  { name: 'price', label: 'Giá bán', type: 'number', step: '0.01' },
  { name: 'costPrice', label: 'Giá vốn', type: 'number', step: '0.01' },
  { name: 'minStock', label: 'Tồn tối thiểu', type: 'number' },
  { name: 'trackExpiry', label: 'Quản lý hạn sử dụng', type: 'checkbox' },
  { name: 'expiryAlertDays', label: 'Cảnh báo trước (ngày)', type: 'number' },
  { name: 'description', label: 'Mô tả', type: 'textarea' },
];

const columns = [
  {
    key: 'imageUrl',
    label: 'Ảnh',
    render: (item) => (
      <ImagePreview name={item.name} url={item.imageUrl} className="h-10 w-10" />
    ),
  },
  { key: 'code', label: 'Mã' },
  { key: 'name', label: 'Tên' },
  { key: 'category', label: 'Danh mục' },
  { key: 'unit', label: 'ĐVT' },
  {
    key: 'price',
    label: 'Giá bán',
    render: (item) => Number(item.price).toLocaleString('vi-VN'),
  },
  {
    key: 'trackExpiry',
    label: 'HSD',
    render: (item) => (item.trackExpiry ? 'Có' : 'Không'),
  },
];

export default function ProductsPage() {
  return (
    <MasterDataListPage
      title="Sản phẩm"
      description="Quản lý danh mục sản phẩm"
      queryKey="products"
      api={productApi}
      schema={productSchema}
      fields={fields}
      columns={columns}
      permissions={{ create: 'product:create', update: 'product:update', delete: 'product:delete' }}
      defaultValues={{
        imageUrl: null,
        code: '',
        name: '',
        category: '',
        unit: 'pcs',
        price: 0,
        costPrice: 0,
        minStock: 0,
        trackExpiry: false,
        expiryAlertDays: 30,
        description: '',
      }}
    />
  );
}
