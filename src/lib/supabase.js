import { createClient } from "@supabase/supabase-js";

// Supabase 公开配置：publishable key 是「公开密钥」，可安全地出现在前端代码里；
// 真正的秘密是 service_role（secret）密钥，本网站没有用到，也不会提交。
const supabaseUrl =
    import.meta.env?.PUBLIC_SUPABASE_URL ||
    "https://semhucbyrqvtljmqfyxd.supabase.co";
const supabaseAnonKey =
    import.meta.env?.PUBLIC_SUPABASE_ANON_KEY ||
    "sb_publishable_3vwq3MqylGke5M8BuyZ0Pw_O0ZcZBem";

// 空值或占位值（"YOUR-..."）都视为「尚未配置」。
function isPlaceholder(value) {
    return (
        !value ||
        value.includes("YOUR-PROJECT-REF") ||
        value.includes("YOUR-ANON")
    );
}

// 只有拿到真实的 URL + anon key 才创建客户端；
// 否则返回 null，前端各处据此提示「尚未配置 Supabase」。
export const supabase =
    isPlaceholder(supabaseUrl) || isPlaceholder(supabaseAnonKey)
        ? null
        : createClient(supabaseUrl, supabaseAnonKey);

export const isSupabaseConfigured = Boolean(supabase);

// Auth metadata owns editable account preferences; profiles retains server-managed roles.
export async function getUserProfile() {
  if (!supabase) return null;
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) return null;
  const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  // Account preferences remain available even if the optional role/profile table is unavailable.
  if (error) console.error('Profile table unavailable:', error);
  return { ...data, id: user.id, email: user.email,
    display_name: user.user_metadata?.display_name ?? data?.display_name ?? '',
    avatar_url: user.user_metadata?.avatar_url ?? data?.avatar_url ?? null,
    language_preference: user.user_metadata?.language_preference ?? data?.language_preference ?? 'en' };
}

export async function updateUserProfile(updates) {
  if (!supabase) return null;
  const allowed = {};
  for (const key of ['display_name', 'avatar_url', 'language_preference']) {
    if (Object.hasOwn(updates, key)) allowed[key] = updates[key];
  }
  const { data, error } = await supabase.auth.updateUser({ data: allowed });
  if (error) throw error;
  if (!data.user) throw new Error('Account update returned no user. Please sign in again.');
  for (const [key, value] of Object.entries(allowed)) {
    if (data.user.user_metadata?.[key] !== value) throw new Error('Account update could not be verified. Please retry.');
  }
  return data.user.user_metadata;
}

// Store a bounded thumbnail with the account so avatar saving requires no bucket setup.
export async function uploadAvatarToStorage(file, userId) {
  if (!supabase || !userId) throw new Error('Please sign in before saving your avatar.');
  const canvas = await fileToWebP(file);
  const blob = await canvasToBlob(canvas);
  if (blob.size > 24 * 1024) throw new Error('Avatar is too detailed. Please choose a simpler image.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Unable to read avatar image.'));
    reader.readAsDataURL(blob);
  });
}

// Helper: Convert image file to WebP using Canvas API
async function fileToWebP(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 128 / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Helper: Convert Canvas to Blob
async function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to convert canvas to blob'));
    }, 'image/webp', 0.8);
  });
}
