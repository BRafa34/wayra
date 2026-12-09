export const byId = id => document.getElementById(id);

const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  let savedTheme;
  try { savedTheme = localStorage.getItem('wayra-tema'); } catch {}
  document.documentElement.dataset.authTheme = ['light', 'dark'].includes(savedTheme)
    ? savedTheme : colorScheme.matches ? 'dark' : 'light';
}

applyTheme();
colorScheme.addEventListener('change', applyTheme);

export async function apiRequest(path, { body, account } = {}) {
  const response = await fetch(`/api/v1/auth/${path}`, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(8000),
    headers: body ? { 'Content-Type': 'application/json', 'X-Wayra-Cuenta': account } : undefined,
    body: body && JSON.stringify(body),
  });
  return { response, data: await response.json() };
}
