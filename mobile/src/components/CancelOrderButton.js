import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cancelOrder } from '../api/ordersApi';
import { colors } from '../theme';

export default function CancelOrderButton({ orderId, disabled, onCancelled, onConflict }) {
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await cancelOrder(orderId);
    } catch (err) {
      Alert.alert('Chưa thể hủy giao dịch', err.message || 'Hãy kiểm tra kết nối và thử lại.');
      if (err.status === 409) onConflict?.();
      return;
    } finally {
      setBusy(false);
    }
    onCancelled();
  };

  const confirm = () => Alert.alert(
    'Hủy giao dịch?',
    `Đơn #${orderId.slice(0, 8).toUpperCase()} sẽ bị hủy và mẻ cá sẽ được bán lại trên chợ. Chỉ xác nhận nếu hai bên chưa giao nhận tiền.`,
    [
      { text: 'Giữ đơn', style: 'cancel' },
      { text: 'Hủy giao dịch', style: 'destructive', onPress: submit },
    ]
  );

  return (
    <TouchableOpacity
      style={[styles.button, (busy || disabled) && styles.disabled]}
      onPress={confirm}
      disabled={busy || disabled}
      accessibilityRole="button"
      accessibilityLabel="Hủy giao dịch"
    >
      {busy ? <ActivityIndicator size="small" color={colors.danger} />
        : <Ionicons name="close-circle-outline" size={17} color={colors.danger} />}
      <Text style={styles.label}>{busy ? 'Đang hủy…' : 'Hủy giao dịch'}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: 14,
    alignItems: 'center', justifyContent: 'center', alignSelf: 'center',
  },
  label: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  disabled: { opacity: 0.6 },
});
