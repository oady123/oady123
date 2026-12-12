import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, spacing } from '../src/theme/colors';
import { isSupabaseConfigured } from '../src/lib/supabase';

// الشاشة الرئيسية في المرحلة الأولى: الهوية البصرية فقط.
// تسجيل الدخول، الأقسام، البحث، والمحلات تُضاف في المرحلة الثانية.
export default function HomeScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Image source={require('../assets/icon.png')} style={styles.logo} resizeMode="contain" />
      <Text style={styles.title}>مرحباً بك في سوق مأرب</Text>
      <Text style={styles.subtitle}>تسوق .. ابحث .. تواصل</Text>

      {!isSupabaseConfigured && (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            لم تُضبط بيانات Supabase بعد. انسخ ملف .env.example إلى .env وأضف القيم.
          </Text>
        </View>
      )}

      <View style={styles.swatches}>
        <Swatch label="أساسي" color={colors.primary} />
        <Swatch label="إيجابي" color={colors.action} />
        <Swatch label="ثانوي" color={colors.surfaceMuted} dark />
      </View>
    </ScrollView>
  );
}

function Swatch({ label, color, dark }: { label: string; color: string; dark?: boolean }) {
  return (
    <View style={[styles.swatch, { backgroundColor: color }]}>
      <Text style={[styles.swatchLabel, dark && { color: colors.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { alignItems: 'center', padding: spacing.xl, gap: spacing.md },
  logo: { width: 220, height: 220 },
  title: { fontFamily: fonts.bold, fontSize: 22, color: colors.primaryDark, textAlign: 'center' },
  subtitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.textMuted },
  notice: {
    backgroundColor: '#FFF4E0',
    borderRadius: radius.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  noticeText: { fontFamily: fonts.regular, color: colors.text, textAlign: 'right' },
  swatches: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl },
  swatch: {
    flex: 1,
    minHeight: 64,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchLabel: { fontFamily: fonts.semibold, color: '#FFFFFF' },
});
