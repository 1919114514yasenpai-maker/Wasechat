export const safeStorage = {
  getItem: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  setItem: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {
      if (e instanceof Error && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
        console.warn('Storage quota exceeded. Non-critical data might not be saved.');
      }
    }
  },
  removeItem: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  }
};
