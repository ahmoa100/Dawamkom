module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE !== 'production' && process.env.DAWAMKOM_RELEASE !== 'production') {
    return config;
  }

  return {
    ...config,
    name: 'دوامكم',
    slug: 'dawamkom',
    version: process.env.DAWAMKOM_RELEASE_VERSION || '1.1.10',
    // Over-the-air updates from our own server. A fixed runtimeVersion: change it (e.g. 'dawamkom-2') with any native
    // change (new native library, permission, icon, plugin or SDK upgrade), so old builds never get code they can't run.
    runtimeVersion: 'dawamkom-3',
    updates: {
      url: 'https://www.dawamkom.net/api/ota/manifest',
      enabled: true,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0,
    },
    ios: {
      ...config.ios,
      bundleIdentifier: 'net.dawamkom.app',
      infoPlist: {
        ...config.ios.infoPlist,
        NSCameraUsageDescription: 'يستخدم دوامكم الكاميرا لالتقاط الصور التي تختار إرفاقها.',
        NSPhotoLibraryUsageDescription: 'يستخدم دوامكم الصور التي تختارها لإرفاقها بطلباتك.',
      },
    },
    android: {
      ...config.android,
      package: 'net.dawamkom.app',
      versionCode: 60,
    },
    extra: {
      ...config.extra,
      eas: { projectId: '49a54c35-dba7-4b2f-a185-326bb8a5a08e' },
    },
  };
};
