import { Text, TextInput, View, type TextInputProps, StyleSheet } from 'react-native';
import { colors, ui } from './ui';

export function FormField({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={{ gap: 6 }}><Text style={ui.name}>{label}</Text><TextInput {...props} accessibilityLabel={label} placeholderTextColor={colors.muted} style={[s.input, props.style]} /></View>;
}

const s = StyleSheet.create({
  input: { minHeight: 49, paddingHorizontal: 13, paddingVertical: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 12, color: colors.ink, backgroundColor: colors.paper, fontSize: 15 },
});
