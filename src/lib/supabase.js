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

// Get current user's profile (display_name, avatar_url, role, email)
export async function getUserProfile() {
  if (!supabase) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, display_name, avatar_url, role')
    .eq('id', user.id)
    .single();
  
  if (error) {
    console.error('getUserProfile error:', error);
    return null;
  }
  return data;
}

// Update user's display_name and/or avatar_url
export async function updateUserProfile(updates) {
  if (!supabase) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', user.id)
    .select('display_name, avatar_url')
    .single();
  
  if (error) {
    console.error('updateUserProfile error:', error);
    return null;
  }
  return data;
}
