import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { colors } from '../components/ui';
import { AuthProvider, useAuth } from '../lib/auth';

function Navigation() {
  const { session, loading, recovering } = useAuth();
  if (loading) return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}><ActivityIndicator color={colors.olive} size="large" /></View>;

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
    <Stack.Protected guard={Boolean(session) && !recovering}>
      <Stack.Screen name="(tabs)" />
    </Stack.Protected>
    <Stack.Protected guard={!session || recovering}>
      <Stack.Screen name="sign-in" />
    </Stack.Protected>
  </Stack>;
}

export default function Layout() {
  return <AuthProvider><StatusBar style="dark" /><Navigation /></AuthProvider>;
}
