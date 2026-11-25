import { useCallback, useState } from 'react';

/** Nhớ các bản ghi đã chọn/đã tải theo id, để form chỉ lưu id nhưng vẫn hiện được nhãn. */
export function useEntityMap() {
  const [map, setMap] = useState(() => new Map());

  const remember = useCallback((...entities) => {
    setMap((current) => {
      const next = new Map(current);
      entities.filter((entity) => entity?.id).forEach((entity) => {
        next.set(entity.id, { ...next.get(entity.id), ...entity });
      });
      return next;
    });
  }, []);

  return { get: (id) => map.get(id), remember };
}
