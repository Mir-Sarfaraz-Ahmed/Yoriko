import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { requireSupabase, supabase, createEphemeralAuthClient } from './supabase.js';

function generateRawNonce() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(value) {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function isGoogleLoginCancelled(err) {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    code === 'USER_CANCELLED' ||
    msg.includes('user_cancelled') ||
    msg.includes('canceled') ||
    msg.includes('cancelled') ||
    msg.includes('dismissed')
  );
}

export async function signUp(email, password, fullName = '') {
  const client = requireSupabase();
  const cleanName = fullName.trim();
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: cleanName ? { data: { full_name: cleanName } } : undefined
  });
  if (error) throw error;
  return data;
}

export async function signIn(email, password) {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password
  });
  if (error) throw error;
  return data;
}

export async function signOut() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getSession() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data?.session || null;
}

export function onAuthStateChange(callback) {
  if (!supabase) {
    return { data: { subscription: { unsubscribe() {} } } };
  }
  return supabase.auth.onAuthStateChange(callback);
}

export async function signInWithGoogle() {
  const client = requireSupabase();

  if (!Capacitor.isNativePlatform()) {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin }
    });
    if (error) throw error;
    return data;
  }

  const webClientId = (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID || '').trim();
  if (!webClientId) {
    throw new Error('Google Sign-In is not configured (missing VITE_GOOGLE_WEB_CLIENT_ID).');
  }

  const rawNonce = generateRawNonce();
  const hashedNonce = await sha256Hex(rawNonce);

  await SocialLogin.initialize({
    google: {
      webClientId,
      nonce: hashedNonce,
      skipAuthOnlyAuthorizationAfterSignIn: true
    }
  });

  let loginRes;
  try {
    loginRes = await SocialLogin.login({
      provider: 'google',
      options: {
        nonce: hashedNonce
      }
    });
  } catch (err) {
    if (isGoogleLoginCancelled(err)) {
      return { cancelled: true };
    }
    throw err;
  }

  const idToken = loginRes?.result?.idToken;
  if (!idToken) {
    throw new Error('Google Sign-In did not return an ID token.');
  }

  const { data, error } = await client.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
    nonce: rawNonce
  });
  if (error) throw error;
  return {
    ...data,
    nativeProfile: loginRes?.result?.profile
      ? {
          name: loginRes.result.profile.name || '',
          imageUrl: loginRes.result.profile.imageUrl || ''
        }
      : null
  };
}

export async function requestPasswordReset(email) {
  const client = requireSupabase();
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: 'https://yoriko.vercel.app'
  });
  if (error) throw error;
}

export async function updatePassword(newPassword) {
  const client = requireSupabase();
  const { data, error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return data;
}

export function hasEmailPasswordIdentity(user) {
  return Boolean(
    Array.isArray(user?.identities) &&
    user.identities.some((i) => i && i.provider === 'email')
  );
}

export async function verifyPasswordEphemeral(email, password) {
  const tempClient = createEphemeralAuthClient();
  const { data, error } = await tempClient.auth.signInWithPassword({
    email: String(email || '').trim(),
    password
  });
  if (error) return { ok: false, error };
  // Never persist this ephemeral session
  try {
    await tempClient.auth.signOut({ scope: 'local' });
  } catch {
    // ignore
  }
  return { ok: Boolean(data?.user), error: null };
}

export async function signOutNativeGoogle() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SocialLogin.logout({ provider: 'google' });
  } catch {
    // Ignore if user was not signed in via native Google
  }
}

export async function getPendingAccountDeletion(userId) {
  if (!supabase || !userId || !navigator.onLine) return null;
  try {
    const { data, error } = await supabase
      .from('account_deletions')
      .select('requested_at, scheduled_for')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      // Do not lock out users on transient network errors or missing table
      return null;
    }
    return data || null;
  } catch {
    return null;
  }
}

export async function requestAccountDeletion() {
  const client = requireSupabase();
  const { data, error } = await client.rpc('request_account_deletion');
  if (error) throw error;
  return data;
}

export async function cancelAccountDeletion() {
  const client = requireSupabase();
  const { data, error } = await client.rpc('cancel_account_deletion');
  if (error) throw error;
  return data;
}
