const app = require('./app');
const config = require('./lib/config');
const scheduler = require('./jobs/scheduler');

app.listen(config.port, () => {
  console.log(`BJAS API listening on http://localhost:${config.port}`);
  scheduler.start();
});
