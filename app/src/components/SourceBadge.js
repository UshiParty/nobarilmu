// Label asal data dari layanan lain, supaya jelas di demo & video:
//   mode 'mock' -> data contoh karena API kelompok lain belum tersedia
//   status 'cache' -> data terakhir yang tersimpan (layanan sedang tidak terjangkau)
import React from 'react';
import { StyleSheet, View } from 'react-native';
import AppText from './AppText';
import { colors, radius } from '../theme';

export default function SourceBadge({ source, mode, status }) {
  let label = source;
  let bg = colors.surface;
  let fg = colors.muted;
  if (status === 'unavailable') {
    label = `${source} · tidak tersedia`;
    bg = colors.dangerBg;
    fg = colors.dangerText;
  } else if (mode === 'mock') {
    label = `${source} · data contoh (mock)`;
    bg = colors.warnBg;
    fg = colors.warnText;
  } else if (status === 'cache') {
    label = `${source} · data tersimpan`;
    bg = colors.warnBg;
    fg = colors.warnText;
  }
  return (
    <View style={[styles.pill, { backgroundColor: bg }]} accessibilityLabel={`Sumber: ${label}`}>
      <AppText weight="semibold" style={{ fontSize: 11, color: fg }} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
});
