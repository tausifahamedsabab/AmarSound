import type { AmarSoundApi } from './index';

declare global {
  interface Window {
    amarSound?: AmarSoundApi;
  }
}

export {};
