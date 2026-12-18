import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { Button, colors, Header, Screen, ui } from '../components/ui';
import { FormField } from '../components/form-field';
import { useAuth } from '../lib/auth';
import { outfitCover } from '../lib/demo';
import { supabase } from '../lib/supabase';

type Mode = 'login' | 'register' | 'confirm' | 'forgot' | 'recovery-code';

export default function SignIn() {
  const { session, recovering, setRecovering } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reset = recovering && Boolean(session);
  const changeMode = (next: Mode) => { setMode(next); setError(''); setMessage(''); setPassword(''); setCode(''); };

  async function submit() {
    if (!supabase || busy) return;
    setError(''); setMessage(''); setBusy(true);
    const address = email.trim().toLowerCase();
    try {
      if (reset || mode === 'register' || mode === 'login') {
        if (password.length < 8) throw new Error('Enter a password with at least 8 characters.');
      }
      if (reset) {
        const { error: failure } = await supabase.auth.updateUser({ password });
        if (failure) throw failure;
        setPassword(''); setRecovering(false);
      } else if (mode === 'login') {
        const { error: failure } = await supabase.auth.signInWithPassword({ email: address, password });
        if (failure) throw failure;
      } else if (mode === 'register') {
        if (!name.trim()) throw new Error('Enter your name.');
        const { data, error: failure } = await supabase.auth.signUp({ email: address, password, options: { data: { display_name: name.trim() } } });
        if (failure) throw failure;
        if (!data.session) { changeMode('confirm'); setMessage('Check your email for the verification code.'); }
      } else if (mode === 'forgot') {
        const { error: failure } = await supabase.auth.resetPasswordForEmail(address);
        if (failure) throw failure;
        changeMode('recovery-code'); setMessage('If your account exists, a reset code has been sent.');
      } else {
        if (!/^\d{6}$/.test(code.trim())) throw new Error('Enter the six-digit code from your email.');
        const { error: failure } = await supabase.auth.verifyOtp({ email: address, token: code.trim(), type: mode === 'confirm' ? 'email' : 'recovery' });
        if (failure) throw failure;
        setCode(''); setPassword('');
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to complete your request. Try again.'); }
    finally { setBusy(false); }
  }

  async function resend() {
    if (!supabase || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const { error: failure } = mode === 'confirm' ? await supabase.auth.resend({ type: 'signup', email: email.trim() }) : await supabase.auth.resetPasswordForEmail(email.trim());
      if (failure) throw failure;
      setMessage('A new code has been requested. Check your inbox.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not resend the code.'); }
    finally { setBusy(false); }
  }

  const title = reset ? 'Choose a new password' : { login: 'Welcome back', register: 'Create your account', confirm: 'Verify your email', forgot: 'Reset your password', 'recovery-code': 'Enter your reset code' }[mode];

  return <Screen>
    <Image source={outfitCover} accessibilityLabel="Sample outfit" style={{ width: '100%', height: 170, borderRadius: 18 }} />
    <Header eyebrow="OUTFIT GENERATOR" title={title} description={mode === 'login' && !reset ? 'Your wardrobe, reimagined.' : undefined} />
    <View style={ui.panel}>
      {!supabase && <Text style={ui.body}>Supabase is not configured. Set the project URL and publishable key in mobile/.env.local to enable account access.</Text>}
      {!reset && mode === 'register' && <FormField label="Name" value={name} onChangeText={setName} maxLength={80} autoComplete="name" />}
      {!reset && <FormField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />}
      {(reset || mode === 'login' || mode === 'register') && <FormField label={reset ? 'New password' : 'Password'} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={reset || mode === 'register' ? 'new-password' : 'current-password'} />}
      {!reset && (mode === 'confirm' || mode === 'recovery-code') && <FormField label="Verification code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />}
      {message ? <Text accessibilityLiveRegion="polite" style={ui.body}>{message}</Text> : null}
      {error ? <Text accessibilityLiveRegion="polite" style={{ color: '#A33B30', fontSize: 14 }}>{error}</Text> : null}
      <Button label={busy ? 'Please wait…' : reset ? 'Save new password' : { login: 'Sign in', register: 'Create account', confirm: 'Verify email', forgot: 'Send reset code', 'recovery-code': 'Verify reset code' }[mode]} disabled={busy || !supabase} onPress={submit} />
      {!reset && (mode === 'confirm' || mode === 'recovery-code') && <Button label="Resend code" secondary disabled={busy || !supabase} onPress={resend} />}
      {reset ? <Button label="Cancel and sign out" secondary disabled={busy} onPress={async () => { await supabase?.auth.signOut({ scope: 'local' }); }} /> : <>
        {mode === 'login' && <Button label="Forgot password?" secondary onPress={() => changeMode('forgot')} disabled={busy} />}
        {mode === 'login' && <Button label="Create an account" secondary onPress={() => changeMode('register')} disabled={busy} />}
        {mode !== 'login' && <Button label="Back to sign in" secondary onPress={() => changeMode('login')} disabled={busy} />}
        {mode === 'login' && <Text style={{ color: colors.muted, fontSize: 12 }} onPress={() => changeMode('confirm')} accessibilityRole="button">Already have a verification code?</Text>}
      </>}
    </View>
  </Screen>;
}
