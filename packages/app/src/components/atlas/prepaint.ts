// No request-time rendering: the document and all its ISR caches are shared.
export const atlasPrepaint = `(() => {
  try {
    const url = new URL(location.href);
    if (/^\\/(zh\\/)?embed(\\/|$)/.test(url.pathname)) return;
    const flag = url.searchParams.get("uiv");
    let value = document.cookie.match(/(?:^|; *)infx-uiv=([123])(?:;|$)/)?.[1];
    if (flag && /^[0123]$/.test(flag)) {
      value = flag === '0' ? '' : flag;
      document.cookie = 'infx-uiv=' + value + '; Path=/; SameSite=Lax' + (value ? '' : '; Max-Age=0');
      url.searchParams.delete("uiv");
      history.replaceState(history.state, "", url.href);
    }
    if (value) document.documentElement.dataset.uiv = value;
  } catch {}
})();`;
