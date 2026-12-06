import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import AppText from './AppText';
import { colors } from '../theme';

/** Judul layar dengan tombol kembali (opsional) dan aksi di kanan (opsional). */
export default function ScreenHeader({ title, onBack, right }) {
  return (
    <View style={styles.row}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Kembali" onPress={onBack} hitSlop={8} style={styles.back}>
          <Feather name="arrow-left" size={22} color={colors.ink} />
        </Pressable>
      ) : null}
      <AppText weight="extrabold" style={{ fontSize: 20, flex: 1 }} numberOfLines={1}>
        {title}
      </AppText>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 52 },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginLeft: -8 },
});
