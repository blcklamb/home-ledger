interface GoogleId {
  initialize(config: { client_id: string; callback: (response: { credential: string }) => void }): void;
  renderButton(parent: HTMLElement, options: { theme: string; size: string; text: string; width: string; locale: string }): void;
}
declare global { interface Window { google?: { accounts: { id: GoogleId } } } }

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client?hl=ko';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { loading = null; reject(new Error('구글 로그인 화면을 불러오지 못했습니다. 새로고침해 주세요')); };
    document.head.append(script);
  });
  return loading;
}

export async function showGoogleButton(parent: HTMLElement, onCredential: (idToken: string) => void): Promise<void> {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error('구글 클라이언트 ID가 설정되지 않았습니다. 설정 안내를 확인해 주세요');
  await loadScript();
  const id = window.google?.accounts.id;
  if (!id) throw new Error('구글 로그인을 시작하지 못했습니다. 새로고침해 주세요');
  id.initialize({ client_id: clientId, callback: ({ credential }) => onCredential(credential) });
  parent.replaceChildren();
  id.renderButton(parent, { theme: 'outline', size: 'large', text: 'signin_with', width: '320', locale: 'ko' });
}
