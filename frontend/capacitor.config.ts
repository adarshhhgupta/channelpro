import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.channelpro.app',
  appName: 'ChannelPro',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
