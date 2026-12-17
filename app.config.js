// app.json holds the app's settings; this only adds the iOS build number for TestFlight builds.
// The workflow (.github/workflows/ios.yml) sets BUILD_NUMBER at `expo prebuild`, so it lands in
// Info.plist as a literal. Build numbers must only go up for one app version.
module.exports = ({ config }) => {
  const build = process.env.BUILD_NUMBER;
  if (!build) return config;
  if (!/^\d+$/.test(build)) throw new Error(`BUILD_NUMBER must be digits, got "${build}"`);
  return { ...config, ios: { ...config.ios, buildNumber: build } };
};
