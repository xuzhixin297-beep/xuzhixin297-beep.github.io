import { createClient } from "@supabase/supabase-js";

// Supabase 公开配置：publishable key 是「公开密钥」，可安全地出现在前端代码里；
// 真正的秘密是 service_role（secret）密钥，本网站没有用到，也不会提交。
const supabaseUrl =
    import.meta.env.PUBLIC_SUPABASE_URL ||
    "https://semhucbyrqvtljmqfyxd.supabase.co";
const supabaseAnonKey =
    import.meta.env.PUBLIC_SUPABASE_ANON_KEY ||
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

// Get current user's profile (display_name, avatar_url, role, email, language_preference)
// If profile doesn't exist, create a default one automatically
export async function getUserProfile() {
  if (!supabase) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  
  let { data, error } = await supabase
    .from('profiles')
    .select('id, email, display_name, avatar_url, role, language_preference')
    .eq('id', user.id)
    .single();
  
  // If profile doesn't exist (404), create it automatically
  if (error && error.code === 'PGRST116') {
    const { data: newProfile, error: insertError } = await supabase
      .from('profiles')
      .insert({
        id: user.id,
        email: user.email,
        display_name: null,
        avatar_url: null,
        role: 'user',
        language_preference: 'en'
      })
      .select('id, email, display_name, avatar_url, role, language_preference')
      .single();
    
    if (insertError) {
      console.error('Failed to create user profile:', insertError);
      return null;
    }
    return newProfile;
  }
  
  if (error) {
    console.error('getUserProfile error:', error);
    return null;
  }
  return data;
}

// Update user's display_name, avatar_url, and/or language_preference
export async function updateUserProfile(updates) {
  if (!supabase) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', user.id)
    .select('display_name, avatar_url, language_preference')
    .single();
  
  if (error) {
    console.error('updateUserProfile error:', error);
    return null;
  }
  return data;
}

// Upload avatar to Supabase Storage
export async function uploadAvatarToStorage(file, userId) {
  if (!supabase) return null;
  
  try {
    // Convert to WebP and get blob
    const canvas = await fileToWebP(file);
    const blob = await canvasToBlob(canvas);
    
    // Generate unique filename
    const ext = 'webp';
    const fileName = `${userId}-${Date.now()}.${ext}`;
    const filePath = `avatars/${fileName}`;
    
    // Upload to Supabase Storage (bucket: "avatars")
    const { data, error } = await supabase.storage
      .from('avatars')
      .upload(filePath, blob, {
        cacheControl: '3600',
        upsert: false,
        contentType: 'image/webp'
      });
    
    if (error) {
      console.error('Avatar upload error:', error);
      return null;
    }
    
    // Get public URL for the uploaded file
    const { data: { publicUrl } } = supabase.storage
      .from('avatars')
      .getPublicUrl(filePath);
    
    return publicUrl;
  } catch (err) {
    console.error('uploadAvatarToStorage error:', err);
    return null;
  }
}

// Helper: Convert image file to WebP using Canvas API
async function fileToWebP(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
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
