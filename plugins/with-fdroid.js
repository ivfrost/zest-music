const {
  withAppBuildGradle,
  withGradleProperties,
} = require('expo/config-plugins');

/**
 * Build settings F-Droid needs, applied on every prebuild: compile Expo's core
 * native libraries instead of unpacking prebuilt ones, and leave out the
 * encrypted dependency list that Gradle adds to APKs for Google.
 */
module.exports = function withFdroid(config) {
  config = withGradleProperties(config, result => {
    const key = 'expo.core.buildFromSource';
    result.modResults = result.modResults.filter(item => item.key !== key);
    result.modResults.push({ type: 'property', key, value: 'true' });
    return result;
  });

  return withAppBuildGradle(config, result => {
    if (!result.modResults.contents.includes('dependenciesInfo')) {
      result.modResults.contents += `
android {
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }
}
`;
    }
    return result;
  });
};
