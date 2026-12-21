const fs = require('fs');
const appJson = require('./app.json');

module.exports = ({ config }) => {
  const base = appJson.expo;
  const envGoogleServices = process.env.GOOGLE_SERVICES_JSON?.trim();
  const hasLocalGoogleServices = fs.existsSync('./google-services.json');
  const googleServicesFile =
    envGoogleServices && envGoogleServices.length > 0
      ? envGoogleServices
      : hasLocalGoogleServices
        ? './google-services.json'
        : undefined;

  return {
    ...config,
    ...base,
    android: {
      ...base.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
  };
};
