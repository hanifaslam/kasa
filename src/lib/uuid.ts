import * as Crypto from 'expo-crypto';

export function createUUID(): string {
  try {
    return Crypto.randomUUID();
  } catch {
    // Pure JS fallback for non-native test environments
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}
