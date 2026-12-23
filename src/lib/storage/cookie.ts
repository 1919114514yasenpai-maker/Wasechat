
export const safeCookie = {
  getItem: (name: string): string | null => {
    if (typeof document === 'undefined') return null;
    try {
      const nameEQ = encodeURIComponent(name) + "=";
      const ca = document.cookie.split(';');
      for (let i = 0; i < ca.length; i++) {
        let c = ca[i];
        while (c.charAt(0) === ' ') c = c.substring(1, c.length);
        if (c.indexOf(nameEQ) === 0) {
          return decodeURIComponent(c.substring(nameEQ.length, c.length));
        }
      }
    } catch (e) {
      console.warn("Cookie get error:", e);
    }
    return null;
  },

  setItem: (name: string, value: string, days: number = 30): void => {
    if (typeof document === 'undefined') return;
    try {
      let expires = "";
      if (days) {
        const date = new Date();
        date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
        expires = "; expires=" + date.toUTCString();
      }
      const encodedName = encodeURIComponent(name);
      const encodedValue = encodeURIComponent(value);
      if (encodedName.length + encodedValue.length + 1 > 3800) {
        return;
      }
      const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
      const secureFlag = isHttps ? '; Secure' : '';
      document.cookie = `${encodedName}=${encodedValue}${expires}; path=/; SameSite=Lax${secureFlag}`;
    } catch (e) {
      console.warn("Cookie set error:", e);
    }
  },

  removeItem: (name: string): void => {
    if (typeof document === 'undefined') return;
    try {
      const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
      const secureFlag = isHttps ? '; Secure' : '';
      document.cookie = `${encodeURIComponent(name)}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax${secureFlag}`;
    } catch (e) {
      console.warn("Cookie remove error:", e);
    }
  }
};
