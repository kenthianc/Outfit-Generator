const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');

// The USB build connects only to loopback ports forwarded by adb reverse.
module.exports = function withLocalAndroidNetwork(config) {
  config = withAndroidManifest(config, config => {
    const application = config.modResults.manifest.application[0];
    application.$['android:networkSecurityConfig'] = '@xml/outfit_local_network_security';
    return config;
  });
  // Android Gradle enables long object paths on Windows, but the SDK's Ninja
  // can still fail on React Native codegen's deeply nested file names.
  if (process.platform === 'win32') {
    config = withAppBuildGradle(config, config => {
      const argument = '-DCMAKE_OBJECT_PATH_MAX=250';
      const existingArgument = /-DCMAKE_OBJECT_PATH_MAX=\d+/;
      if (existingArgument.test(config.modResults.contents)) {
        config.modResults.contents = config.modResults.contents.replace(existingArgument, argument);
      } else {
        const defaultConfig = /^(\s*)defaultConfig\s*\{/m;
        if (!defaultConfig.test(config.modResults.contents)) throw new Error('Android defaultConfig block is unavailable.');
        config.modResults.contents = config.modResults.contents.replace(defaultConfig, match =>
          match + '\n        externalNativeBuild { cmake { arguments "' + argument + '" } }');
      }
      if (!config.modResults.contents.includes('buildStagingDirectory file("../../.cxx-app")')) {
        config.modResults.contents += '\nandroid { externalNativeBuild { cmake { buildStagingDirectory file("../../.cxx-app") } } }\n';
      }
      return config;
    });
  }
  return withDangerousMod(config, ['android', async config => {
    const directory = path.join(config.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'outfit_local_network_security.xml'), `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">localhost</domain>
  </domain-config>
</network-security-config>
`);
    return config;
  }]);
};
