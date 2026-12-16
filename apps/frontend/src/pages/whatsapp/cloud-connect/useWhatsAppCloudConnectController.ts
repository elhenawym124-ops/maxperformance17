import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiClient } from '../../../services/apiClient';
import {
  ConnectionStep,
  FacebookConfig,
  buildRedirectUri,
  getFacebookOAuthUrl,
} from './types';

export function useWhatsAppCloudConnectController() {
  const [searchParams, setSearchParams] = useSearchParams();
  const processedCode = useRef<Record<string, boolean>>({});

  const [step, setStep] = useState<ConnectionStep>('intro');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionName, setSessionName] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [fbConfig, setFbConfig] = useState<FacebookConfig | null>(null);

  const loadFbConfig = useCallback(async () => {
    try {
      const response = await apiClient.get('/whatsapp/facebook/config');
      setFbConfig(response.data as FacebookConfig | null);
    } catch {
      setErrorMessage('تعذر تحميل إعدادات Facebook');
    }
  }, []);

  useEffect(() => {
    void loadFbConfig();
  }, [loadFbConfig]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlSessionName = params.get('sessionName');
    if (urlSessionName) {
      setSessionName(urlSessionName);
      sessionStorage.setItem('wa_cloud_session_name', urlSessionName);
    }
  }, []);

  // Handle OAuth code redirection
  useEffect(() => {
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');

    if (!code && !state && !error) return;

    const cleanUrl = () => {
      setSearchParams({}, { replace: true });
    };

    if (error) {
      cleanUrl();
      setErrorMessage('تم إلغاء الاتصال بحساب Facebook');
      setStep('error');
      return;
    }

    if (!code || !state) return;

    const processedRef = processedCode.current;
    if (processedRef[code]) return;
    processedRef[code] = true;

    setStep('connecting');
    const name = sessionStorage.getItem('wa_cloud_session_name') || '';
    setSessionName(name);

    const exchangeCode = async () => {
      try {
        setIsLoading(true);
        const response = await apiClient.post('/whatsapp/facebook/connect', {
          code,
          state,
          sessionName: name,
          redirectUri: buildRedirectUri(),
        });
        cleanUrl();
        setSessionId((response as any).data.session.id);
        setStep('success');
      } catch (err: unknown) {
        cleanUrl();
        const apiErr = err as { response?: { data?: { error?: string } } };
        setErrorMessage(
          apiErr.response?.data?.error || 'فشل الاتصال بحساب Facebook',
        );
        setStep('error');
      } finally {
        setIsLoading(false);
      }
    };
    void exchangeCode();
  }, [searchParams, setSearchParams]);

  const handleStartConnect = useCallback(() => {
    if (!fbConfig) {
      setErrorMessage('لم يتم تحميل إعدادات Facebook بعد');
      setStep('error');
      return;
    }

    sessionStorage.setItem('wa_cloud_session_name', sessionName);

    // Always use the full-page OAuth redirect flow.
    // FB.login({ response_type: 'code' }) returns a code bound to the JS SDK's
    // internal redirect_uri, so the server-side token exchange fails with
    // "Error validating verification code. Please make sure your redirect_uri
    // is identical to the one you used in the OAuth dialog request".
    // The redirect flow uses the same redirect_uri (this page) for both the
    // dialog and the token exchange.
    const csrfToken =
      Math.random().toString(36).substring(2, 15) +
      Math.random().toString(36).substring(2, 15);
    sessionStorage.setItem('wa_cloud_csrf', csrfToken);

    const oauthUrl = getFacebookOAuthUrl(fbConfig, csrfToken);
    window.location.href = oauthUrl;
  }, [fbConfig, sessionName]);

  const resetToIntro = useCallback(() => {
    setStep('intro');
    setErrorMessage('');
  }, []);

  return {
    step,
    sessionId,
    sessionName,
    setSessionName,
    errorMessage,
    isLoading,
    fbConfig,
    handleStartConnect,
    resetToIntro,
  };
}
