// Supabase intentionally returns an obfuscated user for some duplicate signups.
export async function registerAccount(client, { email, password, displayName = '', language = 'en' }) {
  const { data, error } = await client.auth.signUp({
    email: email.trim(), password,
    options: {
      emailRedirectTo: 'https://anteimudane.com/',
      data: { display_name: displayName.trim(), language_preference: language }
    }
  });
  if (error) {
    if (error.code === 'over_email_send_rate_limit' || /email rate limit exceeded/i.test(error.message || '')) {
      throw new Error('Verification email sending limit reached. Please wait before trying again. If this continues, contact the site administrator.');
    }
    throw error;
  }
  if (!data?.user) throw new Error('Account creation failed. Please try again.');
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('This email is already registered. Please log in or reset your password.');
  }
  return data;
}
