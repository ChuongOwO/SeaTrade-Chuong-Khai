import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../config/api';

async function postOrder(path, body) {
  const token = await AsyncStorage.getItem('userToken');
  const response = await fetch(`${API_URL}/api/orders/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    // không có JSON body
  }
  if (!response.ok) {
    const err = new Error(data?.message || `Lỗi HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }
  return data.metadata;
}

export const buyNow = (batchId) => postOrder('buy-now', { batch_id: batchId });
export const cancelOrder = (orderId) => postOrder(`${orderId}/cancel`, {});
