import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import AppText from './AppText';
import { colors, radius } from '../theme';

/** Tombol pilihan kecil (kategori, kelas tujuan, jumlah soal, visibilitas). */
export default function Chip({ label, selected, onPress, disabled }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.chip, selected && styles.selected, (pressed || disabled) && { opacity: 0.7 }]}
    >
      <AppText weight="semibold" style={{ fontSize: 14, color: selected ? colors.white : colors.ink }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
});
