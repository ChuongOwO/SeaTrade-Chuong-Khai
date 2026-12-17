// Các điểm minh họa quanh Vũng Tàu, tách biệt với dữ liệu tàu và tài khoản trên máy chủ.
export const DEMO_VESSELS = [
  [10.351, 107.100],
  [10.373, 107.115],
  [10.377, 107.140],
  [10.375, 107.193],
  [10.344, 107.186],
  [10.354, 107.126],
  [10.337, 107.138],
  [10.322, 107.142],
  [10.324, 107.159],
].map(([lat, lng], index) => ({
  id: `demo-${index + 1}`,
  title: `Tàu mô phỏng VT-${String(index + 1).padStart(2, '0')}`,
  type: 'demo',
  lat,
  lng,
}));

// Tính cự ly và hướng ban đầu ngay trên máy vì tàu mẫu không có ID trong API.
export function describeDemoVessel(vessel, location) {
  if (!location) return 'Bật định vị mô phỏng để xem khoảng cách.';
  const rad = Math.PI / 180;
  const lat1 = location.latitude * rad;
  const lat2 = vessel.lat * rad;
  const deltaLng = (vessel.lng - location.longitude) * rad;
  const a = Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2;
  const distance = 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLng);
  const y = Math.sin(deltaLng) * Math.cos(lat2);
  const bearing = (Math.round(Math.atan2(y, x) / rad) + 360) % 360;
  const direction = ['Bắc', 'Đông Bắc', 'Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc'][Math.round(bearing / 45) % 8];
  return `Khoảng cách: ${distance.toFixed(2)} km\nHướng: ${direction} (${bearing}°)`;
}
