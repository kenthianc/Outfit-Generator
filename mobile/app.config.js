module.exports = ({ config }) => {
  if (process.env.OUTFIT_LOCAL_DEVICE_BUILD !== '1') return config;
  return {
    ...config,
    plugins: [...(config.plugins ?? []), './plugins/with-local-android-network'],
  };
};
