import { registerAccount } from "../lib/signup.js";
import { supabase, isSupabaseConfigured } from "../lib/supabase.js";

export const AUTH_PROMPT_DISMISSED_KEY = 'antemundane:auth-prompt-dismissed';

let authRevision = 0;
let opening = false;
let signedIn = false;
let pendingRedirect = null;

/** Accepts only same-site paths, so `?next=` cannot send readers off-site. */
function safeNextPath(value) {
  if (!value) return null;

  const path = String(value);

  if (!path.startsWith('/') || path.startsWith('//')) return null;

  return path;
}

function goAfterAuth() {
  const next = pendingRedirect;

  pendingRedirect = null;

  if (next) {
    window.location.assign(next);
    return true;
  }

  return false;
}

/** True once the visitor has closed the automatic sign-up prompt. */
export function hasDismissedAuthPrompt() {
  try {
    return window.localStorage.getItem(AUTH_PROMPT_DISMISSED_KEY) === '1';
  } catch (error) {
    return false;
  }
}

/**
 * Remembers that the visitor closed the prompt, so later pages do not open it
 * again on their own. Features that need an account still call
 * `showAuthModal()` explicitly and are unaffected.
 */
export function markAuthPromptDismissed() {
  try {
    window.localStorage.setItem(AUTH_PROMPT_DISMISSED_KEY, '1');
  } catch (error) {
    /* Private mode: the prompt may reappear, nothing else breaks. */
  }
}

function closeAuthModal(overlay = document.getElementById('auth-modal-overlay')) {
  authRevision += 1;
  opening = false;
  overlay?.remove();
}

// A session event invalidates any older in-flight opening check.
if (isSupabaseConfigured && supabase) {
  supabase.auth.onAuthStateChange((_event, session) => {
    signedIn = Boolean(session?.user);
    if (signedIn) closeAuthModal();
  });
}

export async function showAuthModal() {
  if (!isSupabaseConfigured || !supabase || signedIn || opening ||
      document.getElementById('auth-modal-overlay')) return;
  opening = true;
  const revision = authRevision;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (revision !== authRevision || signedIn) return;
    if (data?.user) {
      signedIn = true;
      closeAuthModal();
      return;
    }
    // Missing sessions are expected for visitors; network failures should not open a modal.
    if (error && error.name !== 'AuthSessionMissingError') return;
    createAndShowModal();
  } catch (error) {
    console.error('Unable to check authentication:', error);
  } finally {
    if (revision === authRevision) opening = false;
  }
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
      overlay.querySelector(`.auth-tab-content[data-tab="${tab}"]`).classList.add('active');
    });
  });

  // 关闭按钮
  overlay.querySelector('.auth-modal-close').addEventListener('click', () => {
    markAuthPromptDismissed();
    closeAuthModal(overlay);
  });

  // 点击外部区域关闭
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      markAuthPromptDismissed();
      closeAuthModal(overlay);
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
  if (overlay.dataset.submitting === 'true') return;
  overlay.dataset.submitting = 'true';
  const email = overlay.querySelector('#signup-email').value.trim();
  const password = overlay.querySelector('#signup-password').value;
  const displayName = overlay.querySelector('#signup-name').value.trim();
  const langPref = overlay.querySelector('#signup-lang').value;
  const errorEl = overlay.querySelector('#signup-error');
  const loadingEl = overlay.querySelector('#signup-loading');
  const submitBtn = overlay.querySelector('#signup-form button[type="submit"]');

  errorEl.className = 'auth-error';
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

    const data = await registerAccount(supabase, { email, password, displayName, language: langPref });
    if (data.session) {
      signedIn = true;
      closeAuthModal(overlay);
      goAfterAuth();
      return;
    }
    if (data.user) {
      // 显示确认消息
      errorEl.textContent = 'Account created! Please check your email to confirm.';
      errorEl.className = 'auth-success';
      errorEl.style.display = 'block';
      
      setTimeout(() => {
        closeAuthModal(overlay);
      }, 2000);
    }
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.style.display = 'block';
  } finally {
    overlay.dataset.submitting = 'false';
    loadingEl.style.display = 'none';
    submitBtn.disabled = false;
  }
}

async function handleLogin(overlay) {
  if (overlay.dataset.submitting === 'true') return;
  overlay.dataset.submitting = 'true';
  const email = overlay.querySelector('#login-email').value.trim();
  const password = overlay.querySelector('#login-password').value;
  const errorEl = overlay.querySelector('#login-error');
  const loadingEl = overlay.querySelector('#login-loading');
  const submitBtn = overlay.querySelector('#login-form button[type="submit"]');

  errorEl.className = 'auth-error';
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
      signedIn = true;
      closeAuthModal(overlay);
      goAfterAuth();
    }
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.style.display = 'block';
  } finally {
    overlay.dataset.submitting = 'false';
    loadingEl.style.display = 'none';
    submitBtn.disabled = false;
  }
}

// Gated links ("Sign in to post", "Sign in to react", ...) normally navigate
// to /login/?next=... Only those open the prompt: a plain "Sign in" in the
// header keeps the full page, which is where the modal came from.
if (typeof window !== 'undefined') {
  document.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;

    if (!link) return;
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.target && link.target !== '_self') return;

    let url;

    try {
      url = new URL(link.href, window.location.origin);
    } catch (error) {
      return;
    }

    if (url.origin !== window.location.origin) return;
    if (!/^\/(?:zh-cn\/)?login\/?$/.test(url.pathname)) return;

    const next = safeNextPath(url.searchParams.get('next'));

    if (!next) return;

    event.preventDefault();
    pendingRedirect = next;
    showAuthModal();
  });
}

// 在页面加载时检查是否应显示弹窗。
// 访客关掉过一次之后，后续页面不再自动弹出；只有点「需要账号」的功能时
// 才会由那些地方显式调用 showAuthModal() 打开。
// 账户区与登录页自带明确的登录入口，自动弹窗只会挡住它们，所以跳过。
const skipAutoPrompt = /^\/(zh-cn\/)?(account|login)\//.test(window.location.pathname) ||
  document.documentElement.classList.contains('lab-embed');

if (typeof window !== 'undefined' && !skipAutoPrompt && !hasDismissedAuthPrompt()) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showAuthModal);
  } else {
    showAuthModal();
  }
}
