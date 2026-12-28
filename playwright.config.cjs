module.exports = {
  reporter: 'list',
  testDir: './browser',
  use: { launchOptions: { executablePath: process.env.BROWSER_PATH }, baseURL: 'http://127.0.0.1:4381' },
  webServer: {
    command: 'node server.mjs',
    env: { PORT: '4381', SANDCOVERY_API_KEY: '' },
    url: 'http://127.0.0.1:4381',
    timeout: 5000,
  },
};
