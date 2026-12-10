const loadFacebookSdk = (appId, version = 'v22.0') => new Promise((resolve, reject) => {
  if (window.FB) return resolve(window.FB);
  window.fbAsyncInit = () => {
    window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
    resolve(window.FB);
  };
  const existing = document.getElementById('facebook-jssdk');
  if (existing) return undefined;
  const script = document.createElement('script');
  script.id = 'facebook-jssdk';
  script.src = 'https://connect.facebook.net/en_US/sdk.js';
  script.async = true;
  script.defer = true;
  script.onerror = () => reject(new Error('Unable to load Meta Embedded Signup'));
  document.body.appendChild(script);
  return undefined;
});

// Resolves with { code, waba_id, phone_number_id } once Meta has returned both
// the sign-in code (FB.login) and the account details (WA_EMBEDDED_SIGNUP message).
export const launchMetaEmbeddedSignup = async config => {
  const FB = await loadFacebookSdk(config.app_id, config.graph_version);
  return new Promise((resolve, reject) => {
    let settled = false;
    let code = null;
    let details = null;
    // The customer can spend many minutes in Meta's window (OTP, business form), so there is
    // no overall time limit. Once Meta has sent one half (the code or the account details),
    // the other half normally follows within seconds; wait up to 60 seconds for it.
    let timeout = null;
    const maybeFinish = () => {
      if (code && details) { finish(null, { ...details, code }); return; }
      if (!timeout) timeout = window.setTimeout(() => finish(new Error('Meta finished without returning the WhatsApp account details. Please retry the verification.')), 60 * 1000);
    };
    const finish = (error, data) => {
      if (settled) return;
      settled = true;
      if (timeout) window.clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      if (error) reject(error); else resolve(data);
    };
    const onMessage = event => {
      let eventHost;
      try {
        const eventUrl = new URL(event.origin);
        if (eventUrl.protocol !== 'https:') return;
        eventHost = eventUrl.hostname.toLowerCase();
      } catch { return; }
      if (eventHost !== 'facebook.com' && !eventHost.endsWith('.facebook.com')) return;
      let data = event.data;
      try { if (typeof data === 'string') data = JSON.parse(data); } catch { return; }
      if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (data.event === 'FINISH') {
        details = { waba_id: data.data?.waba_id, phone_number_id: data.data?.phone_number_id };
        maybeFinish();
      } else if (data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' || data.event === 'FINISH_ONLY_WABA') {
        // Getnera sends through the Cloud API: a number that stays on the WhatsApp Business app,
        // or a flow that ended without a phone number, cannot be connected here.
        finish(new Error('Please add a new phone number for the WhatsApp Cloud API in the Meta window to finish connecting WhatsApp.'));
      } else if (data.event === 'CANCEL') {
        finish(new Error('Meta Embedded Signup was cancelled'));
      } else if (data.event === 'ERROR') {
        finish(new Error(data.data?.error_message || 'Meta could not complete WhatsApp verification'));
      }
    };
    window.addEventListener('message', onMessage);
    FB.login(response => {
      if (!response.authResponse?.code) { finish(new Error('Meta login or authorization was not completed')); return; }
      code = response.authResponse.code;
      maybeFinish();
    }, {
      config_id: config.config_id,
      auth_type: 'rerequest',
      response_type: 'code',
      override_default_response_type: true,
      // Embedded Signup v4: the version comes from the Facebook Login for Business configuration
      // (config_id); Meta's v4 launch call passes only an empty setup object.
      extras: { setup: {} }
    });
  });
};
