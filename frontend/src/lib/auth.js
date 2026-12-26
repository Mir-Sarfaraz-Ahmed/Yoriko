import { requireSupabase, supabase } from './supabase.js';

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
