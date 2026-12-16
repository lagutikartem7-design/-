import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'by.study.obshchestvovedenie',
  appName: 'Обществоведение',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: { allowMixedContent: false },
};
export default config;
