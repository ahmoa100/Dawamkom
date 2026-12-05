module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE !== 'production' && process.env.DAWAMKOM_RELEASE !== 'production') {
    return config;
  }

  return {
    ...config,
    name: 'دوامكم',
    slug: 'dawamkom',
    version: '1.1.3',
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
      versionCode: 44,
    },
    extra: {
      ...config.extra,
      eas: { projectId: '49a54c35-dba7-4b2f-a185-326bb8a5a08e' },
    },
  };
};
