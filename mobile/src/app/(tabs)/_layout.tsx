import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { colors } from '../../components/ui';
import { OutfitsProvider } from '../../lib/outfits';
import { WardrobeProvider } from '../../lib/wardrobe';
import { PlannerProvider } from '../../lib/planner';
import { TryOnProvider } from '../../lib/try-on';
import { useAuth } from '../../lib/auth';

export default function Layout() {
  const { session } = useAuth();
  return <OutfitsProvider key={session?.user.id}><WardrobeProvider><PlannerProvider><TryOnProvider><StatusBar style="dark" /><Tabs screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: colors.olive,
    tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.line },
    tabBarLabelStyle: { fontSize: 10, fontWeight: '600' },
    sceneStyle: { backgroundColor: colors.background },
  }}>
    <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ focused, size }) => <Ionicons name="home-outline" color={focused ? colors.olive : colors.muted} size={size} /> }} />
    <Tabs.Screen name="wardrobe" options={{ title: 'Wardrobe', tabBarIcon: ({ focused, size }) => <Ionicons name="shirt-outline" color={focused ? colors.olive : colors.muted} size={size} /> }} />
    <Tabs.Screen name="studio" options={{ title: 'Studio', tabBarIcon: ({ focused, size }) => <Ionicons name="sparkles-outline" color={focused ? colors.olive : colors.muted} size={size} /> }} />
    <Tabs.Screen name="planner" options={{ title: 'Planner', tabBarIcon: ({ focused, size }) => <Ionicons name="calendar-outline" color={focused ? colors.olive : colors.muted} size={size} /> }} />
    <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ focused, size }) => <Ionicons name="person-outline" color={focused ? colors.olive : colors.muted} size={size} /> }} />
  </Tabs></TryOnProvider></PlannerProvider></WardrobeProvider></OutfitsProvider>;
}


