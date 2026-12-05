import { supabase, isSupabaseConfigured } from "../lib/supabase.js";

const anonEl = document.querySelector("[data-auth-anon]");

// 创建并显示认证弹窗
export function showAuthModal() {
  if (!isSupabaseConfigured || !supabase) return;
  
  // 检查是否已登录
  supabase.auth.getUser().then(({ data }) => {
    if (data?.user) {
      // 已登录，不显示弹窗
      return;
    }
    // 未登录，显示弹窗
    createAndShowModal();
  });
}

function createAndShowModal() {
  // 检查弹窗是否已存在
  if (document.getElementById('auth-modal-overlay')) {
    return;
  }

  const overlay = document.createElement('div');
  overlay.id = 'auth-modal-overlay';
  overlay.className = 'auth-modal-overlay';
  overlay.innerHTML = `
    <div class="auth-modal-container">
      <button class="auth-modal-close" aria-label="Close">✕</button>
      
      <div class="auth-modal-header">
        <h2>Welcome to Antemundane</h2>
        <p>Sign up or log in to your account</p>
      </div>

      <div class="auth-modal-tabs">
        <button class="auth-tab-btn active" data-tab="signup">Sign Up</button>
        <button class="auth-tab-btn" data-tab="login">Log In</button>
      </div>

      <!-- Sign Up Tab -->
      <div class="auth-tab-content active" data-tab="signup">
        <form id="signup-form" class="auth-form">
          <div class="auth-form-group">
            <label for="signup-email">Email</label>
            <input type="email" id="signup-email" placeholder="your@email.com" required />
          </div>
          
          <div class="auth-form-group">
            <label for="signup-password">Password</label>
            <input type="password" id="signup-password" placeholder="••••••••" required />
          </div>
          
          <div class="auth-form-group">
            <label for="signup-name">Display Name</label>
            <input type="text" id="signup-name" placeholder="Your Name" maxlength="32" required />
          </div>
          
          <div class="auth-form-group">
            <label for="signup-lang">Language Preference</label>
            <select id="signup-lang" required style="padding: 10px 12px; border: 1px solid var(--border-color); border-radius: 8px; background: var(--page-background); color: var(--text-color); font-size: 14px;">
              <option value="en">English</option>
              <option value="zh-cn">中文 (简体)</option>
              <option value="zh-tw">中文 (繁体)</option>
              <option value="ja">日本語</option>
              <option value="ko">한국어</option>
            </select>
          </div>
          
          <button type="submit" class="auth-modal-btn primary">Create Account</button>
          <div id="signup-error" class="auth-error" style="display: none;"></div>
          <div id="signup-loading" class="auth-loading" style="display: none;">Creating account...</div>
        </form>
      </div>

      <!-- Log In Tab -->
      <div class="auth-tab-content" data-tab="login">
        <form id="login-form" class="auth-form">
          <div class="auth-form-group">
            <label for="login-email">Email</label>
            <input type="email" id="login-email" placeholder="your@email.com" required />
          </div>
          
          <div class="auth-form-group">
            <label for="login-password">Password</label>
            <input type="password" id="login-password" placeholder="••••••••" required />
          </div>
          
          <button type="submit" class="auth-modal-btn primary">Sign In</button>
          <div id="login-error" class="auth-error" style="display: none;"></div>
          <div id="login-loading" class="auth-loading" style="display: none;">Signing in...</div>
        </form>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  // 标签切换
  overlay.querySelectorAll('.auth-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const tab = e.target.dataset.tab;
      
      overlay.querySelectorAll('.auth-tab-btn').forEach(b => b.classList.remove('active'));
      overlay.querySelectorAll('.auth-tab-content').forEach(c => c.classList.remove('active'));
      
      e.target.classList.add('active');
      overlay.querySelector(`[data-tab="${tab}"]`).classList.add('active');
    });
  });

  // 关闭按钮
  overlay.querySelector('.auth-modal-close').addEventListener('click', () => {
    overlay.remove();
  });

  // 点击外部区域关闭
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      overlay.remove();
    }
  });

  // Sign Up 表单
  const signupForm = overlay.querySelector('#signup-form');
  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await handleSignup(overlay);
  });

  // Log In 表单
  const loginForm = overlay.querySelector('#login-form');
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await handleLogin(overlay);
  });
}

async function handleSignup(overlay) {
  const email = overlay.querySelector('#signup-email').value.trim();
  const password = overlay.querySelector('#signup-password').value;
  const displayName = overlay.querySelector('#signup-name').value.trim();
  const langPref = overlay.querySelector('#signup-lang').value;
  const errorEl = overlay.querySelector('#signup-error');
  const loadingEl = overlay.querySelector('#signup-loading');
  const submitBtn = overlay.querySelector('#signup-form button[type="submit"]');

  errorEl.style.display = 'none';
  loadingEl.style.display = 'block';
  submitBtn.disabled = true;

  try {
    // 验证输入
    if (!email || !password || !displayName) {
      throw new Error('Please fill in all fields');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters');
    }
    if (displayName.length > 32) {
      throw new Error('Display name must be 32 characters or less');
    }

    // 创建账户
    const { data, error } = await supabase.auth.signUp({
      email,
      password
    });

    if (error) {
      // 检查是否是 "User already registered" 错误
      if (error.message && (error.message.includes('already registered') || error.message.includes('User already exists'))) {
        throw new Error('This email is already registered. Please log in or use a different email.');
      }
      throw error;
    }

    if (data.user) {
      // 创建 profile 记录并设置显示名称和语言偏好
      const { error: profileError } = await supabase
        .from('profiles')
        .upsert({
          id: data.user.id,
          email: data.user.email,
          display_name: displayName,
          language_preference: langPref,
          avatar_url: null,
          role: 'user'
        }, { onConflict: 'id' });

      if (profileError) {
        console.error('Profile creation error:', profileError);
        // 继续，profile 会在首次访问时创建
      }

      // 显示确认消息
      errorEl.textContent = 'Account created! Please check your email to confirm.';
      errorEl.className = 'auth-success';
      errorEl.style.display = 'block';
      
      setTimeout(() => {
        overlay.remove();
      }, 2000);
    }
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.style.display = 'block';
  } finally {
    loadingEl.style.display = 'none';
    submitBtn.disabled = false;
  }
}

async function handleLogin(overlay) {
  const email = overlay.querySelector('#login-email').value.trim();
  const password = overlay.querySelector('#login-password').value;
  const errorEl = overlay.querySelector('#login-error');
  const loadingEl = overlay.querySelector('#login-loading');
  const submitBtn = overlay.querySelector('#login-form button[type="submit"]');

  errorEl.style.display = 'none';
  loadingEl.style.display = 'block';
  submitBtn.disabled = true;

  try {
    if (!email || !password) {
      throw new Error('Please enter email and password');
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    if (data.user) {
      overlay.remove();
      window.location.reload();
    }
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.style.display = 'block';
  } finally {
    loadingEl.style.display = 'none';
    submitBtn.disabled = false;
  }
}

// 在页面加载时检查是否应显示弹窗
if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showAuthModal);
  } else {
    showAuthModal();
  }
}
