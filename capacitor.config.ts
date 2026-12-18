import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.rjokka.classworkbench',
  appName: 'ClassWorkbench',
  webDir: 'dist-web',
  backgroundColor: '#f2f6fd',
  android: {
    backgroundColor: '#f2f6fd',
    allowMixedContent: false,
    adjustMarginsForEdgeToEdge: 'auto'
  }
}

export default config
